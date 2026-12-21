/**
 * Test de niveau adaptatif (fonctions pures, testées dans tests/unit/placement.test.js).
 *
 * Principe (« escalier ») :
 *   - on commence au niveau A2 ;
 *   - 2 bonnes réponses d'affilée → niveau au-dessus ;
 *   - 1 erreur (ou « je ne sais pas ») → niveau en dessous ;
 *   - on s'arrête après MAX_QUESTIONS questions, ou s'il n'y a plus de
 *     question disponible au niveau demandé.
 * Le test est donc plus court quand on épuise vite un niveau : la durée
 * possible est calculée par remainingQuestions(), jamais écrite à la main.
 * Le niveau estimé est le plus haut niveau où l'on a réussi au moins 60 %
 * des questions (avec au moins 2 questions posées à ce niveau).
 */

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
export const START_LEVEL = 'A2';
export const MAX_QUESTIONS = 20;
export const SUCCESS_RATE = 0.6;
export const MIN_PER_LEVEL = 2;
/** En dessous de ce nombre de vraies réponses (hors « je ne sais pas »), le niveau reste à confirmer. */
export const MIN_USABLE_ANSWERS = 5;

/** État de départ d'un test. */
export function createPlacement() {
  return { level: START_LEVEL, streak: 0, answers: [] };
}

/** Questions encore jamais posées, au niveau donné. */
function available(state, bank, level) {
  const asked = new Set(state.answers.map((a) => a.id));
  return bank.filter((q) => q.level === level && !asked.has(q.id));
}

/**
 * Prochaine question, ou null si le test est terminé.
 * @param {() => number} random  fonction aléatoire (remplaçable dans les tests)
 */
export function nextQuestion(state, bank, random = Math.random) {
  if (state.answers.length >= MAX_QUESTIONS) return null;
  const choices = available(state, bank, state.level);
  if (!choices.length) return null;
  return choices[Math.floor(random() * choices.length)];
}

/**
 * Nombre de questions qui restent, la prochaine comprise : au minimum et au
 * maximum. On explore toutes les suites de réponses possibles, avec les
 * mêmes règles que le test (environ 20 ms au premier calcul).
 * @returns {{ min: number, max: number }}
 */
export function remainingQuestions(state, bank) {
  const known = new Map();
  const explore = (level, streak, left, asked) => {
    if (asked >= MAX_QUESTIONS || !left[level]) return [0, 0];
    const key = `${level}|${streak}|${left}|${asked}`;
    if (known.has(key)) return known.get(key);
    const after = left.map((count, i) => (i === level ? count - 1 : count));
    const up = streak + 1 >= 2 && level < LEVELS.length - 1;
    const right = explore(up ? level + 1 : level, up ? 0 : Math.min(streak + 1, 2), after, asked + 1);
    const wrong = explore(Math.max(0, level - 1), 0, after, asked + 1);
    const result = [1 + Math.min(right[0], wrong[0]), 1 + Math.max(right[1], wrong[1])];
    known.set(key, result);
    return result;
  };
  const left = LEVELS.map((level) => available(state, bank, level).length);
  // Au-delà de 2, la série de bonnes réponses ne change plus rien.
  const [min, max] = explore(LEVELS.indexOf(state.level), Math.min(state.streak, 2), left, state.answers.length);
  return { min, max };
}

/**
 * Avancement en %, d'après les questions restantes au minimum. Certaines
 * réponses allongent le test : la barre attend alors, sans jamais reculer.
 */
export function progressPercent(answered, remaining, previous = 0) {
  return Math.max(previous, Math.round((answered / (answered + remaining.min)) * 100));
}

/**
 * Enregistre une réponse et calcule le niveau de la question suivante. Renvoie un nouvel état.
 * @param {boolean} skipped  true pour « Je ne sais pas »
 */
export function answerQuestion(state, question, correct, skipped = false) {
  const index = LEVELS.indexOf(state.level);
  const answers = [...state.answers, { id: question.id, level: question.level, correct, skipped }];
  if (correct) {
    const streak = state.streak + 1;
    if (streak >= 2 && index < LEVELS.length - 1) return { level: LEVELS[index + 1], streak: 0, answers };
    return { level: state.level, streak, answers };
  }
  return { level: LEVELS[Math.max(0, index - 1)], streak: 0, answers };
}

/** Réussite par niveau : { A1: { asked, correct }, … }. */
export function scoresByLevel(answers) {
  const scores = Object.fromEntries(LEVELS.map((level) => [level, { asked: 0, correct: 0 }]));
  for (const answer of answers) {
    scores[answer.level].asked += 1;
    if (answer.correct) scores[answer.level].correct += 1;
  }
  return scores;
}

/**
 * Le résultat repose-t-il sur assez de réponses ? Non si rien n'est juste,
 * ou si l'élève a presque toujours choisi « Je ne sais pas ».
 */
export function isReliable(answers) {
  return answers.some((a) => a.correct) && answers.filter((a) => !a.skipped).length >= MIN_USABLE_ANSWERS;
}

/** Même question pour un résultat enregistré (les anciens n'ont pas « confirmed »). */
export function isPlacementConfirmed(placement) {
  if (!placement) return false;
  return placement.confirmed ?? Object.values(placement.scores ?? {}).some((s) => s.correct > 0);
}

/** Niveau estimé à partir des réponses. */
export function estimateLevel(answers) {
  const scores = scoresByLevel(answers);
  let result = 'A1';
  for (const level of LEVELS) {
    const { asked, correct } = scores[level];
    if (asked >= MIN_PER_LEVEL && correct / asked >= SUCCESS_RATE) result = level;
  }
  return result;
}

/**
 * Leçon conseillée pour un niveau : toujours une leçon publiée et pas encore
 * terminée. On préfère une leçon exactement à ce niveau, puis la plus proche
 * en dessous, puis n'importe quelle leçon restante.
 * @param {object} state progression
 * @param {string} level
 * @param {object} content { modules, lessonsOfModule(id) }
 * @returns {object|null} résumé de la leçon
 */
export function recommendedLesson(state, level, { modules, lessonsOfModule }) {
  const open = modules.flatMap((m) => lessonsOfModule(m.id))
    .filter((l) => state.progress.lessons[l.id]?.status !== 'completed');
  for (let rank = LEVELS.indexOf(level); rank >= 0; rank--) {
    const lesson = open.find((l) => l.level === LEVELS[rank]);
    if (lesson) return lesson;
  }
  return open[0] ?? null;
}

/** Un niveau a-t-il au moins une leçon publiée ? */
export function hasLessonsAt(level, { modules, lessonsOfModule }) {
  return modules.some((m) => lessonsOfModule(m.id).some((l) => l.level === level));
}

/** Parcours qui prévoient un niveau, sans leçon publiée à ce niveau pour l'instant. */
export function plannedModulesFor(level, { modules, lessonsOfModule }) {
  return modules.filter((m) => m.levels.includes(level) && !lessonsOfModule(m.id).some((l) => l.level === level));
}

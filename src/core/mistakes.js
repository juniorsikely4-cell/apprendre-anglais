/**
 * « Mes erreurs » : exercices ratés à retravailler.
 *
 * Une erreur est notée dès que la réponse est validée (voir recordAnswer
 * dans core/lesson-session.js), sans attendre la fin de la leçon.
 *
 * Forme enregistrée dans store.srs.mistakes :
 *   { lessonId, exerciseId,
 *     date,        // jour de la dernière erreur (AAAA-MM-JJ)
 *     at,          // moment précis (ISO), pour fusionner deux appareils
 *     answer: [],  // ce que l'élève a répondu, une ligne par élément
 *     skipped,     // true : « Je ne sais pas »
 *     count }      // nombre de fois où la question a été ratée
 * Les erreurs notées par une ancienne version n'ont que les trois premiers
 * champs : l'affichage en tient compte.
 *
 * Fonctions « pures » : elles modifient seulement l'objet reçu (un brouillon
 * de la progression). Testées dans tests/unit/mistakes.test.js.
 */
import { localDateKey } from './dates.js';

/** Nombre maximal d'erreurs gardées (les plus anciennes sont oubliées). */
export const MAX_MISTAKES = 100;
/** Nombre d'erreurs résolues dont on garde la trace (utile avec un compte). */
const MAX_RESOLVED = 200;
/** Taille maximale d'une ligne de réponse gardée (un ticket, un paragraphe). */
const MAX_LINE = 600;

export const mistakeKey = (lessonId, exerciseId) => `${lessonId}:${exerciseId}`;

/** Moment d'une erreur, comparable comme un texte (les anciennes n'ont que le jour). */
export const mistakeTime = (mistake) => mistake.at ?? mistake.date ?? '';

/** Réponse de l'élève sous une forme simple à enregistrer : une liste de textes courts. */
export function cleanAnswer(answer) {
  return [answer].flat(Infinity)
    .filter((line) => typeof line === 'string' && line.trim())
    .slice(0, 12)
    .map((line) => line.trim().slice(0, MAX_LINE));
}

/**
 * Note une erreur. Si la question était déjà dans la liste, on met à jour la
 * même ligne (dernière réponse, compteur) : jamais de doublon.
 */
export function addMistake(srs, { lessonId, exerciseId, answer, skipped = false }, now = new Date()) {
  const same = (m) => m.lessonId === lessonId && m.exerciseId === exerciseId;
  const previous = srs.mistakes.find(same);
  const entry = {
    lessonId,
    exerciseId,
    date: localDateKey(now),
    at: now.toISOString(),
    answer: cleanAnswer(answer),
    skipped: Boolean(skipped),
    count: (previous?.count ?? (previous ? 1 : 0)) + 1,
  };
  srs.mistakes = [...srs.mistakes.filter((m) => !same(m)), entry].slice(-MAX_MISTAKES);
}

/**
 * Retire une erreur corrigée. On garde sa clé et la date : sans cela, la
 * synchronisation avec un compte la ferait revenir depuis l'autre copie.
 */
export function removeMistake(srs, lessonId, exerciseId, now = new Date()) {
  srs.mistakes = srs.mistakes.filter((m) => !(m.lessonId === lessonId && m.exerciseId === exerciseId));
  const resolved = { ...srs.resolved, [mistakeKey(lessonId, exerciseId)]: now.toISOString() };
  srs.resolved = trimResolved(resolved);
}

/** Ne garde que les résolutions les plus récentes. */
export function trimResolved(resolved) {
  return Object.fromEntries(Object.entries(resolved).sort(([, a], [, b]) => a.localeCompare(b)).slice(-MAX_RESOLVED));
}

/**
 * Rattrapage : une leçon commencée avec une ancienne version du site peut
 * contenir des réponses fausses qui n'ont pas encore été notées (elles
 * l'étaient seulement après le mini-bilan). On les ajoute une seule fois.
 */
export function recoverSessionMistakes(state) {
  const session = state.progress?.session;
  if (!session?.results || session.phase === 'done') return state;
  const known = new Set(state.srs.mistakes.map((m) => mistakeKey(m.lessonId, m.exerciseId)));
  for (const phase of ['lesson', 'checkpoint']) {
    for (const result of session.results[phase] ?? []) {
      if (result.success || result.noted) continue;
      result.noted = true;
      if (known.has(mistakeKey(session.lessonId, result.id))) continue;
      const when = new Date(session.updatedAt ?? Date.now());
      state.srs.mistakes.push({
        lessonId: session.lessonId,
        exerciseId: result.id,
        date: localDateKey(when),
        at: when.toISOString(),
        skipped: Boolean(result.skipped),
        count: 1,
      });
    }
  }
  return state;
}

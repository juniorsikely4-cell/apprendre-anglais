/**
 * Résumé d'un exercice, pour la liste « Mes erreurs » : la question, la
 * bonne réponse et une explication courte, quel que soit son type.
 *
 * Rien n'est recopié dans la progression : tout vient du contenu actuel de
 * la leçon. Une correction apportée au contenu profite donc aussi aux
 * erreurs déjà notées. Fonction pure (tests/unit/mistakes.test.js).
 */
import { modelAnswer } from '../core/answer-matcher.js';
import { t } from '../i18n/i18n.js';

const instruction = (exercise, key) => exercise.instruction ?? t(`exercise.defaultInstructions.${key}`);
const quoted = (text) => `« ${text} »`;

/** Bonne réponse d'une question de compréhension. */
function questionAnswer(q) {
  if (q.kind === 'short') return modelAnswer(q.answers);
  if (q.kind === 'true_false') return t(q.answer ? 'exercise.comprehension.true' : 'exercise.comprehension.false');
  return q.choices.find((c) => c.correct).text;
}

/** Énoncé d'une question de compréhension. */
export const questionText = (q) => (q.kind === 'true_false' ? q.statement : q.prompt);

/** Remarques attachées aux mauvais choix de l'élève. */
function choiceNotes(choices, answer) {
  return choices.filter((c) => !c.correct && c.feedback && answer.some((line) => line === c.text || line.endsWith(`→ ${c.text}`)))
    .map((c) => `${quoted(c.text)} : ${c.feedback}`);
}

/**
 * @param {object} exercise
 * @param {string[]} [answer] réponse enregistrée de l'élève
 * @returns {{ question: string[], expected: string[], expectedLang: string, explanation: string }}
 *   explanation : texte avec mise en forme légère (voir core/rich-text.js)
 */
export function describeExercise(exercise, answer = []) {
  const given = answer ?? [];
  const notes = [];
  let question;
  let expected;
  let expectedLang = 'en';

  switch (exercise.type) {
    case 'mcq':
      question = [exercise.prompt];
      expected = exercise.choices.filter((c) => c.correct).map((c) => c.text);
      notes.push(...choiceNotes(exercise.choices, given));
      break;
    case 'gap_fill': {
      question = [instruction(exercise, 'gap_fill'), exercise.text.replaceAll('___', '____')];
      let i = 0;
      expected = [exercise.text.replace(/___/g, () => modelAnswer(exercise.gaps[i++].answers))];
      if (exercise.translation) notes.push(t('review.meaning', { text: exercise.translation }));
      break;
    }
    case 'translation':
      question = [instruction(exercise, `translation_${exercise.direction}`), exercise.source];
      expected = [modelAnswer(exercise.answers)];
      expectedLang = exercise.direction === 'fr-en' ? 'en' : 'fr';
      break;
    case 'word_order':
      question = [instruction(exercise, 'word_order'), exercise.translation].filter(Boolean);
      expected = [exercise.words.join(' ')];
      break;
    case 'matching':
      question = [instruction(exercise, `matching_${exercise.mode}`)];
      expected = exercise.pairs.map((p) => `${p.en} = ${exercise.mode === 'image' ? p.image.alt : p.fr}`);
      break;
    case 'dictation':
      question = [instruction(exercise, 'dictation')];
      expected = [exercise.text];
      break;
    case 'pronunciation':
      question = [instruction(exercise, 'pronunciation'), exercise.text];
      expected = [exercise.text];
      notes.push(...(exercise.tips ?? []));
      break;
    case 'shadowing':
      question = [instruction(exercise, 'shadowing')];
      expected = exercise.lines.map((l) => l.en);
      notes.push(...exercise.lines.filter((l) => l.focus && (!given.length || given.includes(l.en))).map((l) => l.focus));
      break;
    case 'roleplay':
      question = [exercise.scenario];
      expected = exercise.steps.filter((s) => s.who === 'user').map((s) => modelAnswer(s.answers));
      break;
    case 'comprehension':
      question = [instruction(exercise, `comprehension_${exercise.mode}`), ...exercise.questions.map(questionText)];
      expected = exercise.questions.map(questionAnswer);
      expectedLang = 'fr';
      for (const q of exercise.questions) {
        if (q.choices) notes.push(...choiceNotes(q.choices, given));
        if (q.justification) notes.push(`${t('exercise.comprehension.justification')} ${quoted(q.justification)}`);
      }
      break;
    case 'writing':
      question = [exercise.situation];
      expected = [exercise.model];
      break;
    default: // flashcards
      question = [instruction(exercise, 'flashcards')];
      expected = [];
  }

  const parts = [...notes, exercise.explanation].filter(Boolean);
  if (!parts.length) parts.push(t(`review.tips.${exercise.type}`));
  return { question, expected, expectedLang, explanation: parts.join('\n\n') };
}

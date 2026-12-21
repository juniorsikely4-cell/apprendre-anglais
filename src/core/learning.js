/**
 * Enregistrement de l'apprentissage : leçons commencées et terminées,
 * cartes de révision, erreurs à retravailler.
 *
 * C'est le seul endroit qui modifie ces parties de la progression : les pages
 * appellent ces fonctions au lieu de modifier le magasin directement.
 */
import { localDateKey } from './dates.js';
import { emit } from './events.js';
import { store } from '../storage/index.js';
import { addLessonCards, reviewCard } from '../srs/leitner.js';
import { addMistake, removeMistake } from './mistakes.js';

/** Note qu'une leçon est commencée (sans effacer un statut « terminée »). */
export function markLessonStarted(lessonId) {
  store.update((s) => {
    const entry = s.progress.lessons[lessonId] ?? { status: 'started', attempts: 0, bestScore: 0, startedAt: new Date().toISOString() };
    entry.attempts = (entry.attempts ?? 0) + 1;
    s.progress.lessons[lessonId] = entry;
    s.progress.lastLessonId = lessonId;
  });
}

/**
 * Enregistre le résultat d'une leçon.
 * @param {object} lesson     la leçon complète
 * @param {object} result
 * @param {number} result.score           score global en %
 * @param {number} result.checkpointScore score du bilan en %
 * @param {boolean} result.passed         bilan réussi ?
 * Les exercices ratés sont déjà dans « Mes erreurs » : ils y entrent dès la
 * validation de la réponse (voir recordAnswer dans lesson-session.js).
 * @returns {{ firstCompletion: boolean }}
 */
export function recordLessonResult(lesson, { score, checkpointScore, passed }, sessionSummary = null) {
  const today = localDateKey();
  let firstCompletion = false;
  store.update((s) => {
    const entry = s.progress.lessons[lesson.id] ?? { status: 'started', attempts: 1, bestScore: 0 };
    entry.bestScore = Math.max(entry.bestScore ?? 0, score);
    entry.lastScore = score;
    entry.checkpointScore = checkpointScore;
    if (passed && entry.status !== 'completed') {
      firstCompletion = true;
      entry.status = 'completed';
      entry.completedAt = new Date().toISOString();
      // Le vocabulaire de la leçon entre dans les flashcards de révision.
      s.srs.cards = addLessonCards(s.srs.cards, lesson, today);
      // Une séance plus ancienne de cette leçon, mise de côté, n'a plus d'intérêt.
      if (s.progress.parked) delete s.progress.parked[lesson.id];
    }
    s.progress.lessons[lesson.id] = entry;
    // Séance terminée, dans la MÊME écriture que le résultat : une
    // actualisation ne peut pas enregistrer la leçon deux fois.
    if (sessionSummary && s.progress.session?.lessonId === lesson.id) {
      s.progress.session.phase = 'done';
      s.progress.session.summary = sessionSummary;
    }
  });
  if (firstCompletion) emit('lesson:completed', { lessonId: lesson.id, module: lesson.module, score });
  emit('lesson:finished', { lessonId: lesson.id, score, passed });
  return { firstCompletion };
}

/** Note une erreur faite hors d'une séance de leçon (révision, activité). */
export function recordMistake(lessonId, exerciseId, { answer, skipped } = {}) {
  store.update((s) => { addMistake(s.srs, { lessonId, exerciseId, answer, skipped }); });
}

/** Oublie des erreurs dont la question n'existe plus dans le contenu. */
export function forgetMistakes(list) {
  const gone = new Set(list);
  store.update((s) => {
    s.srs.mistakes = s.srs.mistakes.filter((m) => ![...gone].some((g) => g.lessonId === m.lessonId && g.exerciseId === m.exerciseId));
  });
}

/** Une erreur retravaillée avec succès quitte la liste. */
export function resolveMistake(lessonId, exerciseId) {
  store.update((s) => { removeMistake(s.srs, lessonId, exerciseId); });
  emit('mistake:resolved', { lessonId, exerciseId });
}

/** Enregistre la révision d'une flashcard. */
export function recordCardReview(key, known) {
  store.update((s) => {
    const card = s.srs.cards[key];
    if (card) s.srs.cards[key] = reviewCard(card, known, localDateKey());
  });
  emit('card:reviewed', { key, known });
}

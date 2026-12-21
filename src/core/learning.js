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

/** Nombre maximal d'erreurs gardées (les plus anciennes sont oubliées). */
const MAX_MISTAKES = 100;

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
 * @param {string[]} result.failedIds     exercices ratés au premier passage
 * @returns {{ firstCompletion: boolean }}
 */
export function recordLessonResult(lesson, { score, checkpointScore, passed, failedIds }, sessionSummary = null) {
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
    }
    s.progress.lessons[lesson.id] = entry;
    // Exercices ratés : ajoutés à « Mes erreurs » (sans doublon).
    const existing = new Set(s.srs.mistakes.map((m) => `${m.lessonId}:${m.exerciseId}`));
    for (const exerciseId of failedIds) {
      if (!existing.has(`${lesson.id}:${exerciseId}`)) s.srs.mistakes.push({ lessonId: lesson.id, exerciseId, date: today });
    }
    s.srs.mistakes = s.srs.mistakes.slice(-MAX_MISTAKES);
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

/** Une erreur retravaillée avec succès quitte la liste. */
export function resolveMistake(lessonId, exerciseId) {
  store.update((s) => {
    s.srs.mistakes = s.srs.mistakes.filter((m) => !(m.lessonId === lessonId && m.exerciseId === exerciseId));
  });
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

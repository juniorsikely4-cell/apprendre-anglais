/**
 * Prochaine action d'apprentissage, partagée par l'accueil et le tableau de bord.
 *
 * Ordre de priorité :
 *   1. une séance réellement commencée (au moins une réponse) → la reprendre
 *      au bon exercice ;
 *   2. un mini-bilan raté → le retenter ;
 *   3. une leçon ouverte, sans aucune réponse → la commencer ;
 *   4. la dernière leçon est terminée → la leçon suivante disponible ;
 *   5. aucun historique → la première leçon (selon le test de niveau, s'il a
 *      été passé).
 * Fonctions pures (on leur donne l'état et le contenu) : faciles à tester.
 */
import { isPlacementConfirmed, recommendedLesson } from './placement.js';
import { lessonStatus, suggestedLesson, totalCompleted } from './progress.js';

/** Leçon suivante non terminée du même module, sinon la prochaine leçon conseillée ailleurs. */
export function nextLessonAfter(state, lessonId, { modules, lessonsOfModule, lessonSummary }) {
  const lesson = lessonSummary(lessonId);
  if (lesson) {
    const lessons = lessonsOfModule(lesson.module);
    const index = lessons.findIndex((l) => l.id === lesson.id);
    const sameModule = lessons.slice(index + 1).find((l) => lessonStatus(state, l.id) !== 'completed');
    if (sameModule) return sameModule;
  }
  return suggestedLesson(state, modules, lessonsOfModule);
}

/** true si l'élève a déjà répondu à quelque chose dans cette séance. */
export function isSessionStarted(session) {
  return Boolean(session) && session.phase !== 'done' && (session.phase !== 'lesson' || session.results.lesson.length > 0);
}

/**
 * @param {object} state progression
 * @param {object} content { modules, lessonsOfModule(id), lessonSummary(id) }
 * @returns {{ kind: 'resume'|'retry'|'next'|'start'|'done', lesson: object|null, path: string,
 *   session: object|null, score?: number, justCompleted?: boolean, level?: string }}
 */
export function nextAction(state, content) {
  // Rien en cours ? On propose la dernière leçon entamée, mise de côté.
  const active = state.progress.session;
  const parked = Object.values(state.progress.parked ?? {}).filter((s) => isSessionStarted(s) && content.lessonSummary(s.lessonId))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const session = isSessionStarted(active) ? active : parked[0];
  if (session) {
    const lesson = content.lessonSummary(session.lessonId);
    if (lesson) {
      const path = session.mode === 'checkpoint' ? `/lecon/${lesson.id}/bilan` : `/lecon/${lesson.id}/exercices`;
      return { kind: 'resume', lesson, path, session };
    }
  }
  const beginner = totalCompleted(state) === 0;
  const last = state.progress.lastLessonId ? content.lessonSummary(state.progress.lastLessonId) : null;
  if (last && lessonStatus(state, last.id) !== 'completed') {
    const { checkpointScore } = state.progress.lessons[last.id] ?? {};
    if (checkpointScore !== undefined) {
      return { kind: 'retry', lesson: last, path: `/lecon/${last.id}/bilan`, session: null, score: checkpointScore };
    }
    return { kind: beginner ? 'start' : 'next', lesson: last, path: `/lecon/${last.id}`, session: null };
  }
  if (last) {
    const next = nextLessonAfter(state, last.id, content);
    if (next) return { kind: 'next', lesson: next, path: `/lecon/${next.id}`, session: null, justCompleted: true };
  } else {
    const { placement } = state.progress;
    const level = isPlacementConfirmed(placement) ? placement.level : undefined;
    const first = level ? recommendedLesson(state, level, content) : suggestedLesson(state, content.modules, content.lessonsOfModule);
    if (first) return { kind: beginner ? 'start' : 'next', lesson: first, path: `/lecon/${first.id}`, session: null, level };
  }
  return { kind: 'done', lesson: null, path: '/parcours', session: null };
}

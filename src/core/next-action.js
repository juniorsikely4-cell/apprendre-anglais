/**
 * Prochaine action d'apprentissage, partagée par l'accueil et le tableau de bord.
 *
 * Ordre de priorité :
 *   1. une séance d'exercices interrompue → la reprendre au bon exercice ;
 *   2. la dernière leçon ouverte, pas encore terminée → la reprendre ;
 *   3. la dernière leçon est terminée → la leçon suivante disponible ;
 *   4. aucun historique → la première leçon conseillée.
 * Fonctions pures (on leur donne l'état et le contenu) : faciles à tester.
 */
import { lessonStatus, suggestedLesson } from './progress.js';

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

/**
 * @param {object} state progression
 * @param {object} content { modules, lessonsOfModule(id), lessonSummary(id) }
 * @returns {{ kind: 'resume'|'next'|'start'|'done', lesson: object|null, path: string, session: object|null }}
 */
export function nextAction(state, content) {
  const session = state.progress.session;
  if (session && session.phase !== 'done') {
    const lesson = content.lessonSummary(session.lessonId);
    if (lesson) {
      const path = session.mode === 'checkpoint' ? `/lecon/${lesson.id}/bilan` : `/lecon/${lesson.id}/exercices`;
      return { kind: 'resume', lesson, path, session };
    }
  }
  const last = state.progress.lastLessonId ? content.lessonSummary(state.progress.lastLessonId) : null;
  if (last && lessonStatus(state, last.id) !== 'completed') {
    return { kind: 'resume', lesson: last, path: `/lecon/${last.id}`, session: null };
  }
  const next = last
    ? nextLessonAfter(state, last.id, content)
    : suggestedLesson(state, content.modules, content.lessonsOfModule);
  if (next) return { kind: last ? 'next' : 'start', lesson: next, path: `/lecon/${next.id}`, session: null };
  return { kind: 'done', lesson: null, path: '/parcours', session: null };
}

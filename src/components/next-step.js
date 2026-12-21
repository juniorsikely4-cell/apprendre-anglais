/**
 * Textes de la prochaine action (accueil et tableau de bord) : où l'élève
 * s'est arrêté, dit de la même façon partout.
 */
import { t } from '../i18n/i18n.js';
import { store } from '../storage/index.js';

/** « exercice 3 sur 11 », « mini-bilan, question 2 sur 3 »… ou null. */
export function sessionPosition({ session, lesson }) {
  if (!session) return null;
  if (session.phase === 'checkpoint') {
    return t('home.whereCheckpoint', { current: Math.min(session.results.checkpoint.length + 1, lesson.checkpointCount), total: lesson.checkpointCount });
  }
  if (session.phase === 'retry') return t('home.whereRetry');
  return t('home.whereMain', { current: Math.min(session.results.lesson.length + 1, lesson.mainCount), total: lesson.mainCount });
}

/** À appeler quand on retente un mini-bilan raté : l'ancienne séance, finie, est oubliée. */
export function forgetFinishedSession(lessonId) {
  store.update((s) => {
    const { session } = s.progress;
    if (session?.lessonId === lessonId && session.phase === 'done') s.progress.session = null;
  });
}

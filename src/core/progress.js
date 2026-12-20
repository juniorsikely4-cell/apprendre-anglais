/**
 * Lecture de la progression : statut d'une leçon, avancement d'un module…
 * Fonctions « pures » (elles ne modifient rien), faciles à tester.
 */
import { localDateKey } from './dates.js';

/** 'new' | 'started' | 'completed' */
export function lessonStatus(state, lessonId) {
  return state.progress.lessons[lessonId]?.status ?? 'new';
}

/** Nombre de leçons terminées parmi une liste de résumés de leçons. */
export function countCompleted(state, lessons) {
  return lessons.filter((l) => lessonStatus(state, l.id) === 'completed').length;
}

/** Nombre total de leçons terminées. */
export function totalCompleted(state) {
  return Object.values(state.progress.lessons).filter((l) => l.status === 'completed').length;
}

/** XP gagnés aujourd'hui. */
export function xpToday(state, now = new Date()) {
  return state.stats.dailyXp[localDateKey(now)] ?? 0;
}

/** true si l'utilisateur a déjà fait quelque chose qui mérite d'être sauvegardé. */
export function hasProgress(state) {
  return state.stats.xp > 0 || Object.keys(state.progress.lessons).length > 0;
}

/**
 * Leçon conseillée pour continuer : la première leçon non terminée, dans
 * l'ordre des modules (hors modules transversaux).
 */
export function suggestedLesson(state, modules, lessonsOfModule) {
  for (const module of modules) {
    if (module.transversal) continue;
    const next = lessonsOfModule(module.id).find((l) => lessonStatus(state, l.id) !== 'completed');
    if (next) return next;
  }
  return null;
}

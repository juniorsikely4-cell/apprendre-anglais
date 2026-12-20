/**
 * Badges : récompenses symboliques définies dans content/gamification/badges.json.
 *
 * Chaque badge a une condition { type, value } : par exemple
 * { "type": "lessonsCompleted", "value": 5 } = « terminer 5 leçons ».
 * badgeStats() calcule tous les compteurs utiles à partir de la progression.
 * Fonctions pures, testées dans tests/unit/gamification.test.js.
 */
import { levelInfo } from './levels.js';

/** Types de conditions reconnus (vérifiés aussi par check-content). */
export const BADGE_CONDITION_TYPES = [
  'lessonsCompleted', 'perfectLessons', 'bestStreak', 'xp', 'level', 'cardsReviewed',
  'mistakesResolved', 'pronunciationsPassed', 'puzzlesCompleted', 'dailyGoals', 'chestsOpened',
];

/** Compteurs utilisés par les conditions des badges. */
export function badgeStats(state, rules) {
  const counters = state.stats.counters ?? {};
  return {
    lessonsCompleted: Object.values(state.progress.lessons).filter((l) => l.status === 'completed').length,
    perfectLessons: counters.perfectLessons ?? 0,
    bestStreak: state.streak.best ?? 0,
    xp: state.stats.xp,
    level: levelInfo(state.stats.xp, rules.levels).level,
    cardsReviewed: counters.cardsReviewed ?? 0,
    mistakesResolved: counters.mistakesResolved ?? 0,
    pronunciationsPassed: counters.pronunciationsPassed ?? 0,
    puzzlesCompleted: (state.inventory.completedPuzzles ?? []).length,
    dailyGoals: counters.dailyGoals ?? 0,
    chestsOpened: counters.chestsOpened ?? 0,
  };
}

/** Avancement vers un badge : { value, target, earned }. */
export function badgeProgress(badge, stats) {
  const value = stats[badge.condition.type] ?? 0;
  return { value: Math.min(value, badge.condition.value), target: badge.condition.value, earned: value >= badge.condition.value };
}

/** Badges dont la condition est remplie mais qui ne sont pas encore obtenus. */
export function newlyEarnedBadges(badges, stats, ownedIds) {
  const owned = new Set(ownedIds);
  return badges.filter((badge) => !owned.has(badge.id) && badgeProgress(badge, stats).earned);
}

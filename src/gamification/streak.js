/**
 * Série quotidienne (« streak ») : nombre de jours d'affilée où l'apprenant
 * a gagné au moins minXpPerDay XP.
 *
 * Jokers : chaque semaine (du lundi au dimanche), un joker GRATUIT protège la
 * série si on manque un jour. Des jokers supplémentaires s'achètent avec des
 * jetons dans la boutique. Les jokers sont utilisés automatiquement : il n'y
 * a rien à faire, et un jour manqué ne fait plus perdre des semaines d'efforts.
 *
 * Fonctions pures, testées dans tests/unit/gamification.test.js.
 */
import { addDays, daysBetween } from '../core/dates.js';

/**
 * Semaine ISO d'une date (« 2026-W52 »). Les semaines commencent le lundi.
 * Sert à savoir si le joker gratuit de la semaine a déjà servi.
 */
export function weekKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = date.getUTCDay() || 7; // lundi = 1 … dimanche = 7
  date.setUTCDate(date.getUTCDate() + 4 - day); // jeudi de la même semaine
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date - yearStart) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Le joker gratuit de la semaine de `dateKey` est-il encore disponible ? */
export function freeJokerAvailable(streak, dateKey) {
  return streak.jokerWeek !== weekKey(dateKey);
}

/**
 * Peut-on couvrir les jours manqués avec des jokers ?
 * Chaque jour manqué utilise un joker : d'abord le joker gratuit de la
 * semaine de ce jour, sinon un joker acheté.
 * @returns {{ ok: boolean, freeWeeks: string[], bought: number }} jokers à consommer
 */
export function planJokers(streak, missedDays) {
  const freeWeeks = [];
  let bought = 0;
  for (const day of missedDays) {
    const week = weekKey(day);
    if (week !== streak.jokerWeek && !freeWeeks.includes(week)) freeWeeks.push(week);
    else bought += 1;
  }
  return { ok: bought <= (streak.extraJokers ?? 0), freeWeeks, bought };
}

/** Jours manqués entre la dernière activité et aujourd'hui (exclus). */
function missedDaysBetween(lastKey, todayKey) {
  const gap = daysBetween(lastKey, todayKey);
  return Array.from({ length: Math.max(0, gap - 1) }, (_, i) => addDays(lastKey, i + 1));
}

/**
 * Enregistre une journée active (objectif minimal atteint aujourd'hui).
 * @returns {{ streak: object, jokersUsed: number, continued: boolean }}
 *   streak : nouvelle série (l'originale n'est pas modifiée).
 */
export function registerActiveDay(streak, todayKey) {
  const next = { ...streak };
  let jokersUsed = 0;
  let continued = false;
  if (streak.lastActiveDate === todayKey) return { streak: next, jokersUsed, continued: true };

  if (!streak.lastActiveDate || daysBetween(streak.lastActiveDate, todayKey) < 0) {
    next.current = 1;
  } else {
    const missed = missedDaysBetween(streak.lastActiveDate, todayKey);
    const plan = planJokers(streak, missed);
    if (missed.length === 0 || plan.ok) {
      next.current = (streak.current ?? 0) + 1;
      continued = true;
      if (missed.length) {
        // On garde la semaine la plus récente où le joker gratuit a servi.
        if (plan.freeWeeks.length) next.jokerWeek = plan.freeWeeks[plan.freeWeeks.length - 1];
        next.extraJokers = (streak.extraJokers ?? 0) - plan.bought;
        jokersUsed = plan.freeWeeks.length + plan.bought;
      }
    } else {
      next.current = 1; // série perdue : on recommence (les jokers sont gardés)
    }
  }
  next.lastActiveDate = todayKey;
  next.best = Math.max(streak.best ?? 0, next.current);
  return { streak: next, jokersUsed, continued };
}

/**
 * Série à afficher aujourd'hui (sans rien modifier) :
 *   - active aujourd'hui ou hier : la série continue ;
 *   - jours manqués couverts par les jokers : la série tient encore ;
 *   - sinon : 0 (elle repartira à 1 à la prochaine journée active).
 * @returns {{ current: number, activeToday: boolean, protectedByJoker: boolean }}
 */
export function streakStatus(streak, todayKey) {
  if (!streak.lastActiveDate) return { current: 0, activeToday: false, protectedByJoker: false };
  const gap = daysBetween(streak.lastActiveDate, todayKey);
  if (gap <= 0) return { current: streak.current, activeToday: true, protectedByJoker: false };
  if (gap === 1) return { current: streak.current, activeToday: false, protectedByJoker: false };
  // Les jours manqués s'arrêtent à hier : aujourd'hui, on peut encore jouer.
  const missed = missedDaysBetween(streak.lastActiveDate, todayKey);
  const plan = planJokers(streak, missed);
  return plan.ok
    ? { current: streak.current, activeToday: false, protectedByJoker: true }
    : { current: 0, activeToday: false, protectedByJoker: false };
}

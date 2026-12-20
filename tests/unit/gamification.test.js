/**
 * Tests de la gamification : niveaux, série avec jokers, badges, puzzle, thèmes.
 */
import { describe, expect, it } from 'vitest';
import { levelInfo, xpToNextLevel } from '../../src/gamification/levels.js';
import { freeJokerAvailable, registerActiveDay, streakStatus, weekKey } from '../../src/gamification/streak.js';
import { badgeProgress, badgeStats, newlyEarnedBadges } from '../../src/gamification/badges.js';
import { puzzleGrid, puzzleProgress } from '../../src/gamification/puzzle.js';
import { themeCss } from '../../src/gamification/theme.js';
import { BADGES, RULES, SHOP_ITEMS } from '../../src/gamification/rules.js';
import { createDefaultState } from '../../src/storage/defaults.js';

const LEVELS = { firstLevelXp: 100, growth: 1.15 };

describe('niveaux', () => {
  it('100 XP pour le niveau 2, puis 15 % de plus à chaque niveau', () => {
    expect(xpToNextLevel(1, LEVELS)).toBe(100);
    expect(xpToNextLevel(2, LEVELS)).toBe(115);
    expect(levelInfo(0, LEVELS)).toEqual({ level: 1, into: 0, needed: 100 });
    expect(levelInfo(99, LEVELS).level).toBe(1);
    expect(levelInfo(100, LEVELS)).toEqual({ level: 2, into: 0, needed: 115 });
    expect(levelInfo(250, LEVELS)).toEqual({ level: 3, into: 35, needed: 132 });
  });
});

describe('série quotidienne', () => {
  const empty = { current: 0, best: 0, lastActiveDate: null, jokerWeek: null, extraJokers: 0 };

  it('calcule la semaine ISO (lundi → dimanche)', () => {
    expect(weekKey('2026-12-21')).toBe('2026-W52'); // lundi
    expect(weekKey('2026-12-27')).toBe('2026-W52'); // dimanche
    expect(weekKey('2026-12-28')).toBe('2026-W53');
    expect(weekKey('2027-01-04')).toBe('2027-W01');
  });

  it('commence à 1, puis augmente les jours consécutifs', () => {
    let { streak } = registerActiveDay(empty, '2026-12-21');
    expect(streak.current).toBe(1);
    ({ streak } = registerActiveDay(streak, '2026-12-22'));
    expect(streak).toMatchObject({ current: 2, best: 2, lastActiveDate: '2026-12-22' });
    // Le même jour ne compte qu'une fois.
    expect(registerActiveDay(streak, '2026-12-22').streak.current).toBe(2);
  });

  it('un jour manqué est couvert par le joker gratuit de la semaine', () => {
    const start = { ...empty, current: 5, best: 5, lastActiveDate: '2026-12-21' };
    const result = registerActiveDay(start, '2026-12-23'); // le 22 est manqué
    expect(result.streak.current).toBe(6);
    expect(result.jokersUsed).toBe(1);
    expect(result.streak.jokerWeek).toBe('2026-W52');
    expect(freeJokerAvailable(result.streak, '2026-12-24')).toBe(false);
    expect(freeJokerAvailable(result.streak, '2026-12-28')).toBe(true); // nouvelle semaine
  });

  it('un deuxième jour manqué la même semaine utilise un joker acheté, sinon la série repart à 1', () => {
    const used = { ...empty, current: 6, best: 6, lastActiveDate: '2026-12-23', jokerWeek: '2026-W52' };
    expect(registerActiveDay(used, '2026-12-25').streak.current).toBe(1);
    const withBought = registerActiveDay({ ...used, extraJokers: 1 }, '2026-12-25');
    expect(withBought.streak).toMatchObject({ current: 7, extraJokers: 0 });
    expect(withBought.jokersUsed).toBe(1);
  });

  it('deux jours manqués demandent deux jokers', () => {
    const start = { ...empty, current: 3, best: 3, lastActiveDate: '2026-12-21', extraJokers: 1 };
    const result = registerActiveDay(start, '2026-12-24'); // 22 et 23 manqués
    expect(result.streak).toMatchObject({ current: 4, extraJokers: 0, jokerWeek: '2026-W52' });
    expect(result.jokersUsed).toBe(2);
  });

  it('affiche la série effective sans rien modifier', () => {
    const streak = { ...empty, current: 4, best: 9, lastActiveDate: '2026-12-21', jokerWeek: '2026-W52' };
    expect(streakStatus(streak, '2026-12-21')).toEqual({ current: 4, activeToday: true, protectedByJoker: false });
    expect(streakStatus(streak, '2026-12-22')).toEqual({ current: 4, activeToday: false, protectedByJoker: false });
    expect(streakStatus(streak, '2026-12-23').current).toBe(0); // joker de la semaine déjà utilisé
    expect(streakStatus({ ...streak, jokerWeek: null }, '2026-12-23').protectedByJoker).toBe(true);
    expect(streakStatus(empty, '2026-12-23').current).toBe(0);
  });
});

describe('badges', () => {
  it('calcule l\'avancement et détecte les nouveaux badges', () => {
    const state = createDefaultState();
    state.progress.lessons.a = { status: 'completed' };
    state.stats.counters.cardsReviewed = 60;
    const stats = badgeStats(state, RULES);
    expect(stats.lessonsCompleted).toBe(1);
    const earned = newlyEarnedBadges(BADGES, stats, []).map((b) => b.id);
    expect(earned).toContain('premier-pas');
    expect(earned).toContain('memoire');
    expect(newlyEarnedBadges(BADGES, stats, ['premier-pas']).map((b) => b.id)).not.toContain('premier-pas');
    const five = BADGES.find((b) => b.id === 'lancee');
    expect(badgeProgress(five, stats)).toEqual({ value: 1, target: 5, earned: false });
  });
});

describe('puzzle', () => {
  it('compte les pièces par leçon terminée', () => {
    const state = createDefaultState();
    state.inventory.puzzlePieces.voyage = ['v1', 'v3', 'ancienne-lecon'];
    const progress = puzzleProgress(state, 'voyage', ['v1', 'v2', 'v3']);
    expect(progress).toMatchObject({ owned: 2, total: 3, complete: false });
    expect(progress.pieces.map((p) => p.owned)).toEqual([true, false, true]);
    expect(puzzleProgress(state, 'voyage', ['v1', 'v3']).complete).toBe(true);
    expect(puzzleProgress(state, 'bases', []).complete).toBe(false);
  });

  it('choisit une grille presque carrée', () => {
    expect(puzzleGrid(1)).toEqual({ columns: 1, rows: 1 });
    expect(puzzleGrid(6)).toEqual({ columns: 3, rows: 2 });
    expect(puzzleGrid(10)).toEqual({ columns: 4, rows: 3 });
  });
});

describe('thèmes de la boutique', () => {
  it('produit des règles CSS pour le mode clair et le mode sombre', () => {
    const theme = SHOP_ITEMS.find((i) => i.type === 'theme');
    const css = themeCss(theme);
    expect(css).toContain(`:root[data-shop-theme='${theme.id}'] {`);
    expect(css).toContain(`[data-theme='dark'] {`);
    expect(css).toContain(theme.colors.light.primary);
    expect(css).toContain(theme.colors.dark.primary);
  });
});

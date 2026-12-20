/**
 * Niveaux du joueur, calculés à partir des XP.
 *
 * Il faut firstLevelXp XP (100) pour passer du niveau 1 au niveau 2, puis
 * chaque niveau demande un peu plus que le précédent (× growth, soit +15 %).
 * Les premiers niveaux arrivent vite (motivation), les suivants demandent de
 * la régularité. Fonctions pures, testées dans tests/unit/gamification.test.js.
 */

/** XP nécessaires pour passer du niveau `level` au niveau suivant. */
export function xpToNextLevel(level, { firstLevelXp, growth }) {
  return Math.round(firstLevelXp * growth ** (level - 1));
}

/**
 * Niveau correspondant à un total d'XP.
 * @returns {{ level: number, into: number, needed: number }}
 *   into = XP déjà gagnés dans le niveau ; needed = XP du niveau entier.
 */
export function levelInfo(xp, levelRules) {
  let level = 1;
  let remaining = Math.max(0, Math.floor(xp));
  let needed = xpToNextLevel(level, levelRules);
  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = xpToNextLevel(level, levelRules);
  }
  return { level, into: remaining, needed };
}

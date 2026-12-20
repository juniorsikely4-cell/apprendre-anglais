/**
 * Puzzle de module : chaque leçon terminée (mini-bilan réussi) donne une
 * pièce du puzzle de son module. Quand toutes les pièces sont là, l'image
 * est complète.
 *
 * Les pièces sont enregistrées par identifiant de leçon : si une leçon est
 * ajoutée au module plus tard, le puzzle gagne simplement une pièce
 * manquante, sans rien perdre.
 */

/**
 * État du puzzle d'un module.
 * @param {object} state progression
 * @param {string} moduleId
 * @param {string[]} lessonIds leçons du module, dans l'ordre
 * @returns {{ pieces: {lessonId: string, owned: boolean}[], owned: number, total: number, complete: boolean }}
 */
export function puzzleProgress(state, moduleId, lessonIds) {
  const ownedIds = new Set(state.inventory.puzzlePieces[moduleId] ?? []);
  const pieces = lessonIds.map((lessonId) => ({ lessonId, owned: ownedIds.has(lessonId) }));
  const owned = pieces.filter((p) => p.owned).length;
  return { pieces, owned, total: pieces.length, complete: pieces.length > 0 && owned === pieces.length };
}

/** Disposition en grille : autant de colonnes que de lignes, à peu près. */
export function puzzleGrid(total) {
  const columns = Math.max(1, Math.ceil(Math.sqrt(total)));
  return { columns, rows: Math.max(1, Math.ceil(total / columns)) };
}

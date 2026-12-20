/**
 * Éléments visuels de la gamification : puzzle, badge, avatar, résumé des
 * récompenses. Utilisés par le coffre, la boutique, le tableau de bord et
 * l'écran de résultats.
 */
import { h, icon } from '../core/dom.js';
import { assetUrl, getLessonSummary, getLessonsOfModule, getModule } from '../core/content.js';
import { formatDate, formatNumber, t } from '../i18n/i18n.js';
import { avatarImage } from '../gamification/rules.js';
import { badgeProgress } from '../gamification/badges.js';
import { puzzleGrid, puzzleProgress } from '../gamification/puzzle.js';
import { noteMessage } from '../gamification/notify.js';

/**
 * Puzzle d'un module : l'image, recouverte des pièces encore manquantes.
 * Les caches sont décoratifs (aria-hidden) ; le texte « 3 pièces sur 8 » et
 * la description de l'image donnent la même information aux lecteurs d'écran.
 * @param {object} state progression
 * @param {object} module module (avec puzzle.image et puzzle.alt)
 * @param {object} [options]
 * @param {string} [options.highlight] leçon dont la pièce vient d'être gagnée
 */
export function puzzleView(state, module, { highlight } = {}) {
  const lessonIds = getLessonsOfModule(module.id).map((l) => l.id);
  const progress = puzzleProgress(state, module.id, lessonIds);
  const { columns, rows } = puzzleGrid(progress.total);
  // Les cases en trop (grille plus grande que le nombre de pièces) se
  // découvrent avec le puzzle complet.
  const cells = Array.from({ length: columns * rows }, (_, i) => progress.pieces[i] ?? null);

  return h('figure', { class: ['puzzle', progress.complete ? 'puzzle--complete' : null] },
    h('div', { class: 'puzzle__board', style: { '--columns': columns, '--rows': rows } },
      h('img', {
        class: 'puzzle__image', src: assetUrl(module.puzzle.image), loading: 'lazy',
        // Tant que le puzzle n'est pas fini, l'image n'est pas décrite en détail.
        alt: progress.complete ? module.puzzle.alt : t('chest.puzzleHiddenAlt', { title: module.title }),
      }),
      h('div', { class: 'puzzle__covers', 'aria-hidden': 'true' },
        cells.map((piece, i) => {
          const visible = piece ? piece.owned : progress.complete;
          return h('span', {
            class: ['puzzle__cell', visible ? 'is-revealed' : null, piece && piece.lessonId === highlight ? 'is-new' : null],
            title: piece && !piece.owned ? getLessonSummary(piece.lessonId)?.title : null,
          }, visible || !piece ? '' : String(i + 1));
        }),
      ),
    ),
    h('figcaption', { class: 'puzzle__caption' },
      h('strong', {}, module.title), ' · ',
      progress.total
        ? (progress.complete ? t('chest.puzzleComplete') : t('chest.puzzlePieces', { owned: progress.owned, total: progress.total }))
        : t('map.noLessons'),
    ),
  );
}

/** Carte d'un badge, obtenu ou non (avec l'avancement). */
export function badgeView(badge, stats, owned) {
  const progress = badgeProgress(badge, stats);
  const earned = Boolean(owned);
  return h('li', { class: ['badge-card', earned ? 'badge-card--earned' : 'badge-card--locked'] },
    h('span', { class: 'badge-card__icon' }, icon(`icons/ui/${badge.icon}.svg`, 'icon--large')),
    h('span', { class: 'badge-card__body' },
      h('span', { class: 'badge-card__name' }, badge.name),
      h('span', { class: 'badge-card__description' }, badge.description),
      h('span', { class: 'badge-card__status' }, earned
        ? t('chest.badgeEarned', { date: formatDate(owned.date) })
        : t('chest.badgeProgress', { value: formatNumber(progress.value), target: formatNumber(progress.target) })),
    ),
  );
}

/** Image d'avatar. alt vide si elle est décorative (le pseudo est écrit à côté). */
export function avatarView(avatarId, { size = 48, alt = '' } = {}) {
  return h('img', { class: 'avatar', src: assetUrl(avatarImage(avatarId)), alt, width: size, height: size });
}

/**
 * Résumé des récompenses d'une leçon ou d'une séance de révision.
 * @param {{xp: number, tokens: number, notes: object[]}} total
 */
export function rewardsSummary(total) {
  if (!total.xp && !total.tokens && !total.notes.length) return null;
  const lines = [];
  for (const note of total.notes) {
    if (note.kind === 'piece') {
      const module = getModule(note.moduleId);
      lines.push(t('rewards.piece', { module: module?.title ?? note.moduleId }));
    } else if (note.kind === 'perfect') {
      lines.push(t('rewards.perfect'));
    } else if (note.kind === 'streak') {
      lines.push(t('rewards.streak', { count: note.current }));
    } else {
      const message = noteMessage(note);
      if (message) lines.push(message);
    }
  }
  return h('section', { class: 'card rewards-summary', 'aria-labelledby': 'rewards-title' },
    h('h3', { id: 'rewards-title' }, t('rewards.title')),
    h('ul', { class: 'rewards-summary__totals' },
      h('li', {}, icon('icons/ui/star.svg'), h('strong', {}, `+${formatNumber(total.xp)}`), ` ${t('dashboard.xp')}`),
      h('li', {}, icon('icons/ui/coin.svg'), h('strong', {}, `+${formatNumber(total.tokens)}`), ` ${t('dashboard.tokens').toLowerCase()}`),
    ),
    lines.length ? h('ul', { class: 'rewards-summary__notes' }, lines.map((line) => h('li', {}, line))) : null,
  );
}

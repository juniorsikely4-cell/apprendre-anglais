/**
 * Coffre : coffre du jour, jokers de série, puzzles des modules et badges.
 */
import { localDateKey } from '../core/dates.js';
import { h, icon } from '../core/dom.js';
import { getModules } from '../core/content.js';
import { xpToday } from '../core/progress.js';
import { badgeView, puzzleView } from '../components/rewards-ui.js';
import { progressBar } from '../components/progress-bar.js';
import { formatNumber, t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';
import { BADGES, RULES } from '../gamification/rules.js';
import { badgeStats } from '../gamification/badges.js';
import { dailyChestStatus, openDailyChest } from '../gamification/rewards.js';
import { freeJokerAvailable } from '../gamification/streak.js';

/** Coffre du jour : s'ouvre quand l'objectif quotidien est atteint. */
function dailyChestSection() {
  const section = h('section', { class: 'card daily-chest', 'aria-labelledby': 'daily-chest-title' });
  const message = h('div', { class: 'daily-chest__result', role: 'status' });

  const render = () => {
    const state = store.get();
    const status = dailyChestStatus(state);
    const goal = state.settings.dailyGoal;
    const done = xpToday(state);
    let content;
    if (status === 'ready') {
      const button = h('button', {
        class: 'btn btn--primary btn--large', type: 'button',
        onclick: () => {
          const result = openDailyChest();
          section.classList.add('is-opening');
          render();
          message.replaceChildren(h('p', { class: 'daily-chest__gain' }, icon('icons/ui/coin.svg', 'icon--large'),
            t('chest.dailyGain', { tokens: result?.tokens ?? 0 })));
          section.querySelector('h2').focus();
        },
      }, icon('icons/ui/chest.svg'), t('chest.dailyOpen'));
      content = [h('p', {}, t('chest.dailyReady')), button];
    } else if (status === 'opened') {
      content = [h('p', {}, t('chest.dailyOpened'))];
    } else {
      content = [
        h('p', {}, t('chest.dailyLocked', { goal })),
        progressBar({ value: done, max: goal, label: t('dashboard.dailyGoal') }),
        h('p', {}, h('a', { href: href('/tableau-de-bord') }, t('chest.keepLearning'))),
      ];
    }
    section.replaceChildren(
      h('div', { class: 'daily-chest__visual', 'aria-hidden': 'true' }, icon('icons/ui/chest.svg', 'icon--huge')),
      h('div', {},
        h('h2', { id: 'daily-chest-title', tabindex: '-1' }, t('chest.dailyTitle')),
        content,
        message,
      ),
    );
  };
  render();
  return section;
}

function jokersSection(state) {
  const free = freeJokerAvailable(state.streak, localDateKey());
  return h('section', { class: 'card', 'aria-labelledby': 'jokers-title' },
    h('h2', { id: 'jokers-title' }, icon('icons/ui/flame.svg'), t('chest.jokersTitle')),
    h('p', {}, t('chest.jokersText', { min: RULES.streak.minXpPerDay })),
    h('ul', {},
      h('li', {}, free ? t('chest.freeJokerAvailable') : t('chest.freeJokerUsed')),
      h('li', {}, t('chest.boughtJokers', { count: state.streak.extraJokers ?? 0 })),
    ),
    h('p', {}, h('a', { href: href('/boutique') }, t('chest.toShop'))),
  );
}

function puzzlesSection(state) {
  const modules = getModules().filter((m) => m.puzzle);
  const completed = state.inventory.completedPuzzles.length;
  return h('section', { class: 'lesson-section', 'aria-labelledby': 'puzzles-title' },
    h('h2', { id: 'puzzles-title' }, t('chest.puzzlesTitle')),
    h('p', {}, t('chest.puzzlesIntro', { completed, total: modules.length })),
    h('ul', { class: 'puzzle-grid' }, modules.map((module) => h('li', {}, puzzleView(state, module)))),
  );
}

function badgesSection(state) {
  const stats = badgeStats(state, RULES);
  const owned = new Map(state.inventory.badges.map((b) => [b.id, b]));
  // Badges obtenus d'abord.
  const sorted = [...BADGES].sort((a, b) => Number(owned.has(b.id)) - Number(owned.has(a.id)));
  return h('section', { class: 'lesson-section', 'aria-labelledby': 'badges-title' },
    h('h2', { id: 'badges-title' }, t('chest.badgesTitle')),
    h('p', {}, t('chest.badgesCount', { owned: formatNumber(owned.size), total: formatNumber(BADGES.length) })),
    h('ul', { class: 'badge-grid' }, sorted.map((badge) => badgeView(badge, stats, owned.get(badge.id)))),
  );
}

export default {
  title: () => t('chest.title'),
  render() {
    const state = store.get();
    return h('section', { class: 'page' },
      h('h1', {}, t('chest.title')),
      h('p', { class: 'lead' }, t('chest.intro')),
      h('p', {}, h('a', { class: 'btn btn--secondary', href: href('/boutique') }, icon('icons/ui/shop.svg'), t('chest.shopLink', { tokens: formatNumber(state.stats.tokens) }))),
      dailyChestSection(),
      jokersSection(state),
      puzzlesSection(state),
      badgesSection(state),
    );
  },
};

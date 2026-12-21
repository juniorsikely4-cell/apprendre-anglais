/**
 * Structure commune à toutes les pages :
 *   - lien d'évitement « Aller au contenu » (premier élément au clavier) ;
 *   - en-tête : logo, compteurs (série, jetons, XP), menu sur grand écran ;
 *   - zone principale <main> où le routeur affiche les pages ;
 *   - barre de navigation en bas de l'écran sur téléphone ;
 *   - pied de page : à propos, confidentialité, code source.
 */
import { REPOSITORY_URL } from '../config.js';
import { h, icon } from '../core/dom.js';
import { formatNumber, t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';
import { localDateKey } from '../core/dates.js';
import { streakStatus } from '../gamification/streak.js';
import { createToastRegion } from './toast.js';

/**
 * Liens de navigation. « match » indique les adresses pour lesquelles le
 * lien est considéré comme actif (ex. une leçon fait partie de « Parcours »).
 * « mobile: true » : le lien apparaît dans la barre du bas sur téléphone
 * (5 au maximum, pour des boutons assez grands au doigt).
 */
const NAV_ITEMS = [
  // D'abord apprendre ; puis les récompenses et le profil, toujours visibles
  // dans la barre du bas ; enfin la boutique et le classement (menu du haut).
  { path: '/tableau-de-bord', label: 'nav.dashboard', shortLabel: 'nav.dashboardShort', icon: 'dashboard', match: ['/tableau-de-bord'], mobile: true },
  { path: '/parcours', label: 'nav.map', icon: 'map', match: ['/parcours', '/lecon'], mobile: true },
  { path: '/revision', label: 'nav.review', icon: 'cards', match: ['/revision'], mobile: true },
  { path: '/coffre', label: 'nav.chest', shortLabel: 'nav.chestShort', icon: 'chest', match: ['/coffre'], mobile: true },
  { path: '/profil', label: 'nav.profile', icon: 'user', match: ['/profil', '/compte'], mobile: true },
  { path: '/boutique', label: 'nav.shop', icon: 'shop', match: ['/boutique'] },
  { path: '/classement', label: 'nav.leaderboard', icon: 'trophy', match: ['/classement'] },
];

/**
 * Lien de menu. Dans la barre du bas (téléphone), la place est comptée :
 * on utilise le libellé court s'il existe (« Accueil » au lieu de
 * « Tableau de bord »).
 */
function navLink(item, { short = false } = {}) {
  const label = short && item.shortLabel ? item.shortLabel : item.label;
  return h('a', { class: 'nav__link', href: href(item.path), dataset: { path: item.path } },
    icon(`icons/ui/${item.icon}.svg`),
    h('span', { class: 'nav__label' }, t(label)),
  );
}

/** Un compteur de l'en-tête : icône + nombre, avec un libellé complet pour les lecteurs d'écran. */
function counter(iconName, className) {
  // Le nombre visible est masqué aux lecteurs d'écran, qui lisent à la place
  // la phrase complète (« Jetons : 12 ») : plus clair qu'un nombre isolé.
  const value = h('span', { class: 'counter__value', 'aria-hidden': 'true' }, '0');
  const label = h('span', { class: 'visually-hidden' });
  const el = h('li', { class: ['counter', className] }, icon(`icons/ui/${iconName}.svg`), label, value);
  return { el, set(n, text) { value.textContent = formatNumber(n); label.textContent = text; } };
}

export function createLayout() {
  const streak = counter('flame', 'counter--streak');
  const tokens = counter('coin', 'counter--tokens');
  const xp = counter('star', 'counter--xp');

  const updateCounters = (state) => {
    // Série « effective » : 0 si elle est perdue, même avant la prochaine activité.
    const { current } = streakStatus(state.streak, localDateKey());
    streak.set(current, `${t('dashboard.streak')} : ${t('dashboard.streakDays', { count: current })}`);
    tokens.set(state.stats.tokens, `${t('dashboard.tokens')} : ${formatNumber(state.stats.tokens)}`);
    xp.set(state.stats.xp, `${t('dashboard.xp')} : ${formatNumber(state.stats.xp)}`);
  };
  updateCounters(store.get());
  store.subscribe(updateCounters);

  const offlineBadge = h('p', { class: 'offline-badge', hidden: navigator.onLine },
    icon('icons/ui/wifi-off.svg'), h('span', {}, t('app.offline')));

  const header = h('header', { class: 'header' },
    h('div', { class: 'header__inner' },
      h('a', { class: 'logo', href: href('/') },
        // Deux versions du logo : le CSS affiche celle qui convient au thème.
        h('img', { class: 'logo__mark logo__mark--light', src: `${import.meta.env.BASE_URL}logo.svg`, alt: '', width: 40, height: 40 }),
        h('img', { class: 'logo__mark logo__mark--dark', src: `${import.meta.env.BASE_URL}logo-dark.svg`, alt: '', width: 40, height: 40 }),
        h('span', { class: 'logo__text' }, t('app.name')),
      ),
      h('ul', { class: 'counters', 'aria-label': 'Mes compteurs' }, streak.el, tokens.el, xp.el),
    ),
    h('nav', { class: 'nav nav--top', 'aria-label': t('nav.label') },
      h('ul', {}, NAV_ITEMS.map((item) => h('li', {}, navLink(item)))),
    ),
    offlineBadge,
  );

  const main = h('main', { id: 'contenu', class: 'main', tabindex: '-1' });

  const bottomNav = h('nav', { class: 'nav nav--bottom', 'aria-label': t('nav.label') },
    h('ul', {}, NAV_ITEMS.filter((i) => i.mobile).map((item) => h('li', {}, navLink(item, { short: true })))),
  );

  const footer = h('footer', { class: 'footer' },
    h('ul', {},
      h('li', {}, h('a', { href: href('/a-propos') }, t('nav.about'))),
      h('li', {}, h('a', { href: href('/confidentialite') }, t('nav.privacy'))),
      h('li', {}, h('a', { href: REPOSITORY_URL, rel: 'noopener' }, 'GitHub')),
    ),
    h('p', {}, 'Code sous licence MIT · Contenu sous licence CC BY-SA 4.0'),
  );

  // Région invisible lue par les lecteurs d'écran à chaque changement de page.
  const announcer = h('p', { class: 'visually-hidden', 'aria-live': 'polite', 'aria-atomic': 'true' });

  const skipLink = h('a', { class: 'skip-link', href: '#contenu', onclick: (event) => {
    // Le lien « #contenu » perturberait le routeur (qui lit le #) : on déplace
    // simplement le focus sur la zone principale.
    event.preventDefault();
    main.focus();
  } }, t('app.skipLink'));

  const root = h('div', { class: 'app' }, skipLink, header, main, footer, bottomNav, announcer, createToastRegion());

  // Indicateur hors ligne.
  window.addEventListener('online', () => { offlineBadge.hidden = true; });
  window.addEventListener('offline', () => { offlineBadge.hidden = false; });

  /** Met en évidence le lien de la page affichée (visuellement ET pour les lecteurs d'écran). */
  function setActive(path) {
    for (const link of root.querySelectorAll('.nav__link')) {
      const item = NAV_ITEMS.find((i) => i.path === link.dataset.path);
      const active = item.match.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }

  return { root, main, announcer, setActive };
}

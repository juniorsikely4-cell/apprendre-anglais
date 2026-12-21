/**
 * « Plus » : sur téléphone, accès aux rubriques qui ne sont pas dans la
 * barre du bas (récompenses, boutique, classement, profil, test de niveau).
 */
import { h, icon } from '../core/dom.js';
import { t } from '../i18n/i18n.js';
import { href } from '../router.js';

const LINKS = [
  { path: '/test-de-niveau', icon: 'target', title: 'more.placementTitle', text: 'more.placement' },
  { path: '/coffre', icon: 'chest', title: 'nav.chest', text: 'more.chest' },
  { path: '/profil', icon: 'user', title: 'nav.profile', text: 'more.profile' },
  { path: '/boutique', icon: 'shop', title: 'nav.shop', text: 'more.shop' },
  { path: '/classement', icon: 'trophy', title: 'nav.leaderboard', text: 'more.leaderboard' },
];

export default {
  title: () => t('more.title'),
  render() {
    return h('section', { class: 'page' },
      h('h1', {}, t('more.title')),
      h('p', { class: 'lead' }, t('more.intro')),
      h('ul', { class: 'more-list' }, LINKS.map((link) => h('li', { class: 'card more-item' },
        icon(`icons/ui/${link.icon}.svg`, 'icon--large icon--accent'),
        h('div', {},
          h('h2', {}, h('a', { href: href(link.path) }, t(link.title))),
          h('p', {}, t(link.text))),
      ))),
    );
  },
};

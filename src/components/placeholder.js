/**
 * Page « bientôt disponible » pour les écrans prévus dans les phases suivantes.
 * Elle explique ce que la page fera, plutôt que d'afficher une page vide.
 */
import { h, icon } from '../core/dom.js';
import { t } from '../i18n/i18n.js';

export function renderPlaceholder(key, extra = null) {
  const page = t(`pages.${key}`);
  return h('section', { class: 'page' },
    h('h1', {}, page.title),
    h('div', { class: 'card card--notice' },
      icon('icons/ui/info.svg', 'icon--large'),
      h('div', {},
        h('h2', {}, t('placeholder.title')),
        h('p', {}, t('placeholder.text', { phase: page.phase })),
        h('p', {}, t('placeholder.willDo')),
        h('ul', {}, page.items.map((item) => h('li', {}, item))),
      ),
    ),
    extra,
  );
}

/**
 * Page affichée quand l'adresse ne correspond à rien.
 */
import { h } from '../core/dom.js';
import { t } from '../i18n/i18n.js';
import { href } from '../router.js';

export default {
  title: () => t('notFound.title'),
  render(_context, message = t('notFound.text')) {
    return h('section', { class: 'page' },
      h('h1', {}, t('notFound.title')),
      h('p', {}, message),
      h('p', {}, h('a', { class: 'btn btn--primary', href: href('/') }, t('notFound.home'))),
    );
  },
};

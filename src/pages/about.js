/**
 * Page de texte simple : le contenu est dans src/i18n/fr.json (clé about.body).
 */
import { REPOSITORY_URL } from '../config.js';
import { h } from '../core/dom.js';
import { renderRichText } from '../core/rich-text.js';
import { t } from '../i18n/i18n.js';

export default {
  title: () => t('about.title'),
  render() {
    return h('section', { class: 'page page--text' },
      h('h1', {}, t('about.title')),
      h('div', { class: 'rich-text' }, t('about.body').map((paragraph) => renderRichText(paragraph))),
      h('p', {}, h('a', { class: 'btn btn--secondary', href: REPOSITORY_URL, rel: 'noopener' }, t('about.sourceCode'))),
    );
  },
};

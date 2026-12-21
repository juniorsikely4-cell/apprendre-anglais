/**
 * Page de texte simple : le contenu est dans src/i18n/fr-pages.json.
 */
import { REPOSITORY_URL } from '../config.js';
import { h } from '../core/dom.js';
import { renderRichText } from '../core/rich-text.js';
import { t } from '../i18n/i18n.js';
// Longs textes à part : inutile de les télécharger pour afficher l'accueil.
import longTexts from '../i18n/fr-pages.json';

export default {
  title: () => t('about.title'),
  render() {
    return h('section', { class: 'page page--text' },
      h('h1', {}, t('about.title')),
      h('div', { class: 'rich-text' }, longTexts.about.map((paragraph) => renderRichText(paragraph))),
      h('p', {}, h('a', { class: 'btn btn--secondary', href: REPOSITORY_URL, rel: 'noopener' }, t('about.sourceCode'))),
    );
  },
};

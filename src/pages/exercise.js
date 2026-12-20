/**
 * Page provisoire des exercices d'une leçon (moteur construit en phase 3).
 */
import { h } from '../core/dom.js';
import { renderPlaceholder } from '../components/placeholder.js';
import { t } from '../i18n/i18n.js';
import { href } from '../router.js';

export default {
  title: () => t('pages.exercise.title'),
  render({ params }) {
    return renderPlaceholder('exercise',
      h('p', {}, h('a', { class: 'btn btn--secondary', href: href(`/lecon/${params.id}`) }, `← ${t('app.back')}`)));
  },
};

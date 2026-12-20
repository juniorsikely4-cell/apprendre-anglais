/**
 * Carte des parcours : un bloc par module, avec son avancement.
 */
import { h } from '../core/dom.js';
import { assetUrl, getLessonsOfModule, getModules } from '../core/content.js';
import { countCompleted } from '../core/progress.js';
import { progressBar } from '../components/progress-bar.js';
import { t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';

/** Pastille de couleur du module avec son icône (aussi utilisée par la page module). */
export function moduleBadge(module, size = '') {
  return h('span', { class: ['module-badge', size], style: { '--module-color': module.color }, 'aria-hidden': 'true' },
    h('span', { class: 'icon', style: { '--icon': `url("${assetUrl(module.icon)}")` } }),
  );
}

export default {
  title: () => t('map.title'),
  render() {
    const state = store.get();
    return h('section', { class: 'page' },
      h('h1', {}, t('map.title')),
      h('p', { class: 'lead' }, t('map.intro')),
      h('ol', { class: 'module-grid' },
        getModules().map((module) => {
          const lessons = getLessonsOfModule(module.id);
          const done = countCompleted(state, lessons);
          return h('li', { class: 'card module-card', style: { '--module-color': module.color } },
            moduleBadge(module),
            h('h2', { class: 'module-card__title' },
              // Le lien couvre toute la carte (voir CSS .module-card a::after) :
              // une seule cible au clavier, une grande surface au doigt.
              h('a', { href: href(`/parcours/${module.id}`) }, module.title),
            ),
            h('p', { class: 'module-card__en', lang: 'en' }, module.titleEn),
            h('p', { class: 'tags' },
              h('span', { class: 'tag' }, t('map.levels', { levels: module.levels.join(' · ') })),
              module.transversal ? h('span', { class: 'tag tag--info' }, t('map.transversal')) : null,
            ),
            h('p', { class: 'module-card__description' }, module.description),
            lessons.length
              ? [
                progressBar({ value: done, max: lessons.length, label: `${module.title} : ${t('map.lessonCount', { done, total: lessons.length })}`, showText: false }),
                h('p', { class: 'module-card__count' }, t('map.lessonCount', { done, total: lessons.length })),
              ]
              : h('p', { class: 'module-card__count muted' }, t('map.noLessons')),
          );
        }),
      ),
    );
  },
};

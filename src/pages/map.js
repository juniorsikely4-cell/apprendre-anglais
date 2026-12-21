/**
 * Carte des parcours : d'abord les modules disponibles (avec leurs leçons,
 * leurs niveaux réellement enseignés et l'avancement), puis ceux en
 * préparation. Tout est calculé depuis l'index du contenu : ajouter une
 * leçon suffit à faire passer un module en « disponible ».
 */
import { h } from '../core/dom.js';
import { assetUrl, catalogStats, getLessonsOfModule, taughtLevels } from '../core/content.js';
import { countCompleted } from '../core/progress.js';
import { progressBar } from '../components/progress-bar.js';
import { t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';

/**
 * Étiquettes de niveau d'un module : niveaux enseignés par ses leçons
 * publiées, et niveaux prévus s'il en reste à écrire.
 */
export function levelTags(module) {
  const taught = taughtLevels(module.id);
  const planned = module.levels.filter((l) => !taught.includes(l));
  return [
    taught.length ? h('span', { class: 'tag' }, t('map.levels', { levels: taught.join(' · ') })) : null,
    planned.length ? h('span', { class: 'tag tag--planned' }, t('map.plannedLevels', { levels: planned.join(' · ') })) : null,
  ];
}

/** Pastille de couleur du module avec son icône (aussi utilisée par la page module). */
export function moduleBadge(module, size = '') {
  return h('span', { class: ['module-badge', size], style: { '--module-color': module.color }, 'aria-hidden': 'true' },
    h('span', { class: 'icon', style: { '--icon': `url("${assetUrl(module.icon)}")` } }),
  );
}

function moduleCard(module, state) {
  const lessons = getLessonsOfModule(module.id);
  const done = countCompleted(state, lessons);
  return h('li', { class: ['card', 'module-card', lessons.length ? null : 'module-card--planned'], style: { '--module-color': module.color } },
    moduleBadge(module),
    h('h3', { class: 'module-card__title' },
      // Le lien couvre toute la carte (voir CSS .module-card a::after) :
      // une seule cible au clavier, une grande surface au doigt.
      h('a', { href: href(`/parcours/${module.id}`) }, module.title),
    ),
    h('p', { class: 'module-card__en', lang: 'en' }, module.titleEn),
    h('p', { class: 'tags' },
      lessons.length
        ? h('span', { class: 'tag tag--available' }, t('map.available', { count: lessons.length }))
        : h('span', { class: 'tag tag--planned' }, t('map.noLessons')),
      levelTags(module),
      module.transversal ? h('span', { class: 'tag tag--info' }, t('map.transversal')) : null,
    ),
    h('p', { class: 'module-card__description' }, module.description),
    lessons.length
      ? [
        progressBar({ value: done, max: lessons.length, label: `${module.title} : ${t('map.lessonCount', { done, total: lessons.length })}`, showText: false }),
        h('p', { class: 'module-card__count' }, t('map.lessonCount', { done, total: lessons.length })),
      ]
      : null,
  );
}

export default {
  title: () => t('map.title'),
  render() {
    const state = store.get();
    const { available, planned, lessonCount, levels } = catalogStats();
    return h('section', { class: 'page' },
      h('h1', {}, t('map.title')),
      h('p', { class: 'lead' }, t('map.intro')),
      h('p', {}, t('map.summary', { count: lessonCount, levels: levels.join(' · '), modules: available.length })),
      h('h2', {}, t('map.availableTitle')),
      h('ol', { class: 'module-grid' }, available.map((module) => moduleCard(module, state))),
      planned.length
        ? [
          h('h2', {}, t('map.plannedTitle')),
          h('p', { class: 'muted' }, t('map.plannedText')),
          h('ul', { class: 'module-grid' }, planned.map((module) => moduleCard(module, state))),
        ]
        : null,
    );
  },
};

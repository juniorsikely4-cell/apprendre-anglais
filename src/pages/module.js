/**
 * Page d'un module : description, puzzle et liste des leçons.
 */
import { h, icon } from '../core/dom.js';
import { getLessonsOfModule, getModule } from '../core/content.js';
import { countCompleted, lessonStatus } from '../core/progress.js';
import { progressBar } from '../components/progress-bar.js';
import { t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';
import { levelTags, moduleBadge } from './map.js';
import { puzzleView } from '../components/rewards-ui.js';
import notFound from './not-found.js';

/** Statut d'une leçon : icône ET texte (jamais la couleur seule). */
export function statusTag(status) {
  const iconName = { new: 'star', started: 'clock', completed: 'check' }[status];
  return h('span', { class: ['tag', `tag--${status}`] }, icon(`icons/ui/${iconName}.svg`), t(`map.status.${status}`));
}

export default {
  title: ({ params }) => getModule(params.module)?.title ?? t('notFound.title'),
  render(context) {
    const module = getModule(context.params.module);
    if (!module) return notFound.render(context, t('map.moduleNotFound'));
    const state = store.get();
    const lessons = getLessonsOfModule(module.id);
    const done = countCompleted(state, lessons);
    const required = (module.requires ?? []).map((id) => getModule(id)?.title ?? id);

    return h('section', { class: 'page', style: { '--module-color': module.color } },
      h('p', { class: 'breadcrumb' }, h('a', { href: href('/parcours') }, `← ${t('map.title')}`)),
      h('header', { class: 'module-header' },
        moduleBadge(module, 'module-badge--large'),
        h('div', {},
          h('h1', {}, module.title),
          h('p', { class: 'module-card__en', lang: 'en' }, module.titleEn),
        ),
      ),
      h('p', { class: 'lead' }, module.description),
      h('p', { class: 'tags' },
        lessons.length ? h('span', { class: 'tag tag--available' }, t('map.available', { count: lessons.length })) : h('span', { class: 'tag tag--planned' }, t('map.noLessons')),
        levelTags(module),
        module.transversal ? h('span', { class: 'tag tag--info' }, t('map.transversal')) : null,
      ),
      required.length ? h('p', { class: 'muted' }, t('map.recommended', { modules: required.join(', ') })) : null,

      h('h2', {}, t('map.lessonsTitle')),
      lessons.length
        ? [
          progressBar({ value: done, max: lessons.length, label: t('map.lessonCount', { done, total: lessons.length }) }),
          h('ol', { class: 'lesson-list' },
            lessons.map((lesson) => h('li', { class: 'card lesson-item' },
              h('span', { class: 'lesson-item__number', 'aria-hidden': 'true' }, lesson.order),
              h('div', { class: 'lesson-item__body' },
                h('h3', {}, h('a', { href: href(`/lecon/${lesson.id}`) }, lesson.title)),
                h('p', { class: 'muted', lang: 'en' }, lesson.titleEn),
                h('p', { class: 'tags' },
                  h('span', { class: 'tag' }, lesson.level),
                  h('span', { class: 'tag' }, icon('icons/ui/clock.svg'), t('map.minutes', { count: lesson.duration })),
                  statusTag(lessonStatus(state, lesson.id)),
                ),
              ),
            )),
          ),
        ]
        : h('p', { class: 'card muted' }, t('map.noLessons')),

      // Le puzzle du module, avec les pièces déjà gagnées, et un accès direct au coffre.
      h('section', { class: 'card puzzle-preview', 'aria-labelledby': 'puzzle-title' },
        h('h2', { id: 'puzzle-title' }, t('map.puzzleTitle')),
        h('p', {}, lessons.length ? t('map.puzzleText') : t('map.puzzlePlanned')),
        lessons.length ? puzzleView(state, module) : null,
        h('p', {}, h('a', { class: 'btn btn--secondary', href: href('/coffre') }, icon('icons/ui/chest.svg'), t('map.puzzleChest'))),
      ),
    );
  },
};

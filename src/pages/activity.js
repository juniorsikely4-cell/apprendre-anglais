/**
 * Activité courte, hors leçon : un dialogue à écouter, puis une réponse à
 * formuler. Proposée par le test de niveau quand aucune leçon n'est encore
 * publiée au niveau de l'élève (content/activities/).
 *
 * Une réponse ratée va dans « Mes erreurs », comme dans une leçon. Une
 * activité ne donne pas d'XP et ne compte pas dans les leçons terminées.
 */
import { h } from '../core/dom.js';
import { loadActivity } from '../core/content.js';
import { recordMistake } from '../core/learning.js';
import { interlude, playExercise } from '../exercises/engine.js';
import { t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { stopSpeaking } from '../voice/tts.js';
import notFound from './not-found.js';

export default {
  title: ({ params }) => params.title ?? '',
  async render(context) {
    const activity = await loadActivity(context.params.id);
    if (!activity) return notFound.render(context, t('activity.notFound'));
    context.params.title = activity.title;
    const lesson = { ...activity, vocabulary: [] };
    const total = activity.exercises.length;
    let active = true;
    context.onLeave(() => {
      active = false;
      stopSpeaking();
    });

    const stage = h('div', { class: 'exercise-stage' });
    const page = h('section', { class: 'page exercise-page' },
      h('p', { class: 'muted' }, t('activity.kicker', { level: activity.level, count: activity.duration })),
      h('h1', {}, activity.title),
      h('p', { class: 'lead' }, activity.objective),
      stage,
    );

    const play = async () => {
      let done = 0;
      for (let i = 0; i < total; i++) {
        const exercise = activity.exercises[i];
        await playExercise(stage, exercise, {
          lesson, position: i + 1, total, counterText: t('activity.step', { current: i + 1, total }),
          onResult: (result) => {
            if (result.success) done += 1;
            else recordMistake(activity.id, exercise.id, result);
          },
        });
        if (!active) return;
      }
      const again = interlude(stage, {
        title: t('activity.doneTitle'),
        text: done === total ? t('activity.doneAll') : t('activity.doneText', { done, total }),
        buttonLabel: t('activity.again'),
      });
      const row = h('div', { class: 'button-row' },
        done === total ? null : h('a', { class: 'btn btn--secondary', href: href('/revision/erreurs') }, t('activity.mistakes')),
        h('a', { class: 'btn btn--secondary', href: href('/parcours') }, t('activity.map')));
      stage.querySelector('.interlude').append(row);
      await again;
      if (active) play();
    };
    setTimeout(() => active && play(), 0);
    return page;
  },
};

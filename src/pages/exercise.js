/**
 * Exercices d'une leçon : série principale (avec deuxième chance), puis
 * mini-bilan, puis écran de résultats.
 *
 * Adresses :
 *   #/lecon/<id>/exercices  → toute la leçon
 *   #/lecon/<id>/bilan      → seulement le mini-bilan (pour le retenter)
 */
import { h, icon } from '../core/dom.js';
import { getLessonsOfModule, getModule, loadLesson } from '../core/content.js';
import { markLessonStarted, recordLessonResult } from '../core/learning.js';
import { confirmDialog } from '../components/dialog.js';
import { interlude, runSequence, scorePercent } from '../exercises/engine.js';
import { t } from '../i18n/i18n.js';
import { href, navigate } from '../router.js';
import { stopSpeaking } from '../voice/tts.js';
import { collectRewards } from '../gamification/rewards.js';
import { puzzleView, rewardsSummary } from '../components/rewards-ui.js';
import { store } from '../storage/index.js';
import notFound from './not-found.js';

/** Leçon suivante dans le même module (ou null). */
function nextLessonOf(lesson) {
  const lessons = getLessonsOfModule(lesson.module);
  const index = lessons.findIndex((l) => l.id === lesson.id);
  return lessons[index + 1] ?? null;
}

function resultsView(lesson, { score, checkpointScore, passed, firstTryCount, total, rewards }) {
  const next = nextLessonOf(lesson);
  const module = getModule(lesson.module);
  const newPiece = rewards.notes.find((note) => note.kind === 'piece');
  return h('section', { class: 'results' },
    h('h2', { class: 'results__title' }, t('results.title')),
    h('div', { class: ['card', passed ? 'results__card--passed' : 'card--warning'] },
      h('p', { class: 'results__score' }, t('results.score', { score })),
      h('p', {}, t('results.firstTry', { count: firstTryCount, total })),
      h('p', { class: 'results__verdict' },
        icon(`icons/ui/${passed ? 'check' : 'info'}.svg`),
        passed
          ? t('results.checkpointPassed', { score: checkpointScore })
          : t('results.checkpointFailed', { score: checkpointScore, pass: lesson.checkpoint.passScore })),
    ),
    rewardsSummary(rewards),
    newPiece && module?.puzzle
      ? h('section', { class: 'card' },
        h('h3', {}, t('results.puzzleTitle')),
        puzzleView(store.get(), module, { highlight: newPiece.lessonId }),
        h('p', {}, h('a', { href: href('/coffre') }, t('results.openChest'))),
      )
      : null,
    h('section', { class: 'card' },
      h('h3', {}, t('results.summaryTitle')),
      h('ul', {}, lesson.checkpoint.summary.map((item) => h('li', {}, item))),
    ),
    h('div', { class: 'button-row' },
      passed && next ? h('a', { class: 'btn btn--primary', href: href(`/lecon/${next.id}`) }, t('results.nextLesson', { title: next.title }), icon('icons/ui/arrow-right.svg')) : null,
      passed ? null : h('a', { class: 'btn btn--primary', href: href(`/lecon/${lesson.id}/bilan`) }, t('results.retryCheckpoint')),
      h('a', { class: 'btn btn--secondary', href: href(`/lecon/${lesson.id}`) }, t('results.backToLesson')),
      h('a', { class: 'btn btn--secondary', href: href(`/parcours/${lesson.module}`) }, module ? `${t('results.backToModule')} (${module.title})` : t('results.backToModule')),
    ),
  );
}

export default {
  title: ({ params }) => (params.title ? `${t('lesson.exercises')} · ${params.title}` : t('lesson.exercises')),

  async render(context) {
    const lesson = await loadLesson(context.params.id);
    if (!lesson) return notFound.render(context, t('lesson.notFound'));
    context.params.title = lesson.title;
    const checkpointOnly = context.path.endsWith('/bilan');

    // Si l'utilisateur quitte la page (menu, bouton retour), on coupe la voix
    // et on ignore la suite de la série.
    let active = true;
    context.onLeave(() => {
      active = false;
      stopSpeaking();
    });

    const stage = h('div', { class: 'exercise-stage' });
    const quit = h('button', {
      class: 'btn btn--ghost btn--small', type: 'button',
      onclick: async () => {
        if (await confirmDialog(t('exercise.quitConfirm'))) navigate(`/lecon/${lesson.id}`);
      },
    }, icon('icons/ui/x.svg'), t('exercise.quit'));

    const page = h('section', { class: 'page exercise-page', style: { '--module-color': getModule(lesson.module)?.color ?? 'var(--primary)' } },
      h('header', { class: 'exercise-page__header' },
        h('h1', { class: 'exercise-page__title' }, lesson.title),
        quit,
      ),
      stage,
    );

    // Le déroulement commence une fois la page affichée par le routeur.
    setTimeout(async () => {
      if (!active) return;
      markLessonStarted(lesson.id);
      // On additionne les XP et jetons gagnés pendant la leçon pour le résumé final.
      const collector = collectRewards();
      context.onLeave(() => {
        active = false;
        stopSpeaking();
        collector.stop();
      });

      let mainResults = [];
      if (!checkpointOnly) {
        mainResults = await runSequence(stage, { lesson, exercises: lesson.exercises, secondChance: true, phase: 'lesson' });
        if (!active) return;
        await interlude(stage, {
          title: t('exercise.checkpointTitle'),
          text: t('exercise.checkpointText', { score: lesson.checkpoint.passScore }),
          buttonLabel: t('exercise.startCheckpoint'),
        });
        if (!active) return;
      }

      const checkpointResults = await runSequence(stage, { lesson, exercises: lesson.checkpoint.exercises, phase: 'checkpoint' });
      if (!active) return;

      const all = [...mainResults, ...checkpointResults];
      const checkpointScore = scorePercent(checkpointResults);
      const passed = checkpointScore >= lesson.checkpoint.passScore;
      const score = scorePercent(all);
      recordLessonResult(lesson, {
        score,
        checkpointScore,
        passed,
        failedIds: all.filter((r) => !r.success).map((r) => r.exercise.id),
      });

      quit.remove();
      stage.replaceChildren(resultsView(lesson, {
        score, checkpointScore, passed,
        firstTryCount: all.filter((r) => r.success).length,
        total: all.length,
        rewards: collector.stop(),
      }));
      const title = stage.querySelector('.results__title');
      title.setAttribute('tabindex', '-1');
      title.focus();
    }, 0);

    return page;
  },
};

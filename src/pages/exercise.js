/**
 * Exercices d'une leçon, dans l'ordre :
 *   1. pour chaque petit groupe d'expressions (champ « groups » de la leçon) :
 *      découverte (écouter, répéter), puis exercices sur ce groupe ;
 *   2. « deuxième chance » sur les exercices ratés ;
 *   3. mini-bilan ;
 *   4. résultats et prochaine action conseillée.
 *
 * Chaque réponse est enregistrée (core/lesson-session.js) : après une
 * actualisation, on reprend au prochain exercice, sans regagner les XP des
 * exercices déjà faits.
 *
 * Adresses :
 *   #/lecon/<id>/exercices  → toute la leçon
 *   #/lecon/<id>/bilan      → seulement le mini-bilan (pour le retenter)
 */
import { h, icon } from '../core/dom.js';
import { emit, on } from '../core/events.js';
import { contentForNextAction, getModule, loadLesson } from '../core/content.js';
import { markLessonStarted, recordLessonResult } from '../core/learning.js';
import {
  activateSession, addSessionRewards, clearSession, computeSummary, findSession, recordAnswer, setPhase, startSession,
} from '../core/lesson-session.js';
import { nextLessonAfter } from '../core/next-action.js';
import { audioButton, reportAudioFailure } from '../components/audio-button.js';
import { confirmDialog } from '../components/dialog.js';
import { interlude, playExercise } from '../exercises/engine.js';
import { t } from '../i18n/i18n.js';
import { href, navigate } from '../router.js';
import { isTtsSupported, speakSequence, stopSpeaking } from '../voice/tts.js';
import { collectRewards } from '../gamification/rewards.js';
import { puzzleView, rewardsSummary } from '../components/rewards-ui.js';
import { store } from '../storage/index.js';
import notFound from './not-found.js';

/** La séance enregistrée (raccourci). */
const current = () => store.get().progress.session;

/**
 * Avancement des deux parties de la leçon, toujours visible pendant les
 * exercices : « Exercices 3 / 9 » puis « Mini-bilan 0 / 3 ».
 */
function phaseOverview(lesson, session, phase) {
  const item = (label, done, total, isCurrent) => h('li', {
    class: ['phase-overview__item', isCurrent ? 'is-current' : null],
    'aria-current': isCurrent ? 'step' : null,
  }, h('span', { class: 'phase-overview__label' }, label), ' ', h('span', { class: 'phase-overview__count' }, `${done} / ${total}`));
  return h('ol', { class: 'phase-overview', 'aria-label': t('exercise.overviewLabel') },
    session.mode === 'full'
      ? item(t('exercise.overviewMain'), session.results.lesson.length, lesson.exercises.length, phase !== 'checkpoint')
      : null,
    item(t('exercise.overviewCheckpoint'), session.results.checkpoint.length, lesson.checkpoint.exercises.length, phase === 'checkpoint'),
  );
}

/**
 * Découverte d'un petit groupe d'expressions avant de les pratiquer :
 * écouter (normal ou lent), répéter à voix haute, puis s'entraîner.
 */
async function groupIntro(container, lesson, group, { number, count }) {
  const words = group.vocabulary.map((id) => lesson.vocabulary.find((v) => v.id === id)).filter(Boolean);
  const spoken = (word) => word.en.replace(/^…\s*/, '');
  const button = h('button', { class: 'btn btn--primary btn--large', type: 'button' }, t('exercise.groupPractice'), icon('icons/ui/arrow-right.svg'));
  const listenAll = isTtsSupported() && words.length > 1
    ? h('button', {
      class: 'btn btn--secondary', type: 'button',
      onclick: () => speakSequence(words.map((word) => ({ text: spoken(word), lang: lesson.accent })), { onFail: reportAudioFailure }),
    }, icon('icons/ui/volume.svg'), t('exercise.groupListenAll'))
    : null;
  container.replaceChildren(h('section', { class: 'card interlude group-intro' },
    h('p', { class: 'group-intro__step' }, t('exercise.groupStep', { number, count })),
    h('h2', { tabindex: '-1' }, group.title),
    group.intro ? h('p', {}, group.intro) : null,
    h('p', { class: 'muted' }, t('exercise.groupHowTo')),
    h('ul', { class: 'group-intro__list' },
      words.map((word) => h('li', { class: 'group-intro__item' },
        h('p', { class: 'group-intro__en' },
          h('span', { lang: 'en' }, word.en), ' ',
          audioButton(spoken(word), { lang: lesson.accent, audio: word.audio }),
          audioButton(spoken(word), { lang: lesson.accent, slow: true })),
        h('p', { class: 'group-intro__fr' }, word.fr),
      )),
    ),
    h('div', { class: 'button-row' }, button, listenAll),
  ));
  container.querySelector('h2').focus();
  await new Promise((resolve) => button.addEventListener('click', resolve, { once: true }));
  stopSpeaking();
}

/** Bloc « Prochaine étape » des résultats : UNE action principale, choisie selon le résultat. */
function nextStepCard(lesson, summary) {
  const next = nextLessonAfter(store.get(), lesson.id, contentForNextAction());
  const lessonMistakes = store.get().srs.mistakes.filter((m) => m.lessonId === lesson.id).length;
  const retry = h('a', {
    class: 'btn btn--primary btn--large', href: href(`/lecon/${lesson.id}/bilan`),
    // Nouvelle tentative : on oublie la séance terminée.
    onclick: () => clearSession(lesson.id),
  }, t('results.retryCheckpoint'));
  const mistakes = lessonMistakes
    ? h('a', { class: 'btn btn--secondary', href: href('/revision/erreurs') }, icon('icons/ui/cards.svg'), t('results.reviewMistakes', { count: lessonMistakes }))
    : null;
  const nextLink = next
    ? h('a', { class: 'btn btn--primary btn--large', href: href(`/lecon/${next.id}`) }, t('results.nextLesson', { title: next.title }), icon('icons/ui/arrow-right.svg'))
    : h('a', { class: 'btn btn--primary btn--large', href: href('/parcours') }, t('results.allDone'));

  let text;
  let actions;
  if (!summary.passed) {
    text = t('results.nextRetry', { pass: lesson.checkpoint.passScore });
    actions = [retry, mistakes];
  } else if (lessonMistakes) {
    text = t('results.nextWithMistakes', { count: lessonMistakes });
    actions = [nextLink, mistakes];
  } else {
    text = t('results.nextContinue');
    actions = [nextLink];
  }
  return h('section', { class: 'card next-step', 'aria-labelledby': 'next-step-title' },
    h('h3', { id: 'next-step-title' }, t('results.nextTitle')),
    h('p', {}, text),
    h('div', { class: 'button-row' }, actions),
  );
}

function resultsView(lesson, summary, rewards) {
  const module = getModule(lesson.module);
  const newPiece = rewards.notes.find((note) => note.kind === 'piece');
  return h('section', { class: 'results' },
    h('h2', { class: 'results__title', tabindex: '-1' }, t('results.title')),
    h('div', { class: ['card', summary.passed ? 'results__card--passed' : 'card--warning'] },
      h('p', { class: 'results__score' }, t('results.score', { score: summary.score })),
      h('ul', { class: 'results__parts' },
        summary.mainTotal ? h('li', {}, t('results.mainPart', { count: summary.mainDone, total: summary.mainTotal })) : null,
        h('li', {}, t('results.checkpointPart', { count: summary.checkpointDone, total: summary.checkpointTotal })),
      ),
      h('p', { class: 'results__verdict' },
        icon(`icons/ui/${summary.passed ? 'check' : 'info'}.svg`),
        summary.passed
          ? t('results.checkpointPassed', { score: summary.checkpointScore })
          : t('results.checkpointFailed', { score: summary.checkpointScore, pass: lesson.checkpoint.passScore })),
    ),
    nextStepCard(lesson, summary),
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
      h('a', { class: 'btn btn--secondary', href: href(`/lecon/${lesson.id}`) }, t('results.backToLesson')),
      h('a', { class: 'btn btn--secondary', href: href(`/parcours/${lesson.module}`) }, module ? `${t('results.backToModule')} (${module.title})` : t('results.backToModule')),
    ),
  );
}

/**
 * Joue les exercices d'une phase, à partir de la première réponse non
 * enregistrée. Renvoie false si l'utilisateur a quitté la page.
 */
async function playPhase(stage, { lesson, phase, exercises, isActive, beforeExercise }) {
  const counterKey = phase === 'checkpoint' ? 'exercise.checkpointProgress' : 'exercise.progress';
  for (let i = current().results[phase].length; i < exercises.length; i++) {
    const exercise = exercises[i];
    await beforeExercise?.(i);
    if (!isActive()) return false;
    await playExercise(stage, exercise, {
      lesson,
      position: i + 1,
      total: exercises.length,
      retry: phase === 'retry',
      counterText: t(counterKey, { current: i + 1, total: exercises.length }),
      overview: phaseOverview(lesson, current(), phase),
      onResult: (result) => {
        // Enregistré d'abord ; récompensé seulement si c'était une nouvelle réponse.
        if (!recordAnswer(lesson.id, phase, i, { id: exercise.id, ...result })) return;
        emit('exercise:answered', {
          lessonId: lesson.id, exerciseId: exercise.id, type: exercise.type, skills: exercise.skills ?? [],
          phase: phase === 'retry' ? 'lesson' : phase, firstTry: phase !== 'retry', ...result,
        });
      },
    });
    if (!isActive()) return false;
  }
  return true;
}

export default {
  title: ({ params }) => (params.title ? `${t('lesson.exercises')} · ${params.title}` : t('lesson.exercises')),

  async render(context) {
    const lesson = await loadLesson(context.params.id);
    if (!lesson) return notFound.render(context, t('lesson.notFound'));
    context.params.title = lesson.title;
    const mode = context.path.endsWith('/bilan') ? 'checkpoint' : 'full';

    // En quittant la page (menu, bouton retour), on coupe la voix et on
    // arrête la série ; la séance reste enregistrée pour la reprise.
    let active = true;
    let collector = null;
    let offRewards = null;
    context.onLeave(() => {
      active = false;
      stopSpeaking();
      collector?.stop();
      offRewards?.();
    });
    const isActive = () => active;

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

    const showResults = (session) => {
      quit.remove();
      stage.replaceChildren(resultsView(lesson, session.summary, session.rewards));
      stage.querySelector('.results__title').focus();
    };

    // Le déroulement commence une fois la page affichée par le routeur.
    setTimeout(async () => {
      if (!active) return;
      let session = findSession(store.get(), lesson, mode);
      // Leçon déjà finie dans cette séance (ex. page actualisée sur les
      // résultats) : on réaffiche les résultats, sans rien enregistrer de nouveau.
      if (session?.phase === 'done' && session.summary) {
        showResults(session);
        return;
      }
      const resumed = Boolean(session && (session.results.lesson.length || session.results.retry.length || session.results.checkpoint.length));
      if (!session) {
        markLessonStarted(lesson.id);
        session = startSession(lesson, mode);
      } else {
        activateSession(lesson, mode);
      }

      // Gains de la séance : additionnés et enregistrés pour le résumé final.
      collector = collectRewards();
      offRewards = on('rewards', (detail) => {
        if (detail.xp > 0 || detail.tokens > 0) addSessionRewards(lesson.id, detail);
      });

      // Reprise : on dit clairement où l'on en est.
      if (resumed) {
        const text = session.phase === 'checkpoint'
          ? t('exercise.resumeCheckpoint', { current: session.results.checkpoint.length + 1, total: lesson.checkpoint.exercises.length })
          : session.phase === 'retry'
            ? t('exercise.resumeRetry')
            : t('exercise.resumeMain', { current: session.results.lesson.length + 1, total: lesson.exercises.length });
        await interlude(stage, { title: t('exercise.resumeTitle'), text, buttonLabel: t('exercise.resumeButton') });
        if (!active) return;
      }

      // 1. Exercices, chaque petit groupe étant précédé de sa découverte.
      if (current().phase === 'lesson') {
        const groups = lesson.groups ?? [];
        const ok = await playPhase(stage, {
          lesson, phase: 'lesson', exercises: lesson.exercises, isActive,
          beforeExercise: async (i) => {
            const index = groups.findIndex((g) => g.startsAt === lesson.exercises[i].id);
            if (index >= 0) await groupIntro(stage, lesson, groups[index], { number: index + 1, count: groups.length });
          },
        });
        if (!ok) return;
        const failed = current().results.lesson.filter((r) => !r.success).map((r) => r.id);
        setPhase(lesson.id, failed.length ? 'retry' : 'checkpoint', { retryIds: failed });
        if (failed.length) {
          await interlude(stage, { title: t('exercise.secondChance'), text: t('exercise.secondChanceText'), buttonLabel: t('exercise.continue') });
          if (!active) return;
        }
      }

      // 2. Deuxième chance (ne change pas le score).
      if (current().phase === 'retry') {
        const retryExercises = current().retryIds.map((id) => lesson.exercises.find((e) => e.id === id)).filter(Boolean);
        if (!await playPhase(stage, { lesson, phase: 'retry', exercises: retryExercises, isActive })) return;
        setPhase(lesson.id, 'checkpoint');
      }

      // 3. Mini-bilan, annoncé avec son nombre de questions.
      if (current().mode === 'full' && current().results.checkpoint.length === 0) {
        await interlude(stage, {
          title: t('exercise.checkpointTitle'),
          text: t('exercise.checkpointText', { score: lesson.checkpoint.passScore, count: lesson.checkpoint.exercises.length }),
          buttonLabel: t('exercise.startCheckpoint'),
        });
        if (!active) return;
      }
      if (!await playPhase(stage, { lesson, phase: 'checkpoint', exercises: lesson.checkpoint.exercises, isActive })) return;

      // 4. Résultats, enregistrés en même temps que la fin de la séance.
      const summary = computeSummary(current(), lesson);
      recordLessonResult(lesson, summary, summary);
      collector.stop();
      offRewards();
      showResults(current());
    }, 0);

    return page;
  },
};

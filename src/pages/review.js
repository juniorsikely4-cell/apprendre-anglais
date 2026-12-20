/**
 * Révision : flashcards en répétition espacée et « Mes erreurs ».
 *
 * Adresses :
 *   #/revision          → tableau de bord de la révision
 *   #/revision/cartes   → session de flashcards du jour
 *   #/revision/erreurs  → reprise des exercices ratés
 */
import { h, icon } from '../core/dom.js';
import { localDateKey } from '../core/dates.js';
import { loadLesson } from '../core/content.js';
import { recordCardReview, resolveMistake } from '../core/learning.js';
import { progressBar } from '../components/progress-bar.js';
import { playExercise } from '../exercises/engine.js';
import { runFlashcards } from '../exercises/flashcards.js';
import { shuffle } from '../exercises/common.js';
import { t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';
import { BOX_COUNT, boxCounts, dueCardKeys } from '../srs/leitner.js';
import { stopSpeaking } from '../voice/tts.js';
import { collectRewards } from '../gamification/rewards.js';
import { rewardsSummary } from '../components/rewards-ui.js';

/** Nombre maximal de cartes par session (une révision courte est plus facile à tenir). */
const SESSION_SIZE = 20;
/** Nombre maximal d'erreurs reprises par session. */
const MISTAKES_SESSION_SIZE = 10;

/** Charge les leçons nécessaires une seule fois chacune. */
async function loadLessons(ids) {
  const unique = [...new Set(ids)];
  const lessons = await Promise.all(unique.map((id) => loadLesson(id)));
  return Object.fromEntries(unique.map((id, i) => [id, lessons[i]]));
}

function overview() {
  const state = store.get();
  const today = localDateKey();
  const cards = state.srs.cards;
  const total = Object.keys(cards).length;
  const due = dueCardKeys(cards, today).length;
  const counts = boxCounts(cards);
  const mistakes = state.srs.mistakes.length;

  return h('section', { class: 'page' },
    h('h1', {}, t('review.title')),
    h('p', { class: 'lead' }, t('review.intro')),

    h('section', { class: 'card', 'aria-labelledby': 'due-title' },
      h('h2', { id: 'due-title' }, icon('icons/ui/cards.svg'), t('review.dueTitle')),
      total === 0
        ? h('p', {}, t('review.noCards'))
        : [
          h('p', {}, due ? t('review.dueCount', { count: due }) : t('review.noDue')),
          due ? h('a', { class: 'btn btn--primary', href: href('/revision/cartes') }, t('review.start')) : null,
          h('h3', {}, t('review.boxes')),
          h('ul', { class: 'box-list' },
            Array.from({ length: BOX_COUNT }, (_, i) => i + 1).map((box) => h('li', {},
              h('span', { class: 'box-list__label' }, t('review.box', { number: box })),
              progressBar({ value: counts[box], max: total, label: t('review.box', { number: box }), showText: false }),
              h('span', { class: 'box-list__count' }, String(counts[box])),
            ))),
          h('p', { class: 'muted' }, t('review.boxHelp')),
        ],
    ),

    h('section', { class: 'card', 'aria-labelledby': 'mistakes-title' },
      h('h2', { id: 'mistakes-title' }, icon('icons/ui/target.svg'), t('review.mistakesTitle')),
      mistakes
        ? [h('p', {}, t('review.mistakesCount', { count: mistakes })), h('a', { class: 'btn btn--primary', href: href('/revision/erreurs') }, t('review.startMistakes'))]
        : h('p', {}, t('review.noMistakes')),
    ),
  );
}

function sessionShell(title) {
  const stage = h('div', { class: 'exercise-stage' });
  const page = h('section', { class: 'page exercise-page' },
    h('p', { class: 'breadcrumb' }, h('a', { href: href('/revision') }, `← ${t('review.title')}`)),
    h('h1', {}, title),
    stage,
  );
  return { page, stage };
}

function endScreen(stage, message, rewards = null) {
  stage.replaceChildren(h('div', { class: 'card interlude' },
    h('h2', { tabindex: '-1' }, message),
    rewards ? rewardsSummary(rewards) : null,
    h('a', { class: 'btn btn--primary', href: href('/revision') }, t('review.back')),
  ));
  stage.querySelector('h2').focus();
}

async function cardsSession(context) {
  const { page, stage } = sessionShell(t('review.dueTitle'));
  const keys = dueCardKeys(store.get().srs.cards, localDateKey()).slice(0, SESSION_SIZE);
  if (!keys.length) {
    endScreen(stage, t('review.noDue'));
    return page;
  }
  const lessons = await loadLessons(keys.map((k) => k.split(':')[0]));
  const cards = shuffle(keys.map((key) => {
    const [lessonId, vocabId] = key.split(':');
    const word = lessons[lessonId]?.vocabulary.find((v) => v.id === vocabId);
    return word ? { key, word, direction: Math.random() < 0.5 ? 'en-fr' : 'fr-en' } : null;
  }).filter(Boolean));

  const collector = collectRewards();
  context.onLeave(() => {
    stopSpeaking();
    collector.stop();
  });
  setTimeout(() => runFlashcards(stage, cards, {
    onCard: (card, known) => recordCardReview(card.key, known),
    onDone: (known) => endScreen(stage, t('review.sessionDone', { known, total: cards.length }), collector.stop()),
  }), 0);
  return page;
}

async function mistakesSession(context) {
  const { page, stage } = sessionShell(t('review.mistakesTitle'));
  const mistakes = store.get().srs.mistakes.slice(0, MISTAKES_SESSION_SIZE);
  if (!mistakes.length) {
    endScreen(stage, t('review.noMistakes'));
    return page;
  }
  const lessons = await loadLessons(mistakes.map((m) => m.lessonId));
  // On retrouve chaque exercice raté dans sa leçon (exercices ou bilan).
  const items = mistakes.map((m) => {
    const lesson = lessons[m.lessonId];
    const exercise = lesson && [...lesson.exercises, ...lesson.checkpoint.exercises].find((e) => e.id === m.exerciseId);
    return exercise ? { lesson, exercise } : null;
  }).filter(Boolean);

  let active = true;
  const collector = collectRewards();
  context.onLeave(() => {
    active = false;
    stopSpeaking();
    collector.stop();
  });

  setTimeout(async () => {
    let solved = 0;
    for (let i = 0; i < items.length; i++) {
      const { lesson, exercise } = items[i];
      const result = await playExercise(stage, exercise, { lesson, position: i + 1, total: items.length });
      if (!active) return;
      if (result.success) {
        solved += 1;
        resolveMistake(lesson.id, exercise.id);
      }
    }
    endScreen(stage, t('review.mistakesDone', { solved, total: items.length }), collector.stop());
  }, 0);
  return page;
}

export default {
  title: ({ path }) => (path.endsWith('/cartes') ? t('review.dueTitle') : path.endsWith('/erreurs') ? t('review.mistakesTitle') : t('review.title')),
  render(context) {
    if (context.path.endsWith('/cartes')) return cardsSession(context);
    if (context.path.endsWith('/erreurs')) return mistakesSession(context);
    return overview();
  },
};

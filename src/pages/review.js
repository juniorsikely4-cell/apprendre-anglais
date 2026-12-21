/**
 * Révision : flashcards en répétition espacée et « Mes erreurs ».
 *
 * Adresses :
 *   #/revision          → tableau de bord de la révision
 *   #/revision/cartes   → session de flashcards du jour
 *   #/revision/erreurs  → liste des questions ratées
 *   #/revision/erreurs/seance              → les refaire à la suite
 *   #/revision/erreurs/<leçon>/<exercice>  → en refaire une seule
 */
import { h, icon } from '../core/dom.js';
import { localDateKey } from '../core/dates.js';
import { loadExerciseSource, loadLesson } from '../core/content.js';
import { renderRichText } from '../core/rich-text.js';
import { forgetMistakes, recordCardReview, recordMistake, resolveMistake } from '../core/learning.js';
import { progressBar } from '../components/progress-bar.js';
import { playExercise } from '../exercises/engine.js';
import { runFlashcards } from '../exercises/flashcards.js';
import { shuffle } from '../exercises/common.js';
import { describeExercise } from '../exercises/summary.js';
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
async function loadLessons(ids, load = loadLesson) {
  const unique = [...new Set(ids)];
  const lessons = await Promise.all(unique.map((id) => load(id)));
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

  const cardsSection = h('section', { class: 'card', 'aria-labelledby': 'due-title' },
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
  );
  const mistakesSection = h('section', { class: 'card', 'aria-labelledby': 'mistakes-title' },
    h('h2', { id: 'mistakes-title' }, icon('icons/ui/target.svg'), t('review.mistakesTitle')),
    mistakes
      ? [h('p', {}, t('review.mistakesCount', { count: mistakes })), h('a', { class: 'btn btn--primary', href: href('/revision/erreurs') }, t('review.openMistakes'))]
      : h('p', {}, t('review.noMistakes')),
  );

  return h('section', { class: 'page' },
    h('h1', {}, t('review.title')),
    h('p', { class: 'lead' }, t('review.intro')),
    // Ce qui est faisable maintenant vient en premier.
    mistakes && !due ? [mistakesSection, cardsSection] : [cardsSection, mistakesSection],
  );
}

function sessionShell(title, back = { path: '/revision', label: t('review.title') }) {
  const stage = h('div', { class: 'exercise-stage' });
  const page = h('section', { class: 'page exercise-page' },
    h('p', { class: 'breadcrumb' }, h('a', { href: href(back.path) }, `← ${back.label}`)),
    h('h1', {}, title),
    stage,
  );
  return { page, stage };
}

function endScreen(stage, message, rewards = null, back = { path: '/revision', label: t('review.back') }) {
  stage.replaceChildren(h('div', { class: 'card interlude' },
    h('h2', { tabindex: '-1' }, message),
    rewards ? rewardsSummary(rewards) : null,
    h('a', { class: 'btn btn--primary', href: href(back.path) }, back.label),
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

/**
 * Retrouve chaque question ratée dans son contenu. Une question qui n'existe
 * plus (leçon réécrite depuis) est retirée de la liste.
 */
async function resolveItems(mistakes) {
  const sources = await loadLessons(mistakes.map((m) => m.lessonId), loadExerciseSource);
  const items = mistakes.map((mistake) => {
    const lesson = sources[mistake.lessonId];
    return { mistake, lesson, exercise: lesson?.allExercises.find((e) => e.id === mistake.exerciseId) };
  });
  const gone = items.filter((i) => !i.exercise).map((i) => i.mistake);
  if (gone.length) forgetMistakes(gone);
  return items.filter((i) => i.exercise);
}

/** Une ou plusieurs lignes de texte : paragraphe ou liste. */
function lines(list, lang) {
  return list.length > 1
    ? h('ul', { lang }, list.map((line) => h('li', {}, line)))
    : h('p', { lang, class: 'mistake__line' }, list[0]);
}

/** Ce que l'élève avait répondu. */
function givenAnswer(mistake) {
  if (mistake.skipped) return h('p', { class: 'mistake__line' }, t('review.noAnswer'));
  if (!mistake.answer?.length) return h('p', { class: 'mistake__line muted' }, t('review.oldAnswer'));
  return lines(mistake.answer);
}

function mistakeCard({ mistake, lesson, exercise }, index) {
  const { question, expected, expectedLang, explanation } = describeExercise(exercise, mistake.answer);
  const titleId = `mistake-${index}`;
  return h('li', { class: 'card mistake', 'aria-labelledby': titleId, dataset: { exerciseId: exercise.id } },
    h('p', { class: 'mistake__source' }, lesson.title,
      mistake.count > 1 ? h('span', { class: 'tag tag--started' }, t('review.missedTimes', { count: mistake.count })) : null),
    h('h2', { class: 'mistake__question', id: titleId }, question[0]),
    question.slice(1).map((line) => h('p', { class: 'mistake__line' }, line)),
    h('p', { class: 'mistake__label' }, t('review.yourAnswer')),
    givenAnswer(mistake),
    h('a', { class: 'btn btn--primary', href: href(`/revision/erreurs/${mistake.lessonId}/${mistake.exerciseId}`), 'aria-describedby': titleId },
      icon('icons/ui/rotate.svg'), t('review.retryOne')),
    // Fermé au départ : on peut refaire la question sans voir la réponse.
    h('details', { class: 'mistake__solution' },
      h('summary', {}, t('review.reveal')),
      expected.length ? [h('p', { class: 'mistake__label' }, t('review.expected')), lines(expected, expectedLang)] : null,
      h('p', { class: 'mistake__label' }, t('review.explanation')),
      h('div', { class: 'rich-text' }, renderRichText(explanation)),
    ),
  );
}

/** Liste des questions ratées, les plus récentes d'abord. */
async function mistakesList() {
  const items = (await resolveItems([...store.get().srs.mistakes])).reverse();
  return h('section', { class: 'page' },
    h('p', { class: 'breadcrumb' }, h('a', { href: href('/revision') }, `← ${t('review.title')}`)),
    h('h1', {}, t('review.mistakesTitle')),
    items.length
      ? [
        h('p', { class: 'lead' }, t('review.listIntro')),
        items.length > 1 ? h('p', {}, h('a', { class: 'btn btn--secondary', href: href('/revision/erreurs/seance') }, t('review.startMistakes'))) : null,
        h('ul', { class: 'mistake-list' }, items.map(mistakeCard)),
      ]
      : h('div', { class: 'card' }, h('p', {}, t('review.noMistakes')), h('a', { class: 'btn btn--primary', href: href('/tableau-de-bord') }, t('nav.dashboard'))),
  );
}

/** Refaire des questions ratées : toutes à la suite, ou une seule. */
async function mistakesSession(context, only = null) {
  const back = { path: '/revision/erreurs', label: t('review.mistakesTitle') };
  const backButton = { path: back.path, label: t('review.backToMistakes') };
  const { page, stage } = sessionShell(only ? t('review.retryOne') : t('review.mistakesTitle'), back);
  const wanted = only
    ? store.get().srs.mistakes.filter((m) => m.lessonId === only.lesson && m.exerciseId === only.exercise)
    : store.get().srs.mistakes.slice(-MISTAKES_SESSION_SIZE).reverse();
  const items = await resolveItems(wanted);
  if (!items.length) {
    endScreen(stage, t('review.noMistakes'), null, backButton);
    return page;
  }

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
      if (!active) return;
      const { lesson, exercise } = items[i];
      await playExercise(stage, exercise, {
        lesson, position: i + 1, total: items.length,
        // Enregistré dès la validation, comme dans une leçon.
        onResult: (result) => {
          if (result.success) {
            solved += 1;
            resolveMistake(lesson.id, exercise.id);
          } else {
            recordMistake(lesson.id, exercise.id, result);
          }
        },
      });
      if (!active) return;
    }
    const message = only ? t(solved ? 'review.solvedOne' : 'review.stillWrong') : t('review.mistakesDone', { solved, total: items.length });
    endScreen(stage, message, collector.stop(), backButton);
  }, 0);
  return page;
}

export default {
  title: ({ path }) => (path.endsWith('/cartes') ? t('review.dueTitle') : path.includes('/erreurs') ? t('review.mistakesTitle') : t('review.title')),
  render(context) {
    const { path, params } = context;
    if (path.endsWith('/cartes')) return cardsSession(context);
    if (path.endsWith('/erreurs')) return mistakesList();
    if (path.endsWith('/erreurs/seance')) return mistakesSession(context);
    if (params.exercise) return mistakesSession(context, params);
    return overview();
  },
};

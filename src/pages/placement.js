/**
 * Test de niveau : des questions qui s'adaptent aux réponses. Leur nombre
 * dépend du parcours de l'élève : il est calculé, voir remainingQuestions().
 * Les questions sont dans content/placement/questions.json, l'algorithme
 * dans core/placement.js. Pas de correction pendant le test (on ne veut pas
 * stresser l'apprenant) : le bilan est donné à la fin.
 */
import bank from '../../content/placement/questions.json';
import { h, icon, uid } from '../core/dom.js';
import { getActivities, getLessonsOfModule, getModules } from '../core/content.js';
import {
  LEVELS, answerQuestion, createPlacement, estimateLevel, hasLessonsAt, isPlacementConfirmed, isReliable, nextQuestion,
  plannedModulesFor, progressPercent, recommendedLesson, remainingQuestions, scoresByLevel,
} from '../core/placement.js';
import { audioButton } from '../components/audio-button.js';
import { progressBar } from '../components/progress-bar.js';
import { shuffle } from '../exercises/common.js';
import { formatDate, t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';
import { stopSpeaking } from '../voice/tts.js';

/** Déplace le focus sur le titre de l'écran (utile au clavier et au lecteur d'écran). */
function focusTitle(container) {
  container.querySelector('[tabindex="-1"]')?.focus();
}

/** Écran d'accueil du test. */
function introScreen(container, previous) {
  const start = h('button', { class: 'btn btn--primary btn--large', type: 'button', onclick: () => questionScreen(container, createPlacement()) },
    previous ? t('placement.restart') : t('placement.start'));
  container.replaceChildren(h('section', { class: 'page' },
    h('h1', { tabindex: '-1' }, t('placement.title')),
    h('p', { class: 'lead' }, t('placement.intro', remainingQuestions(createPlacement(), bank.questions))),
    h('ul', {}, t('placement.rules').map((rule) => h('li', {}, rule))),
    previous ? h('div', { class: 'card card--notice' },
      icon('icons/ui/target.svg', 'icon--large'),
      h('p', {}, t(isPlacementConfirmed(previous) ? 'placement.previous' : 'placement.previousUnconfirmed', { level: previous.level, date: formatDate(previous.date) })),
    ) : null,
    h('div', { class: 'button-row' }, start),
  ));
  focusTitle(container);
}

/** Ce qui reste après la question affichée. */
function remainingText({ min, max }) {
  if (max === 1) return t('placement.last');
  if (min === 1) return t('placement.maybeLast', { max: max - 1 });
  if (min === max) return t('placement.leftExact', { count: min - 1 });
  return t('placement.left', { min: min - 1, max: max - 1 });
}

/** Une question. */
function questionScreen(container, state, previousPercent = 0) {
  const question = nextQuestion(state, bank.questions);
  if (!question) {
    resultScreen(container, state);
    return;
  }
  const number = state.answers.length + 1;
  const remaining = remainingQuestions(state, bank.questions);
  const percent = progressPercent(state.answers.length, remaining, previousPercent);
  const name = uid('placement');
  const choices = shuffle(question.choices).map((choice) => {
    const id = uid('choice');
    const input = h('input', { type: 'radio', name, id });
    return { choice, input, row: h('div', { class: 'choice' }, input, h('label', { for: id }, choice.text)) };
  });
  const status = h('p', { class: 'form-status', role: 'status' });

  const submit = (skip = false) => {
    const selected = choices.find((c) => c.input.checked);
    if (!skip && !selected) {
      status.textContent = t('placement.chooseOne');
      choices[0].input.focus();
      return;
    }
    stopSpeaking();
    questionScreen(container, answerQuestion(state, question, Boolean(selected?.choice.correct) && !skip, skip), percent);
  };

  container.replaceChildren(h('section', { class: 'page placement' },
    h('h1', { class: 'visually-hidden' }, t('placement.title')),
    progressBar({ value: percent, max: 100, label: t('placement.progress'), showText: false }),
    h('h2', { tabindex: '-1' }, t('placement.questionNumber', { number })),
    h('p', { class: 'muted' }, remainingText(remaining)),
    question.listen ? h('div', { class: 'placement__listen' },
      h('p', {}, t('placement.listenFirst')),
      audioButton(question.listen, { compact: false, label: t('placement.listen') }),
    ) : null,
    h('form', {
      onsubmit: (event) => {
        event.preventDefault();
        submit();
      },
    },
    h('fieldset', { class: 'choices' },
      h('legend', { class: 'exercise__prompt', lang: /[«»éèàç]/.test(question.prompt) ? 'fr' : 'en' }, question.prompt),
      choices.map((c) => c.row),
    ),
    status,
    h('div', { class: 'button-row' },
      h('button', { class: 'btn btn--primary', type: 'submit' }, t('placement.next')),
      h('button', { class: 'btn btn--secondary', type: 'button', onclick: () => submit(true) }, t('placement.dontKnow')),
    ),
    ),
  ));
  focusTitle(container);
}

/**
 * Suite conseillée. S'il existe des leçons au niveau estimé (A1, A2
 * aujourd'hui) : l'une d'elles. Sinon : l'état réel des parcours à ce niveau
 * et une activité utilisable tout de suite. Tout est calculé depuis le
 * contenu : publier une leçon B1 suffit à changer ce conseil.
 */
function adviceCard(level) {
  const content = { modules: getModules(), lessonsOfModule: getLessonsOfModule };
  const lesson = recommendedLesson(store.get(), level, content);
  const activity = getActivities().find((a) => a.level === level);
  const advanced = !hasLessonsAt(level, content) && activity;
  const lessonLink = (primary, label) => (lesson
    ? h('a', { class: ['btn', primary ? 'btn--primary btn--large' : 'btn--secondary'], href: href(`/lecon/${lesson.id}`) }, label)
    : null);
  const seeAll = h('a', { class: ['btn', lesson || advanced ? 'btn--secondary' : 'btn--primary'], href: href('/parcours') }, t('placement.seeAll'));

  if (advanced) {
    return h('section', { class: 'card next-step', 'aria-labelledby': 'reco-title' },
      h('h2', { id: 'reco-title' }, t('placement.advancedTitle', { level })),
      h('p', {}, t('placement.advancedNone', { level, modules: plannedModulesFor(level, content).map((m) => m.title).join(', ') })),
      h('p', {}, t('placement.advancedNow', { level })),
      h('div', { class: 'button-row' },
        h('a', { class: 'btn btn--primary btn--large', href: href(`/activite/${activity.id}`) }, t('placement.startActivity', { title: activity.title, count: activity.duration })),
        lesson ? lessonLink(false, t('placement.consolidate', { level: lesson.level, title: lesson.title })) : null,
        seeAll,
      ),
    );
  }
  return h('section', { class: 'card next-step', 'aria-labelledby': 'reco-title' },
    h('h2', { id: 'reco-title' }, t('placement.recommendTitle')),
    h('p', {}, lesson ? t('placement.lessonAdvice', { title: lesson.title, level: lesson.level, count: lesson.duration }) : t('placement.allLessonsDone')),
    h('div', { class: 'button-row' }, lesson ? lessonLink(true, t('placement.startLesson', { title: lesson.title })) : null, seeAll),
  );
}

/** Bilan : niveau estimé, parcours conseillé, détail par niveau. */
function resultScreen(container, state) {
  const confirmed = isReliable(state.answers);
  const level = confirmed ? estimateLevel(state.answers) : 'A1';
  const scores = scoresByLevel(state.answers);
  store.update((s) => {
    s.progress.placement = { level, confirmed, date: new Date().toISOString(), scores };
  });

  const correct = state.answers.filter((a) => a.correct).length;

  container.replaceChildren(h('section', { class: 'page placement' },
    h('h1', { tabindex: '-1' }, t('placement.resultTitle')),
    h('div', { class: 'card placement__result' },
      confirmed
        ? [
          h('p', { class: 'placement__level' }, t('placement.yourLevel'), ' ', h('strong', {}, level)),
          h('p', {}, t(`placement.levels.${level}`)),
        ]
        : [
          h('p', { class: 'placement__level placement__level--unconfirmed' }, t('placement.unconfirmed')),
          h('p', {}, t(correct ? 'placement.unconfirmedFew' : 'placement.unconfirmedNone')),
        ],
      h('p', {}, t('placement.evaluates')),
      h('p', { class: 'field__help' }, t('placement.score', { correct, total: state.answers.length })),
    ),
    adviceCard(level),
    h('section', { class: 'card', 'aria-labelledby': 'detail-title' },
      h('h2', { id: 'detail-title' }, t('placement.detailTitle')),
      h('table', { class: 'placement__table', 'aria-labelledby': 'detail-title' },
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col' }, t('placement.colLevel')),
          h('th', { scope: 'col' }, t('placement.colResult')),
        )),
        h('tbody', {}, LEVELS.filter((l) => scores[l].asked).map((l) => h('tr', {},
          h('th', { scope: 'row' }, l),
          h('td', {}, t('placement.cell', { correct: scores[l].correct, asked: scores[l].asked })),
        ))),
      ),
      h('p', { class: 'field__help' }, t('placement.disclaimer')),
    ),
    h('button', { class: 'btn btn--secondary', type: 'button', onclick: () => introScreen(container, store.get().progress.placement) }, t('placement.restart')),
  ));
  focusTitle(container);
}

export default {
  title: () => t('placement.title'),
  render(context) {
    const container = h('div');
    introScreen(container, store.get().progress.placement);
    context.onLeave(stopSpeaking);
    return container;
  },
};

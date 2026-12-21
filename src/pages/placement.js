/**
 * Test de niveau : 20 questions au plus, qui s'adaptent aux réponses.
 * Les questions sont dans content/placement/questions.json, l'algorithme
 * dans core/placement.js. Pas de correction pendant le test (on ne veut pas
 * stresser l'apprenant) : le bilan est donné à la fin.
 */
import bank from '../../content/placement/questions.json';
import { h, icon, uid } from '../core/dom.js';
import { getLessonsOfModule, getModules } from '../core/content.js';
import {
  LEVELS, MAX_QUESTIONS, answerQuestion, createPlacement, estimateLevel, nextQuestion, recommendModules, scoresByLevel,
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
    h('p', { class: 'lead' }, t('placement.intro')),
    h('ul', {}, t('placement.rules').map((rule) => h('li', {}, rule))),
    previous ? h('div', { class: 'card card--notice' },
      icon('icons/ui/target.svg', 'icon--large'),
      h('p', {}, t('placement.previous', { level: previous.level, date: formatDate(previous.date) })),
    ) : null,
    h('div', { class: 'button-row' }, start),
  ));
  focusTitle(container);
}

/** Une question. */
function questionScreen(container, state) {
  const question = nextQuestion(state, bank.questions);
  if (!question) {
    resultScreen(container, state);
    return;
  }
  const number = state.answers.length + 1;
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
    questionScreen(container, answerQuestion(state, question, Boolean(selected?.choice.correct) && !skip));
  };

  container.replaceChildren(h('section', { class: 'page placement' },
    h('h1', { class: 'visually-hidden' }, t('placement.title')),
    progressBar({ value: number - 1, max: MAX_QUESTIONS, label: t('placement.progress'), showText: false }),
    h('h2', { tabindex: '-1' }, t('placement.questionNumber', { number, max: MAX_QUESTIONS })),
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
 * Leçon conseillée dans le parcours recommandé : la première leçon non
 * terminée dont le niveau ne dépasse pas le niveau estimé (sinon la
 * première non terminée). Toujours une leçon publiée, ou null.
 */
export function recommendLesson(progress, moduleId, level, lessonsOfModule) {
  const rank = LEVELS.indexOf(level);
  const open = lessonsOfModule(moduleId).filter((l) => progress.progress.lessons[l.id]?.status !== 'completed');
  return open.find((l) => LEVELS.indexOf(l.level) <= rank) ?? open[0] ?? null;
}

/** Bilan : niveau estimé, parcours conseillé, détail par niveau. */
function resultScreen(container, state) {
  const level = estimateLevel(state.answers);
  const scores = scoresByLevel(state.answers);
  store.update((s) => {
    s.progress.placement = { level, date: new Date().toISOString(), scores };
  });

  const modules = getModules();
  const { target, fallback } = recommendModules(level, modules, (id) => getLessonsOfModule(id).length);
  const correct = state.answers.filter((a) => a.correct).length;
  const lesson = recommendLesson(store.get(), (fallback ?? target).id, level, getLessonsOfModule);

  container.replaceChildren(h('section', { class: 'page placement' },
    h('h1', { tabindex: '-1' }, t('placement.resultTitle')),
    h('div', { class: 'card placement__result' },
      h('p', { class: 'placement__level' }, t('placement.yourLevel'), ' ', h('strong', {}, level)),
      h('p', {}, t(`placement.levels.${level}`)),
      h('p', { class: 'field__help' }, t('placement.score', { correct, total: state.answers.length })),
    ),
    h('section', { class: 'card', 'aria-labelledby': 'reco-title' },
      h('h2', { id: 'reco-title' }, t('placement.recommendTitle')),
      h('p', {}, t('placement.recommend', { module: target.title })),
      fallback
        ? h('p', {}, t('placement.comingSoon', { fallback: fallback.title }))
        : null,
      lesson ? h('p', {}, t('placement.lessonAdvice', { title: lesson.title, level: lesson.level })) : null,
      h('div', { class: 'button-row' },
        // Action principale : une leçon réellement disponible.
        lesson
          ? h('a', { class: 'btn btn--primary btn--large', href: href(`/lecon/${lesson.id}`) }, t('placement.startLesson', { title: lesson.title }))
          : null,
        h('a', { class: ['btn', lesson ? 'btn--secondary' : 'btn--primary'], href: href(`/parcours/${(fallback ?? target).id}`) },
          t('placement.goTo', { module: (fallback ?? target).title })),
        h('a', { class: 'btn btn--secondary', href: href('/parcours') }, t('placement.seeAll')),
      ),
    ),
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

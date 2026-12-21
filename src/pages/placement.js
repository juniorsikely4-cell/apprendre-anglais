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
  LEVELS, answerQuestion, audioUnavailable, countAnswers, createPlacement, isPlacementConfirmed, isReliable, nextQuestion,
  placementRecord, plannedModulesFor, progressPercent, provenLevel, recommendation, remainingQuestions, scoresByLevel, scoresBySkill,
  MAX_QUESTIONS,
} from '../core/placement.js';
import { progressBar } from '../components/progress-bar.js';
import { shuffle } from '../exercises/common.js';
import { formatDate, t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';
import { isTtsSupported, speak, stopSpeaking } from '../voice/tts.js';

/** Déplace le focus sur le titre de l'écran (utile au clavier et au lecteur d'écran). */
function focusTitle(container) {
  container.querySelector('[tabindex="-1"]')?.focus();
}

/** Écran d'accueil du test. */
function introScreen(container, previous) {
  const start = h('button', { class: 'btn btn--primary btn--large', type: 'button', onclick: () => questionScreen(container, createPlacement({ audio: isTtsSupported() })) },
    previous ? t('placement.restart') : t('placement.start'));
  container.replaceChildren(h('section', { class: 'page' },
    h('h1', { tabindex: '-1' }, t('placement.title')),
    h('p', { class: 'lead' }, t('placement.intro', { max: MAX_QUESTIONS })),
    h('ul', {}, t('placement.rules').map((rule) => h('li', {}, rule))),
    isTtsSupported() ? null : h('p', { class: 'mic-notice' }, icon('icons/ui/info.svg'), t('placement.noTts')),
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

/**
 * Zone d'écoute d'une question. L'élève n'est jamais bloqué ni pénalisé par
 * son appareil : si la lecture échoue (ou s'il ne peut pas écouter), il peut
 * remplacer la question ou lire la phrase.
 * @param {{ onReplace: Function, onRead: Function, hasReplacement: boolean }} actions
 *   hasReplacement : false si le niveau n'a plus d'autre question (le test se termine alors)
 */
function listenZone(question, { onReplace, onRead, hasReplacement }) {
  const message = h('p', { role: 'status' });
  const text = h('p', { class: 'placement__transcript', lang: 'en', hidden: true }, question.listen);
  const readButton = h('button', {
    class: 'btn btn--secondary', type: 'button',
    onclick: () => {
      stopSpeaking();
      text.hidden = false;
      readButton.remove();
      message.textContent = t('placement.readNote');
      onRead();
    },
  }, t('placement.readInstead'));
  const help = h('div', { class: 'placement__audio-help', hidden: true },
    message,
    h('div', { class: 'button-row' },
      h('button', { class: 'btn btn--primary', type: 'button', onclick: onReplace }, t(hasReplacement ? 'placement.replaceQuestion' : 'placement.skipToResult')),
      readButton),
    text);
  const cant = h('button', { class: 'btn btn--ghost btn--small', type: 'button', 'aria-expanded': 'false', onclick: () => openHelp('placement.cantListenText') }, t('placement.cantListen'));

  function openHelp(key) {
    message.textContent = t(key);
    help.hidden = false;
    cant.hidden = true;
  }
  const play = (slow) => h('button', {
    class: 'btn btn--audio btn--secondary', type: 'button',
    onclick: async () => {
      if (!await speak(question.listen, { rate: slow ? 0.7 : undefined })) openHelp('placement.audioFailed');
    },
  }, icon(slow ? 'icons/ui/volume-slow.svg' : 'icons/ui/volume.svg'), h('span', {}, t(slow ? 'voice.listenSlow' : 'placement.listen')));

  return h('div', { class: 'placement__listen' },
    h('p', {}, t('placement.listenFirst')),
    h('div', { class: 'button-row' }, play(false), play(true), cant),
    help);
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
  let read = false; // phrase lue à l'écran au lieu d'être écoutée
  const name = uid('placement');
  const choices = shuffle(question.choices).map((choice) => {
    const id = uid('choice');
    const input = h('input', { type: 'radio', name, id });
    return { choice, input, row: h('div', { class: 'choice' }, input, h('label', { for: id }, choice.text)) };
  });
  const status = h('p', { class: 'form-status', role: 'status' });

  const submit = (skipped = false) => {
    const selected = choices.find((c) => c.input.checked);
    if (!skipped && !selected) {
      status.textContent = t('placement.chooseOne');
      choices[0].input.focus();
      return;
    }
    stopSpeaking();
    const correct = !skipped && Boolean(selected.choice.correct);
    questionScreen(container, answerQuestion(state, question, correct, { skipped, read }), percent);
  };

  container.replaceChildren(h('section', { class: 'page placement' },
    h('h1', { class: 'visually-hidden' }, t('placement.title')),
    progressBar({ value: percent, max: 100, label: t('placement.progress'), showText: false }),
    h('h2', { tabindex: '-1' }, t('placement.questionNumber', { number })),
    h('p', { class: 'muted' }, remainingText(remaining)),
    question.listen ? listenZone(question, {
      onReplace: () => {
        stopSpeaking();
        questionScreen(container, audioUnavailable(state, question), percent);
      },
      onRead: () => { read = true; },
      hasReplacement: Boolean(nextQuestion(audioUnavailable(state, question), bank.questions)),
    }) : null,
    h('form', {
      onsubmit: (event) => {
        event.preventDefault();
        submit();
      },
    },
    h('fieldset', { class: 'choices' },
      h('legend', { class: 'exercise__prompt', lang: /[«»éèàç]|Quel|Que /.test(question.prompt) ? 'fr' : 'en' }, question.prompt),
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
function adviceCard(level, { kind, lesson, activity }, content) {
  const lessonLink = (primary, label) => h('a', { class: ['btn', primary ? 'btn--primary btn--large' : 'btn--secondary'], href: href(`/lecon/${lesson.id}`) }, label);
  const seeAll = h('a', { class: ['btn', kind === 'none' ? 'btn--primary' : 'btn--secondary'], href: href('/parcours') }, t('placement.seeAll'));

  if (kind === 'activity') {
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

/** Tableau « réussies sur posées ». */
function scoreTable(titleId, column, rows) {
  return h('table', { class: 'placement__table', 'aria-labelledby': titleId },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, column), h('th', { scope: 'col' }, t('placement.colResult')))),
    h('tbody', {}, rows.map(([label, { correct, asked }]) => h('tr', {},
      h('th', { scope: 'row' }, label),
      h('td', {}, t('placement.cell', { correct, asked })),
    ))),
  );
}

/** Bilan : niveau estimé (ou à confirmer), suite conseillée, détail. */
function resultScreen(container, state) {
  const confirmed = isReliable(state.answers);
  const level = confirmed ? provenLevel(state.answers) : null;
  const content = { modules: getModules(), lessonsOfModule: getLessonsOfModule };
  const advice = recommendation(store.get(), level, content, getActivities());
  store.update((s) => {
    s.progress.placement = placementRecord(state, advice);
  });

  const scores = scoresByLevel(state.answers);
  const skills = scoresBySkill(state.answers);
  const counts = countAnswers(state);
  const listened = Boolean(skills.listening);
  const counted = ['correct', 'wrong', 'dontKnow', 'noAudio'].filter((key) => key !== 'noAudio' || counts.noAudio);

  container.replaceChildren(h('section', { class: 'page placement' },
    progressBar({ value: 100, max: 100, label: t('placement.progress'), showText: false }),
    h('p', { class: 'muted' }, t('placement.finished', { count: state.answers.length })),
    h('h1', { tabindex: '-1' }, t('placement.resultTitle')),
    h('div', { class: 'card placement__result' },
      confirmed
        ? [
          h('p', { class: 'placement__level' }, t('placement.yourLevel'), ' ', h('strong', {}, level)),
          h('p', {}, t(`placement.levels.${level}`)),
        ]
        : [
          h('p', { class: 'placement__level placement__level--unconfirmed' }, t('placement.unconfirmed')),
          h('p', {}, t(!counts.correct ? 'placement.unconfirmedNone' : provenLevel(state.answers) ? 'placement.unconfirmedFew' : 'placement.unconfirmedLow')),
        ],
      skills.listening ? h('p', {}, t('placement.listeningResult', skills.listening)) : null,
      skills.reading ? h('p', {}, t('placement.readingResult', skills.reading)) : null,
      h('p', {}, t(listened ? 'placement.evaluates' : 'placement.evaluatesNoAudio')),
    ),
    adviceCard(level, advice, content),
    h('section', { class: 'card', 'aria-labelledby': 'detail-title' },
      h('h2', { id: 'detail-title' }, t('placement.detailTitle')),
      h('ul', {}, counted.map((key) => h('li', {}, t(`placement.counts.${key}`, { count: counts[key] })))),
      h('h3', { id: 'skills-title' }, t('placement.skillsTitle')),
      scoreTable('skills-title', t('placement.colSkill'), ['grammar', 'vocabulary', 'listening', 'reading'].filter((k) => skills[k]).map((k) => [t(`placement.skills.${k}`), skills[k]])),
      h('h3', { id: 'levels-title' }, t('placement.levelsTitle')),
      scoreTable('levels-title', t('placement.colLevel'), LEVELS.filter((l) => scores[l].asked).map((l) => [l, scores[l]])),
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

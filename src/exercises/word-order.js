/**
 * Remettre les mots dans l'ordre.
 *
 * Les mots sont des BOUTONS (et non des éléments à glisser-déposer) :
 * ils fonctionnent au doigt, à la souris, au clavier et avec un lecteur
 * d'écran. Toucher un mot de la réserve l'ajoute à la phrase ; toucher un
 * mot de la phrase le renvoie dans la réserve.
 */
import { h } from '../core/dom.js';
import { normalize } from '../core/answer-matcher.js';
import { t } from '../i18n/i18n.js';
import { audioButton } from '../components/audio-button.js';
import { checkButton, feedbackBox, instructionFor, lock, modelLine, shuffle } from './common.js';

export default function render(exercise, ctx) {
  const correctSentence = exercise.words.join(' ');
  const accepted = [exercise.words, ...(exercise.alternatives ?? [])].map((words) => normalize(words.join(' ')));

  // Chaque jeton garde son rang d'origine dans la réserve (un mot peut apparaître deux fois).
  let tokens = [...exercise.words, ...(exercise.distractors ?? [])].map((word, id) => ({ id, word, placed: false }));
  // On évite de présenter les mots déjà dans le bon ordre.
  for (let attempt = 0; attempt < 10; attempt++) {
    tokens = shuffle(tokens);
    if (tokens.map((tk) => tk.word).join(' ') !== correctSentence) break;
  }
  let answer = []; // jetons placés, dans l'ordre choisi

  const bank = h('div', { class: 'word-bank', role: 'group', 'aria-label': t('exercise.wordOrder.bank') });
  const line = h('div', { class: 'word-line', role: 'group', 'aria-label': t('exercise.wordOrder.answer') });
  const live = h('p', { class: 'visually-hidden', 'aria-live': 'polite' });
  let locked = false;

  function draw(focusTarget) {
    bank.replaceChildren(...tokens.filter((tk) => !tk.placed).map((tk) => h('button', {
      class: 'word-token', type: 'button', lang: 'en', dataset: { id: tk.id },
      'aria-label': t('exercise.wordOrder.add', { word: tk.word }),
      onclick: () => place(tk),
    }, tk.word)));
    line.replaceChildren(...(answer.length
      ? answer.map((tk) => h('button', {
        class: 'word-token word-token--placed', type: 'button', lang: 'en', dataset: { id: tk.id },
        'aria-label': t('exercise.wordOrder.remove', { word: tk.word }),
        onclick: () => unplace(tk),
      }, tk.word))
      : [h('span', { class: 'word-line__empty' }, t('exercise.wordOrder.emptyAnswer'))]));
    if (locked) {
      lock(bank);
      lock(line);
    }
    // Le focus ne doit pas se perdre quand le bouton cliqué disparaît.
    (focusTarget?.() ?? bank.querySelector('button') ?? line.querySelector('button'))?.focus();
  }

  function place(token) {
    const index = [...bank.children].findIndex((b) => Number(b.dataset.id) === token.id);
    token.placed = true;
    answer.push(token);
    live.textContent = answer.map((tk) => tk.word).join(' ');
    draw(() => bank.children[index] ?? bank.children[index - 1] ?? null);
  }

  function unplace(token) {
    const index = answer.indexOf(token);
    token.placed = false;
    answer = answer.filter((tk) => tk !== token);
    live.textContent = answer.map((tk) => tk.word).join(' ');
    draw(() => line.querySelectorAll('button')[index] ?? line.querySelectorAll('button')[index - 1] ?? null);
  }

  const finish = (skipped = false) => {
    locked = true;
    const given = answer.map((tk) => tk.word).join(' ');
    const success = !skipped && accepted.includes(normalize(given));
    draw(() => null);
    ctx.feedback.replaceChildren(feedbackBox({
      status: skipped ? 'skipped' : success ? 'correct' : 'wrong',
      children: [
        modelLine(t('exercise.modelAnswer'), correctSentence, 'en'),
        audioButton(correctSentence, { compact: false }),
        exercise.translation ? h('p', { class: 'muted' }, exercise.translation) : null,
      ],
      explanation: exercise.explanation,
    }));
    ctx.complete({ success, score: success ? 1 : 0, skipped, answer: skipped ? [] : given });
  };

  const check = () => {
    if (!answer.length) {
      ctx.feedback.replaceChildren(feedbackBox({ status: 'info', children: [h('p', {}, t('exercise.wordOrder.emptyAnswer'))] }));
      return;
    }
    finish();
  };

  ctx.actions.append(checkButton(check));
  draw(() => null);

  return {
    element: h('div', { class: 'exercise-word-order' },
      h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, 'word_order')),
      exercise.translation ? h('p', { class: 'exercise__prompt' }, exercise.translation) : null,
      h('p', { class: 'word-area-label', 'aria-hidden': 'true' }, t('exercise.wordOrder.answer')),
      line,
      h('p', { class: 'word-area-label', 'aria-hidden': 'true' }, t('exercise.wordOrder.bank')),
      bank,
      live,
    ),
    giveUp: () => finish(true),
    focus: () => bank.querySelector('button')?.focus(),
  };
}

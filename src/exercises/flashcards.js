/**
 * Flashcards : une carte montre un mot (en anglais ou en français), on la
 * retourne pour voir la réponse, puis on dit honnêtement si on savait.
 *
 * Ce composant sert à deux endroits :
 *   - comme exercice dans une leçon (type « flashcards ») ;
 *   - dans la page Révision, pour la répétition espacée (voir srs/leitner.js),
 *     via la fonction runFlashcards() exportée ci-dessous.
 */
import { h, icon } from '../core/dom.js';
import { assetUrl } from '../core/content.js';
import { t } from '../i18n/i18n.js';
import { audioButton } from '../components/audio-button.js';
import { feedbackBox, instructionFor, shuffle } from './common.js';

/**
 * Affiche une série de cartes dans `container`.
 * @param {HTMLElement} container
 * @param {Array<{key: string, word: object, direction: 'en-fr'|'fr-en'}>} cards
 * @param {Function} onCard  appelée après chaque carte : onCard(card, known)
 * @param {Function} onDone  appelée à la fin : onDone(knownCount)
 */
export function runFlashcards(container, cards, { onCard, onDone }) {
  let index = 0;
  let known = 0;

  function show() {
    if (index >= cards.length) {
      onDone(known);
      return;
    }
    const card = cards[index];
    const { word } = card;
    const englishFirst = card.direction === 'en-fr';
    const front = englishFirst
      ? h('p', { class: 'flashcard__word', lang: 'en' }, word.en)
      : h('p', { class: 'flashcard__word' }, word.fr);
    const back = h('div', { class: 'flashcard__back', hidden: true },
      englishFirst ? h('p', { class: 'flashcard__answer' }, word.fr) : h('p', { class: 'flashcard__answer', lang: 'en' }, word.en),
      word.ipa ? h('p', { class: 'vocab__ipa' }, word.ipa) : null,
      word.example ? h('p', { class: 'muted' }, h('span', { lang: 'en' }, word.example.en), h('br'), word.example.fr) : null,
    );
    const grade = h('div', { class: 'button-row flashcard__grade', hidden: true },
      h('button', { class: 'btn btn--primary', type: 'button', onclick: () => answer(true) }, icon('icons/ui/check.svg'), t('exercise.flashcards.known')),
      h('button', { class: 'btn btn--secondary', type: 'button', onclick: () => answer(false) }, icon('icons/ui/x.svg'), t('exercise.flashcards.unknown')),
    );
    const flip = h('button', {
      class: 'btn btn--primary btn--large', type: 'button',
      onclick: () => {
        back.hidden = false;
        grade.hidden = false;
        flip.hidden = true;
        cardEl.classList.add('flashcard--flipped');
        grade.querySelector('button').focus();
      },
    }, icon('icons/ui/rotate.svg'), t('exercise.flashcards.flip'));

    const cardEl = h('div', { class: 'flashcard' },
      word.image ? h('img', { src: assetUrl(word.image.src), alt: word.image.alt, width: 72, height: 72 }) : null,
      front,
      englishFirst ? audioButton(word.en) : null,
      back,
    );

    function answer(isKnown) {
      if (isKnown) known += 1;
      onCard?.(card, isKnown);
      index += 1;
      show();
    }

    container.replaceChildren(
      h('p', { class: 'muted', 'aria-live': 'polite' }, t('exercise.flashcards.card', { current: index + 1, total: cards.length })),
      cardEl,
      flip,
      grade,
    );
    // Après retournement d'une carte français → anglais, on peut écouter le mot.
    if (!englishFirst) back.append(audioButton(word.en, { compact: false }) ?? '');
    if (index > 0) flip.focus();
  }

  show();
}

export default function render(exercise, ctx) {
  const vocabulary = exercise.cards === 'all'
    ? ctx.lesson.vocabulary
    : exercise.cards.map((id) => ctx.lesson.vocabulary.find((v) => v.id === id)).filter(Boolean);
  const direction = exercise.direction ?? 'both';
  const cards = shuffle(vocabulary).map((word, i) => ({
    key: word.id,
    word,
    direction: direction === 'both' ? (i % 2 === 0 ? 'en-fr' : 'fr-en') : direction,
  }));

  const stage = h('div', { class: 'flashcards' });
  let done = false;
  const finish = (known, skipped = false) => {
    if (done) return;
    done = true;
    ctx.clearActions();
    const score = skipped ? 0 : known / cards.length;
    stage.replaceChildren();
    ctx.feedback.replaceChildren(feedbackBox({ status: skipped ? 'skipped' : score >= 0.7 ? 'correct' : 'almost', children: [h('p', {}, `${known} / ${cards.length}`)] }));
    // Les flashcards sont un entraînement : toujours comptées comme réussies, sauf abandon.
    ctx.complete({ success: !skipped, score, skipped });
  };

  queueMicrotask(() => runFlashcards(stage, cards, { onDone: (known) => finish(known) }));

  return {
    element: h('div', { class: 'exercise-flashcards' },
      h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, 'flashcards')),
      stage,
    ),
    giveUp: () => finish(0, true),
    focus: () => stage.querySelector('button')?.focus(),
  };
}

/**
 * Associer : mot anglais ↔ traduction, ou mot anglais ↔ image.
 *
 * Fonctionnement : on choisit un élément dans une colonne, puis son
 * correspondant dans l'autre. Une bonne paire se verrouille avec un numéro
 * (visible pour tous, pas seulement une couleur) ; une erreur est comptée.
 * Tout se fait avec des boutons : compatible clavier et lecteur d'écran.
 */
import { h, icon } from '../core/dom.js';
import { assetUrl } from '../core/content.js';
import { t } from '../i18n/i18n.js';
import { feedbackBox, instructionFor, shuffle } from './common.js';

/** Part des paires à réussir sans erreur pour que l'exercice soit réussi. */
const SUCCESS_SCORE = 0.75;

export default function render(exercise, ctx) {
  const imageMode = exercise.mode === 'image';
  const pairs = exercise.pairs.map((pair, index) => ({ ...pair, index, matched: false }));
  const leftItems = shuffle(pairs);
  const rightItems = shuffle(pairs);
  let selected = null; // { side: 'left' | 'right', pair }
  let mistakes = 0;
  const wrongPairs = new Set(); // paires fausses essayées, pour « Mes erreurs »
  let matchedCount = 0;
  let finished = false;

  const live = h('p', { class: 'matching__live', 'aria-live': 'polite' });
  const mistakesText = h('p', { class: 'muted' }, t('exercise.matching.mistakes', { count: 0 }));

  const rightLabel = (pair) => (imageMode ? pair.image.alt : pair.fr);

  const makeButton = (side, pair) => {
    const content = side === 'left'
      ? h('span', { lang: 'en' }, pair.en)
      : imageMode
        ? h('img', { src: assetUrl(pair.image.src), alt: pair.image.alt, width: 64, height: 64 })
        : h('span', {}, pair.fr);
    const badge = h('span', { class: 'match-badge', 'aria-hidden': 'true' });
    const button = h('button', {
      class: ['match-item', imageMode && side === 'right' ? 'match-item--image' : ''],
      type: 'button', 'aria-pressed': 'false',
      onclick: () => choose(side, pair),
    }, badge, content);
    pair[`${side}Button`] = button;
    pair[`${side}Badge`] = badge;
    return button;
  };

  const leftColumn = h('div', { class: 'match-column', role: 'group', 'aria-label': t('exercise.matching.left') },
    leftItems.map((p) => makeButton('left', p)));
  const rightColumn = h('div', { class: 'match-column', role: 'group', 'aria-label': imageMode ? t('exercise.matching.rightImage') : t('exercise.matching.right') },
    rightItems.map((p) => makeButton('right', p)));

  function setSelected(next) {
    if (selected) selected.pair[`${selected.side}Button`].setAttribute('aria-pressed', 'false');
    selected = next;
    if (selected) selected.pair[`${selected.side}Button`].setAttribute('aria-pressed', 'true');
  }

  function markMatched(pair) {
    pair.matched = true;
    matchedCount += 1;
    for (const side of ['left', 'right']) {
      const button = pair[`${side}Button`];
      button.disabled = true;
      button.setAttribute('aria-pressed', 'false');
      button.classList.add('match-item--matched');
      pair[`${side}Badge`].textContent = String(matchedCount);
    }
    // Le lecteur d'écran entend la paire complète sur le bouton de gauche.
    pair.leftButton.setAttribute('aria-label', `${pair.en} : ${t('exercise.matching.matched')} ${rightLabel(pair)}`);
  }

  function choose(side, pair) {
    if (finished || pair.matched) return;
    if (!selected || selected.side === side) {
      setSelected({ side, pair });
      return;
    }
    const left = side === 'left' ? pair : selected.pair;
    const right = side === 'right' ? pair : selected.pair;
    setSelected(null);
    if (left === right) {
      markMatched(left);
      live.textContent = t('exercise.matching.goodPair', { left: left.en, right: rightLabel(right) });
      if (matchedCount === pairs.length) finish(false);
      else (leftColumn.querySelector('button:not(:disabled)') ?? rightColumn.querySelector('button:not(:disabled)'))?.focus();
    } else {
      mistakes += 1;
      wrongPairs.add(`${left.en} = ${rightLabel(right)}`);
      mistakesText.textContent = t('exercise.matching.mistakes', { count: mistakes });
      live.textContent = t('exercise.matching.wrongPair', { left: left.en, right: rightLabel(right) });
      // Petite secousse visuelle (désactivée si les animations sont coupées).
      for (const b of [left.leftButton, right.rightButton]) {
        b.classList.remove('match-item--wrong');
        void b.offsetWidth; // relance l'animation
        b.classList.add('match-item--wrong');
      }
    }
  }

  function finish(skipped) {
    finished = true;
    if (skipped) {
      for (const pair of pairs) if (!pair.matched) markMatched(pair);
    }
    const score = skipped ? 0 : Math.max(0, 1 - mistakes / pairs.length);
    const success = !skipped && score >= SUCCESS_SCORE;
    ctx.feedback.replaceChildren(feedbackBox({
      status: skipped ? 'skipped' : success ? 'correct' : 'wrong',
      children: [
        h('ul', { class: 'match-summary' }, pairs.map((p) => h('li', {}, h('span', { lang: 'en' }, p.en), ' = ', rightLabel(p)))),
      ],
      explanation: exercise.explanation,
    }));
    ctx.complete({ success, score, skipped, answer: [...wrongPairs] });
  }

  return {
    element: h('div', { class: 'exercise-matching' },
      h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, `matching_${exercise.mode}`)),
      h('p', { class: 'muted' }, icon('icons/ui/info.svg'), ' ', t('exercise.matching.instructionsKeyboard')),
      h('div', { class: ['match-grid', imageMode ? 'match-grid--image' : ''] }, leftColumn, rightColumn),
      live,
      mistakesText,
    ),
    giveUp: () => finish(true),
    focus: () => leftColumn.querySelector('button')?.focus(),
  };
}

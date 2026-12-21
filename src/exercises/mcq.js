/**
 * QCM : une bonne réponse (boutons radio) ou plusieurs (cases à cocher).
 *
 * Les choix sont dans un <fieldset> dont la <legend> est la question : le
 * lecteur d'écran annonce ainsi la question avec chaque choix.
 */
import { h, icon, uid } from '../core/dom.js';
import { t } from '../i18n/i18n.js';
import { audioButton } from '../components/audio-button.js';
import { checkButton, feedbackBox, instructionFor, lock, shuffle } from './common.js';

export default function render(exercise, ctx) {
  const multiple = exercise.choices.filter((c) => c.correct).length > 1;
  const choices = exercise.shuffle === false ? exercise.choices : shuffle(exercise.choices);
  const name = uid('mcq');

  const inputs = choices.map((choice) => {
    const id = uid('choice');
    const input = h('input', { type: multiple ? 'checkbox' : 'radio', name, id });
    const row = h('div', { class: 'choice' }, input, h('label', { for: id }, choice.text));
    return { choice, input, row };
  });

  const fieldset = h('fieldset', { class: 'choices' },
    h('legend', { class: 'exercise__prompt' }, exercise.prompt),
    inputs.map((i) => i.row),
  );

  const check = () => {
    const selected = inputs.filter((i) => i.input.checked);
    if (!selected.length) {
      ctx.feedback.replaceChildren(feedbackBox({ status: 'info', children: [h('p', {}, t('exercise.emptyAnswer'))] }));
      return;
    }
    finish(selected);
  };

  /** Corrige et affiche, pour chaque choix, s'il était bon et s'il a été choisi. */
  const finish = (selected, skipped = false) => {
    const correctSet = inputs.filter((i) => i.choice.correct);
    const success = !skipped && selected.length === correctSet.length && selected.every((i) => i.choice.correct);
    for (const { choice, input, row } of inputs) {
      const marks = [];
      if (choice.correct) marks.push(h('span', { class: 'choice__mark choice__mark--good' }, icon('icons/ui/check.svg'), t('exercise.mcq.rightChoice')));
      if (input.checked && !choice.correct) marks.push(h('span', { class: 'choice__mark choice__mark--bad' }, icon('icons/ui/x.svg'), t('exercise.mcq.yourChoice')));
      row.classList.toggle('choice--good', choice.correct);
      row.classList.toggle('choice--bad', input.checked && !choice.correct);
      row.append(...marks);
    }
    lock(fieldset);
    // Retours propres aux choix sélectionnés (ou au bon choix si on abandonne).
    // Avec plusieurs bonnes réponses, on explique aussi celles qui ont été oubliées.
    const explained = skipped ? correctSet : multiple ? inputs.filter((i) => i.input.checked || i.choice.correct) : selected;
    const notes = explained.filter((i) => i.choice.feedback).map((i) => h('p', {}, `« ${i.choice.text} » : ${i.choice.feedback}`));
    ctx.feedback.replaceChildren(feedbackBox({ status: skipped ? 'skipped' : success ? 'correct' : 'wrong', children: notes, explanation: exercise.explanation }));
    ctx.complete({ success, score: success ? 1 : 0, skipped, answer: selected.map((i) => i.choice.text) });
  };

  ctx.actions.append(checkButton(check));

  const element = h('div', { class: 'exercise-mcq' },
    h('div', { class: 'exercise__header' },
      h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, multiple ? 'mcqMultiple' : 'mcq')),
      exercise.promptAudio ? audioButton(exercise.prompt) : null,
    ),
    fieldset,
  );

  return {
    element,
    giveUp: () => finish([], true),
    focus: () => inputs[0].input.focus(),
  };
}

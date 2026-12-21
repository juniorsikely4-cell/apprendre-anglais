/**
 * Texte à trous. Chaque « ___ » du texte devient un champ de saisie, ou une
 * liste déroulante si le JSON propose des options.
 */
import { h, icon, uid } from '../core/dom.js';
import { checkAnswer, isSuccess, modelAnswer } from '../core/answer-matcher.js';
import { t } from '../i18n/i18n.js';
import { checkButton, feedbackBox, instructionFor, lock, modelLine, shuffle } from './common.js';

export default function render(exercise, ctx) {
  const pieces = exercise.text.split('___');
  const fields = [];

  const sentence = h('p', { class: 'gap-sentence', lang: 'en' });
  pieces.forEach((piece, index) => {
    sentence.append(piece);
    if (index === pieces.length - 1) return;
    const gap = exercise.gaps[index];
    const label = t('exercise.gap.label', { number: index + 1 });
    let input;
    if (gap.options) {
      input = h('select', { class: 'gap-input', 'aria-label': label, id: uid('gap') },
        h('option', { value: '' }, t('exercise.gap.choose')),
        shuffle(gap.options).map((o) => h('option', { value: o }, o)),
      );
    } else {
      // Largeur adaptée à la réponse attendue, pour ne pas donner d'indice
      // trompeur sur sa longueur (un minimum est garanti).
      const size = Math.max(6, modelAnswer(gap.answers).length + 2);
      input = h('input', {
        class: 'gap-input', type: 'text', 'aria-label': label, size: String(size), lang: 'en',
        autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
        onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); check(); } },
      });
    }
    const status = h('span', { class: 'gap-status' });
    fields.push({ gap, input, status });
    sentence.append(h('span', { class: 'gap' }, input, status));
  });

  const finish = (skipped = false) => {
    let correct = 0;
    const corrections = [];
    fields.forEach(({ gap, input, status }, i) => {
      const result = skipped ? { status: 'wrong', expected: modelAnswer(gap.answers) } : checkAnswer(input.value, gap.answers);
      const ok = isSuccess(result.status);
      if (ok) correct += 1;
      status.replaceChildren(
        icon(`icons/ui/${ok ? 'check' : 'x'}.svg`),
        h('span', { class: 'visually-hidden' }, ok ? t('exercise.correct') : `${t('exercise.wrong')} ${t('exercise.modelAnswer')} ${result.expected}`),
      );
      status.className = `gap-status gap-status--${ok ? 'good' : 'bad'}`;
      if (!ok) corrections.push(`${t('exercise.gap.label', { number: i + 1 })} : ${result.expected}`);
    });
    lock(sentence);
    const score = correct / fields.length;
    const success = !skipped && correct === fields.length;
    // Phrase complète corrigée, pour la relire en entier.
    const full = pieces.reduce((acc, piece, i) => acc + piece + (i < fields.length ? modelAnswer(fields[i].gap.answers) : ''), '');
    ctx.feedback.replaceChildren(feedbackBox({
      status: skipped ? 'skipped' : success ? 'correct' : 'wrong',
      children: [
        corrections.length ? h('ul', {}, corrections.map((c) => h('li', {}, c))) : null,
        modelLine(t('exercise.modelAnswer'), full, 'en'),
      ],
      explanation: exercise.explanation,
    }));
    // Ce que l'élève a écrit, dans la phrase (« … » pour un trou laissé vide).
    const given = pieces.reduce((acc, piece, i) => acc + piece + (i < fields.length ? fields[i].input.value.trim() || '…' : ''), '');
    ctx.complete({ success, score: skipped ? 0 : score, skipped, answer: skipped ? [] : given });
  };

  const check = () => {
    if (fields.every((f) => !f.input.value.trim())) {
      ctx.feedback.replaceChildren(feedbackBox({ status: 'info', children: [h('p', {}, t('exercise.emptyAnswer'))] }));
      return;
    }
    finish();
  };

  ctx.actions.append(checkButton(check));

  return {
    element: h('div', { class: 'exercise-gap' },
      h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, 'gap_fill')),
      sentence,
      exercise.translation ? h('p', { class: 'muted' }, exercise.translation) : null,
    ),
    giveUp: () => finish(true),
    focus: () => fields[0].input.focus(),
  };
}

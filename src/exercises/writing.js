/**
 * Écriture guidée : rédiger un texte court à partir d'une situation (un
 * ticket de support, une réponse à un collègue…).
 *
 * Il n'y a pas UNE bonne réponse. Le site cherche donc des points clés dans
 * le texte de l'élève, explique ceux qui manquent, montre un modèle, puis
 * laisse l'élève cocher ce qu'il a dit autrement (comme pour les
 * traductions longues).
 */
import { h, icon, uid } from '../core/dom.js';
import { containsPattern } from '../core/answer-matcher.js';
import { t } from '../i18n/i18n.js';
import { audioButton } from '../components/audio-button.js';
import { checkButton, feedbackBox, instructionFor, lock, textField } from './common.js';

/** Part des points clés nécessaire pour réussir. */
export const WRITING_SUCCESS_RATIO = 0.6;

/** Points clés reconnus dans un texte (fonction pure, testée). */
export function matchKeyPoints(text, keyPoints) {
  return keyPoints.map((point) => ({ ...point, found: containsPattern(text, point.accept) }));
}

/** Texte sur plusieurs lignes, sans HTML. */
const multiline = (text) => text.split('\n').map((line, i) => [i > 0 ? h('br') : null, line]);

export default function render(exercise, ctx) {
  const rows = Math.max(4, (exercise.template ?? '').split('\n').length + 1);
  const { field, input } = textField({ label: t('exercise.writing.answerLabel'), multiline: true, rows, lang: 'en' });

  // Modèle à remplir : visible, et insérable d'un bouton (sans effacer ce qui est écrit).
  const template = exercise.template
    ? h('div', { class: 'writing-template' },
      h('h3', {}, exercise.templateTitle ?? t('exercise.writing.templateTitle')),
      h('dl', {}, exercise.templateFields.flatMap((f) => [h('dt', { lang: 'en' }, f.en), h('dd', {}, f.fr)])),
      h('button', {
        class: 'btn btn--secondary btn--small', type: 'button',
        onclick: () => {
          if (!input.value.includes(exercise.template.trim())) input.value = input.value.trim() ? `${input.value.trim()}\n${exercise.template}` : exercise.template;
          input.focus();
          const end = input.value.indexOf('\n');
          const position = end < 0 ? input.value.length : end;
          input.setSelectionRange(position, position);
        },
      }, t('exercise.writing.useTemplate')))
    : null;

  const lexicon = exercise.glossary?.length
    ? h('details', { class: 'glossary' },
      h('summary', {}, t('exercise.writing.glossary')),
      h('dl', {}, exercise.glossary.flatMap((g) => [h('dt', { lang: 'en' }, g.en), h('dd', {}, g.fr)])))
    : null;

  const model = () => h('blockquote', { class: 'translation-model', lang: 'en' }, multiline(exercise.model));

  const finish = (skipped = false) => {
    lock(field);
    if (template) lock(template);
    if (skipped) {
      ctx.feedback.replaceChildren(feedbackBox({
        status: 'skipped',
        children: [model(), h('ul', {}, exercise.keyPoints.map((p) => h('li', {}, h('strong', {}, `${p.label} : `), p.tip)))],
        explanation: exercise.explanation,
      }));
      ctx.complete({ success: false, score: 0, skipped: true });
      return;
    }
    ctx.clearActions();
    const boxes = matchKeyPoints(input.value, exercise.keyPoints).map((point) => {
      const id = uid('point');
      const box = h('input', { type: 'checkbox', id, checked: point.found });
      return {
        box,
        row: h('li', { class: ['writing-point', point.found ? 'writing-point--found' : 'writing-point--missing'] },
          h('div', { class: 'checkbox' }, box, h('label', { for: id }, point.label)),
          h('p', { class: 'writing-point__tip' },
            icon(`icons/ui/${point.found ? 'check' : 'info'}.svg`),
            h('span', {}, h('strong', {}, point.found ? t('exercise.writing.found') : t('exercise.writing.missing')), ' ', point.found ? '' : point.tip)),
        ),
      };
    });
    const validate = h('button', {
      class: 'btn btn--primary btn--large', type: 'button',
      onclick: () => {
        const done = boxes.filter((b) => b.box.checked).length;
        const score = done / boxes.length;
        const success = score >= WRITING_SUCCESS_RATIO;
        for (const b of boxes) b.box.disabled = true;
        validate.remove();
        ctx.feedback.append(h('p', { class: 'feedback__title' }, t(success ? 'exercise.writing.scoreGood' : 'exercise.writing.scoreRetry', { done, total: boxes.length })));
        ctx.complete({ success, score, answer: input.value });
      },
    }, t('exercise.translation.validateSelf'));

    ctx.feedback.replaceChildren(feedbackBox({
      status: 'info',
      children: [
        h('h3', { tabindex: '-1' }, t('exercise.writing.pointsTitle')),
        h('p', {}, t('exercise.writing.pointsText')),
        h('ul', { class: 'writing-points' }, boxes.map((b) => b.row)),
        h('h3', {}, t('exercise.writing.modelTitle')),
        model(),
        audioButton(exercise.model, { compact: false }),
      ],
      explanation: exercise.explanation,
    }), validate);
    ctx.feedback.querySelector('h3').focus();
  };

  const check = () => {
    if (!input.value.trim() || input.value.trim() === exercise.template?.trim()) {
      ctx.feedback.replaceChildren(feedbackBox({ status: 'info', children: [h('p', {}, t('exercise.emptyAnswer'))] }));
      return;
    }
    finish();
  };
  ctx.actions.append(checkButton(check));

  return {
    element: h('div', { class: 'exercise-writing' },
      h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, 'writing')),
      h('p', { class: 'writing-situation' }, multiline(exercise.situation)),
      template,
      lexicon,
      field,
    ),
    giveUp: () => finish(true),
    focus: () => input.focus(),
  };
}

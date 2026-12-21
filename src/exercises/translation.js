/**
 * Traduction FR→EN ou EN→FR.
 *
 * - Phrase (length « sentence ») : correction automatique tolérante, puis
 *   affichage de la réponse modèle et des différences mot à mot.
 * - Paragraphe ou document : un texte long a mille traductions justes. Le
 *   site repère les POINTS CLÉS (expressions indispensables listées dans le
 *   JSON), affiche le modèle, puis l'apprenant complète l'auto-évaluation.
 */
import { h, uid } from '../core/dom.js';
import { checkAnswer, containsPattern, isSuccess, modelAnswer } from '../core/answer-matcher.js';
import { t } from '../i18n/i18n.js';
import { audioButton } from '../components/audio-button.js';
import { checkButton, diffLine, feedbackBox, instructionFor, lock, modelLine, textField } from './common.js';

/** Seuil de réussite d'une traduction longue (part des points clés). */
const LONG_SUCCESS_RATIO = 0.6;

export default function render(exercise, ctx) {
  const toEnglish = exercise.direction === 'fr-en';
  const sourceLang = toEnglish ? 'fr' : 'en';
  const targetLang = toEnglish ? 'en' : 'fr';
  const long = exercise.length === 'paragraph' || exercise.length === 'document';

  const { field, input } = textField({
    label: t('exercise.translation.answerLabel'),
    multiline: long || exercise.source.length > 60,
    rows: exercise.length === 'document' ? 10 : long ? 5 : 2,
    lang: targetLang,
    // Entrée valide une phrase ; pour un texte long, Entrée va à la ligne.
    onEnter: long ? null : () => check(),
  });

  const source = h('blockquote', { class: ['translation-source', long ? 'translation-source--long' : ''], lang: sourceLang },
    exercise.source.split('\n').map((line, i) => [i > 0 ? h('br') : null, line]),
  );

  /* ---------- Phrase : correction automatique ---------- */
  const finishSentence = (skipped = false) => {
    const result = skipped ? { status: 'skipped', expected: modelAnswer(exercise.answers) } : checkAnswer(input.value, exercise.answers, { tolerance: exercise.tolerance });
    lock(field);
    const success = isSuccess(result.status);
    const children = [];
    // Si seuls les accents diffèrent, la différence mot à mot n'apporte rien.
    if (!skipped && result.status !== 'correct' && result.reason !== 'accents') {
      children.push(diffLine(input.value, result.closest, targetLang));
    }
    children.push(modelLine(t('exercise.modelAnswer'), result.expected, targetLang));
    if (success && result.closest !== result.expected) {
      children.push(modelLine(t('exercise.acceptedToo'), result.closest, targetLang));
    }
    ctx.feedback.replaceChildren(feedbackBox({ status: result.status, reason: result.reason, children, explanation: exercise.explanation }));
    ctx.complete({ success, score: success ? 1 : 0, skipped, answer: skipped ? [] : input.value });
  };

  /* ---------- Texte long : points clés + auto-évaluation ---------- */
  const modelBlock = () => h('blockquote', { class: 'translation-model', lang: targetLang },
    modelAnswer(exercise.answers).split('\n').map((line, i) => [i > 0 ? h('br') : null, line]));

  const finishLong = (skipped = false) => {
    lock(field);
    if (skipped) {
      ctx.feedback.replaceChildren(feedbackBox({ status: 'skipped', children: [modelBlock()], explanation: exercise.explanation }));
      ctx.complete({ success: false, score: 0, skipped: true });
      return;
    }
    // L'apprenant doit maintenant s'auto-évaluer : on retire « Vérifier »
    // et « Je ne sais pas » en attendant sa validation.
    ctx.clearActions();
    const boxes = exercise.keyPoints.map((point) => {
      const found = containsPattern(input.value, point.accept);
      const id = uid('kp');
      const box = h('input', { type: 'checkbox', id, checked: found });
      return { box, row: h('div', { class: 'checkbox key-point' }, box, h('label', { for: id }, point.label)) };
    });
    const validate = h('button', {
      class: 'btn btn--primary', type: 'button',
      onclick: () => {
        const done = boxes.filter((b) => b.box.checked).length;
        const score = done / boxes.length;
        for (const b of boxes) b.box.disabled = true;
        validate.remove();
        ctx.feedback.append(h('p', { class: 'feedback__title' }, t('exercise.translation.selfScore', { done, total: boxes.length })));
        ctx.complete({ success: score >= LONG_SUCCESS_RATIO, score, answer: input.value });
      },
    }, t('exercise.translation.validateSelf'));

    ctx.feedback.replaceChildren(feedbackBox({
      status: 'info',
      children: [
        h('p', { class: 'feedback__model' }, h('strong', {}, t('exercise.modelAnswer'))),
        modelBlock(),
        toEnglish ? audioButton(modelAnswer(exercise.answers), { compact: false }) : null,
        h('h3', {}, t('exercise.translation.keyPointsTitle')),
        h('p', {}, t('exercise.translation.keyPointsText')),
        h('fieldset', { class: 'key-points' },
          h('legend', { class: 'visually-hidden' }, t('exercise.translation.keyPointsTitle')),
          boxes.map((b) => b.row)),
        validate,
      ],
      explanation: exercise.explanation,
    }));
    validate.focus();
  };

  const check = () => {
    if (!input.value.trim()) {
      ctx.feedback.replaceChildren(feedbackBox({ status: 'info', children: [h('p', {}, t('exercise.emptyAnswer'))] }));
      return;
    }
    if (long) finishLong();
    else finishSentence();
  };

  ctx.actions.append(checkButton(check));

  return {
    element: h('div', { class: 'exercise-translation' },
      h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, `translation_${exercise.direction}`)),
      h('div', { class: 'translation-source-row' },
        h('p', { class: 'visually-hidden' }, t('exercise.translation.source')),
        source,
        toEnglish ? null : audioButton(exercise.source),
      ),
      field,
    ),
    giveUp: () => (long ? finishLong(true) : finishSentence(true)),
    focus: () => input.focus(),
  };
}

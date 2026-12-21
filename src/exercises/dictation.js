/**
 * Dictée : la phrase est lue par la synthèse vocale, l'apprenant l'écrit.
 * Si le navigateur ne sait pas lire, la phrase est affichée : l'exercice
 * devient un exercice de copie attentive, mais n'est jamais bloquant.
 */
import { h } from '../core/dom.js';
import { checkAnswer, isSuccess } from '../core/answer-matcher.js';
import { t } from '../i18n/i18n.js';
import { audioButton } from '../components/audio-button.js';
import { isTtsSupported } from '../voice/tts.js';
import { checkButton, diffLine, feedbackBox, instructionFor, lock, modelLine, textField } from './common.js';

export default function render(exercise, ctx) {
  const patterns = [exercise.text, ...(exercise.answers ?? [])];
  const wordCount = exercise.text.split(/\s+/).filter(Boolean).length;
  let playsLeft = exercise.maxPlays ?? Infinity;
  const playsText = h('p', { class: 'muted', 'aria-live': 'polite' },
    Number.isFinite(playsLeft) ? t('voice.playsLeft', { count: playsLeft }) : '');

  // Chaque écoute (normale ou lente) consomme une écoute s'il y a une limite.
  const onPlay = () => {
    if (playsLeft <= 0) return false;
    playsLeft -= 1;
    if (Number.isFinite(playsLeft)) playsText.textContent = playsLeft > 0 ? t('voice.playsLeft', { count: playsLeft }) : t('voice.noPlaysLeft');
    return true;
  };

  // La voix ne marche pas : on montre la phrase, l'élève n'est jamais bloqué.
  const fallback = () => h('div', { class: 'card card--warning', role: 'status' }, h('p', {}, t('voice.failedDictation')), h('p', { lang: 'en' }, h('strong', {}, exercise.text)));
  const onFail = () => {
    if (!player.querySelector('.card--warning')) player.append(fallback());
  };

  const { field, input } = textField({ label: t('exercise.dictation.answerLabel'), lang: 'en', onEnter: () => check() });

  const tts = isTtsSupported();
  const player = tts
    ? h('div', { class: 'button-row' },
      audioButton(exercise.text, { compact: false, lang: exercise.accent, onPlay, onFail, label: t('voice.listen') }),
      audioButton(exercise.text, { compact: false, slow: true, lang: exercise.accent, onPlay, onFail, label: t('voice.listenSlow') }),
    )
    : h('div', { class: 'card card--warning' }, h('p', {}, t('voice.noTts')), h('p', { lang: 'en' }, h('strong', {}, exercise.text)));

  const finish = (skipped = false) => {
    const result = skipped ? { status: 'skipped', expected: exercise.text, closest: exercise.text } : checkAnswer(input.value, patterns, { tolerance: 'normal' });
    lock(field);
    const success = isSuccess(result.status);
    ctx.feedback.replaceChildren(feedbackBox({
      status: result.status,
      reason: result.reason,
      children: [
        skipped || result.status === 'correct' || result.reason === 'accents' ? null : diffLine(input.value, result.closest, 'en'),
        modelLine(t('exercise.dictation.transcript'), exercise.text, 'en'),
      ],
      explanation: exercise.explanation,
    }));
    ctx.complete({ success, score: success ? 1 : 0, skipped, answer: skipped ? [] : input.value });
  };

  const check = () => {
    if (!input.value.trim()) {
      ctx.feedback.replaceChildren(feedbackBox({ status: 'info', children: [h('p', {}, t('exercise.emptyAnswer'))] }));
      return;
    }
    finish();
  };

  ctx.actions.append(checkButton(check));

  return {
    element: h('div', { class: 'exercise-dictation' },
      h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, 'dictation')),
      player,
      playsText,
      exercise.showWordCount === false ? null : h('p', { class: 'muted' }, t('exercise.dictation.words', { count: wordCount })),
      field,
    ),
    giveUp: () => finish(true),
    // Pas de lecture automatique : elle couvrirait la voix d'un lecteur
    // d'écran (critère WCAG 1.4.2). Le focus va sur le bouton « Écouter ».
    focus: () => (player.querySelector('button') ?? input).focus(),
  };
}

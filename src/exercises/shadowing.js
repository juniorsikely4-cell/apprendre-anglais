/**
 * Répétition (shadowing) : écouter une phrase, la répéter à voix haute en
 * même temps ou juste après, puis s'auto-évaluer. Une phrase après l'autre.
 *
 * Pour comparer, l'apprenant peut s'enregistrer et se réécouter (si le
 * navigateur le permet). L'enregistrement reste sur l'appareil. Le shadowing
 * travaille le rythme et la mélodie de la phrase, que la reconnaissance
 * vocale ne sait pas noter : l'auto-évaluation est donc le bon outil ici.
 */
import { h } from '../core/dom.js';
import { t } from '../i18n/i18n.js';
import { audioButton } from '../components/audio-button.js';
import { voiceRecorder } from '../components/voice-controls.js';
import { feedbackBox, instructionFor, selfAssessment } from './common.js';

export default function render(exercise, ctx) {
  const scores = [];
  const stage = h('div', { class: 'shadowing-stage' });
  const rate = exercise.rate;

  function showLine(index) {
    const line = exercise.lines[index];
    const assess = selfAssessment((score) => {
      scores.push(score);
      if (index + 1 < exercise.lines.length) showLine(index + 1);
      else finish(false);
    });
    stage.replaceChildren(
      h('p', { class: 'muted' }, t('exercise.shadowing.line', { current: index + 1, total: exercise.lines.length })),
      h('p', { class: 'speak-text', lang: 'en' }, line.en),
      h('p', { class: 'muted' }, line.fr),
      line.focus ? h('p', { class: 'tips' }, h('strong', {}, t('exercise.shadowing.focus')), ' ', line.focus) : null,
      h('div', { class: 'button-row' },
        audioButton(line.en, { compact: false, slow: rate === 0.7 }),
        rate === 0.7 ? null : audioButton(line.en, { compact: false, slow: true }),
      ),
      voiceRecorder(),
      assess,
    );
    if (index > 0) stage.querySelector('button')?.focus();
  }

  function finish(skipped) {
    ctx.clearActions();
    const score = skipped ? 0 : scores.reduce((a, b) => a + b, 0) / exercise.lines.length;
    stage.replaceChildren(
      h('ul', { class: 'shadowing-summary' }, exercise.lines.map((line) => h('li', {}, h('span', { lang: 'en' }, line.en), h('br'), h('span', { class: 'muted' }, line.fr)))),
    );
    ctx.feedback.replaceChildren(feedbackBox({ status: skipped ? 'skipped' : score >= 0.75 ? 'correct' : score >= 0.5 ? 'almost' : 'wrong', explanation: exercise.explanation }));
    ctx.complete({
      success: !skipped && score >= 0.5, score, skipped,
      answer: exercise.lines.filter((_, i) => (scores[i] ?? 1) < 1).map((line) => line.en),
    });
  }

  showLine(0);

  return {
    element: h('div', { class: 'exercise-shadowing' },
      h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, 'shadowing')),
      h('p', { class: 'muted' }, t('exercise.shadowing.note')),
      stage,
    ),
    giveUp: () => finish(true),
    focus: () => stage.querySelector('button')?.focus(),
  };
}

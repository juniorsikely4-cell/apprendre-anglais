/**
 * Prononciation : lire une phrase à voix haute.
 *
 * Phase 3 : mode SANS micro (auto-évaluation). C'est aussi le mode de
 * secours définitif pour les navigateurs sans reconnaissance vocale
 * (Firefox). La phase 4 ajoutera le micro, le score en % et le surlignage
 * des mots mal reconnus, en gardant ce mode de secours.
 */
import { h } from '../core/dom.js';
import { t } from '../i18n/i18n.js';
import { audioButton } from '../components/audio-button.js';
import { feedbackBox, instructionFor, selfAssessment } from './common.js';

export default function render(exercise, ctx) {
  const lang = exercise.accent && exercise.accent !== 'any' ? exercise.accent : undefined;

  const finish = (score, skipped = false) => {
    ctx.clearActions();
    ctx.feedback.replaceChildren(feedbackBox({
      status: skipped ? 'skipped' : score >= 1 ? 'correct' : score > 0 ? 'almost' : 'wrong',
      explanation: exercise.explanation,
    }));
    ctx.complete({ success: !skipped && score >= 0.5, score, skipped });
  };

  const assess = selfAssessment((score) => finish(score));

  return {
    element: h('div', { class: 'exercise-pronunciation' },
      h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, 'pronunciation')),
      h('p', { class: 'speak-text', lang: 'en' }, exercise.text),
      exercise.ipa ? h('p', { class: 'vocab__ipa' }, exercise.ipa) : null,
      exercise.translation ? h('p', { class: 'muted' }, exercise.translation) : null,
      h('div', { class: 'button-row' },
        audioButton(exercise.text, { compact: false, lang }),
        audioButton(exercise.text, { compact: false, slow: true, lang }),
      ),
      exercise.tips?.length
        ? h('div', { class: 'card tips' }, h('h3', {}, t('exercise.pronunciation.tips')), h('ul', {}, exercise.tips.map((tip) => h('li', {}, tip))))
        : null,
      h('p', { class: 'muted' }, t('exercise.selfAssess.noMicNote')),
      assess,
    ),
    giveUp: () => finish(0, true),
    focus: () => assess.querySelector('button')?.focus(),
  };
}

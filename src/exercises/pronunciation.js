/**
 * Prononciation : lire une phrase à voix haute.
 *
 * Trois modes, choisis automatiquement :
 *   1. AVEC MICRO (reconnaissance vocale disponible et acceptée) :
 *      l'apprenant parle, le site calcule un score en % (mots reconnus) et
 *      surligne les mots mal reconnus. Objectif : passScore (80 % par défaut).
 *      Essais illimités ; on peut toujours continuer avec son meilleur score.
 *   2. SANS MICRO, auto-évaluation (par défaut) : écouter, répéter, s'enregistrer
 *      si le navigateur le permet, se réécouter, puis s'évaluer.
 *   3. SANS MICRO, dictée (si fallback = "dictation" dans le JSON) : la même
 *      phrase devient une dictée.
 * Le bouton « Je ne peux pas parler maintenant » passe à tout moment du
 * mode 1 au mode 2 : le micro ne bloque jamais la progression.
 */
import { h, icon } from '../core/dom.js';
import { t } from '../i18n/i18n.js';
import { audioButton } from '../components/audio-button.js';
import { highlightedSentence, micNotice, speechButton, voiceRecorder, withMicChoice } from '../components/voice-controls.js';
import { scorePronunciation } from '../voice/pronunciation-score.js';
import { store } from '../storage/index.js';
import renderDictation from './dictation.js';
import { feedbackBox, instructionFor, selfAssessment } from './common.js';

/** Erreurs après lesquelles on passe en mode sans micro (réessayer ne servirait à rien). */
const BLOCKING_ERRORS = new Set(['denied', 'no-mic', 'network', 'unsupported']);

export default function render(exercise, ctx) {
  const ttsLang = exercise.accent && exercise.accent !== 'any' ? exercise.accent : undefined;
  const sttLang = ttsLang ?? store.get().settings.accent;
  const passScore = exercise.passScore ?? 80;
  let finished = false;
  let rendered = false; // true une fois l'exercice affiché (voir le mode dictée)

  const header = h('div', { class: 'pronunciation__model' },
    h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, 'pronunciation')),
    h('p', { class: 'speak-text', lang: 'en' }, exercise.text),
    exercise.ipa ? h('p', { class: 'vocab__ipa' }, exercise.ipa) : null,
    exercise.translation ? h('p', { class: 'muted' }, exercise.translation) : null,
    h('div', { class: 'button-row' },
      audioButton(exercise.text, { compact: false, lang: ttsLang }),
      audioButton(exercise.text, { compact: false, slow: true, lang: ttsLang }),
    ),
    exercise.tips?.length
      ? h('div', { class: 'card tips' }, h('h3', {}, t('exercise.pronunciation.tips')), h('ul', {}, exercise.tips.map((tip) => h('li', {}, tip))))
      : null,
  );
  const body = h('div', { class: 'pronunciation__body' });

  const api = {
    element: h('div', { class: 'exercise-pronunciation' }, header, body),
    giveUp: () => finish({ score: 0, skipped: true }),
    focus: () => body.querySelector('button')?.focus(),
  };

  function finish({ score, success = score >= 0.5, skipped = false, status, mic = false, answer }) {
    if (finished) return;
    finished = true;
    ctx.clearActions();
    // On bloque les boutons du micro ; « Réécouter ma voix » reste utilisable.
    for (const button of body.querySelectorAll('.pronunciation__mic button')) button.disabled = true;
    ctx.feedback.replaceChildren(feedbackBox({
      status: status ?? (skipped ? 'skipped' : score >= 1 ? 'correct' : score > 0 ? 'almost' : 'wrong'),
      explanation: exercise.explanation,
    }));
    ctx.complete({ success: !skipped && success, score, skipped, mic, answer });
  }

  /* ---------- Mode 1 : avec micro ---------- */
  function micMode() {
    let best = 0;
    let heard = ''; // ce que le navigateur a compris au meilleur essai
    const results = h('div', { class: 'speech-results', 'aria-live': 'polite' });
    const keepBest = h('button', {
      class: 'btn btn--secondary', type: 'button', hidden: true,
      onclick: () => finish({ score: best / 100, success: best >= passScore, mic: true, answer: heard }),
    });

    const speech = speechButton({
      lang: sttLang,
      onResult: ({ transcripts }) => {
        const result = scorePronunciation(exercise.text, transcripts);
        if (result.score >= best) heard = result.heard;
        best = Math.max(best, result.score);
        const passed = result.score >= passScore;
        results.replaceChildren(
          h('p', { class: ['speech-score', passed ? 'speech-score--ok' : 'speech-score--low'] },
            icon(passed ? 'icons/ui/check.svg' : 'icons/ui/target.svg'),
            t('exercise.pronunciation.score', { score: result.score })),
          highlightedSentence(result.words),
          h('p', { class: 'muted' }, t('exercise.pronunciation.heard'), ' « ', h('span', { lang: 'en' }, result.heard), ' »'),
          result.words.some((w) => !w.ok) ? h('p', { class: 'feedback__legend' }, t('exercise.pronunciation.legend')) : null,
          h('p', {}, passed
            ? t('exercise.pronunciation.passed', { pass: passScore })
            : t('exercise.pronunciation.notYet', { pass: passScore })),
        );
        if (passed) {
          finish({ score: result.score / 100, success: true, status: 'correct', mic: true });
          return;
        }
        speech.setLabel(t('voice.speakAgain'));
        keepBest.textContent = t('exercise.pronunciation.keepBest', { score: best });
        keepBest.hidden = false;
      },
      onError: (error) => {
        if (BLOCKING_ERRORS.has(error.code)) fallbackMode(error.code);
        else results.replaceChildren(micNotice(error.code));
      },
    });

    return h('div', { class: 'pronunciation__mic' },
      speech.element,
      results,
      h('div', { class: 'button-row' },
        keepBest,
        h('button', { class: 'btn btn--ghost btn--small', type: 'button', onclick: () => fallbackMode(null) }, t('voice.cantSpeakNow')),
      ),
    );
  }

  /* ---------- Modes 2 et 3 : sans micro ---------- */
  function fallbackMode(reason) {
    if (exercise.fallback === 'dictation') {
      dictationMode(reason);
      return;
    }
    const assess = selfAssessment((score) => finish({ score, answer: score < 0.5 ? t('review.selfAssessed') : [] }));
    body.replaceChildren(
      reason ? micNotice(reason) : null,
      h('p', { class: 'muted' }, t('exercise.selfAssess.noMicNote')),
      voiceRecorder(),
      assess,
    );
    if (rendered) body.querySelector('button')?.focus();
  }

  function dictationMode(reason) {
    // La phrase ne doit plus être visible : c'est maintenant une dictée.
    header.remove();
    const dictation = renderDictation({
      id: exercise.id, type: 'dictation', text: exercise.text, accent: ttsLang, explanation: exercise.explanation,
    }, ctx);
    // La dictée ajoute son bouton « Vérifier » après « Je ne sais pas » : on le remet en premier.
    if (rendered) ctx.actions.prepend(ctx.actions.lastElementChild);
    api.giveUp = dictation.giveUp;
    api.focus = dictation.focus;
    body.replaceChildren(
      reason ? micNotice(reason) : null,
      h('p', { class: 'muted' }, t('exercise.pronunciation.fallbackDictation')),
      dictation.element,
    );
    if (rendered) (dictation.focus ? dictation.focus() : body.querySelector('button')?.focus());
  }

  withMicChoice(body, { renderMic: micMode, renderFallback: fallbackMode });
  rendered = true;
  return api;
}

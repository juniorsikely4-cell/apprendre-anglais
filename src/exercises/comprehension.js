/**
 * Compréhension écrite (reading) ou orale (listening), suivie de questions :
 * QCM, vrai/faux, ou réponse courte.
 *
 * Accessibilité : en mode écoute, la transcription reste disponible à tout
 * moment par un bouton (une personne sourde doit pouvoir faire l'exercice).
 */
import { h, icon, uid } from '../core/dom.js';
import { checkAnswer, isSuccess, modelAnswer } from '../core/answer-matcher.js';
import { t } from '../i18n/i18n.js';
import { audioButton, dialogueButton } from '../components/audio-button.js';
import { isTtsSupported } from '../voice/tts.js';
import { questionText } from './summary.js';
import { checkButton, feedbackBox, instructionFor, lock, shuffle } from './common.js';

/** Part de bonnes réponses pour réussir l'exercice. */
const SUCCESS_RATIO = 0.7;

/** Dialogue à plusieurs voix (champ « dialogue ») : nom du personnage devant chaque réplique. */
function dialogueBlock(dialogue) {
  const names = Object.fromEntries(dialogue.speakers.map((s) => [s.id, s.name]));
  return h('div', { class: 'reading-text', lang: 'en' },
    dialogue.lines.map((line) => h('p', {}, h('strong', {}, `${names[line.speaker]} : `), line.en)));
}

function textBlock(text) {
  // Chaque ligne du texte devient un paragraphe (ou un élément de liste si elle commence par « - »).
  const lines = text.split('\n').filter((l) => l.trim());
  const items = lines.filter((l) => l.trim().startsWith('- '));
  return h('div', { class: 'reading-text', lang: 'en' },
    lines.filter((l) => !l.trim().startsWith('- ')).map((l) => h('p', {}, l)),
    items.length ? h('ul', {}, items.map((l) => h('li', {}, l.trim().slice(2)))) : null,
  );
}

/** Construit une question et renvoie { element, check(reveal) → bool }. */
function buildQuestion(question, number) {
  const title = t('exercise.comprehension.question', { number });
  const status = h('p', { class: 'question__status' });

  const mark = (ok, correction) => {
    status.className = `question__status question__status--${ok ? 'good' : 'bad'}`;
    status.replaceChildren(icon(`icons/ui/${ok ? 'check' : 'x'}.svg`), ok ? t('exercise.correct') : `${t('exercise.wrong')} ${correction ?? ''}`);
  };

  if (question.kind === 'short') {
    const id = uid('short');
    const input = h('input', { type: 'text', id, class: 'answer-input', autocomplete: 'off' });
    const element = h('div', { class: 'question' },
      h('p', { class: 'question__title' }, h('span', { class: 'visually-hidden' }, `${title} : `), question.prompt),
      h('label', { for: id, class: 'visually-hidden' }, t('exercise.comprehension.shortLabel')),
      input, status);
    return {
      element,
      answered: () => input.value.trim() !== '',
      given: () => input.value.trim(),
      check: (skipped) => {
        const ok = !skipped && isSuccess(checkAnswer(input.value, question.answers, { tolerance: 'lenient' }).status);
        mark(ok, `${t('exercise.modelAnswer')} ${modelAnswer(question.answers)}`);
        return ok;
      },
    };
  }

  // QCM et vrai/faux : des boutons radio dans un fieldset.
  const options = question.kind === 'true_false'
    ? [{ text: t('exercise.comprehension.true'), correct: question.answer === true }, { text: t('exercise.comprehension.false'), correct: question.answer === false }]
    : shuffle(question.choices);
  const name = uid('q');
  const inputs = options.map((option) => {
    const id = uid('opt');
    const input = h('input', { type: 'radio', name, id });
    return { option, input, row: h('div', { class: 'choice' }, input, h('label', { for: id }, option.text)) };
  });
  const element = h('fieldset', { class: 'question choices' },
    h('legend', { class: 'question__title' }, h('span', { class: 'visually-hidden' }, `${title} : `), question.kind === 'true_false' ? question.statement : question.prompt),
    inputs.map((i) => i.row),
    status,
  );
  return {
    element,
    answered: () => inputs.some((i) => i.input.checked),
    given: () => inputs.find((i) => i.input.checked)?.option.text ?? '',
    check: (skipped) => {
      const chosen = inputs.find((i) => i.input.checked);
      const ok = !skipped && Boolean(chosen?.option.correct);
      const right = inputs.find((i) => i.option.correct);
      right.row.classList.add('choice--good');
      if (chosen && !ok) chosen.row.classList.add('choice--bad');
      mark(ok, `${t('exercise.modelAnswer')} ${right.option.text}${question.justification ? `. ${t('exercise.comprehension.justification')} « ${question.justification} »` : ''}`);
      return ok;
    },
  };
}

export default function render(exercise, ctx) {
  const listening = exercise.mode === 'listening';
  const questions = exercise.questions.map((q, i) => buildQuestion(q, i + 1));

  // Texte : affiché directement (lecture) ou caché derrière un bouton (écoute).
  const text = exercise.dialogue ? dialogueBlock(exercise.dialogue) : textBlock(exercise.text);
  const listen = (slow) => (exercise.dialogue
    ? dialogueButton(exercise.dialogue, { slow, onFail: () => audioFailed() })
    : audioButton(exercise.text.replace(/^- /gm, ''), { compact: false, slow, label: t(slow ? 'voice.listenSlow' : 'voice.listen'), onFail: () => audioFailed() }));
  let audioFailed = () => {};
  let source;
  if (listening) {
    const transcriptId = uid('transcript');
    text.id = transcriptId;
    // Sans synthèse vocale, la transcription est montrée d'office.
    text.hidden = isTtsSupported();
    const toggle = h('button', {
      class: 'btn btn--ghost btn--small', type: 'button', 'aria-expanded': String(!text.hidden), 'aria-controls': transcriptId,
      onclick: () => {
        text.hidden = !text.hidden;
        toggle.setAttribute('aria-expanded', String(!text.hidden));
        toggle.textContent = text.hidden ? t('exercise.comprehension.showText') : t('exercise.comprehension.hideText');
      },
    }, text.hidden ? t('exercise.comprehension.showText') : t('exercise.comprehension.hideText'));
    const failure = h('p', { class: 'mic-notice', role: 'status', hidden: true });
    audioFailed = () => {
      if (text.hidden) toggle.click();
      failure.hidden = false;
      failure.textContent = t('voice.failedTranscript');
    };
    source = h('div', { class: 'card listening' },
      failure,
      isTtsSupported() ? null : h('p', {}, t('voice.noTts')),
      h('div', { class: 'button-row' },
        listen(false),
        listen(true),
      ),
      h('p', { class: 'muted' }, t('exercise.comprehension.transcriptNote')),
      toggle,
      text,
    );
  } else {
    source = h('div', { class: 'card reading' }, exercise.title ? h('h3', { lang: 'en' }, exercise.title) : null, text);
  }

  const glossary = exercise.glossary?.length
    ? h('details', { class: 'glossary' },
      h('summary', {}, t('exercise.comprehension.glossary')),
      h('dl', {}, exercise.glossary.flatMap((g) => [h('dt', { lang: 'en' }, g.en), h('dd', {}, g.fr)])))
    : null;

  const form = h('div', { class: 'questions' }, questions.map((q) => q.element));

  const finish = (skipped = false) => {
    const results = questions.map((q) => q.check(skipped));
    lock(form);
    const score = results.filter(Boolean).length / results.length;
    const success = !skipped && score >= SUCCESS_RATIO;
    if (listening) text.hidden = false; // on montre la transcription après correction
    ctx.feedback.replaceChildren(feedbackBox({
      status: skipped ? 'skipped' : success ? 'correct' : 'wrong',
      children: [h('p', {}, `${results.filter(Boolean).length} / ${results.length}`)],
      explanation: exercise.explanation,
    }));
    // Seules les questions ratées sont gardées pour « Mes erreurs ».
    const answer = questions.flatMap((q, i) => (results[i] || skipped ? [] : [`${questionText(exercise.questions[i])} → ${q.given()}`]));
    ctx.complete({ success, score: skipped ? 0 : score, skipped, answer });
  };

  const check = () => {
    if (!questions.every((q) => q.answered())) {
      ctx.feedback.replaceChildren(feedbackBox({ status: 'info', children: [h('p', {}, t('exercise.emptyAnswer'))] }));
      return;
    }
    finish();
  };

  ctx.actions.append(checkButton(check));

  return {
    element: h('div', { class: 'exercise-comprehension' },
      h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, `comprehension_${exercise.mode}`)),
      listening && exercise.title ? h('p', { class: 'lead' }, exercise.title) : null,
      source,
      glossary,
      form,
    ),
    giveUp: () => finish(true),
    focus: () => source.querySelector('button')?.focus() ?? form.querySelector('input')?.focus(),
  };
}

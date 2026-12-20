/**
 * Jeu de rôle guidé : une conversation où l'apprenant joue un personnage.
 *
 * Les répliques de l'interlocuteur (npc) s'affichent et peuvent être
 * écoutées. À chaque tour de l'apprenant, l'objectif est donné en français
 * (« Dites que… »). Sa réplique est acceptée si elle ressemble à l'une des
 * réponses modèles OU si elle contient tous les mots-clés indispensables.
 * En cas d'échec, une réponse possible est montrée et la conversation
 * continue : on n'est jamais bloqué.
 *
 * Phase 3 : réponses écrites. Phase 4 : réponses au micro en plus.
 */
import { h } from '../core/dom.js';
import { checkAnswer, containsPattern, isSuccess, modelAnswer } from '../core/answer-matcher.js';
import { t } from '../i18n/i18n.js';
import { audioButton } from '../components/audio-button.js';
import { feedbackBox, instructionFor, textField } from './common.js';

/** Une réplique est-elle acceptable ? */
export function isReplyAccepted(reply, step) {
  if (isSuccess(checkAnswer(reply, step.answers, { tolerance: 'lenient' }).status)) return true;
  if (step.keywords?.length) return step.keywords.every((keyword) => containsPattern(reply, [keyword]));
  return false;
}

export default function render(exercise, ctx) {
  const conversation = h('ol', { class: 'dialogue roleplay__conversation', 'aria-live': 'polite' });
  const turn = h('div', { class: 'roleplay__turn' });
  const userSteps = exercise.steps.filter((s) => s.who === 'user').length;
  let succeeded = 0;
  let position = 0;
  let finished = false;

  const bubble = (side, name, english, french) => h('li', { class: ['dialogue__line', `dialogue__line--${side}`] },
    h('p', { class: 'dialogue__speaker' }, name),
    h('p', { class: 'dialogue__en', lang: 'en' }, english, side === 'left' ? [' ', audioButton(english)] : null),
    french ? h('p', { class: 'dialogue__fr' }, french) : null,
  );

  function next() {
    while (position < exercise.steps.length && exercise.steps[position].who === 'npc') {
      const step = exercise.steps[position];
      conversation.append(bubble('left', exercise.npcRole, step.en, step.fr));
      position += 1;
    }
    if (position >= exercise.steps.length) {
      finish(false);
      return;
    }
    askUser(exercise.steps[position]);
  }

  function askUser(step) {
    const { field, input } = textField({ label: t('exercise.roleplay.answerLabel'), lang: 'en', onEnter: () => send() });
    const message = h('div', { 'aria-live': 'polite' });
    const helpButton = h('button', {
      class: 'btn btn--ghost btn--small', type: 'button',
      onclick: () => { message.replaceChildren(h('p', { lang: 'en' }, modelAnswer(step.answers))); },
    }, t('exercise.roleplay.help'));

    function send(giveUp = false) {
      const reply = input.value.trim();
      if (!reply && !giveUp) {
        message.replaceChildren(h('p', {}, t('exercise.emptyAnswer')));
        return;
      }
      const accepted = !giveUp && isReplyAccepted(reply, step);
      if (accepted) succeeded += 1;
      conversation.append(bubble('right', t('exercise.roleplay.you'), accepted ? reply : modelAnswer(step.answers),
        accepted ? t('exercise.roleplay.accepted') : `${t('exercise.roleplay.notAccepted')} « ${reply || '…'} »`));
      position += 1;
      next();
    }

    turn.replaceChildren(
      h('p', { class: 'roleplay__goal' }, h('strong', {}, t('exercise.roleplay.goal')), ' ', step.goal),
      field,
      h('div', { class: 'button-row' },
        h('button', { class: 'btn btn--primary', type: 'button', onclick: () => send() }, t('exercise.roleplay.send')),
        helpButton,
      ),
      message,
    );
    turn.send = send;
    input.focus();
  }

  function finish(skipped) {
    if (finished) return;
    finished = true;
    ctx.clearActions();
    if (skipped) {
      // On déroule la suite de la conversation avec les réponses modèles.
      for (; position < exercise.steps.length; position++) {
        const step = exercise.steps[position];
        conversation.append(step.who === 'npc'
          ? bubble('left', exercise.npcRole, step.en, step.fr)
          : bubble('right', t('exercise.roleplay.you'), modelAnswer(step.answers), step.goal));
      }
    }
    turn.replaceChildren(h('p', {}, t('exercise.roleplay.finished')));
    const score = skipped ? 0 : succeeded / userSteps;
    ctx.feedback.replaceChildren(feedbackBox({ status: skipped ? 'skipped' : score >= 0.67 ? 'correct' : score > 0 ? 'almost' : 'wrong', explanation: exercise.explanation }));
    ctx.complete({ success: !skipped && score >= 0.67, score, skipped });
  }

  const element = h('div', { class: 'exercise-roleplay' },
    h('h2', { class: 'exercise__instruction' }, instructionFor(exercise, 'roleplay')),
    h('p', { class: 'lead' }, exercise.scenario),
    h('p', {}, h('strong', {}, `${t('exercise.roleplay.you')} : `), exercise.userRole),
    conversation,
    turn,
  );
  // On attend que l'élément soit affiché pour placer le focus dans le champ.
  queueMicrotask(next);

  return {
    element,
    giveUp: () => finish(true),
    focus: () => turn.querySelector('input, button')?.focus(),
  };
}

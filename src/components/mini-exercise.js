/**
 * Mini-exercice de l'accueil : écouter une phrase, choisir son sens,
 * recevoir une explication. Sans compte, sans leçon à ouvrir, et sans effet
 * sur la progression (ni XP, ni « Mes erreurs ») : c'est un essai.
 *
 * Les phrases sont dans content/home/mini-exercises.json.
 */
import data from '../../content/home/mini-exercises.json';
import { h, icon, uid } from '../core/dom.js';
import { renderRichText } from '../core/rich-text.js';
import { t } from '../i18n/i18n.js';
import { isTtsSupported, speak, stopSpeaking } from '../voice/tts.js';

const { phrases } = data;

/** Mélange stable le temps d'un affichage (la bonne réponse n'est pas toujours la première). */
const shuffled = (list) => list.map((item) => [Math.random(), item]).sort(([a], [b]) => a - b).map(([, item]) => item);

/** Remplit la zone de l'exercice (la carte et son titre sont affichés par l'accueil). */
export function fillMiniExercise(body) {
  function show(index, { focus = false } = {}) {
    const phrase = phrases[index % phrases.length];
    const tts = isTtsSupported();
    const textId = uid('mini-text');
    const promptId = uid('mini-prompt');
    const text = h('p', { class: 'mini__text', id: textId, lang: 'en', hidden: tts }, phrase.en);
    const toggle = h('button', {
      class: 'btn btn--ghost', type: 'button', 'aria-expanded': 'false', 'aria-controls': textId,
      onclick: () => {
        text.hidden = !text.hidden;
        toggle.setAttribute('aria-expanded', String(!text.hidden));
        toggle.textContent = t(text.hidden ? 'mini.show' : 'mini.hide');
      },
    }, t('mini.show'));
    const listen = (slow) => h('button', {
      class: ['btn', 'btn--audio', 'btn--secondary'], type: 'button',
      onclick: async () => {
        if (await speak(phrase.en, { rate: slow ? 0.7 : 1 })) return;
        // La voix ne marche pas sur cet appareil : on montre la phrase.
        if (text.hidden && !toggle.hidden) toggle.click();
        failure.textContent = t('voice.failedTranscript');
        failure.hidden = false;
      },
    }, icon(slow ? 'icons/ui/volume-slow.svg' : 'icons/ui/volume.svg'), h('span', {}, t(slow ? 'mini.listenSlow' : 'mini.listen')));

    const failure = h('p', { class: 'mic-notice', role: 'status', hidden: true });
    const result = h('div', { 'aria-live': 'polite' });
    let answered = false;
    const choices = shuffled(phrase.choices).map((choice) => {
      const button = h('button', { class: 'mini__choice', type: 'button', onclick: () => answer(choice) }, h('span', {}, choice.text));
      return { choice, button };
    });

    function answer(chosen) {
      if (answered) return;
      answered = true;
      stopSpeaking();
      for (const { choice, button } of choices) {
        // aria-disabled (et non disabled) : le focus clavier reste en place.
        button.setAttribute('aria-disabled', 'true');
        if (choice.correct) {
          button.classList.add('mini__choice--good');
          button.append(h('span', { class: 'choice__mark' }, icon('icons/ui/check.svg'), t('exercise.mcq.rightChoice')));
        } else if (choice === chosen) {
          button.classList.add('mini__choice--bad');
          button.append(h('span', { class: 'choice__mark' }, icon('icons/ui/x.svg'), t('exercise.mcq.yourChoice')));
        }
      }
      text.hidden = false;
      toggle.hidden = true;
      result.replaceChildren(h('div', { class: ['feedback', chosen.correct ? 'feedback--success' : 'feedback--error'] },
        h('p', { class: 'feedback__title' }, icon(`icons/ui/${chosen.correct ? 'check' : 'x'}.svg`), t(chosen.correct ? 'mini.good' : 'mini.bad')),
        chosen.feedback ? h('p', {}, chosen.feedback) : null,
        h('div', { class: 'rich-text' }, renderRichText(phrase.explanation))),
      h('button', { class: 'btn btn--secondary', type: 'button', onclick: () => show(index + 1, { focus: true }) }, t('mini.next'), icon('icons/ui/arrow-right.svg')));
    }

    body.replaceChildren(
      tts
        ? h('div', { class: 'button-row' }, listen(false), listen(true), toggle)
        : h('p', {}, t('mini.noTts')),
      failure,
      text,
      h('p', { class: 'mini__prompt', id: promptId }, t('mini.choices')),
      h('div', { class: 'mini__choices', role: 'group', 'aria-labelledby': promptId }, choices.map((c) => c.button)),
      result,
    );
    if (focus) body.querySelector('button').focus();
  }

  show(0);
}

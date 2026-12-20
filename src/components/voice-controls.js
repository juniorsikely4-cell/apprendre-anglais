/**
 * Éléments d'interface liés au micro, partagés par les exercices oraux.
 *
 *   - micConsent()       : demande d'accord avant la première utilisation ;
 *   - micNotice()        : explique pourquoi on est en mode sans micro ;
 *   - speechButton()     : bouton « Parler » + message d'état ;
 *   - voiceRecorder()    : s'enregistrer et se réécouter (reste sur l'appareil) ;
 *   - withMicChoice()    : affiche la demande d'accord si besoin, puis le bon mode.
 *
 * Règle d'or : le micro ne bloque JAMAIS la progression. Chaque écran
 * oral propose un mode sans micro.
 */
import { h, icon, uid } from '../core/dom.js';
import { href } from '../router.js';
import { t } from '../i18n/i18n.js';
import { micAvailability, recognize, setMicChoice } from '../voice/stt.js';
import { isRecordingSupported, startRecording } from '../voice/recorder.js';
import { stopSpeaking } from '../voice/tts.js';

/** Message d'erreur en français pour un code de SpeechError. */
export function speechErrorMessage(code) {
  const messages = t('voice.errors');
  return messages[code] ?? messages.unknown;
}

/**
 * Demande d'accord pour la reconnaissance vocale.
 * @param {Function} onDecide reçoit 'on' ou 'off' (choix déjà enregistré)
 */
export function micConsent(onDecide) {
  const decide = (choice) => {
    setMicChoice(choice);
    onDecide(choice);
  };
  const titleId = uid('mic-consent');
  return h('div', { class: 'mic-consent', role: 'group', 'aria-labelledby': titleId },
    h('p', { class: 'mic-consent__title', id: titleId }, icon('icons/ui/mic.svg'), t('voice.micConsentTitle')),
    h('p', {}, t('voice.micConsentText')),
    h('p', { class: 'muted' }, t('voice.micConsentNote'), ' ', h('a', { href: href('/confidentialite') }, t('voice.privacyLink'))),
    h('div', { class: 'button-row' },
      h('button', { class: 'btn btn--primary', type: 'button', onclick: () => decide('on') }, icon('icons/ui/mic.svg'), t('voice.micAccept')),
      h('button', { class: 'btn btn--secondary', type: 'button', onclick: () => decide('off') }, t('voice.micDecline')),
    ),
  );
}

/** Courte explication du mode sans micro ('unsupported', 'off', 'offline' ou un code d'erreur). */
export function micNotice(reason) {
  const key = { unsupported: 'voice.noMicUnsupported', off: 'voice.noMicOff', offline: 'voice.noMicOffline' }[reason];
  return h('p', { class: 'mic-notice' }, icon('icons/ui/info.svg'), key ? t(key) : speechErrorMessage(reason));
}

/**
 * Affiche le bon mode dans un conteneur :
 *   - accord à demander → demande, puis réaffichage selon la réponse ;
 *   - micro disponible  → renderMic() ;
 *   - sinon             → renderFallback(raison).
 * @param {HTMLElement} container
 * @param {object} modes
 * @param {Function} modes.renderMic () => élément (ou rien s'il remplit lui-même le conteneur)
 * @param {Function} modes.renderFallback (raison) => élément (ou rien)
 */
export function withMicChoice(container, { renderMic, renderFallback }) {
  const show = () => {
    const availability = micAvailability();
    if (availability === 'ask') {
      container.replaceChildren(micConsent(() => {
        show();
        container.querySelector('button')?.focus();
      }));
    } else {
      // Chaque mode renvoie son contenu, ou remplit lui-même le conteneur.
      const content = availability === 'ok' ? renderMic() : renderFallback(availability);
      if (content instanceof Node && content !== container) container.replaceChildren(content);
    }
  };
  show();
}

/**
 * Bouton « Parler » : écoute une phrase puis appelle onResult.
 * @param {object} options
 * @param {string} [options.lang] accent de la reconnaissance
 * @param {Function} options.onResult ({ transcripts, confidence }) => void
 * @param {Function} [options.onError] (SpeechError) => void ; sinon message affiché
 * @param {string} [options.label] libellé du bouton
 * @returns {{ element: HTMLElement, button: HTMLButtonElement, setLabel: Function }}
 */
export function speechButton({ lang, onResult, onError, label = t('voice.speak') }) {
  const status = h('p', { class: 'speech-status', role: 'status' });
  const text = h('span', {}, label);
  let handle = null;

  const button = h('button', {
    class: 'btn btn--primary btn--large btn--mic', type: 'button', 'aria-pressed': 'false',
    onclick: async () => {
      // Deuxième appui pendant l'écoute : « J'ai fini ».
      if (handle) {
        handle.stop();
        return;
      }
      stopSpeaking(); // le haut-parleur ne doit pas parler dans le micro
      button.classList.add('is-listening');
      button.setAttribute('aria-pressed', 'true');
      text.textContent = t('voice.stopListening');
      status.textContent = t('voice.listening');
      handle = recognize({ lang });
      try {
        const result = await handle.promise;
        status.textContent = '';
        onResult(result);
      } catch (error) {
        if (error.code === 'aborted') status.textContent = '';
        else if (onError) {
          status.textContent = '';
          onError(error);
        } else status.textContent = speechErrorMessage(error.code);
      } finally {
        handle = null;
        button.classList.remove('is-listening');
        button.setAttribute('aria-pressed', 'false');
        text.textContent = label;
      }
    },
  }, icon('icons/ui/mic.svg'), text);

  return {
    element: h('div', { class: 'speech-input' }, button, status),
    button,
    setLabel(newLabel) {
      label = newLabel;
      if (!handle) text.textContent = newLabel;
    },
  };
}

/**
 * S'enregistrer et se réécouter. Renvoie null si le navigateur ne sait pas
 * enregistrer (l'exercice reste faisable sans).
 */
export function voiceRecorder() {
  if (!isRecordingSupported()) return null;
  const status = h('p', { class: 'speech-status', role: 'status' });
  const player = h('audio', { class: 'visually-hidden', preload: 'auto' });
  let recording = null;
  let url = null;

  const recordText = h('span', {}, t('voice.record'));
  const recordButton = h('button', { class: 'btn btn--secondary btn--record', type: 'button', 'aria-pressed': 'false', onclick: toggle },
    icon('icons/ui/record.svg'), recordText);
  const playButton = h('button', {
    class: 'btn btn--secondary', type: 'button', hidden: true,
    onclick: () => {
      stopSpeaking();
      player.currentTime = 0;
      player.play().catch(() => {});
    },
  }, icon('icons/ui/play.svg'), t('voice.playRecord'));

  async function stop() {
    const handle = recording;
    recording = null;
    recordButton.classList.remove('is-recording');
    recordButton.setAttribute('aria-pressed', 'false');
    recordButton.replaceChildren(icon('icons/ui/record.svg'), recordText);
    recordText.textContent = t('voice.recordAgain');
    const newUrl = await handle.stop();
    if (url) URL.revokeObjectURL(url); // libère l'enregistrement précédent
    url = newUrl;
    player.src = url;
    playButton.hidden = false;
    status.textContent = t('voice.recordReady');
  }

  async function toggle() {
    if (recording) {
      await stop();
      return;
    }
    stopSpeaking();
    try {
      recording = await startRecording({ maxMs: 15000, onAutoStop: () => recording && stop() });
    } catch {
      status.textContent = t('voice.recordError');
      recordButton.disabled = true;
      return;
    }
    recordButton.classList.add('is-recording');
    recordButton.setAttribute('aria-pressed', 'true');
    recordButton.replaceChildren(icon('icons/ui/stop.svg'), h('span', {}, t('voice.stopRecord')));
    status.textContent = t('voice.recording');
  }

  return h('div', { class: 'recorder' },
    h('div', { class: 'button-row' }, recordButton, playButton),
    status,
    player,
    h('p', { class: 'muted recorder__note' }, t('voice.recordNote')),
  );
}

/**
 * Phrase où les mots mal reconnus sont surlignés (et signalés aux lecteurs
 * d'écran par un texte caché : la couleur seule ne suffit pas).
 * @param {{text: string, ok: boolean}[]} words
 */
export function highlightedSentence(words) {
  return h('p', { class: 'speech-words', lang: 'en' },
    words.map((word, i) => [
      i > 0 ? ' ' : '',
      word.ok
        ? word.text
        : h('mark', { class: 'word-missed' }, word.text, h('span', { class: 'visually-hidden', lang: 'fr' }, ` (${t('exercise.pronunciation.missed')})`)),
    ]),
  );
}

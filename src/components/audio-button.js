/**
 * Bouton « Écouter » : lit un texte anglais avec la synthèse vocale.
 * Si le navigateur ne sait pas lire, le bouton n'est pas affiché : le texte
 * écrit reste toujours visible à côté (pas d'information uniquement sonore).
 */
import { h, icon } from '../core/dom.js';
import { t } from '../i18n/i18n.js';
import { isTtsSupported, speak, speakSequence } from '../voice/tts.js';

/**
 * @param {string} text texte anglais à lire
 * @param {object} [options]
 * @param {string} [options.label] libellé accessible (par défaut « Écouter : <texte> »)
 * @param {boolean} [options.slow] bouton de lecture lente (0,7x)
 * @param {boolean} [options.compact] icône seule (le libellé reste lu par les lecteurs d'écran)
 * @param {string} [options.lang] accent imposé
 * @param {Function} [options.onPlay] appelée à chaque lecture (compteur d'écoutes)
 * @param {string} [options.gender] voix féminine ou masculine (personnage d'un dialogue)
 * @param {string} [options.audio] enregistrement MP3 à lire à la place de la synthèse
 */
export function audioButton(text, { label, slow = false, compact = true, lang, onPlay, gender, audio } = {}) {
  if (!isTtsSupported()) return null;
  const visible = slow ? t('voice.listenSlow') : t('voice.listen');
  const accessibleLabel = label ?? `${visible} : ${text}`;
  return h('button', {
    class: ['btn', 'btn--audio', compact ? 'btn--icon' : 'btn--small btn--secondary'],
    type: 'button',
    'aria-label': compact ? accessibleLabel : null,
    title: compact ? visible : null,
    onclick: () => {
      if (onPlay && onPlay() === false) return; // nombre d'écoutes épuisé
      speak(text, { lang, gender, audio, rate: slow ? 0.7 : undefined });
    },
  },
  icon(slow ? 'icons/ui/volume-slow.svg' : 'icons/ui/volume.svg'),
  compact ? null : h('span', {}, visible),
  );
}

/**
 * Bouton qui lit un dialogue entier, une voix par personnage.
 * @param {{speakers: object[], lines: object[]}} dialogue
 * @param {{slow?: boolean}} [options]
 */
export function dialogueButton(dialogue, { slow = false } = {}) {
  if (!isTtsSupported()) return null;
  const voices = Object.fromEntries(dialogue.speakers.map((s) => [s.id, s]));
  const items = dialogue.lines.map((line) => ({
    text: line.en, gender: voices[line.speaker]?.voice, lang: voices[line.speaker]?.accent, rate: slow ? 0.7 : undefined,
  }));
  return h('button', { class: 'btn btn--audio btn--small btn--secondary', type: 'button', onclick: () => speakSequence(items) },
    icon(slow ? 'icons/ui/volume-slow.svg' : 'icons/ui/volume.svg'),
    h('span', {}, slow ? t('voice.listenSlow') : t('voice.listen')));
}

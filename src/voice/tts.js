/**
 * Synthèse vocale : faire lire un texte anglais par le navigateur.
 *
 * Elle utilise l'API speechSynthesis, présente dans tous les navigateurs
 * récents et gratuite : les voix sont fournies par le système (Windows,
 * Android, iOS, macOS…). Leur qualité varie donc d'un appareil à l'autre ;
 * voices.js choisit la meilleure disponible, et l'utilisateur peut en
 * imposer une sur la page Profil.
 *
 * Un enregistrement MP3 peut remplacer la synthèse (champ « audio » d'un mot
 * dans le JSON). S'il est introuvable, on revient à la synthèse vocale.
 *
 * Fonctionne hors ligne avec les voix « locales » du système ; certaines voix
 * en ligne (Google, Microsoft Online) demandent une connexion.
 */
import { assetUrl } from '../core/content.js';
import { store } from '../storage/index.js';
import { englishVoices, pickBestVoice, splitSentences } from './voices.js';

/** true si le navigateur sait lire du texte à voix haute. */
export function isTtsSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

/**
 * Les voix se chargent de façon asynchrone dans Chrome : la liste est vide
 * au premier appel. On attend donc l'événement « voiceschanged ».
 */
let voicesPromise = null;
export function loadVoices() {
  if (!isTtsSupported()) return Promise.resolve([]);
  voicesPromise ??= new Promise((resolve) => {
    const voices = speechSynthesis.getVoices();
    if (voices.length) {
      resolve(voices);
      return;
    }
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1500); // certains navigateurs ne déclenchent jamais l'événement
  });
  return voicesPromise.then((voices) => {
    // La liste peut s'être complétée entre-temps (voix en ligne de Chrome).
    const fresh = speechSynthesis.getVoices();
    return fresh.length >= voices.length ? fresh : voices;
  });
}

/** Voix anglaises du système, pour la liste de la page Profil. */
export async function getEnglishVoices() {
  return englishVoices(await loadVoices());
}

/**
 * Chaque nouvelle lecture reçoit un numéro. Quand on arrête ou qu'on lance
 * une autre lecture, le numéro change et la lecture précédente s'interrompt
 * (y compris au milieu d'une suite de phrases ou d'un dialogue).
 */
let generation = 0;
let currentAudio = null;

/** Arrête toute lecture en cours (en quittant une page, par exemple). */
export function stopSpeaking() {
  generation += 1;
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if (isTtsSupported()) speechSynthesis.cancel();
}

/** Lit un fichier audio. Renvoie false s'il n'a pas pu être lu. */
function playFile(path, rate, token) {
  return new Promise((resolve) => {
    const audio = new Audio(assetUrl(path));
    audio.playbackRate = rate;
    audio.preservesPitch = true; // ralentir sans rendre la voix grave
    currentAudio = audio;
    // Si une autre lecture démarre, on arrête celle-ci.
    const watcher = setInterval(() => {
      if (token !== generation) finish(true);
    }, 200);
    function finish(ok) {
      clearInterval(watcher);
      if (!ok || token !== generation) audio.pause();
      resolve(ok);
    }
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    audio.play().catch(() => finish(false));
  });
}

/** Sans aucun signe de vie de la voix après ce délai, on considère que la lecture a échoué. */
const START_TIMEOUT = 5000;

/**
 * Lit une phrase avec la synthèse vocale. Renvoie false si rien n'a pu être
 * lu. Une lecture interrompue (autre lecture, changement de page) n'est pas
 * un échec.
 */
function speakChunk(text, { lang, rate, voice }) {
  return new Promise((settle) => {
    let timer = null;
    const resolve = (ok) => {
      clearTimeout(timer);
      settle(ok);
    };
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice?.lang ?? lang;
    utterance.rate = rate;
    if (voice) utterance.voice = voice;
    utterance.onstart = () => clearTimeout(timer);
    utterance.onend = () => resolve(true);
    utterance.onerror = (event) => resolve(['canceled', 'interrupted'].includes(event?.error));
    timer = setTimeout(() => resolve(false), START_TIMEOUT);
    speechSynthesis.speak(utterance);
  });
}

/**
 * Lit un élément sans interrompre la suite (utilisé par speak et speakSequence).
 * Renvoie false si la lecture a échoué, true sinon (même interrompue).
 */
async function playItem({ text, lang, rate, gender, audio }, token) {
  const settings = store.get().settings;
  const finalRate = rate ?? settings.speechRate;
  if (audio && (await playFile(audio, finalRate, token))) return true;
  if (token !== generation || !text) return true;
  if (!isTtsSupported()) return false;
  const finalLang = lang ?? settings.accent;
  const voices = await loadVoices();
  // Des voix existent, mais aucune en anglais : une voix française lirait
  // n'importe quoi. (Liste vide : certains navigateurs lisent quand même.)
  if (voices.length && !englishVoices(voices).length) return token !== generation;
  const voice = pickBestVoice(voices, { lang: finalLang, gender, preferredName: settings.voiceName });
  for (const chunk of splitSentences(text)) {
    if (token !== generation) return true;
    const ok = await speakChunk(chunk, { lang: finalLang, rate: finalRate, voice });
    if (!ok && token === generation) return false;
  }
  return true;
}

/**
 * Lit un texte. Renvoie une promesse résolue à la fin de la lecture :
 * true si tout va bien (ou si la lecture a été interrompue), false si
 * l'appareil n'a pas pu lire.
 * @param {string} text
 * @param {object} [options]
 * @param {string} [options.lang] 'en-GB' ou 'en-US' (sinon réglage de l'utilisateur)
 * @param {number} [options.rate] vitesse (sinon réglage de l'utilisateur)
 * @param {string} [options.gender] 'female' | 'male' : voix préférée pour un personnage
 * @param {string} [options.audio] chemin d'un enregistrement MP3 (prioritaire)
 */
export function speak(text, options = {}) {
  stopSpeaking(); // une nouvelle lecture remplace la précédente
  return playItem({ text, ...options }, generation);
}

/**
 * Lit plusieurs textes à la suite (un dialogue entier, par exemple).
 * @param {object[]} items [{ text, lang, gender, audio }]
 * @param {object} [options]
 * @param {Function} [options.onItem] appelée avec l'index de l'élément lu (-1 à la fin)
 * @param {Function} [options.onFail] appelée si l'appareil n'a pas pu lire
 * @returns {Promise<boolean>} true si tout a été lu, false si la lecture a été arrêtée
 */
export async function speakSequence(items, { onItem, onFail } = {}) {
  stopSpeaking();
  const token = generation;
  for (let i = 0; i < items.length; i++) {
    if (token !== generation) break;
    onItem?.(i);
    if (!await playItem(items[i], token)) {
      onItem?.(-1);
      onFail?.();
      return false;
    }
    // Petite pause entre deux répliques, comme dans une vraie conversation.
    if (token === generation) await new Promise((r) => setTimeout(r, 350));
  }
  const complete = token === generation;
  onItem?.(-1);
  return complete;
}

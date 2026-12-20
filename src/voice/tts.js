/**
 * Synthèse vocale : faire lire un texte anglais par le navigateur.
 *
 * Elle utilise l'API speechSynthesis, présente dans tous les navigateurs
 * récents et gratuite : les voix sont fournies par le système (Windows,
 * Android, iOS, macOS…). Leur qualité varie donc d'un appareil à l'autre.
 *
 * Version de base (phase 3). La phase 4 ajoutera : choix de la meilleure voix,
 * voix masculine ou féminine selon le personnage, surlignage du mot lu et
 * réglages avancés.
 */
import { store } from '../storage/index.js';

/** true si le navigateur sait lire du texte à voix haute. */
export function isTtsSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

/**
 * Les voix se chargent de façon asynchrone dans Chrome : la liste est vide
 * au premier appel. On attend donc l'événement « voiceschanged ».
 */
let voicesPromise = null;
function loadVoices() {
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
  return voicesPromise;
}

/** Choisit une voix pour l'accent demandé : exacte (en-GB), sinon n'importe quel anglais. */
async function pickVoice(lang) {
  const voices = await loadVoices();
  const normalized = (v) => v.lang.replace('_', '-').toLowerCase();
  return voices.find((v) => normalized(v) === lang.toLowerCase() && v.localService)
    ?? voices.find((v) => normalized(v) === lang.toLowerCase())
    ?? voices.find((v) => normalized(v).startsWith('en'))
    ?? null;
}

/**
 * Lit un texte. Renvoie une promesse résolue à la fin de la lecture
 * (ou immédiatement si la synthèse n'est pas disponible).
 * @param {string} text
 * @param {object} [options]
 * @param {string} [options.lang] 'en-GB' ou 'en-US' (sinon réglage de l'utilisateur)
 * @param {number} [options.rate] vitesse (sinon réglage de l'utilisateur)
 */
export async function speak(text, { lang, rate } = {}) {
  if (!isTtsSupported() || !text) return;
  const settings = store.get().settings;
  const finalLang = lang ?? settings.accent;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = finalLang;
  utterance.rate = rate ?? settings.speechRate;
  const voice = await pickVoice(finalLang);
  if (voice) utterance.voice = voice;
  // Une nouvelle lecture remplace la précédente (pas de file d'attente qui s'allonge).
  speechSynthesis.cancel();
  return new Promise((resolve) => {
    utterance.onend = resolve;
    utterance.onerror = resolve;
    speechSynthesis.speak(utterance);
  });
}

/** Arrête toute lecture en cours (en quittant une page, par exemple). */
export function stopSpeaking() {
  if (isTtsSupported()) speechSynthesis.cancel();
}

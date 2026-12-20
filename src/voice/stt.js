/**
 * Reconnaissance vocale : transformer ce que dit l'apprenant en texte.
 *
 * Elle utilise l'API SpeechRecognition du navigateur (gratuite, sans clé).
 *   - Chrome, Edge, Samsung Internet : le son est envoyé aux serveurs de
 *     Google ou de Microsoft pour être transcrit → connexion obligatoire.
 *   - Safari (iPhone, Mac) : transcription par Apple.
 *   - Firefox : pas de reconnaissance vocale → mode sans micro.
 * C'est pourquoi l'apprenant donne son accord avant la première utilisation
 * (réglage « speechRecognition ») et peut toujours s'en passer.
 *
 * Ce site ne reçoit ni ne conserve aucun son : il ne voit que le texte
 * reconnu, le temps de calculer le score.
 */
import { store } from '../storage/index.js';

/** Constructeur de l'API (préfixé « webkit » dans Chrome et Safari). */
function recognitionClass() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

/** true si le navigateur propose la reconnaissance vocale. */
export function isSttSupported() {
  return Boolean(recognitionClass());
}

/**
 * Peut-on utiliser le micro maintenant ? Renvoie :
 *   'ok'          : oui ;
 *   'ask'         : il faut d'abord demander l'accord de l'apprenant ;
 *   'off'         : l'apprenant a choisi de ne pas l'utiliser ;
 *   'unsupported' : le navigateur ne sait pas faire (Firefox…) ;
 *   'offline'     : pas de connexion (la transcription se fait en ligne).
 */
export function micAvailability() {
  if (!isSttSupported()) return 'unsupported';
  const choice = store.get().settings.speechRecognition;
  if (choice === 'off') return 'off';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  if (choice !== 'on') return 'ask';
  return 'ok';
}

/** Enregistre le choix de l'apprenant ('on' ou 'off'). */
export function setMicChoice(choice) {
  store.update((s) => {
    s.settings.speechRecognition = choice;
  });
}

/** Erreur de reconnaissance avec un code simple, traduit plus tard en message. */
export class SpeechError extends Error {
  /**
   * @param {'denied'|'no-speech'|'no-mic'|'network'|'aborted'|'unsupported'|'unknown'} code
   */
  constructor(code, detail = '') {
    super(detail || code);
    this.code = code;
  }
}

/** Traduit les codes d'erreur du navigateur en codes simples. */
const ERROR_CODES = {
  'not-allowed': 'denied',
  'service-not-allowed': 'denied',
  'no-speech': 'no-speech',
  'audio-capture': 'no-mic',
  network: 'network',
  aborted: 'aborted',
  'language-not-supported': 'unsupported',
};

let active = null;

/** Arrête l'écoute en cours (en quittant une page, par exemple). */
export function stopListening() {
  active?.abort();
  active = null;
}

/**
 * Écoute une phrase et renvoie ce qui a été compris.
 * L'écoute s'arrête seule quand l'apprenant se tait, ou au bout de timeoutMs.
 * @param {object} [options]
 * @param {string} [options.lang] 'en-GB' ou 'en-US' (sinon réglage de l'utilisateur)
 * @param {number} [options.timeoutMs]
 * @returns {{ promise: Promise<{transcripts: string[], confidence: number}>, stop: Function, abort: Function }}
 *   stop() termine l'écoute et garde ce qui a été dit ; abort() annule.
 */
export function recognize({ lang, timeoutMs = 12000 } = {}) {
  const Recognition = recognitionClass();
  if (!Recognition) {
    return { promise: Promise.reject(new SpeechError('unsupported')), stop() {}, abort() {} };
  }
  stopListening();
  const recognition = new Recognition();
  recognition.lang = lang ?? store.get().settings.accent;
  recognition.continuous = false; // une seule phrase
  recognition.interimResults = false;
  recognition.maxAlternatives = 5; // plusieurs propositions : on gardera la meilleure

  let timer = null;
  const promise = new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (active?.recognition === recognition) active = null;
      fn(value);
    };
    recognition.onresult = (event) => {
      const transcripts = [];
      let confidence = 0;
      for (const result of event.results) {
        for (let i = 0; i < result.length; i++) {
          if (result[i].transcript) transcripts.push(result[i].transcript.trim());
          if (i === 0) confidence = Math.max(confidence, result[i].confidence ?? 0);
        }
      }
      if (transcripts.length) finish(resolve, { transcripts, confidence });
      else finish(reject, new SpeechError('no-speech'));
    };
    recognition.onerror = (event) => finish(reject, new SpeechError(ERROR_CODES[event.error] ?? 'unknown', event.error));
    // Fin sans résultat (l'apprenant n'a rien dit).
    recognition.onend = () => finish(reject, new SpeechError('no-speech'));
    timer = setTimeout(() => recognition.stop(), timeoutMs);
    try {
      recognition.start();
    } catch (error) {
      finish(reject, new SpeechError('unknown', error.message));
    }
  });

  const handle = {
    recognition,
    promise,
    stop: () => recognition.stop(),
    abort: () => recognition.abort(),
  };
  active = handle;
  return handle;
}

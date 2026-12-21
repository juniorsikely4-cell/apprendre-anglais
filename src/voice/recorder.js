/**
 * Enregistrement de sa propre voix, pour se réécouter (shadowing,
 * prononciation sans reconnaissance vocale).
 *
 * Utilise MediaRecorder (Chrome, Edge, Firefox, Safari récents).
 * L'enregistrement reste dans la mémoire de la page : il n'est jamais
 * envoyé nulle part ni sauvegardé, et disparaît quand on quitte l'exercice.
 */

/** true si le navigateur sait enregistrer le micro. */
export function isRecordingSupported() {
  return typeof window !== 'undefined'
    && Boolean(navigator.mediaDevices?.getUserMedia)
    && typeof window.MediaRecorder === 'function';
}

let current = null;
/** Change à chaque arrêt : une autorisation accordée trop tard est alors ignorée. */
let request = 0;

/** Arrête l'enregistrement en cours et libère le micro (voyant éteint). */
export function stopRecording() {
  request += 1;
  current?.cancel();
  current = null;
}

/**
 * Démarre un enregistrement.
 * @param {object} [options]
 * @param {number} [options.maxMs] durée maximale (arrêt automatique)
 * @param {Function} [options.onAutoStop] appelée si l'arrêt est automatique
 * @returns {Promise<{ stop: () => Promise<string>, cancel: Function }>}
 *   stop() renvoie l'adresse locale (blob:) de l'enregistrement.
 *   La promesse est rejetée si le micro est refusé ou absent.
 */
export async function startRecording({ maxMs = 15000, onAutoStop } = {}) {
  stopRecording();
  const mine = request;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  if (mine !== request) {
    // L'élève a quitté l'exercice avant de répondre : on éteint le micro.
    stream.getTracks().forEach((track) => track.stop());
    throw new Error('recording-cancelled');
  }
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const releaseMic = () => stream.getTracks().forEach((track) => track.stop());

  let stopPromise = null;
  const stop = () => {
    stopPromise ??= new Promise((resolve) => {
      clearTimeout(timer);
      recorder.onstop = () => {
        releaseMic();
        resolve(URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })));
      };
      if (recorder.state === 'inactive') recorder.onstop();
      else recorder.stop();
    });
    if (current?.stop === stop) current = null;
    return stopPromise;
  };
  const cancel = () => {
    clearTimeout(timer);
    recorder.onstop = null;
    if (recorder.state !== 'inactive') recorder.stop();
    releaseMic();
  };
  const timer = setTimeout(() => {
    stop();
    onAutoStop?.();
  }, maxMs);

  recorder.start();
  current = { stop, cancel };
  return current;
}

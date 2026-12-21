/**
 * Choix de la meilleure voix de synthèse parmi celles du système.
 *
 * Chaque appareil propose ses propres voix (Windows, Android, iOS, macOS,
 * Chrome…) avec des qualités très inégales. On leur donne une note :
 *   - bon accent (en-GB ou en-US) : indispensable, sinon autre anglais ;
 *   - voix « naturelles » ou « améliorées » (Natural, Neural, Enhanced,
 *     Premium, Google…) : nettement plus agréables à écouter ;
 *   - voix féminine ou masculine si le personnage du dialogue le demande.
 *     Les navigateurs ne disent pas si une voix est féminine ou masculine :
 *     on le devine à partir des prénoms les plus courants dans les noms de voix.
 *
 * Fonctions « pures » (aucun accès au navigateur) : testées dans
 * tests/unit/voice.test.js.
 */

/** Indices de qualité trouvés dans le nom des voix. */
const QUALITY_HINTS = /natural|neural|enhanced|premium|online|google|siri/i;
/** Voix « gadgets » de macOS (chuchotement, orgue…) : à éviter absolument. */
const NOVELTY_VOICES = /albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley/i;

const FEMALE_HINTS = /female|woman|samantha|karen|serena|kate|moira|tessa|fiona|victoria|susan|zira|hazel|libby|sonia|aria|jenny|emma|amy|joanna|salli|kimberly|ivy|kendra|olivia|ava|allison|nicky|catherine|martha|michelle|ana|clara|natasha|maisie|stephanie/i;
const MALE_HINTS = /\bmale\b|\bman\b|daniel|alex\b|fred|arthur|oliver|david|mark|george|ryan|guy|rishi|thomas|brian|matthew|joey|justin|russell|aaron|tom\b|andrew|christopher|eric|roger|steffan|william|james|noah/i;

/** Langue d'une voix sous forme normalisée : « en_GB » → « en-gb ». */
export function voiceLang(voice) {
  return String(voice.lang ?? '').replace('_', '-').toLowerCase();
}

/** Devine le genre d'une voix d'après son nom : 'female', 'male' ou null. */
export function guessGender(voice) {
  const name = voice.name ?? '';
  if (FEMALE_HINTS.test(name)) return 'female';
  if (MALE_HINTS.test(name)) return 'male';
  return null;
}

/** Ne garde que les voix anglaises utilisables. */
export function englishVoices(voices) {
  return voices.filter((v) => voiceLang(v).startsWith('en') && !NOVELTY_VOICES.test(v.name ?? ''));
}

/**
 * Note d'une voix (plus c'est haut, mieux c'est).
 * @param {SpeechSynthesisVoice} voice
 * @param {object} wanted { lang: 'en-GB', gender?: 'female' | 'male' }
 */
export function scoreVoice(voice, { lang, gender } = {}) {
  const vl = voiceLang(voice);
  if (!vl.startsWith('en') || NOVELTY_VOICES.test(voice.name ?? '')) return -1;
  let score = 0;
  if (lang && vl === lang.toLowerCase()) score += 100; // bon accent : le critère principal
  if (QUALITY_HINTS.test(voice.name ?? '')) score += 20;
  if (gender && gender !== 'any') {
    const guessed = guessGender(voice);
    if (guessed === gender) score += 15;
    else if (guessed) score -= 15;
  }
  if (voice.localService) score += 5; // fonctionne aussi hors ligne
  if (voice.default) score += 2;
  return score;
}

/**
 * Choisit une voix.
 * @param {SpeechSynthesisVoice[]} voices voix du système
 * @param {object} wanted
 * @param {string} wanted.lang accent voulu
 * @param {string} [wanted.gender] 'female' | 'male' | 'any'
 * @param {string} [wanted.preferredName] voix choisie par l'utilisateur (page Profil)
 * @returns {SpeechSynthesisVoice | null}
 */
export function pickBestVoice(voices, { lang, gender, preferredName } = {}) {
  // Le choix de l'utilisateur passe en premier, sauf si un personnage
  // demande l'autre genre (pour distinguer deux voix dans un dialogue).
  if (preferredName) {
    const preferred = voices.find((v) => v.name === preferredName);
    if (preferred && (!gender || gender === 'any' || guessGender(preferred) !== (gender === 'female' ? 'male' : 'female'))) {
      return preferred;
    }
  }
  // Karen est la voix du mode automatique, si l'appareil la propose.
  // Garder le réglage américain et les répliques masculines distinctes.
  if (lang?.toLowerCase() !== 'en-us' && gender !== 'male') {
    const karen = englishVoices(voices)
      .filter((voice) => voiceLang(voice) === 'en-au' && /\bkaren\b/i.test(voice.name ?? ''))
      .sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];
    if (karen) return karen;
  }
  let best = null;
  let bestScore = -1;
  for (const voice of voices) {
    const score = scoreVoice(voice, { lang, gender });
    if (score > bestScore) {
      best = voice;
      bestScore = score;
    }
  }
  return bestScore >= 0 ? best : null;
}

/**
 * Découpe un long texte en phrases. Chrome coupe parfois la lecture d'un
 * texte trop long (au-delà d'environ 15 secondes) : lire phrase par phrase
 * évite ce problème.
 */
export function splitSentences(text, maxLength = 220) {
  const sentences = String(text).match(/[^.!?\n]+[.!?]*["”’)]*\s*|\n+/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  const chunks = [];
  for (const sentence of sentences) {
    if (sentence.length <= maxLength) {
      chunks.push(sentence);
      continue;
    }
    // Phrase très longue : on coupe aux virgules.
    let current = '';
    for (const part of sentence.split(/(?<=,)\s+/)) {
      if (current && (current + ' ' + part).length > maxLength) {
        chunks.push(current);
        current = part;
      } else {
        current = current ? `${current} ${part}` : part;
      }
    }
    if (current) chunks.push(current);
  }
  return chunks;
}

/**
 * Score de prononciation : on compare ce que la reconnaissance vocale a
 * compris avec la phrase attendue, mot par mot.
 *
 * Exemple : phrase attendue « Could I have a quiet room? »,
 * le navigateur a compris « could I have a quite room ».
 *   → 5 mots reconnus sur 6 = 83 %, et « quiet » est surligné.
 *
 * Limites honnêtes (expliquées à l'apprenant) : la reconnaissance vocale
 * devine des mots, elle ne mesure pas l'accent. Un mot mal reconnu peut
 * venir d'un bruit de fond ou d'un micro de mauvaise qualité. On reste donc
 * tolérant :
 *   - mots qui se prononcent pareil (« to / too / two », « right / write »)
 *     considérés comme identiques ;
 *   - chiffres et nombres écrits en lettres équivalents (« 5 » = « five ») ;
 *   - orthographes britannique et américaine équivalentes
 *     (« colour » / « color », « centre » / « center »).
 * Les contractions sont développées des deux côtés (« I'm » = « I am »).
 *
 * Fonctions pures, testées dans tests/unit/voice.test.js.
 */
import { normalize, stripAccents } from '../core/answer-matcher.js';

/** Nombres écrits en lettres → chiffres (les plus fréquents à l'oral). */
const NUMBER_WORDS = {
  zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7',
  eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', thirteen: '13', fourteen: '14',
  fifteen: '15', sixteen: '16', seventeen: '17', eighteen: '18', nineteen: '19', twenty: '20',
  thirty: '30', forty: '40', fifty: '50', sixty: '60', seventy: '70', eighty: '80', ninety: '90',
  hundred: '100',
  first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', sixth: '6th',
  seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th',
};

/** Groupes de mots qui se prononcent de la même façon (homophones). */
const HOMOPHONE_GROUPS = [
  ['to', 'too', '2'], ['for', '4'], ['1', 'won'], ['8', 'ate'],
  ['there', 'their'], ['right', 'write'], ['here', 'hear'], ['see', 'sea'],
  ['by', 'buy', 'bye'], ['know', 'no'], ['new', 'knew'], ['i', 'eye'],
  ['our', 'hour'], ['wait', 'weight'], ['where', 'wear'], ['weather', 'whether'],
  ['meet', 'meat'], ['mail', 'male'], ['flower', 'flour'], ['week', 'weak'],
  ['whole', 'hole'], ['would', 'wood'], ['peace', 'piece'], ['plane', 'plain'],
  ['sale', 'sail'], ['sun', 'son'], ['tail', 'tale'], ['way', 'weigh'],
  ['which', 'witch'], ['road', 'rode'], ['fare', 'fair'], ['stair', 'stare'],
  ['ok', 'okay'], ['mr', 'mister'], ['mrs', 'missus'],
];
const HOMOPHONES = new Map();
HOMOPHONE_GROUPS.forEach((group) => group.forEach((word) => HOMOPHONES.set(word, group[0])));

/** Forme canonique d'un mot : chiffres, homophones, sans accents. */
export function canonicalWord(word) {
  const plain = stripAccents(word);
  const number = NUMBER_WORDS[plain] ?? plain;
  return HOMOPHONES.get(number) ?? number;
}

/** Orthographes britanniques et américaines qui ne suivent aucune règle. */
const SPELLING_PAIRS = { grey: 'gray', programme: 'program', cheque: 'check', tyre: 'tire', mum: 'mom', aeroplane: 'airplane', jewellery: 'jewelry', pyjamas: 'pajamas' };

/**
 * Ramène l'orthographe britannique à l'orthographe américaine, pour que
 * « colour » = « color » : le navigateur écrit l'une ou l'autre selon
 * l'accent choisi. On applique des règles précises plutôt qu'une tolérance
 * d'une lettre : en prononciation, une seule lettre change souvent le mot
 * (« booking » / « cooking », « light » / « right »).
 */
export function americanSpelling(word) {
  if (SPELLING_PAIRS[word]) return SPELLING_PAIRS[word];
  if (word.length < 5) return word;
  return word
    .replace(/([^aeiou])our(s|ed|ing|ite|ites|able)?$/, '$1or$2') // colour, favourite, neighbours
    .replace(/([^aeiou])tre(s)?$/, '$1ter$2') // centre, theatre, metres
    .replace(/(?<=[a-z]{2})is(e|es|ed|ing|ation|ations)$/, 'iz$1') // realise, organisation
    .replace(/(?<=[a-z]{2})ys(e|es|ed|ing)$/, 'yz$1') // analyse
    .replace(/([aeiou])ll(ed|ing|er|ers)$/, '$1l$2') // travelled, cancelling
    .replace(/(?<=[a-z]{3})ogue$/, 'og') // catalogue, dialogue
    .replace(/(?<=[a-z]{2})ence$/, (match, offset, whole) => (/^(defence|offence|licence)$/.test(whole) ? 'ense' : match));
}

/** Deux mots sont-ils « les mêmes » pour la reconnaissance vocale ? */
export function sameWord(a, b) {
  const ca = canonicalWord(a);
  const cb = canonicalWord(b);
  return ca === cb || americanSpelling(ca) === americanSpelling(cb);
}

/** Mots comparables d'un texte : « I'm in room 512. » → ['i', 'am', 'in', 'room', '512']. */
export function speechTokens(text) {
  return normalize(text).split(' ').filter(Boolean);
}

/**
 * Alignement de deux listes de mots (plus longue sous-suite commune) :
 * renvoie, pour chaque mot attendu, true s'il a été retrouvé dans l'ordre.
 */
function alignTokens(expected, heard) {
  const n = expected.length;
  const m = heard.length;
  const table = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] = sameWord(expected[i], heard[j])
        ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const found = new Array(n).fill(false);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (sameWord(expected[i], heard[j]) && table[i][j] === table[i + 1][j + 1] + 1) {
      found[i] = true;
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return found;
}

/**
 * Score d'une transcription par rapport à la phrase attendue.
 * @param {string} expected phrase attendue, telle qu'affichée
 * @param {string} heard ce que la reconnaissance vocale a compris
 * @returns {{ score: number, words: {text: string, ok: boolean}[], heard: string }}
 *   score de 0 à 100 ; words = mots affichés de la phrase, avec ok = reconnu.
 */
export function scoreTranscript(expected, heard) {
  // On découpe la phrase affichée en mots « visibles » (avec leur ponctuation),
  // puis chaque mot visible en mots comparables (« doesn't » → « does not »).
  const displayWords = String(expected).split(/\s+/).filter(Boolean);
  const owners = [];
  const tokens = [];
  displayWords.forEach((word, index) => {
    for (const token of speechTokens(word)) {
      tokens.push(token);
      owners.push(index);
    }
  });
  const found = alignTokens(tokens, speechTokens(heard));
  // Un mot visible est reconnu si toutes ses parties l'ont été.
  const ok = displayWords.map(() => true);
  const counted = displayWords.map(() => false);
  owners.forEach((owner, k) => {
    counted[owner] = true;
    if (!found[k]) ok[owner] = false;
  });
  const total = counted.filter(Boolean).length;
  const recognized = counted.filter((c, index) => c && ok[index]).length;
  return {
    score: total ? Math.round((recognized / total) * 100) : 0,
    // Un « mot » sans lettres (tiret isolé…) n'est jamais surligné.
    words: displayWords.map((text, index) => ({ text, ok: !counted[index] || ok[index] })),
    heard: String(heard ?? ''),
  };
}

/**
 * Meilleur score parmi les transcriptions proposées par le navigateur
 * (il en donne parfois plusieurs, de la plus probable à la moins probable).
 */
export function scorePronunciation(expected, transcripts) {
  const list = (Array.isArray(transcripts) ? transcripts : [transcripts]).filter((x) => typeof x === 'string');
  if (!list.length) return scoreTranscript(expected, '');
  return list
    .map((heard) => scoreTranscript(expected, heard))
    .reduce((best, current) => (current.score > best.score ? current : best));
}

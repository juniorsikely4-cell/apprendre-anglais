/**
 * Correcteur de réponses écrites : le cœur de la correction « tolérante ».
 *
 * Étapes, pour comparer la réponse de l'apprenant aux réponses acceptées :
 *   1. EXPANSION des réponses du JSON :
 *        "I'd like to [book|reserve] a (double) room"
 *      devient 4 phrases complètes (book/reserve × avec/sans « double »).
 *   2. NORMALISATION des deux côtés : minuscules, apostrophes, ponctuation,
 *      espaces, contractions (« I'm » = « I am »).
 *   3. COMPARAISON : identique → « correct » ; sinon, si la différence est
 *      une petite faute de frappe ou un accent → « presque juste » ; sinon
 *      → « faux ».
 *
 * Ce fichier ne touche jamais à l'affichage : il est entièrement testable
 * (tests/unit/answer-matcher.test.js).
 */

/* ------------------------------------------------------------------ */
/* 1. Expansion de la syntaxe [a|b] et (facultatif)                    */
/* ------------------------------------------------------------------ */

/** Limite de sécurité : au-delà, la réponse est probablement mal écrite. */
const MAX_EXPANSIONS = 500;

/**
 * Découpe un modèle en morceaux : texte simple, choix [a|b], facultatif (x).
 * Le contenu d'une parenthèse peut lui-même contenir des choix :
 * "(a [big|small])" est accepté.
 */
function tokenize(pattern) {
  const tokens = [];
  let i = 0;
  let literal = '';
  const flush = () => {
    if (literal) tokens.push({ type: 'text', value: literal });
    literal = '';
  };
  while (i < pattern.length) {
    const ch = pattern[i];
    if (ch === '[') {
      const end = pattern.indexOf(']', i);
      if (end === -1) {
        literal += pattern.slice(i);
        break;
      }
      flush();
      tokens.push({ type: 'choice', options: pattern.slice(i + 1, end).split('|') });
      i = end + 1;
    } else if (ch === '(') {
      // On cherche la parenthèse fermante correspondante.
      let depth = 0;
      let end = -1;
      for (let j = i; j < pattern.length; j++) {
        if (pattern[j] === '(') depth++;
        if (pattern[j] === ')') depth--;
        if (depth === 0) {
          end = j;
          break;
        }
      }
      if (end === -1) {
        literal += pattern.slice(i);
        break;
      }
      flush();
      tokens.push({ type: 'optional', value: pattern.slice(i + 1, end) });
      i = end + 1;
    } else {
      literal += ch;
      i += 1;
    }
  }
  flush();
  return tokens;
}

/** Nettoie les espaces après expansion : « a  room » → « a room », « here , » → « here, ». */
function tidy(text) {
  return text.replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').trim();
}

/**
 * Renvoie toutes les phrases décrites par un modèle.
 * Les versions AVEC les parties facultatives viennent en premier : la toute
 * première phrase sert donc de réponse modèle, la plus complète.
 */
export function expandPattern(pattern) {
  let results = [''];
  for (const token of tokenize(pattern)) {
    let variants;
    if (token.type === 'text') variants = [token.value];
    else if (token.type === 'choice') variants = token.options;
    else variants = [...expandPattern(token.value), ''];
    const next = [];
    for (const start of results) {
      for (const variant of variants) {
        next.push(start + variant);
        if (next.length >= MAX_EXPANSIONS) break;
      }
      if (next.length >= MAX_EXPANSIONS) break;
    }
    results = next;
  }
  return [...new Set(results.map(tidy))].filter(Boolean);
}

/** Réponse modèle à afficher : première expansion du premier modèle. */
export function modelAnswer(patterns) {
  return expandPattern(patterns[0])[0] ?? patterns[0];
}

/* ------------------------------------------------------------------ */
/* 2. Normalisation                                                    */
/* ------------------------------------------------------------------ */

/**
 * Contractions anglaises, ramenées à leur forme longue des DEUX côtés.
 * Ainsi « I'm » et « I am » deviennent identiques. Les formes sans
 * apostrophe (« dont », « im ») sont aussi acceptées quand elles ne
 * peuvent pas être confondues avec un autre mot (« its », « were », « ill »
 * ne sont donc PAS dans la liste).
 */
const CONTRACTIONS = {
  "i'm": 'i am', im: 'i am',
  "you're": 'you are', youre: 'you are',
  "we're": 'we are',
  "they're": 'they are', theyre: 'they are',
  "he's": 'he is', "she's": 'she is', "it's": 'it is',
  "that's": 'that is', thats: 'that is',
  "what's": 'what is', whats: 'what is',
  "where's": 'where is', "who's": 'who is', "there's": 'there is', "here's": 'here is',
  "how's": 'how is',
  "let's": 'let us', lets: 'let us',
  "i've": 'i have', ive: 'i have',
  "you've": 'you have', "we've": 'we have', "they've": 'they have',
  "i'll": 'i will', "you'll": 'you will', "he'll": 'he will', "she'll": 'she will',
  "it'll": 'it will', "we'll": 'we will', "they'll": 'they will',
  "i'd": 'i would', "you'd": 'you would', "he'd": 'he would', "she'd": 'she would',
  "we'd": 'we would', "they'd": 'they would',
  "isn't": 'is not', isnt: 'is not',
  "aren't": 'are not', arent: 'are not',
  "wasn't": 'was not', wasnt: 'was not',
  "weren't": 'were not', werent: 'were not',
  "don't": 'do not', dont: 'do not',
  "doesn't": 'does not', doesnt: 'does not',
  "didn't": 'did not', didnt: 'did not',
  "haven't": 'have not', havent: 'have not',
  "hasn't": 'has not', hasnt: 'has not',
  "hadn't": 'had not', hadnt: 'had not',
  "won't": 'will not',
  "wouldn't": 'would not', wouldnt: 'would not',
  "shouldn't": 'should not', shouldnt: 'should not',
  "couldn't": 'could not', couldnt: 'could not',
  "can't": 'cannot', cant: 'cannot',
  "mustn't": 'must not',
  "needn't": 'need not',
  'can not': 'cannot',
};

const CONTRACTION_PATTERN = new RegExp(
  `(^|\\s)(${Object.keys(CONTRACTIONS).map((k) => k.replace(/[.*+?^${}()|[\]\\']/g, '\\$&')).join('|')})(?=\\s|$)`,
  'g',
);

/** Retire les accents : « é » → « e ». Sert à reconnaître une simple erreur d'accent. */
export function stripAccents(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Met un texte sous une forme comparable.
 *   « I’m  tired. » → « i am tired »
 *   « Petit-déjeuner ! » → « petit dejeuner » (sans accents si keepAccents = false)
 */
export function normalize(text, { keepAccents = true } = {}) {
  let result = String(text ?? '')
    .normalize('NFC')
    .toLowerCase()
    // Toutes les apostrophes typographiques deviennent ' (clavier de téléphone).
    .replace(/[’‘`´ʼ]/g, "'")
    // Le trait d'union compte comme un espace : « Wi-Fi » = « wi fi ».
    .replace(/[-‐–—]/g, ' ')
    // Ponctuation retirée (sauf l'apostrophe, qui fait partie des mots).
    .replace(/[.,!?;:"“”«»…()[\]{}/\\]/g, ' ')
    // Une apostrophe isolée (guillemet simple) est retirée.
    .replace(/(^|\s)'+|'+(\s|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
  result = result.replace(CONTRACTION_PATTERN, (_match, before, word) => before + CONTRACTIONS[word]);
  // « wifi » = « wi fi » : on retire les espaces internes de ce mot fréquent.
  result = result.replace(/\bwi fi\b/g, 'wifi');
  if (!keepAccents) result = stripAccents(result);
  return result;
}

/* ------------------------------------------------------------------ */
/* 3. Comparaison                                                      */
/* ------------------------------------------------------------------ */

/** Distance de Levenshtein : nombre minimal de lettres à ajouter, retirer ou changer. */
export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

/**
 * Nombre de fautes de frappe tolérées selon la longueur de la réponse.
 *   strict : aucune ; normal : 1 pour ~8 lettres ; lenient : 1 pour ~5 lettres.
 * Pour un mot très court (moins de 4 lettres), aucune faute n'est tolérée :
 * « in » et « on » sont deux mots différents, pas une faute de frappe.
 */
export function allowedTypos(length, tolerance = 'normal') {
  if (tolerance === 'strict' || length < 4) return 0;
  const perLetters = tolerance === 'lenient' ? 5 : 8;
  return Math.max(1, Math.floor(length / perLetters));
}

/**
 * Compare une réponse à une liste de modèles.
 * @returns {{
 *   status: 'correct' | 'almost' | 'wrong' | 'empty',
 *   reason?: 'accents' | 'typo',
 *   expected: string,   // réponse modèle à afficher
 *   closest: string,    // réponse acceptée la plus proche de celle donnée
 * }}
 */
export function checkAnswer(input, patterns, { tolerance = 'normal' } = {}) {
  const expected = modelAnswer(patterns);
  const given = normalize(input);
  if (!given) return { status: 'empty', expected, closest: expected };

  const candidates = patterns.flatMap(expandPattern);
  const normalized = candidates.map((c) => normalize(c));

  const exact = normalized.indexOf(given);
  if (exact !== -1) return { status: 'correct', expected, closest: candidates[exact] };

  // Erreur d'accent seulement (« reservation » au lieu de « réservation »).
  const givenNoAccents = stripAccents(given);
  const accentMatch = normalized.findIndex((n) => stripAccents(n) === givenNoAccents);
  if (accentMatch !== -1 && tolerance !== 'strict') {
    return { status: 'almost', reason: 'accents', expected, closest: candidates[accentMatch] };
  }

  // Faute de frappe : on cherche la réponse acceptée la plus proche.
  let best = { index: 0, distance: Infinity };
  normalized.forEach((n, index) => {
    const distance = levenshtein(stripAccents(n), givenNoAccents);
    if (distance < best.distance) best = { index, distance };
  });
  const closest = candidates[best.index];
  if (best.distance <= allowedTypos(normalized[best.index].length, tolerance)) {
    return { status: 'almost', reason: 'typo', expected, closest };
  }
  return { status: 'wrong', expected, closest };
}

/** true si le statut compte comme une réussite. */
export function isSuccess(status) {
  return status === 'correct' || status === 'almost';
}

/**
 * Cherche si une expression (modèle) apparaît DANS un texte plus long.
 * Sert aux points clés des traductions longues et aux mots-clés des jeux de rôle.
 * Une petite faute de frappe est tolérée sur les expressions assez longues.
 */
export function containsPattern(text, patterns) {
  const haystack = ` ${stripAccents(normalize(text))} `;
  const words = haystack.trim().split(' ');
  for (const candidate of patterns.flatMap(expandPattern)) {
    const needle = stripAccents(normalize(candidate));
    if (!needle) continue;
    if (haystack.includes(` ${needle} `)) return true;
    // Tolérance : on compare l'expression à chaque groupe de mots de même longueur.
    const size = needle.split(' ').length;
    const typos = allowedTypos(needle.length, 'normal');
    if (typos === 0) continue;
    for (let i = 0; i + size <= words.length; i++) {
      if (levenshtein(words.slice(i, i + size).join(' '), needle) <= typos) return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* 4. Différences mot à mot, pour l'affichage de la correction         */
/* ------------------------------------------------------------------ */

/**
 * Compare deux phrases mot à mot (algorithme de la plus longue sous-suite
 * commune). Renvoie une liste de { word, kind } où kind vaut :
 *   'same'    : mot présent des deux côtés ;
 *   'missing' : mot attendu mais absent de la réponse ;
 *   'extra'   : mot de la réponse qui n'était pas attendu.
 * La comparaison ignore majuscules, ponctuation et accents, mais l'affichage
 * garde les mots tels qu'ils ont été écrits.
 */
export function wordDiff(given, expected) {
  const split = (text) => String(text).trim().split(/\s+/).filter(Boolean);
  const a = split(given);
  const b = split(expected);
  const key = (w) => stripAccents(normalize(w));
  const ka = a.map(key);
  const kb = b.map(key);
  // Tableau des longueurs de sous-suites communes.
  const table = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] = ka[i] === kb[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const result = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (ka[i] === kb[j]) {
      result.push({ word: b[j], kind: 'same' });
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      result.push({ word: a[i], kind: 'extra' });
      i++;
    } else {
      result.push({ word: b[j], kind: 'missing' });
      j++;
    }
  }
  while (i < a.length) result.push({ word: a[i++], kind: 'extra' });
  while (j < b.length) result.push({ word: b[j++], kind: 'missing' });
  return result;
}

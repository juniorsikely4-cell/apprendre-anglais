#!/usr/bin/env node
/**
 * Vérification du contenu pédagogique : npm run check:content
 *
 * Ce script est lancé :
 *   - à la main par un contributeur, après avoir ajouté ou modifié une leçon ;
 *   - automatiquement avant chaque construction (npm run build) ;
 *   - par GitHub Actions sur chaque pull request.
 *
 * Il vérifie deux choses :
 *   1. le FORMAT : chaque fichier respecte son schéma JSON (content/schemas/) ;
 *   2. la COHÉRENCE : ce qu'un schéma ne sait pas vérifier seul (le module
 *      existe, les images existent, les identifiants sont uniques…).
 *
 * Les erreurs bloquent la construction. Les avertissements sont affichés
 * mais n'empêchent pas la publication.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { containsPattern } from '../src/core/answer-matcher.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CONTENT = join(ROOT, 'content');
const PUBLIC = join(ROOT, 'public');

const errors = [];
const warnings = [];
const error = (file, message) => errors.push(`${file} : ${message}`);
const warn = (file, message) => warnings.push(`${file} : ${message}`);

/* ------------------------------------------------------------------ */
/* Outils                                                              */
/* ------------------------------------------------------------------ */

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    error(relative(path), `JSON invalide (${e.message}). Vérifiez les virgules, guillemets et accolades.`);
    return null;
  }
}

function relative(path) {
  return path.replace(ROOT + '/', '');
}

function listJson(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((f) => f.endsWith('.json')).sort().map((f) => join(folder, f));
}

/** Traduit une erreur Ajv (en anglais technique) en message lisible. */
function explainAjvError(err) {
  const where = err.instancePath ? `à l'emplacement ${err.instancePath}` : 'à la racine du fichier';
  switch (err.keyword) {
    case 'required':
      return `champ obligatoire manquant « ${err.params.missingProperty} » ${where}`;
    case 'additionalProperties':
    case 'unevaluatedProperties': {
      const name = err.params.additionalProperty ?? err.params.unevaluatedProperty;
      return `champ inconnu « ${name} » ${where} (faute de frappe ?)`;
    }
    case 'enum':
      return `valeur non autorisée ${where}. Valeurs possibles : ${err.params.allowedValues.join(', ')}`;
    case 'const':
      return `valeur attendue « ${err.params.allowedValue} » ${where}`;
    case 'type':
      return `type incorrect ${where} : attendu ${err.params.type}`;
    case 'pattern':
      return `format incorrect ${where} (motif attendu : ${err.params.pattern})`;
    case 'minItems':
      return `il faut au moins ${err.params.limit} élément(s) ${where}`;
    case 'maxItems':
      return `il faut au plus ${err.params.limit} élément(s) ${where}`;
    case 'minLength':
      return `texte vide ${where}`;
    case 'minimum':
    case 'maximum':
      return `nombre hors limites ${where} (${err.message})`;
    case 'contains':
      return `aucun élément valide ${where} (par exemple : aucune bonne réponse dans un QCM)`;
    default:
      return `${err.message} ${where}`;
  }
}

/** Nom de la définition du schéma (dans $defs) pour chaque type d'exercice. */
const EXERCISE_DEFS = {
  mcq: 'mcq', gap_fill: 'gapFill', translation: 'translation', word_order: 'wordOrder',
  matching: 'matching', dictation: 'dictation', pronunciation: 'pronunciation',
  shadowing: 'shadowing', roleplay: 'roleplay', comprehension: 'comprehension', flashcards: 'flashcards',
  writing: 'writing',
};

/** Vérifie la syntaxe des réponses : crochets et parenthèses bien fermés. */
function checkAnswerPattern(file, where, pattern) {
  let square = 0;
  let round = 0;
  for (const ch of pattern) {
    if (ch === '[') square++;
    if (ch === ']') square--;
    if (ch === '(') round++;
    if (ch === ')') round--;
    if (square < 0 || round < 0 || square > 1) break;
  }
  if (square !== 0) error(file, `${where} : crochets [ ] mal fermés ou imbriqués dans « ${pattern} »`);
  if (round !== 0) error(file, `${where} : parenthèses ( ) mal fermées dans « ${pattern} »`);
  if (/\[[^\]]*\|\s*\]|\[\s*\|/.test(pattern)) error(file, `${where} : choix vide dans « ${pattern} »`);
  // « twelve( years old) » collerait les mots (« twelveyears old ») : l'espace va AVANT la parenthèse.
  if (/\w\(\s/.test(pattern)) error(file, `${where} : écrivez « mot (facultatif) » avec l'espace avant la parenthèse, dans « ${pattern} »`);
}

/** Contraste entre deux couleurs selon WCAG 2.1 (texte normal : 4,5 minimum). */
function contrastRatio(hexA, hexB) {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [l1, l2] = [luminance(hexA), luminance(hexB)].sort((a, b) => b - a);
  return (l1 + 0.05) / (l2 + 0.05);
}

function checkImage(file, where, src) {
  if (!src) return;
  if (!existsSync(join(PUBLIC, src))) error(file, `${where} : fichier introuvable « public/${src} »`);
}

/* ------------------------------------------------------------------ */
/* Schémas                                                             */
/* ------------------------------------------------------------------ */

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validateModule = ajv.compile(readJson(join(CONTENT, 'schemas', 'module.schema.json')));
const validateLesson = ajv.compile(readJson(join(CONTENT, 'schemas', 'lesson.schema.json')));
// Un validateur par type d'exercice. Pourquoi ? Le schéma d'une leçon dit
// « un exercice est l'un des douze types ». Quand un exercice est faux, Ajv
// signale alors des erreurs pour les douze types à la fois : illisible.
// On vérifie donc chaque exercice avec le seul schéma de SON type.
const exerciseValidators = Object.fromEntries(
  Object.entries(EXERCISE_DEFS).map(([type, def]) => [type, ajv.getSchema(`lesson.schema.json#/$defs/${def}`)]),
);

/** Erreurs de format d'une leçon, exercice par exercice. */
function lessonFormatErrors(data) {
  const messages = [];
  const isExercisePath = (p) => /^\/(checkpoint\/)?exercises\/\d+/.test(p);
  for (const e of validateLesson.errors ?? []) {
    if (!isExercisePath(e.instancePath) && e.keyword !== 'oneOf') messages.push(explainAjvError(e));
  }
  const lists = [['/exercises', data.exercises], ['/checkpoint/exercises', data.checkpoint?.exercises]];
  for (const [prefix, list] of lists) {
    if (!Array.isArray(list)) continue;
    list.forEach((ex, i) => {
      const validate = exerciseValidators[ex?.type];
      if (!validate) {
        messages.push(`type d'exercice inconnu « ${ex?.type} » à l'emplacement ${prefix}/${i}. Types possibles : ${Object.keys(EXERCISE_DEFS).join(', ')}`);
        return;
      }
      if (!validate(ex)) {
        // Les erreurs internes de « contains » (une par choix) sont du bruit :
        // l'erreur « contains » elle-même suffit.
        const useful = validate.errors.filter((e) => !e.schemaPath.includes('/contains/'));
        for (const e of useful) messages.push(explainAjvError({ ...e, instancePath: `${prefix}/${i}${e.instancePath}` }));
      }
    });
  }
  return [...new Set(messages)];
}

/* ------------------------------------------------------------------ */
/* Modules                                                             */
/* ------------------------------------------------------------------ */

const modules = new Map();
const moduleOrders = new Map();
for (const path of listJson(join(CONTENT, 'modules'))) {
  const file = relative(path);
  const data = readJson(path);
  if (!data) continue;
  if (!validateModule(data)) {
    for (const e of validateModule.errors) error(file, explainAjvError(e));
    continue;
  }
  const expectedId = basename(path, '.json');
  if (data.id !== expectedId) error(file, `l'id « ${data.id} » doit être identique au nom du fichier (« ${expectedId} »)`);
  if (modules.has(data.id)) error(file, `id de module en double : « ${data.id} »`);
  if (moduleOrders.has(data.order)) warn(file, `même ordre (${data.order}) que le module « ${moduleOrders.get(data.order)} »`);
  moduleOrders.set(data.order, data.id);
  checkImage(file, 'icon', data.icon);
  checkImage(file, 'puzzle.image', data.puzzle.image);
  const ratio = contrastRatio(data.color, '#ffffff');
  if (ratio < 4.5) error(file, `la couleur ${data.color} est trop claire pour un texte blanc (contraste ${ratio.toFixed(2)}, minimum 4,5)`);
  modules.set(data.id, data);
}
for (const [id, module] of modules) {
  for (const req of module.requires ?? []) {
    if (!modules.has(req)) error(`content/modules/${id}.json`, `requires mentionne un module inconnu « ${req} »`);
  }
}

/* ------------------------------------------------------------------ */
/* Leçons                                                              */
/* ------------------------------------------------------------------ */

const lessonIds = new Set();
const lessonOrders = new Map();
const lessonsSeeAlso = [];

function checkExercise(file, where, ex, vocabIds) {
  const answerLists = [];
  if (ex.answers) answerLists.push(['answers', ex.answers]);
  if (ex.type === 'gap_fill') {
    const holes = (ex.text.match(/___/g) ?? []).length;
    if (holes !== ex.gaps.length) {
      error(file, `${where} : le texte contient ${holes} trou(s) « ___ » mais gaps en décrit ${ex.gaps.length}`);
    }
    ex.gaps.forEach((g, i) => {
      answerLists.push([`gaps[${i}].answers`, g.answers]);
      if (g.options) {
        const firstAnswer = g.answers[0].toLowerCase();
        if (!g.options.some((o) => o.toLowerCase() === firstAnswer)) {
          error(file, `${where} : gaps[${i}].options ne contient pas la réponse « ${g.answers[0]} »`);
        }
      }
    });
  }
  if (ex.type === 'translation') {
    (ex.keyPoints ?? []).forEach((k, i) => answerLists.push([`keyPoints[${i}].accept`, k.accept]));
  }
  if (ex.type === 'roleplay') {
    ex.steps.forEach((s, i) => {
      if (s.who === 'user') {
        answerLists.push([`steps[${i}].answers`, s.answers]);
        if (s.keywords) answerLists.push([`steps[${i}].keywords`, s.keywords]);
      }
    });
    if (!ex.steps.some((s) => s.who === 'user')) error(file, `${where} : le jeu de rôle n'a aucune réplique « user »`);
  }
  if (ex.type === 'writing') {
    ex.keyPoints.forEach((k, i) => {
      answerLists.push([`keyPoints[${i}].accept`, k.accept]);
      if (!containsPattern(ex.model, k.accept)) error(file, `${where} : le modèle ne contient pas le point clé « ${k.label} »`);
      if (ex.template && containsPattern(ex.template, k.accept)) error(file, `${where} : le modèle vide valide déjà le point clé « ${k.label} »`);
    });
  }
  if (ex.dialogue) {
    const speakers = new Set(ex.dialogue.speakers.map((s) => s.id));
    ex.dialogue.lines.forEach((line, i) => {
      if (!speakers.has(line.speaker)) error(file, `${where}.dialogue.lines[${i}] : interlocuteur inconnu « ${line.speaker} »`);
    });
  }
  if (ex.type === 'comprehension') {
    ex.questions.forEach((q, i) => {
      if (q.kind === 'short') answerLists.push([`questions[${i}].answers`, q.answers]);
      if (q.kind === 'mcq' && !q.choices.some((c) => c.correct)) {
        error(file, `${where} : la question ${i + 1} n'a aucune bonne réponse`);
      }
    });
  }
  if (ex.type === 'matching') {
    ex.pairs.forEach((p, i) => checkImage(file, `${where}.pairs[${i}].image`, p.image?.src));
    const left = ex.pairs.map((p) => p.en.toLowerCase());
    if (new Set(left).size !== left.length) error(file, `${where} : deux paires ont le même mot anglais`);
  }
  if (ex.type === 'flashcards' && Array.isArray(ex.cards)) {
    for (const id of ex.cards) {
      if (!vocabIds.has(id)) error(file, `${where} : la flashcard « ${id} » ne correspond à aucun mot du vocabulaire`);
    }
  }
  if (ex.type === 'word_order') {
    for (const alt of ex.alternatives ?? []) {
      const a = [...alt].sort().join(' ');
      const b = [...ex.words].sort().join(' ');
      if (a !== b) error(file, `${where} : un ordre alternatif n'utilise pas exactement les mêmes mots que words`);
    }
  }
  for (const [name, list] of answerLists) {
    list.forEach((pattern) => checkAnswerPattern(file, `${where}.${name}`, pattern));
  }
}

for (const path of listJson(join(CONTENT, 'lessons'))) {
  const file = relative(path);
  const data = readJson(path);
  if (!data) continue;
  if (!validateLesson(data)) {
    for (const message of lessonFormatErrors(data)) error(file, message);
    // Les vérifications de cohérence supposent un format correct : on les
    // fera au prochain lancement, une fois ces erreurs corrigées.
    warn(file, 'vérifications de cohérence non faites tant que le format est incorrect');
    continue;
  }
  const expectedId = basename(path, '.json');
  if (data.id !== expectedId) error(file, `l'id « ${data.id} » doit être identique au nom du fichier (« ${expectedId} »)`);
  if (lessonIds.has(data.id)) error(file, `id de leçon en double : « ${data.id} »`);
  lessonIds.add(data.id);

  if (!modules.has(data.module)) {
    error(file, `le module « ${data.module} » n'existe pas dans content/modules/`);
  } else {
    if (!data.id.startsWith(data.module + '-')) warn(file, `par convention, l'id devrait commencer par « ${data.module}- »`);
    const module = modules.get(data.module);
    if (!module.levels.includes(data.level)) {
      // Erreur (et non simple avertissement) : la carte des parcours afficherait
      // un niveau que le module ne prévoit pas.
      error(file, `le niveau ${data.level} ne fait pas partie des niveaux du module (${module.levels.join(', ')}) : ajoutez-le dans content/modules/${data.module}.json`);
    }
  }
  const orderKey = `${data.module}#${data.order}`;
  if (lessonOrders.has(orderKey)) warn(file, `même ordre (${data.order}) que « ${lessonOrders.get(orderKey)} » dans le module`);
  lessonOrders.set(orderKey, data.id);

  // Vocabulaire : identifiants uniques et images présentes.
  const vocabIds = new Set();
  data.vocabulary.forEach((v, i) => {
    if (vocabIds.has(v.id)) error(file, `vocabulary[${i}] : id « ${v.id} » en double`);
    vocabIds.add(v.id);
    checkImage(file, `vocabulary[${i}].image`, v.image?.src);
    if (v.audio) checkImage(file, `vocabulary[${i}].audio`, v.audio);
  });

  // Dialogue : chaque réplique doit avoir un interlocuteur déclaré.
  if (data.dialogue) {
    const speakers = new Set(data.dialogue.speakers.map((s) => s.id));
    data.dialogue.lines.forEach((line, i) => {
      if (!speakers.has(line.speaker)) error(file, `dialogue.lines[${i}] : interlocuteur inconnu « ${line.speaker} »`);
    });
  }

  // Exercices : identifiants uniques sur toute la leçon (bilan compris).
  const exerciseIds = new Set();
  const all = [
    ...data.exercises.map((ex, i) => [`exercises[${i}]`, ex]),
    ...data.checkpoint.exercises.map((ex, i) => [`checkpoint.exercises[${i}]`, ex]),
  ];
  for (const [where, ex] of all) {
    if (exerciseIds.has(ex.id)) error(file, `${where} : id d'exercice « ${ex.id} » en double`);
    exerciseIds.add(ex.id);
    checkExercise(file, `${where} (${ex.id})`, ex, vocabIds);
  }

  // Groupes d'expressions : mots du vocabulaire, et chaque groupe commence
  // par un exercice de la leçon, dans l'ordre des exercices.
  if (data.groups) {
    const mainIds = data.exercises.map((ex) => ex.id);
    let previous = -1;
    data.groups.forEach((group, i) => {
      for (const id of group.vocabulary) {
        if (!vocabIds.has(id)) error(file, `groups[${i}] : le mot « ${id} » n'existe pas dans le vocabulaire`);
      }
      const position = mainIds.indexOf(group.startsAt);
      if (position < 0) error(file, `groups[${i}] : startsAt « ${group.startsAt} » n'est pas un exercice de la leçon (hors mini-bilan)`);
      else if (position <= previous) error(file, `groups[${i}] : les groupes doivent suivre l'ordre des exercices`);
      previous = Math.max(previous, position);
    });
    if (data.groups.length && mainIds.indexOf(data.groups[0].startsAt) !== 0) warn(file, 'groups[0] devrait commencer au premier exercice');
  }

  if (data.grammar?.seeAlso) lessonsSeeAlso.push([file, data.grammar.seeAlso]);
  if (!data.reviewedBy?.length) warn(file, "leçon pas encore relue (champ reviewedBy vide)");
}

// Un renvoi vers une leçon absente est une promesse non tenue à l'élève : erreur.
for (const [file, ids] of lessonsSeeAlso) {
  for (const id of ids) {
    if (!lessonIds.has(id)) error(file, `grammar.seeAlso renvoie vers « ${id} », qui n'existe pas dans content/lessons/`);
  }
}

/* ------------------------------------------------------------------ */
/* Activités courtes et mini-exercices de l'accueil                    */
/* ------------------------------------------------------------------ */

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
let activityCount = 0;
for (const path of listJson(join(CONTENT, 'activities'))) {
  const file = relative(path);
  const data = readJson(path);
  if (!data) continue;
  activityCount += 1;
  if (data.id !== basename(path, '.json')) error(file, `l'id « ${data.id} » doit être identique au nom du fichier`);
  if (lessonIds.has(data.id)) error(file, `id déjà utilisé par une leçon : « ${data.id} »`);
  if (!LEVELS.includes(data.level)) error(file, `level doit être l'un de ${LEVELS.join(', ')}`);
  for (const key of ['title', 'titleEn', 'objective']) if (typeof data[key] !== 'string' || !data[key]) error(file, `champ « ${key} » manquant`);
  if (!(Number.isInteger(data.duration) && data.duration > 0)) error(file, 'duration doit être un nombre entier de minutes');
  const ids = new Set();
  if (!Array.isArray(data.exercises) || !data.exercises.length) error(file, 'il faut au moins un exercice');
  (Array.isArray(data.exercises) ? data.exercises : []).forEach((ex, i) => {
    const where = `exercises[${i}] (${ex.id})`;
    if (ids.has(ex.id)) error(file, `${where} : id en double`);
    ids.add(ex.id);
    const validate = exerciseValidators[ex.type];
    if (!validate) error(file, `${where} : type d'exercice inconnu « ${ex.type} »`);
    else if (!validate(ex)) {
      for (const e of validate.errors) error(file, explainAjvError({ ...e, instancePath: `/exercises/${i}${e.instancePath}` }));
    } else checkExercise(file, where, ex, new Set());
  });
}

{
  const file = 'content/home/mini-exercises.json';
  const data = readJson(join(ROOT, file));
  if (data && !data.phrases?.length) error(file, 'la liste « phrases » est vide');
  for (const p of data?.phrases ?? []) {
    if (!p.id || !p.en || !p.explanation) error(file, `phrase « ${p.id ?? p.en} » : champs id, en et explanation obligatoires`);
    if (p.choices?.filter((c) => c.correct === true).length !== 1) error(file, `phrase « ${p.id} » : il faut exactement une bonne réponse`);
    if (p.choices?.some((c) => !c.correct && !c.feedback)) error(file, `phrase « ${p.id} » : chaque mauvais choix doit avoir un feedback`);
  }
}

/* ------------------------------------------------------------------ */
/* Gamification : barèmes, badges, boutique                            */
/* ------------------------------------------------------------------ */

const GAMIFICATION = join(CONTENT, 'gamification');
const HEX = /^#[0-9a-f]{6}$/i;
// Couleurs de fond du site (voir src/styles/tokens.css), pour vérifier les thèmes.
const SURFACES = { light: ['#ffffff', '#f7f8fb'], dark: ['#182031', '#0f1420'] };
const TEXT = { light: '#1b2333', dark: '#e8ecf4' };

function checkRules() {
  const file = 'content/gamification/rules.json';
  const rules = readJson(join(GAMIFICATION, 'rules.json'));
  if (!rules) return;
  const numbers = {
    xp: ['exerciseFirstTry', 'exerciseSecondTry', 'lessonCompleted', 'perfectLessonBonus', 'replayFactor', 'cardReviewed', 'mistakeResolved'],
    tokens: ['welcome', 'lessonCompleted', 'perfectLesson', 'levelUp', 'puzzleCompleted'],
    costs: ['hint'],
    levels: ['firstLevelXp', 'growth'],
    streak: ['minXpPerDay', 'freeJokersPerWeek', 'maxBoughtJokers'],
  };
  for (const [section, keys] of Object.entries(numbers)) {
    for (const key of keys) {
      const value = rules[section]?.[key];
      if (typeof value !== 'number' || value < 0) error(file, `${section}.${key} doit être un nombre positif`);
    }
  }
  if (rules.levels?.growth < 1) error(file, 'levels.growth doit être au moins 1 (chaque niveau demande au moins autant que le précédent)');
  const chest = rules.tokens?.dailyChest;
  if (!chest || !(chest.min >= 0 && chest.max >= chest.min)) error(file, 'tokens.dailyChest doit avoir min ≥ 0 et max ≥ min');
}

/** Test de niveau : content/placement/questions.json. */
function checkPlacement() {
  const file = 'content/placement/questions.json';
  const path = join(ROOT, file);
  if (!existsSync(path)) return;
  const data = readJson(path);
  if (!data) return;
  if (!Array.isArray(data.questions)) {
    error(file, 'la liste « questions » est manquante');
    return;
  }
  const levels = ['A1', 'A2', 'B1', 'B2', 'C1'];
  const ids = new Set();
  data.questions.forEach((q, i) => {
    const where = `questions[${i}]${q.id ? ` (${q.id})` : ''}`;
    if (!q.id || ids.has(q.id)) error(file, `${where} : id manquant ou en double`);
    ids.add(q.id);
    if (!['grammar', 'vocabulary', 'listening'].includes(q.skill) || (q.skill === 'listening') !== Boolean(q.listen)) error(file, `${where} : skill doit être grammar, vocabulary ou listening (listening seulement avec « listen »)`);
    if (!levels.includes(q.level)) error(file, `${where} : level doit être l'un de ${levels.join(', ')}`);
    if (typeof q.prompt !== 'string' || !q.prompt) error(file, `${where} : prompt manquant`);
    if (!Array.isArray(q.choices) || q.choices.length < 2) error(file, `${where} : il faut au moins 2 choix`);
    else if (q.choices.filter((c) => c.correct === true).length !== 1) error(file, `${where} : il faut exactement une bonne réponse`);
  });
  for (const level of levels) {
    const count = data.questions.filter((q) => q.level === level && !q.listen).length;
    // L'algorithme peut poser jusqu'à 6 questions à un même niveau.
    if (count < 6) warn(file, `seulement ${count} question(s) sans écoute de niveau ${level} (6 au moins conseillées)`);
  }
}

async function checkBadges() {
  const file = 'content/gamification/badges.json';
  const data = readJson(join(GAMIFICATION, 'badges.json'));
  if (!data) return;
  if (!Array.isArray(data.badges)) {
    error(file, 'la liste « badges » est manquante');
    return;
  }
  const { BADGE_CONDITION_TYPES } = await import('../src/gamification/badges.js');
  const ids = new Set();
  data.badges.forEach((badge, i) => {
    const where = `badges[${i}]${badge.id ? ` (${badge.id})` : ''}`;
    for (const key of ['id', 'name', 'description', 'icon']) {
      if (typeof badge[key] !== 'string' || !badge[key]) error(file, `${where} : champ « ${key} » manquant`);
    }
    if (ids.has(badge.id)) error(file, `${where} : id en double`);
    ids.add(badge.id);
    if (badge.icon && !existsSync(join(PUBLIC, 'icons', 'ui', `${badge.icon}.svg`))) {
      error(file, `${where} : icône introuvable « public/icons/ui/${badge.icon}.svg »`);
    }
    if (!BADGE_CONDITION_TYPES.includes(badge.condition?.type)) {
      error(file, `${where} : condition.type doit être l'une de ces valeurs : ${BADGE_CONDITION_TYPES.join(', ')}`);
    }
    if (!(Number.isInteger(badge.condition?.value) && badge.condition.value > 0)) error(file, `${where} : condition.value doit être un entier positif`);
  });
}

function checkThemeColors(file, where, colors) {
  for (const mode of ['light', 'dark']) {
    const c = colors?.[mode];
    if (!c) {
      error(file, `${where} : couleurs « ${mode} » manquantes`);
      continue;
    }
    const keys = ['primary', 'primaryHover', 'primarySoft', 'onPrimary'];
    if (keys.some((k) => !HEX.test(c[k] ?? ''))) {
      error(file, `${where}.${mode} : ${keys.join(', ')} doivent être des couleurs #rrggbb`);
      continue;
    }
    // Contrastes WCAG AA (4,5:1) : bouton (texte sur couleur principale),
    // liens et texte coloré sur les fonds, texte sur fond « soft ».
    const checks = [
      [c.onPrimary, c.primary, 'texte des boutons sur primary'],
      [c.onPrimary, c.primaryHover, 'texte des boutons sur primaryHover'],
      [TEXT[mode], c.primarySoft, 'texte sur primarySoft'],
      [c.primary, c.primarySoft, 'primary sur primarySoft'],
      ...SURFACES[mode].map((bg) => [c.primary, bg, `primary sur le fond ${bg}`]),
    ];
    for (const [fg, bg, label] of checks) {
      const ratio = contrastRatio(fg, bg);
      if (ratio < 4.5) error(file, `${where}.${mode} : contraste insuffisant (${label}) : ${ratio.toFixed(2)}:1, minimum 4,5:1`);
    }
  }
}

function checkShop() {
  const file = 'content/gamification/shop.json';
  const data = readJson(join(GAMIFICATION, 'shop.json'));
  if (!data) return;
  if (!Array.isArray(data.items)) {
    error(file, 'la liste « items » est manquante');
    return;
  }
  const ids = new Set(['default']);
  data.items.forEach((item, i) => {
    const where = `items[${i}]${item.id ? ` (${item.id})` : ''}`;
    if (!item.id || !item.name) error(file, `${where} : champs « id » et « name » obligatoires`);
    if (ids.has(item.id)) error(file, `${where} : id en double (ou réservé : « default »)`);
    ids.add(item.id);
    if (!(Number.isInteger(item.price) && item.price > 0)) error(file, `${where} : price doit être un entier positif (en jetons)`);
    if (item.type === 'avatar') {
      if (!item.image) error(file, `${where} : champ « image » obligatoire pour un avatar`);
      else checkImage(file, `${where}.image`, item.image);
    } else if (item.type === 'theme') {
      checkThemeColors(file, where, item.colors);
    } else if (item.type !== 'joker') {
      error(file, `${where} : type doit être « joker », « theme » ou « avatar »`);
    }
  });
}

checkRules();
await checkBadges();
checkShop();
checkPlacement();

/* ------------------------------------------------------------------ */
/* Bilan                                                               */
/* ------------------------------------------------------------------ */

console.log(`Contenu vérifié : ${modules.size} module(s), ${lessonIds.size} leçon(s), ${activityCount} activité(s), badges, boutique et barèmes.`);
if (warnings.length) {
  console.log(`\n${warnings.length} avertissement(s) (n'empêchent pas la publication) :`);
  for (const w of warnings) console.log(`  ⚠ ${w}`);
}
if (errors.length) {
  console.error(`\n${errors.length} erreur(s) à corriger :`);
  for (const e of errors) console.error(`  ✖ ${e}`);
  process.exit(1);
}
console.log('\n✔ Aucune erreur.');

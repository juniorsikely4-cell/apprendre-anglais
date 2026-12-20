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
// « un exercice est l'un des onze types ». Quand un exercice est faux, Ajv
// signale alors des erreurs pour les onze types à la fois : illisible.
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
      warn(file, `le niveau ${data.level} ne fait pas partie des niveaux du module (${module.levels.join(', ')})`);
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

  if (data.grammar?.seeAlso) lessonsSeeAlso.push([file, data.grammar.seeAlso]);
  if (!data.reviewedBy?.length) warn(file, "leçon pas encore relue (champ reviewedBy vide)");
}

// Les renvois vers d'autres leçons qui n'existent pas encore sont normaux
// pendant la rédaction : simple avertissement.
for (const [file, ids] of lessonsSeeAlso) {
  for (const id of ids) {
    if (!lessonIds.has(id)) warn(file, `grammar.seeAlso renvoie vers « ${id} », qui n'existe pas encore`);
  }
}

/* ------------------------------------------------------------------ */
/* Bilan                                                               */
/* ------------------------------------------------------------------ */

console.log(`Contenu vérifié : ${modules.size} module(s), ${lessonIds.size} leçon(s).`);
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

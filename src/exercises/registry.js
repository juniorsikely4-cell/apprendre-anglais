/**
 * Registre des types d'exercices : associe chaque « type » du JSON au
 * fichier qui sait l'afficher. Ajouter un nouveau type d'exercice revient à
 * créer son fichier dans ce dossier, puis à l'ajouter ici (et dans le
 * schéma content/schemas/lesson.schema.json).
 */
import mcq from './mcq.js';
import gapFill from './gap-fill.js';
import translation from './translation.js';
import wordOrder from './word-order.js';
import matching from './matching.js';
import dictation from './dictation.js';
import pronunciation from './pronunciation.js';
import shadowing from './shadowing.js';
import roleplay from './roleplay.js';
import comprehension from './comprehension.js';
import flashcards from './flashcards.js';
import writing from './writing.js';

export const EXERCISE_TYPES = {
  mcq,
  gap_fill: gapFill,
  translation,
  word_order: wordOrder,
  matching,
  dictation,
  pronunciation,
  shadowing,
  roleplay,
  comprehension,
  flashcards,
  writing,
};

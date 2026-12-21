/**
 * Migrations : faire évoluer les données déjà enregistrées.
 *
 * Imaginons qu'en version 2 on renomme « tokens » en « coins ». Les personnes
 * qui ont déjà joué ont encore « tokens » dans leur navigateur. Sans migration,
 * elles perdraient leurs jetons. On écrit donc une fonction qui convertit la
 * version 1 en version 2, ajoutée à la liste MIGRATIONS ci-dessous. Au
 * chargement, chaque migration nécessaire est appliquée dans l'ordre.
 */
import { recoverSessionMistakes } from '../core/mistakes.js';
import { createDefaultState, CURRENT_VERSION } from './defaults.js';

/**
 * MIGRATIONS[n] transforme des données de version n en version n + 1.
 * Exemple pour plus tard :
 *   1: (state) => { state.stats.coins = state.stats.tokens; delete state.stats.tokens; return state; },
 */
const MIGRATIONS = {};

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Complète un objet avec les valeurs par défaut manquantes, en profondeur.
 * Utile quand on ajoute un nouveau réglage : les anciennes données le
 * reçoivent automatiquement, sans écrire de migration.
 * Les valeurs existantes ne sont jamais écrasées, sauf si leur type est faux.
 */
export function fillDefaults(value, defaults) {
  if (!isPlainObject(defaults)) {
    // Feuille : on garde la valeur si elle a le même type que la valeur par défaut.
    if (defaults === null) return value === undefined ? null : value;
    if (value === undefined || value === null) return defaults;
    if (Array.isArray(defaults)) return Array.isArray(value) ? value : defaults;
    return typeof value === typeof defaults ? value : defaults;
  }
  if (!isPlainObject(value)) return structuredClone(defaults);
  const result = { ...value };
  for (const [key, def] of Object.entries(defaults)) {
    // Un objet par défaut VIDE (ex. progress.lessons = {}) est une collection
    // libre : on garde son contenu tel quel, sans le comparer à un modèle.
    if (isPlainObject(def) && Object.keys(def).length === 0) {
      result[key] = isPlainObject(value[key]) ? value[key] : {};
    } else {
      result[key] = fillDefaults(value[key], def);
    }
  }
  return result;
}

/**
 * Transforme des données lues (éventuellement anciennes ou abîmées) en
 * données utilisables par la version actuelle du site.
 * Lève une erreur si les données viennent d'une version PLUS RÉCENTE du site
 * (on ne sait pas les lire sans risquer de les abîmer).
 */
export function migrate(raw) {
  if (!isPlainObject(raw)) return createDefaultState();
  let state = structuredClone(raw);
  let version = Number.isInteger(state.version) ? state.version : 1;
  if (version > CURRENT_VERSION) {
    throw new Error(`Données créées par une version plus récente du site (format ${version}). Rechargez la page pour obtenir la dernière version.`);
  }
  while (version < CURRENT_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new Error(`Migration manquante depuis la version ${version}`);
    state = step(state);
    version += 1;
  }
  state.version = CURRENT_VERSION;
  return recoverSessionMistakes(fillDefaults(state, createDefaultState()));
}

/**
 * Traductions de l'interface.
 *
 * Tous les textes affichés par le site sont dans fr.json (sauf les longues
 * pages « À propos » et « Confidentialité » : fr-pages.json). Dans le code, on
 * écrit t('dashboard.title') au lieu du texte lui-même. Avantages : un seul
 * fichier à relire pour corriger une faute, et une traduction de l'interface
 * dans une autre langue reste possible plus tard.
 */
import fr from './fr.json';

const messages = fr;

/**
 * Renvoie le texte correspondant à une clé, avec remplacement des variables.
 *   t('dashboard.greetingNamed', { name: 'Léa' }) → « Bonjour Léa ! »
 * Si la clé n'existe pas, la clé elle-même est renvoyée : l'oubli se voit
 * immédiatement à l'écran au lieu de faire planter la page.
 */
export function t(key, vars = {}) {
  const value = key.split('.').reduce((obj, part) => (obj == null ? undefined : obj[part]), messages);
  if (value === undefined) {
    console.warn(`Texte manquant dans fr.json : ${key}`);
    return key;
  }
  if (typeof value !== 'string') return value; // tableaux et objets (listes de textes)
  return value.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

/** Format français des nombres : 1 250 au lieu de 1250. */
export function formatNumber(n) {
  return new Intl.NumberFormat('fr-FR').format(n);
}

/** Date lisible en français : « 3 janvier 2027 ». */
export function formatDate(isoString) {
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date(isoString));
}

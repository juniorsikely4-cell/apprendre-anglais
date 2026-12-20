/**
 * Accès au contenu pédagogique (modules et leçons).
 *
 * - L'index (liste des modules et résumé des leçons) est fabriqué par le
 *   plugin scripts/vite-plugin-content.js : il est léger et chargé tout de suite.
 * - Le contenu complet d'une leçon n'est chargé qu'à son ouverture, grâce à
 *   import.meta.glob : Vite crée un petit fichier par leçon.
 */
import index from 'virtual:content-index';

// Vite remplace cette ligne par la liste de toutes les leçons trouvées sur le
// disque, chacune associée à une fonction qui la charge à la demande.
const lessonLoaders = import.meta.glob('/content/lessons/*.json', { import: 'default' });

/** Tous les modules, dans l'ordre de la carte des parcours. */
export function getModules() {
  return index.modules;
}

export function getModule(id) {
  return index.modules.find((m) => m.id === id) ?? null;
}

/** Résumés des leçons d'un module, dans l'ordre. */
export function getLessonsOfModule(moduleId) {
  return index.lessons.filter((l) => l.module === moduleId).sort((a, b) => a.order - b.order);
}

export function getLessonSummary(id) {
  return index.lessons.find((l) => l.id === id) ?? null;
}

export function getAllLessonSummaries() {
  return index.lessons;
}

/** Charge le contenu complet d'une leçon (ou null si elle n'existe pas). */
export async function loadLesson(id) {
  const loader = lessonLoaders[`/content/lessons/${id}.json`];
  return loader ? loader() : null;
}

/**
 * Adresse complète d'un fichier de /public. Les chemins du contenu sont
 * relatifs (« puzzles/voyage.svg ») : on ajoute l'adresse de base du site
 * (« /apprendre-anglais/ »).
 */
export function assetUrl(path) {
  return `${import.meta.env.BASE_URL}${path}`;
}

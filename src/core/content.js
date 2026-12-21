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
// Activités courtes, hors leçons (proposées par le test de niveau).
const activityLoaders = import.meta.glob('/content/activities/*.json', { import: 'default' });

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

/** Résumés des activités (identifiant, niveau, titre, durée). */
export function getActivities() {
  return index.activities;
}

/** Charge une activité (ou null si elle n'existe pas). */
export async function loadActivity(id) {
  const loader = activityLoaders[`/content/activities/${id}.json`];
  return loader ? loader() : null;
}

/**
 * Leçon ou activité, sous une forme commune : { id, title, exercises (bilan
 * compris), … }. Sert à retrouver un exercice raté, d'où qu'il vienne.
 */
export async function loadExerciseSource(id) {
  const lesson = await loadLesson(id);
  if (lesson) return { ...lesson, allExercises: [...lesson.exercises, ...lesson.checkpoint.exercises] };
  const activity = await loadActivity(id);
  return activity ? { ...activity, vocabulary: [], allExercises: activity.exercises } : null;
}

/**
 * Adresse complète d'un fichier de /public. Les chemins du contenu sont
 * relatifs (« puzzles/voyage.svg ») : on ajoute l'adresse de base du site
 * (« /apprendre-anglais/ »).
 */
export function assetUrl(path) {
  return `${import.meta.env.BASE_URL}${path}`;
}

/** Ordre des niveaux CECRL, du plus facile au plus difficile. */
export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];

/** Niveaux réellement enseignés par un module (d'après ses leçons publiées). */
export function taughtLevels(moduleId) {
  const levels = new Set(getLessonsOfModule(moduleId).map((l) => l.level));
  return CEFR_LEVELS.filter((l) => levels.has(l));
}

/**
 * Chiffres du catalogue, calculés depuis l'index du contenu (jamais écrits
 * à la main) : nombre de leçons, niveaux enseignés, modules disponibles ou
 * en préparation.
 */
export function catalogStats() {
  const levels = new Set(index.lessons.map((l) => l.level));
  const available = index.modules.filter((m) => getLessonsOfModule(m.id).length > 0);
  return {
    lessonCount: index.lessons.length,
    levels: CEFR_LEVELS.filter((l) => levels.has(l)),
    available,
    planned: index.modules.filter((m) => !available.includes(m)),
  };
}

/** Contenu tel qu'attendu par core/next-action.js. */
export function contentForNextAction() {
  return { modules: index.modules, lessonsOfModule: getLessonsOfModule, lessonSummary: getLessonSummary };
}

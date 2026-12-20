/**
 * Bus d'événements : un moyen simple pour que les parties du site se
 * préviennent entre elles sans dépendre les unes des autres.
 *
 * Exemple (phase 3 et 5) : le moteur d'exercices émet « exercise:success »,
 * et la gamification l'écoute pour donner des jetons. Le moteur n'a pas besoin
 * de connaître la gamification.
 */
const listeners = new Map();

/** S'abonner à un événement. Renvoie une fonction pour se désabonner. */
export function on(name, callback) {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name).add(callback);
  return () => listeners.get(name)?.delete(callback);
}

/** Déclencher un événement avec des données. */
export function emit(name, detail) {
  for (const callback of listeners.get(name) ?? []) {
    try {
      callback(detail);
    } catch (error) {
      // Une erreur chez un abonné ne doit pas empêcher les autres d'être prévenus.
      console.error(`Erreur dans un abonné à « ${name} »`, error);
    }
  }
}

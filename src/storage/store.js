/**
 * Le « magasin » : l'unique endroit où la progression est lue et modifiée.
 *
 * Principe :
 *   - store.get() renvoie l'état actuel (à lire seulement, ne pas modifier) ;
 *   - store.update(fn) applique une modification, enregistre dans le
 *     navigateur, puis prévient les abonnés ;
 *   - store.subscribe(fn) permet à une partie de l'écran de se mettre à jour
 *     quand les données changent (ex. le compteur de jetons dans l'en-tête).
 *
 * Passer toujours par update() garantit que rien n'est oublié : chaque
 * changement est enregistré et affiché.
 */
import { createDefaultState } from './defaults.js';
import { migrate } from './migrations.js';

/**
 * Teste si le stockage fonctionne vraiment. En navigation privée, certains
 * navigateurs exposent localStorage mais refusent d'y écrire.
 */
function isStorageUsable(storage) {
  try {
    const probe = '__test__';
    storage.setItem(probe, probe);
    storage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

/**
 * Crée un magasin.
 * @param {object} options
 * @param {Storage} [options.storage] stockage à utiliser (localStorage par défaut ;
 *   les tests en fournissent un faux).
 * @param {string} options.key clé d'enregistrement.
 */
export function createStore({ storage = globalThis.localStorage, key }) {
  const persistent = Boolean(storage) && isStorageUsable(storage);
  const listeners = new Set();
  let loadError = null;
  let state;

  try {
    const text = persistent ? storage.getItem(key) : null;
    state = migrate(text ? JSON.parse(text) : null);
  } catch (error) {
    // Données illisibles ou trop récentes : on repart de zéro EN MÉMOIRE
    // seulement, sans écraser ce qui est enregistré (on pourra le récupérer).
    console.error('Progression illisible :', error);
    loadError = error;
    state = createDefaultState();
  }

  function save() {
    if (!persistent || loadError) return;
    try {
      storage.setItem(key, JSON.stringify(state));
    } catch (error) {
      // Quota dépassé ou stockage retiré : on prévient sans planter.
      console.error("Impossible d'enregistrer la progression :", error);
    }
  }

  function notify() {
    for (const listener of listeners) listener(state);
  }

  return {
    /** true si la progression survivra à la fermeture du navigateur. */
    get persistent() {
      return persistent && !loadError;
    },

    /** Erreur survenue au chargement (ou null). */
    get loadError() {
      return loadError;
    },

    get() {
      return state;
    },

    /**
     * Modifie l'état. La fonction reçoit une COPIE à modifier librement ;
     * si elle renvoie un objet, c'est lui qui devient le nouvel état.
     */
    update(mutator) {
      const draft = structuredClone(state);
      const result = mutator(draft);
      state = result ?? draft;
      save();
      notify();
      return state;
    },

    /** Remplace tout l'état (import d'une sauvegarde). */
    replace(newState) {
      state = migrate(newState);
      loadError = null;
      save();
      notify();
    },

    /** Efface toute la progression et repart de zéro. */
    reset() {
      state = createDefaultState();
      loadError = null;
      if (persistent) {
        try {
          storage.removeItem(key);
        } catch {
          /* rien à faire */
        }
      }
      save();
      notify();
    },

    /** S'abonner aux changements. Renvoie une fonction pour se désabonner. */
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

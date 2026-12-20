/**
 * Le magasin unique du site, partagé par toutes les pages.
 */
import { STORAGE_KEY } from '../config.js';
import { createStore } from './store.js';

export const store = createStore({ key: STORAGE_KEY });

/**
 * Tests du stockage : magasin, migrations, sauvegardes.
 * Un faux localStorage (en mémoire) remplace celui du navigateur.
 */
import { describe, expect, it, vi } from 'vitest';
import { createStore } from '../../src/storage/store.js';
import { fillDefaults, migrate } from '../../src/storage/migrations.js';
import { createDefaultState, CURRENT_VERSION } from '../../src/storage/defaults.js';
import { backupFileName, parseBackup, serializeBackup } from '../../src/storage/backup.js';

/** Faux stockage : mêmes méthodes que localStorage. */
function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    raw: data,
  };
}

describe('createStore', () => {
  it('démarre avec les valeurs par défaut quand rien n’est enregistré', () => {
    const store = createStore({ storage: fakeStorage(), key: 'k' });
    expect(store.get().version).toBe(CURRENT_VERSION);
    expect(store.get().stats.xp).toBe(0);
    expect(store.persistent).toBe(true);
  });

  it('enregistre chaque modification et prévient les abonnés', () => {
    const storage = fakeStorage();
    const store = createStore({ storage, key: 'k' });
    const listener = vi.fn();
    store.subscribe(listener);
    store.update((s) => { s.stats.tokens = 12; });
    expect(listener).toHaveBeenCalledOnce();
    expect(JSON.parse(storage.getItem('k')).stats.tokens).toBe(12);
    // Une nouvelle instance relit bien la valeur.
    expect(createStore({ storage, key: 'k' }).get().stats.tokens).toBe(12);
  });

  it('ne modifie pas l’ancien état (copie)', () => {
    const store = createStore({ storage: fakeStorage(), key: 'k' });
    const before = store.get();
    store.update((s) => { s.stats.xp = 5; });
    expect(before.stats.xp).toBe(0);
    expect(store.get()).not.toBe(before);
  });

  it('se rabat sur la mémoire si le stockage refuse d’écrire', () => {
    const broken = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
    const store = createStore({ storage: broken, key: 'k' });
    expect(store.persistent).toBe(false);
    store.update((s) => { s.stats.xp = 3; });
    expect(store.get().stats.xp).toBe(3);
  });

  it('n’écrase pas des données illisibles', () => {
    const storage = fakeStorage({ k: '{pas du json' });
    const store = createStore({ storage, key: 'k' });
    expect(store.loadError).toBeTruthy();
    store.update((s) => { s.stats.xp = 1; });
    expect(storage.getItem('k')).toBe('{pas du json');
  });

  it('reset() efface tout', () => {
    const store = createStore({ storage: fakeStorage(), key: 'k' });
    store.update((s) => { s.profile.pseudo = 'Léa'; });
    store.reset();
    expect(store.get().profile.pseudo).toBe('');
  });
});

describe('migrate / fillDefaults', () => {
  it('complète les réglages manquants sans toucher aux existants', () => {
    const state = migrate({ version: 1, settings: { theme: 'dark' }, stats: { xp: 40 } });
    expect(state.settings.theme).toBe('dark');
    expect(state.settings.accent).toBe('en-GB');
    expect(state.stats.xp).toBe(40);
    expect(state.stats.tokens).toBe(0);
  });

  it('remplace une valeur de mauvais type', () => {
    const state = migrate({ version: 1, stats: { xp: 'beaucoup' } });
    expect(state.stats.xp).toBe(0);
  });

  it('garde le contenu des collections libres (leçons)', () => {
    const lessons = { 'voyage-03-hotel': { status: 'completed', bestScore: 90 } };
    const state = migrate({ version: 1, progress: { lessons } });
    expect(state.progress.lessons).toEqual(lessons);
  });

  it('refuse des données d’une version plus récente', () => {
    expect(() => migrate({ version: CURRENT_VERSION + 1 })).toThrow(/plus récente/);
  });

  it('renvoie un état neuf pour une entrée absurde', () => {
    expect(migrate(null).version).toBe(CURRENT_VERSION);
    expect(migrate([1, 2]).stats.xp).toBe(0);
  });

  it('fillDefaults conserve null quand la valeur par défaut est null', () => {
    expect(fillDefaults({ a: 'x' }, { a: null, b: null })).toEqual({ a: 'x', b: null });
  });
});

describe('sauvegarde', () => {
  it('fait un aller-retour export → import', () => {
    const state = createDefaultState();
    state.profile.pseudo = 'Sam';
    const restored = parseBackup(serializeBackup(state));
    expect(restored.profile.pseudo).toBe('Sam');
  });

  it('refuse un fichier qui n’est pas du JSON', () => {
    expect(() => parseBackup('bonjour')).toThrow(/JSON/);
  });

  it('refuse le JSON d’un autre site', () => {
    expect(() => parseBackup('{"foo": 1}')).toThrow(/pas une sauvegarde/);
  });

  it('propose un nom de fichier daté', () => {
    expect(backupFileName(new Date('2027-01-03T10:00:00Z'))).toBe('progression-anglais-2027-01-03.json');
  });
});

/**
 * Tests de la fusion de progression (compte facultatif, phase 6).
 */
import { describe, expect, it } from 'vitest';
import { mergeStates, snapshotForServer } from '../../src/account/merge.js';
import { createDefaultState } from '../../src/storage/defaults.js';
import { PSEUDO_PATTERN } from '../../src/pages/account.js';

function twoDevices() {
  const local = createDefaultState(new Date('2027-01-10T10:00:00Z'));
  const remote = createDefaultState(new Date('2027-01-05T10:00:00Z'));
  return { local, remote };
}

describe('mergeStates', () => {
  it('sans progression distante, garde la locale', () => {
    const { local } = twoDevices();
    expect(mergeStates(local, null)).toBe(local);
  });

  it('ne perd aucune leçon et garde le meilleur score', () => {
    const { local, remote } = twoDevices();
    local.progress.lessons['bases-01'] = { status: 'started', bestScore: 40, attempts: 1 };
    remote.progress.lessons['bases-01'] = { status: 'completed', bestScore: 90, attempts: 2, completedAt: '2027-01-06T00:00:00Z' };
    remote.progress.lessons['voyage-01'] = { status: 'completed', bestScore: 70, attempts: 1 };
    const merged = mergeStates(local, remote);
    expect(merged.progress.lessons['bases-01']).toMatchObject({ status: 'completed', bestScore: 90, attempts: 2, completedAt: '2027-01-06T00:00:00Z' });
    expect(merged.progress.lessons['voyage-01'].status).toBe('completed');
  });

  it('garde la carte la plus avancée et les maxima des compteurs', () => {
    const { local, remote } = twoDevices();
    local.srs.cards.hello = { box: 2, due: '2027-01-12' };
    remote.srs.cards.hello = { box: 4, due: '2027-01-20' };
    local.stats.xp = 300;
    remote.stats.xp = 120;
    local.stats.dailyXp = { '2027-01-10': 50 };
    remote.stats.dailyXp = { '2027-01-10': 20, '2027-01-05': 40 };
    const merged = mergeStates(local, remote);
    expect(merged.srs.cards.hello.box).toBe(4);
    expect(merged.stats.xp).toBe(300);
    expect(merged.stats.dailyXp).toEqual({ '2027-01-10': 50, '2027-01-05': 40 });
  });

  it('réunit badges, pièces de puzzle et objets, sans doublon', () => {
    const { local, remote } = twoDevices();
    local.inventory.badges = [{ id: 'premier-pas', date: '2027-01-08' }];
    remote.inventory.badges = [{ id: 'premier-pas', date: '2027-01-06' }, { id: 'serie-3', date: '2027-01-07' }];
    local.inventory.puzzlePieces = { bases: ['bases-01'] };
    remote.inventory.puzzlePieces = { bases: ['bases-01', 'bases-02'], voyage: ['voyage-01'] };
    local.inventory.items = ['avatar-renard'];
    remote.inventory.items = ['theme-foret', 'avatar-renard'];
    const merged = mergeStates(local, remote);
    expect(merged.inventory.badges).toHaveLength(2);
    expect(merged.inventory.badges.find((b) => b.id === 'premier-pas').date).toBe('2027-01-06');
    expect(merged.inventory.puzzlePieces).toEqual({ bases: ['bases-01', 'bases-02'], voyage: ['voyage-01'] });
    expect(merged.inventory.items.sort()).toEqual(['avatar-renard', 'theme-foret']);
  });

  it('prend la série la plus récente et le plus petit nombre de jokers achetés', () => {
    const { local, remote } = twoDevices();
    local.streak = { ...local.streak, current: 2, best: 2, lastActiveDate: '2027-01-08', extraJokers: 2 };
    remote.streak = { ...remote.streak, current: 5, best: 9, lastActiveDate: '2027-01-10', extraJokers: 1 };
    const merged = mergeStates(local, remote);
    expect(merged.streak).toMatchObject({ current: 5, best: 9, lastActiveDate: '2027-01-10', extraJokers: 1 });
  });

  it('garde les réglages, le profil et la file d\'attente de cet appareil', () => {
    const { local, remote } = twoDevices();
    local.settings.theme = 'dark';
    remote.settings.theme = 'light';
    local.profile.avatar = 'renard';
    local.account.pendingActivities = [{ kind: 'card' }];
    const merged = mergeStates(local, remote);
    expect(merged.settings.theme).toBe('dark');
    expect(merged.profile.avatar).toBe('renard');
    expect(merged.account.pendingActivities).toHaveLength(1);
    expect(merged.createdAt).toBe(remote.createdAt);
  });

  it('dédoublonne les erreurs à revoir', () => {
    const { local, remote } = twoDevices();
    local.srs.mistakes = [{ lessonId: 'a', exerciseId: '1' }, { lessonId: 'b', exerciseId: '2' }];
    remote.srs.mistakes = [{ lessonId: 'a', exerciseId: '1' }];
    expect(mergeStates(local, remote).srs.mistakes).toHaveLength(2);
  });
});

describe('snapshotForServer', () => {
  it('n\'envoie pas la file d\'attente propre à l\'appareil', () => {
    const state = createDefaultState();
    const snapshot = snapshotForServer(state);
    expect(snapshot.account).toBeUndefined();
    expect(snapshot.progress).toBeDefined();
  });
});

describe('PSEUDO_PATTERN (même règle que la base)', () => {
  it.each(['Léa', 'jean_42', 'Marie-Anne B.'])('accepte « %s »', (p) => expect(PSEUDO_PATTERN.test(p)).toBe(true));
  it.each(['ab', 'un pseudo beaucoup trop long', '<script>', 'a@b.fr'])('refuse « %s »', (p) => expect(PSEUDO_PATTERN.test(p)).toBe(false));
});

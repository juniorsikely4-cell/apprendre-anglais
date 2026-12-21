/**
 * Séance de leçon (reprise) et prochaine action : fonctions pures.
 */
import { describe, expect, it } from 'vitest';
import { computeSummary, createSession, findSession, lessonSignature, unfinishedSession } from '../../src/core/lesson-session.js';
import { nextAction, nextLessonAfter } from '../../src/core/next-action.js';
import { createDefaultState } from '../../src/storage/defaults.js';

const lesson = {
  id: 'l1',
  exercises: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  checkpoint: { passScore: 70, exercises: [{ id: 'x' }, { id: 'y' }] },
};

describe('séance de leçon', () => {
  it('commence vide, à la bonne phase', () => {
    const s = createSession(lesson, 'full');
    expect(s.phase).toBe('lesson');
    expect(createSession(lesson, 'checkpoint').phase).toBe('checkpoint');
    expect(s.signature).toBe('a|b|c|x|y');
  });

  it('est abandonnée si la leçon a changé', () => {
    const state = createDefaultState();
    state.progress.session = createSession(lesson, 'full');
    expect(findSession(state, lesson, 'full')).not.toBeNull();
    expect(findSession(state, lesson, 'checkpoint')).toBeNull();
    const changed = { ...lesson, exercises: [{ id: 'a' }, { id: 'z' }] };
    expect(findSession(state, changed, 'full')).toBeNull();
    expect(unfinishedSession(state, 'l1', changed)).toBeNull();
    expect(lessonSignature(changed)).not.toBe(state.progress.session.signature);
  });

  it('calcule le score sur le premier passage seulement, parties séparées', () => {
    const s = createSession(lesson, 'full');
    s.results.lesson = [{ id: 'a', success: true, score: 1 }, { id: 'b', success: false, score: 0 }, { id: 'c', success: true, score: 1 }];
    s.results.retry = [{ id: 'b', success: true, score: 1 }];
    s.results.checkpoint = [{ id: 'x', success: true, score: 1 }, { id: 'y', success: false, score: 0.5 }];
    const r = computeSummary(s, lesson);
    expect(r.checkpointScore).toBe(75);
    expect(r.passed).toBe(true);
    expect(r.score).toBe(70);
    expect([r.mainDone, r.mainTotal, r.checkpointDone, r.checkpointTotal]).toEqual([2, 3, 1, 2]);
    expect(r.failedIds).toEqual(['b', 'y']);
  });
});

describe('prochaine action', () => {
  const lessons = {
    m1: [{ id: 'm1-a', module: 'm1', mainCount: 3, checkpointCount: 2 }, { id: 'm1-b', module: 'm1' }],
    m2: [{ id: 'm2-a', module: 'm2' }],
  };
  const content = {
    modules: [{ id: 'm1' }, { id: 'm2' }, { id: 'vide' }],
    lessonsOfModule: (id) => lessons[id] ?? [],
    lessonSummary: (id) => Object.values(lessons).flat().find((l) => l.id === id) ?? null,
  };

  it('nouvel utilisateur : la première leçon', () => {
    expect(nextAction(createDefaultState(), content)).toMatchObject({ kind: 'start', path: '/lecon/m1-a' });
  });

  it('séance interrompue : reprise directe des exercices', () => {
    const state = createDefaultState();
    state.progress.session = { ...createSession({ ...lesson, id: 'm1-a' }, 'full') };
    // Exercices ouverts, aucune réponse : rien à « reprendre ».
    state.progress.lastLessonId = 'm1-a';
    state.progress.lessons['m1-a'] = { status: 'started' };
    expect(nextAction(state, content)).toMatchObject({ kind: 'start', path: '/lecon/m1-a' });
    state.progress.session.results.lesson.push({ id: 'a', success: true, score: 1 });
    expect(nextAction(state, content)).toMatchObject({ kind: 'resume', path: '/lecon/m1-a/exercices' });
    state.progress.session.mode = 'checkpoint';
    state.progress.session.phase = 'checkpoint';
    expect(nextAction(state, content).path).toBe('/lecon/m1-a/bilan');
  });

  it('leçon entamée puis mise de côté : proposée quand rien d\'autre n\'est en cours', () => {
    const state = createDefaultState();
    const started = { ...createSession({ ...lesson, id: 'm1-a' }, 'full') };
    started.results.lesson.push({ id: 'a', success: true, score: 1 });
    state.progress.parked = { 'm1-a': started };
    state.progress.session = createSession({ ...lesson, id: 'm2-a' }, 'full');
    expect(nextAction(state, content)).toMatchObject({ kind: 'resume', path: '/lecon/m1-a/exercices' });
    expect(findSession(state, { ...lesson, id: 'm1-a' }, 'full')).toBe(started);
  });

  it('mini-bilan raté : le retenter', () => {
    const state = createDefaultState();
    state.progress.lastLessonId = 'm1-a';
    state.progress.lessons['m1-a'] = { status: 'started', checkpointScore: 33 };
    expect(nextAction(state, content)).toMatchObject({ kind: 'retry', path: '/lecon/m1-a/bilan', score: 33 });
  });

  it('test de niveau passé, aucune leçon ouverte : une leçon à ce niveau', () => {
    const levels = { ...content, lessonsOfModule: (id) => (lessons[id] ?? []).map((l) => ({ ...l, level: id === 'm2' ? 'A2' : 'A1' })) };
    const state = createDefaultState();
    state.progress.placement = { level: 'A2', confirmed: true };
    expect(nextAction(state, levels)).toMatchObject({ kind: 'start', path: '/lecon/m2-a', level: 'A2' });
  });

  it('dernière leçon terminée : la suivante disponible, puis un autre module', () => {
    const state = createDefaultState();
    state.progress.lastLessonId = 'm1-a';
    state.progress.lessons['m1-a'] = { status: 'completed' };
    expect(nextAction(state, content)).toMatchObject({ kind: 'next', path: '/lecon/m1-b' });
    state.progress.lessons['m1-b'] = { status: 'completed' };
    expect(nextLessonAfter(state, 'm1-b', content).id).toBe('m2-a');
    state.progress.lessons['m2-a'] = { status: 'completed' };
    expect(nextAction(state, content)).toMatchObject({ kind: 'done', path: '/parcours' });
  });
});

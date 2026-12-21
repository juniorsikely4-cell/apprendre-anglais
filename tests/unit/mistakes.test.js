/**
 * « Mes erreurs » : ajout immédiat, sans doublon, rattrapage des anciennes
 * séances et fusion entre deux appareils.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mergeStates } from '../../src/account/merge.js';
import { addMistake, MAX_MISTAKES, recoverSessionMistakes, removeMistake } from '../../src/core/mistakes.js';
import { describeExercise } from '../../src/exercises/summary.js';
import { matchKeyPoints } from '../../src/exercises/writing.js';
import { createDefaultState } from '../../src/storage/defaults.js';
import { migrate } from '../../src/storage/migrations.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../../content/${path}`, import.meta.url), 'utf8'));
const day = (n) => new Date(`2026-12-${String(n).padStart(2, '0')}T10:00:00Z`);

describe('ajouter et retirer une erreur', () => {
  it('une question ratée deux fois ne fait qu\'une ligne, à jour', () => {
    const { srs } = createDefaultState();
    addMistake(srs, { lessonId: 'l', exerciseId: 'a', answer: 'Good night.' }, day(1));
    addMistake(srs, { lessonId: 'l', exerciseId: 'b', answer: 'x' }, day(1));
    addMistake(srs, { lessonId: 'l', exerciseId: 'a', answer: ['Good morning.'] }, day(2));
    expect(srs.mistakes.map((m) => m.exerciseId)).toEqual(['b', 'a']);
    expect(srs.mistakes[1]).toMatchObject({ answer: ['Good morning.'], count: 2, skipped: false });
  });

  it('complète une erreur notée par une ancienne version', () => {
    const { srs } = createDefaultState();
    srs.mistakes = [{ lessonId: 'l', exerciseId: 'a', date: '2026-12-01' }];
    addMistake(srs, { lessonId: 'l', exerciseId: 'a', skipped: true }, day(2));
    expect(srs.mistakes).toHaveLength(1);
    expect(srs.mistakes[0]).toMatchObject({ answer: [], skipped: true, count: 2 });
  });

  it('garde un nombre et une taille raisonnables', () => {
    const { srs } = createDefaultState();
    for (let i = 0; i < MAX_MISTAKES + 5; i++) addMistake(srs, { lessonId: 'l', exerciseId: `e${i}`, answer: 'x'.repeat(5000) }, day(1));
    expect(srs.mistakes).toHaveLength(MAX_MISTAKES);
    expect(srs.mistakes[0].exerciseId).toBe('e5');
    expect(srs.mistakes[0].answer[0].length).toBeLessThanOrEqual(600);
  });
});

describe('leçon commencée avec une ancienne version', () => {
  const old = () => {
    const state = createDefaultState();
    delete state.srs.resolved;
    state.progress.session = {
      lessonId: 'l', mode: 'full', signature: 'a|b', phase: 'lesson', updatedAt: day(3).toISOString(),
      results: { lesson: [{ id: 'a', success: true, score: 1 }, { id: 'b', success: false, score: 0 }], retry: [], checkpoint: [] },
    };
    return JSON.parse(JSON.stringify(state));
  };

  it('ses réponses fausses rejoignent la liste, une seule fois', () => {
    const state = migrate(old());
    expect(state.srs.mistakes.map((m) => m.exerciseId)).toEqual(['b']);
    expect(state.srs.resolved).toEqual({});
    // Corrigée, puis site rouvert : elle ne revient pas.
    removeMistake(state.srs, 'l', 'b', day(4));
    expect(migrate(JSON.parse(JSON.stringify(state))).srs.mistakes).toEqual([]);
  });

  it('une séance finie n\'est pas relue', () => {
    const state = old();
    state.progress.session.phase = 'done';
    expect(recoverSessionMistakes(state).srs.mistakes).toEqual([]);
  });
});

describe('fusion entre deux appareils', () => {
  it('une erreur corrigée ne revient pas, une nouvelle erreur reste', () => {
    const local = createDefaultState();
    const remote = createDefaultState();
    addMistake(remote.srs, { lessonId: 'l', exerciseId: 'a' }, day(1));
    addMistake(local.srs, { lessonId: 'l', exerciseId: 'a' }, day(1));
    removeMistake(local.srs, 'l', 'a', day(2));
    expect(mergeStates(local, remote).srs.mistakes).toEqual([]);
    addMistake(remote.srs, { lessonId: 'l', exerciseId: 'a', answer: 'encore' }, day(3));
    expect(mergeStates(local, remote).srs.mistakes[0].answer).toEqual(['encore']);
  });
});

describe('affichage d\'une erreur', () => {
  it('explique le choix « Good night »', () => {
    const lesson = read('lessons/bases-01-salutations.json');
    const summary = describeExercise(lesson.exercises.find((e) => e.id === 'qcm-soir'), ['Good night.']);
    expect(summary.expected).toEqual(['Good evening.']);
    expect(summary.explanation).toContain('en partant, pas en arrivant');
  });
});

describe('ticket de support', () => {
  const exercise = read('lessons/informatique-04-support-wifi.json').exercises.find((e) => e.type === 'writing');
  const found = (text) => matchKeyPoints(text, exercise.keyPoints).filter((p) => p.found).length;

  it('le modèle est complet, le formulaire vide ne vaut rien', () => {
    expect(found(exercise.model)).toBe(exercise.keyPoints.length);
    expect(found(exercise.template)).toBe(0);
  });

  it('accepte une rédaction libre et repère ce qui manque', () => {
    expect(found("Nadia from sales is unable to connect her computer to the wifi since 8.30. She reconnected but it's still not working. A technician will call her.")).toBe(6);
    expect(found('Nadia has a laptop')).toBe(2);
  });
});

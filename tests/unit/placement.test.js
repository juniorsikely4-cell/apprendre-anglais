/**
 * Tests du test de niveau adaptatif.
 */
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildContentIndex } from '../../scripts/vite-plugin-content.js';
import bank from '../../content/placement/questions.json';
import {
  LEVELS, MAX_QUESTIONS, answerQuestion, createPlacement, estimateLevel, hasLessonsAt, nextQuestion, plannedModulesFor, recommendedLesson,
} from '../../src/core/placement.js';

/** Simule un apprenant qui réussit toutes les questions jusqu'à un niveau donné. */
function simulate(trueLevel) {
  let state = createPlacement();
  let question = nextQuestion(state, bank.questions, () => 0);
  while (question) {
    const correct = LEVELS.indexOf(question.level) <= LEVELS.indexOf(trueLevel);
    state = answerQuestion(state, question, correct);
    question = nextQuestion(state, bank.questions, () => 0);
  }
  return state;
}

describe('banque de questions', () => {
  it('a au moins 6 questions par niveau, chacune avec une seule bonne réponse', () => {
    for (const level of LEVELS) expect(bank.questions.filter((q) => q.level === level).length).toBeGreaterThanOrEqual(6);
    for (const q of bank.questions) expect(q.choices.filter((c) => c.correct)).toHaveLength(1);
    expect(new Set(bank.questions.map((q) => q.id)).size).toBe(bank.questions.length);
  });
});

describe('escalier adaptatif', () => {
  it('commence en A2, monte après 2 réussites, descend après une erreur', () => {
    let state = createPlacement();
    const q = { id: 'x', level: 'A2' };
    expect(state.level).toBe('A2');
    state = answerQuestion(state, q, true);
    expect(state.level).toBe('A2');
    state = answerQuestion(state, { ...q, id: 'y' }, true);
    expect(state.level).toBe('B1');
    state = answerQuestion(state, { id: 'z', level: 'B1' }, false);
    expect(state.level).toBe('A2');
  });

  it('ne repose jamais deux fois la même question et ne dépasse pas le maximum', () => {
    const state = simulate('B1');
    const ids = state.answers.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeLessThanOrEqual(MAX_QUESTIONS);
  });

  it.each(LEVELS)('retrouve le niveau d\'un apprenant de niveau %s', (level) => {
    expect(estimateLevel(simulate(level).answers)).toBe(level);
  });

  it('donne A1 quand presque tout est faux', () => {
    expect(estimateLevel([{ id: 'a', level: 'A1', correct: false }, { id: 'b', level: 'A1', correct: false }])).toBe('A1');
  });
});

describe('suite conseillée après le test', () => {
  const lessons = {
    bases: [{ id: 'b1', level: 'A1' }, { id: 'b2', level: 'A1' }],
    voyage: [{ id: 'v1', level: 'A1' }, { id: 'v2', level: 'A2' }],
    travail: [],
  };
  const content = {
    modules: [{ id: 'bases', levels: ['A1'] }, { id: 'voyage', levels: ['A1', 'A2'] }, { id: 'travail', levels: ['B1', 'B2'] }],
    lessonsOfModule: (id) => lessons[id],
  };
  const state = (...completed) => ({ progress: { lessons: Object.fromEntries(completed.map((id) => [id, { status: 'completed' }])) } });

  it('propose une leçon publiée, exactement au niveau si possible', () => {
    expect(recommendedLesson(state(), 'A1', content).id).toBe('b1');
    expect(recommendedLesson(state('b1'), 'A1', content).id).toBe('b2');
    expect(recommendedLesson(state(), 'A2', content).id).toBe('v2');
  });

  it('sans leçon au niveau : la plus proche en dessous, ou null si tout est fini', () => {
    expect(recommendedLesson(state(), 'C1', content).id).toBe('v2');
    expect(recommendedLesson(state('v2'), 'B1', content).id).toBe('b1');
    expect(recommendedLesson(state('b1', 'b2', 'v1', 'v2'), 'B1', content)).toBeNull();
  });

  it("dit l'état réel d'un niveau", () => {
    expect(hasLessonsAt('A2', content)).toBe(true);
    expect(hasLessonsAt('B1', content)).toBe(false);
    expect(plannedModulesFor('B1', content).map((m) => m.id)).toEqual(['travail']);
  });

  it('chaque niveau mène à une leçon publiée ou à une activité', () => {
    const index = buildContentIndex(fileURLToPath(new URL('../../content', import.meta.url)));
    const real = { modules: index.modules, lessonsOfModule: (id) => index.lessons.filter((l) => l.module === id) };
    for (const level of LEVELS) {
      const ok = hasLessonsAt(level, real) || index.activities.some((a) => a.level === level);
      expect(ok, level).toBe(true);
    }
  });
});

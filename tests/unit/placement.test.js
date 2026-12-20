/**
 * Tests du test de niveau adaptatif.
 */
import { describe, expect, it } from 'vitest';
import bank from '../../content/placement/questions.json';
import {
  LEVELS, MAX_QUESTIONS, answerQuestion, createPlacement, estimateLevel, nextQuestion, recommendModules,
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

describe('recommendModules', () => {
  const modules = [
    { id: 'bases', levels: ['A1'] },
    { id: 'voyage', levels: ['A1', 'A2'] },
    { id: 'vie-quotidienne', levels: ['A2', 'B1'] },
    { id: 'administration', levels: ['B1', 'B2'] },
  ];
  const count = (id) => (['bases', 'voyage'].includes(id) ? 8 : 0);

  it('propose le premier module qui couvre le niveau', () => {
    expect(recommendModules('A1', modules, count)).toEqual({ target: modules[0], fallback: null });
    expect(recommendModules('A2', modules, count).target.id).toBe('voyage');
  });

  it('propose un module disponible si le module conseillé est vide', () => {
    const result = recommendModules('B1', modules, count);
    expect(result.target.id).toBe('vie-quotidienne');
    expect(result.fallback.id).toBe('voyage');
  });
});

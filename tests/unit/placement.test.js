/**
 * Tests du test de niveau adaptatif.
 */
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildContentIndex } from '../../scripts/vite-plugin-content.js';
import bank from '../../content/placement/questions.json';
import {
  LEVELS, MAX_QUESTIONS, answerQuestion, createPlacement, estimateLevel, hasLessonsAt, isPlacementConfirmed, isReliable, nextQuestion,
  plannedModulesFor, progressPercent, recommendedLesson, remainingQuestions,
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

describe('durée réelle du test', () => {
  /** Joue un test ; renvoie, avant chaque question, ce qui était annoncé. */
  function play(isCorrect) {
    let state = createPlacement();
    const announced = [];
    for (let q = nextQuestion(state, bank.questions, () => 0); q; q = nextQuestion(state, bank.questions, () => 0)) {
      announced.push(remainingQuestions(state, bank.questions));
      state = answerQuestion(state, q, isCorrect(q, state.answers.length));
    }
    return { announced, total: state.answers.length };
  }

  it('de 9 à 20 questions avec la banque actuelle', () => {
    expect(remainingQuestions(createPlacement(), bank.questions)).toEqual({ min: 9, max: 20 });
    expect(play(() => false).total).toBe(9);
    expect(play(() => true).total).toBe(14);
  });

  it('annonce toujours vrai, et la barre ne recule jamais', () => {
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const runs = [play(() => false), play(() => true), ...LEVELS.map((l) => play((q) => LEVELS.indexOf(q.level) <= LEVELS.indexOf(l)))];
    for (let i = 0; i < 40; i++) runs.push(play(() => random() < 0.5));
    for (const { announced, total } of runs) {
      let previous = 0;
      announced.forEach(({ min, max }, done) => {
        expect(total - done).toBeGreaterThanOrEqual(min);
        expect(total - done).toBeLessThanOrEqual(max);
        const bar = progressPercent(done, { min }, previous);
        expect(bar).toBeGreaterThanOrEqual(previous);
        expect(bar).toBeLessThan(100);
        previous = bar;
      });
      expect(previous).toBeGreaterThan(85);
    }
  });
});

describe('résultat à confirmer', () => {
  const answers = (right, wrong, skipped) => [
    ...Array(right).fill({ correct: true }), ...Array(wrong).fill({ correct: false }), ...Array(skipped).fill({ correct: false, skipped: true }),
  ];

  it('rien de juste, ou presque que des « Je ne sais pas »', () => {
    expect(isReliable(answers(0, 0, 9))).toBe(false);
    expect(isReliable(answers(0, 9, 0))).toBe(false);
    expect(isReliable(answers(4, 0, 8))).toBe(false);
    expect(isReliable(answers(4, 1, 8))).toBe(true);
  });

  it('un élève honnête (« Je ne sais pas » au-dessus de son niveau) garde un résultat', () => {
    for (const level of LEVELS) {
      let state = createPlacement();
      for (let q = nextQuestion(state, bank.questions, () => 0); q; q = nextQuestion(state, bank.questions, () => 0)) {
        const knows = LEVELS.indexOf(q.level) <= LEVELS.indexOf(level);
        state = answerQuestion(state, q, knows, !knows);
      }
      expect(isReliable(state.answers), level).toBe(true);
      expect(estimateLevel(state.answers)).toBe(level);
    }
  });

  it('comprend les résultats enregistrés avant ce changement', () => {
    expect(isPlacementConfirmed({ level: 'A1', scores: { A1: { asked: 8, correct: 0 } } })).toBe(false);
    expect(isPlacementConfirmed({ level: 'A1', scores: { A1: { asked: 8, correct: 3 } } })).toBe(true);
    expect(isPlacementConfirmed(null)).toBe(false);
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

/**
 * Contrôle du contenu : dans chaque leçon, la réponse modèle (et chaque
 * réponse listée) doit être acceptée par le correcteur. Cela détecte une
 * faute dans la syntaxe des réponses ([a|b], (facultatif)) ou une réponse
 * modèle qui ne respecte pas les mots-clés d'un jeu de rôle.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { describeExercise } from '../../src/exercises/summary.js';
import { checkAnswer, containsPattern, expandPattern, isSuccess } from '../../src/core/answer-matcher.js';

const read = (name) => {
  const folder = new URL(`../../content/${name}/`, import.meta.url);
  return readdirSync(folder).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, folder), 'utf8')));
};
// Les activités courtes sont vérifiées comme des leçons (sans mini-bilan).
const lessons = [...read('lessons'), ...read('activities').map((a) => ({ ...a, checkpoint: { exercises: [] } }))];

/** Toutes les listes de réponses d'une leçon, avec un nom lisible. */
function answerLists(lesson) {
  const lists = [];
  const exercises = [...lesson.exercises, ...lesson.checkpoint.exercises];
  for (const ex of exercises) {
    const where = `${lesson.id} › ${ex.id}`;
    if (ex.type === 'translation' || ex.type === 'dictation') {
      if (ex.answers && ex.length !== 'paragraph' && ex.length !== 'document') lists.push({ where, answers: ex.answers });
    }
    if (ex.type === 'gap_fill') ex.gaps.forEach((g, i) => lists.push({ where: `${where} › trou ${i + 1}`, answers: g.answers }));
    if (ex.type === 'comprehension') {
      ex.questions.filter((q) => q.kind === 'short').forEach((q, i) => lists.push({ where: `${where} › question ${i + 1}`, answers: q.answers }));
    }
    if (ex.type === 'roleplay') {
      ex.steps.filter((s) => s.who === 'user').forEach((s, i) => lists.push({ where: `${where} › réplique ${i + 1}`, answers: s.answers, keywords: s.keywords }));
    }
  }
  return lists;
}

describe('résumé pour « Mes erreurs »', () => {
  it('chaque exercice a une question, une bonne réponse et une explication', () => {
    for (const lesson of lessons) {
      for (const ex of [...lesson.exercises, ...lesson.checkpoint.exercises]) {
        const where = `${lesson.id} › ${ex.id}`;
        const { question, expected, explanation } = describeExercise(ex, []);
        expect(question.every((q) => typeof q === 'string' && q && !q.startsWith('exercise.')), where).toBe(true);
        if (ex.type !== 'flashcards') expect(expected.length && expected.every((e) => typeof e === 'string' && e), where).toBeTruthy();
        expect(explanation && !explanation.startsWith('review.'), where).toBeTruthy();
      }
    }
  });
});

describe.each(lessons.map((l) => [l.id, l]))('%s', (id, lesson) => {
  it('chaque réponse listée est acceptée par le correcteur', () => {
    for (const { where, answers, keywords } of answerLists(lesson)) {
      for (const pattern of answers) {
        for (const variant of expandPattern(pattern)) {
          const result = checkAnswer(variant, answers);
          expect(isSuccess(result.status), `${where} : « ${variant} » refusé`).toBe(true);
        }
      }
      // La première réponse d'un jeu de rôle doit contenir tous les mots-clés.
      if (keywords?.length) {
        const model = expandPattern(answers[0])[0];
        for (const keyword of keywords) {
          expect(containsPattern(model, [keyword]), `${where} : le modèle « ${model} » ne contient pas « ${keyword} »`).toBe(true);
        }
      }
    }
  });
});

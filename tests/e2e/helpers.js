/**
 * Outils communs aux tests de bout en bout.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { expect } from '@playwright/test';

const LESSON_DIR = new URL('../../content/lessons/', import.meta.url);

/** Contenu JSON d'une leçon. */
export function readLesson(id) {
  return JSON.parse(readFileSync(new URL(`${id}.json`, LESSON_DIR), 'utf8'));
}

/** Identifiants de toutes les leçons. */
export function lessonIds() {
  return readdirSync(LESSON_DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', ''));
}

/** Première réponse décrite par un modèle « [a|b] (facultatif) ». */
export function firstAnswer(pattern) {
  return pattern.replace(/\[([^|\]]*)[^\]]*\]/g, '$1').replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
}

/** Ouvre une page du site et attend la fin de son chargement. */
export async function openPage(page, path) {
  await page.goto(`#${path}`);
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('main h1').first()).toBeVisible();
}

/** Passe les écrans d'information (découverte, reprise) jusqu'au prochain exercice. */
export async function skipInterludes(page) {
  for (;;) {
    await page.locator('.exercise[data-exercise-id], .interlude').first().waitFor();
    if (!await page.locator('.interlude').count()) return;
    await page.locator('.interlude .btn--primary').click();
  }
}

/** Répond correctement à un exercice, d'après son contenu JSON. */
export async function solveExercise(page, card, ex) {
  const check = () => page.getByRole('button', { name: 'Vérifier', exact: true }).click();
  const goodWithoutMic = async () => {
    const decline = page.getByRole('button', { name: 'Continuer sans micro' });
    if (await decline.count()) await decline.click();
  };
  switch (ex.type) {
    case 'mcq':
      for (const choice of ex.choices.filter((c) => c.correct)) await card.getByLabel(choice.text, { exact: true }).check();
      return check();
    case 'writing':
      await page.getByLabel('Votre texte en anglais').fill(ex.model);
      await check();
      return page.getByRole('button', { name: 'Valider mon auto-évaluation' }).click();
    case 'gap_fill':
      for (let i = 0; i < ex.gaps.length; i++) {
        const gap = ex.gaps[i];
        const input = card.getByLabel(`Trou ${i + 1}`, { exact: true });
        if (gap.options) await input.selectOption(gap.answers[0]);
        else await input.fill(firstAnswer(gap.answers[0]));
      }
      return check();
    case 'translation':
      await card.locator('.answer-input').last().fill(firstAnswer(ex.answers[0]));
      await check();
      if (ex.length === 'paragraph' || ex.length === 'document') {
        await page.getByRole('button', { name: 'Valider mon auto-évaluation' }).click();
      }
      return undefined;
    case 'dictation':
      await card.locator('.answer-input').last().fill(firstAnswer(ex.answers?.[0] ?? ex.text));
      return check();
    case 'word_order':
      for (const word of ex.words) await card.getByRole('button', { name: `Ajouter « ${word} »`, exact: true }).first().click();
      return check();
    case 'matching':
      for (const pair of ex.pairs) {
        await card.locator('.match-column').first().getByRole('button', { name: pair.en, exact: true }).click();
        await card.locator('.match-column').last()
          .getByRole('button', { name: ex.mode === 'image' ? pair.image.alt : pair.fr, exact: true }).click();
      }
      return undefined;
    case 'pronunciation':
      await goodWithoutMic();
      return page.getByRole('button', { name: 'Bien réussi' }).click();
    case 'shadowing':
      for (let i = 0; i < ex.lines.length; i++) await page.getByRole('button', { name: 'Bien réussi' }).click();
      return undefined;
    case 'roleplay':
      for (const step of ex.steps.filter((s) => s.who === 'user')) {
        await goodWithoutMic();
        await page.getByLabel('Votre réplique').fill(firstAnswer(step.answers[0]));
        await page.getByRole('button', { name: 'Répondre' }).click();
      }
      return undefined;
    case 'comprehension':
      for (let i = 0; i < ex.questions.length; i++) {
        const q = ex.questions[i];
        const box = card.locator('.question').nth(i);
        if (q.kind === 'short') await box.locator('input').fill(firstAnswer(q.answers[0]));
        else if (q.kind === 'true_false') await box.getByLabel(q.answer ? 'Vrai' : 'Faux', { exact: true }).check();
        else await box.getByLabel(q.choices.find((c) => c.correct).text, { exact: true }).check();
      }
      return check();
    case 'flashcards':
      while (await page.getByRole('button', { name: 'Retourner la carte' }).count()) {
        await page.getByRole('button', { name: 'Retourner la carte' }).click();
        await page.getByRole('button', { name: 'Je savais' }).click();
      }
      return undefined;
    default:
      throw new Error(`Type d'exercice inconnu : ${ex.type}`);
  }
}

/**
 * Joue toute une leçon en répondant juste. Renvoie les exercices dont la
 * correction n'a pas été « réussi » (liste vide si tout va bien).
 * @param {object} overrides  { idExercice: async (page, card) => … } pour répondre autrement
 */
export async function playLesson(page, lessonId, overrides = {}) {
  const lesson = readLesson(lessonId);
  const byId = Object.fromEntries([...lesson.exercises, ...lesson.checkpoint.exercises].map((e) => [e.id, e]));
  const failures = [];
  await openPage(page, `/lecon/${lessonId}/exercices`);
  for (let step = 0; step < 80; step++) {
    if (await page.locator('.results__title').count()) break;
    const interlude = page.locator('.interlude .btn--primary');
    if (await interlude.count()) {
      await interlude.click();
      continue;
    }
    const card = page.locator('.exercise[data-exercise-id]');
    await card.waitFor();
    const id = await card.getAttribute('data-exercise-id');
    if (overrides[id]) await overrides[id](page, card);
    else await solveExercise(page, card, byId[id]);
    const next = page.getByRole('button', { name: 'Continuer', exact: true });
    await next.waitFor();
    if (await page.locator('.exercise__feedback .feedback--error').count()) failures.push(id);
    await next.click();
    // Attendre l'exercice suivant (ou les résultats) avant de continuer.
    await page.waitForFunction((previous) => {
      const current = document.querySelector('.exercise[data-exercise-id]')?.dataset.exerciseId;
      return current !== previous || document.querySelector('.results__title, .interlude');
    }, id);
  }
  await expect(page.locator('.results__title')).toBeVisible();
  return failures;
}

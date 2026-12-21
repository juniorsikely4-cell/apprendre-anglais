/**
 * Scénarios demandés par les utilisateurs :
 *   - une erreur visible tout de suite dans « Mes erreurs », puis corrigée ;
 *   - accueil selon la situation, mini-exercice ;
 *   - test de niveau : chaque niveau mène à un écran utilisable ;
 *   - mise en situation de support informatique ;
 *   - micro refusé, synthèse vocale absente.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openPage, playLesson, readLesson, solveExercise } from './helpers.js';

const savedState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('apprendre-anglais')));
const nextButton = (page) => page.getByRole('button', { name: 'Continuer', exact: true });
const lesson = readLesson('bases-01-salutations');

/** Jusqu'à la correction de « Good night » (exercice 2), sans « Continuer ». */
async function answerGoodNight(page) {
  await openPage(page, '/lecon/bases-01-salutations/exercices');
  await page.locator('.interlude .btn--primary').click();
  await solveExercise(page, page.locator('.exercise[data-exercise-id]'), lesson.exercises[0]);
  await nextButton(page).click();
  await expect(page.locator('.exercise[data-exercise-id="qcm-soir"]')).toBeVisible();
  await page.getByLabel('Good night.', { exact: true }).check();
  await page.getByRole('button', { name: 'Vérifier', exact: true }).click();
  await expect(page.locator('.feedback--error')).toContainText('en partant, pas en arrivant');
}

test('@essentiel « Good night » : l\'erreur est dans « Mes erreurs » avant la fin de la leçon', async ({ page }) => {
  await answerGoodNight(page);
  await page.getByRole('link', { name: 'Réviser' }).locator('visible=true').click();
  await expect(page.locator('main')).toContainText('1 question(s) à retravailler');
  await page.getByRole('link', { name: 'Voir mes erreurs' }).click();

  const card = page.locator('.mistake');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Il est 20 h. Vous entrez dans un restaurant.');
  await expect(card).toContainText('Good night.');
  // La bonne réponse n'est pas montrée d'avance.
  await expect(card.getByText('Good evening.', { exact: true })).toBeHidden();
  await card.getByText("Voir la bonne réponse et l'explication").click();
  await expect(card.getByText('Good evening.', { exact: true })).toBeVisible();
  await expect(card).toContainText('En partant');

  // Conservée après actualisation, comme la position dans la leçon.
  await page.reload();
  await expect(page.locator('.mistake')).toHaveCount(1);
  await openPage(page, '/');
  await expect(page.getByRole('link', { name: 'Reprendre ma leçon' })).toBeVisible();
  await expect(page.locator('.hero__detail')).toContainText('exercice 3 sur 11');

  // Ratée une deuxième fois : toujours une seule ligne.
  await openPage(page, '/revision/erreurs');
  await page.getByRole('link', { name: 'Refaire la question' }).click();
  await expect(page.locator('.exercise .choice__mark, .exercise .feedback')).toHaveCount(0);
  await page.getByLabel('Good morning.', { exact: true }).check();
  await page.getByRole('button', { name: 'Vérifier', exact: true }).click();
  await nextButton(page).click();
  await page.getByRole('link', { name: 'Retour à mes erreurs' }).click();
  await expect(page.locator('.mistake')).toHaveCount(1);
  await expect(page.locator('.mistake')).toContainText('Ratée 2 fois');
  await expect(page.locator('.mistake')).toContainText('Good morning.');

  // Réussie : elle sort de la liste, et la leçon reprend au même endroit.
  await page.getByRole('link', { name: 'Refaire la question' }).click();
  await page.getByLabel('Good evening.', { exact: true }).check();
  await page.getByRole('button', { name: 'Vérifier', exact: true }).click();
  await nextButton(page).click();
  await page.getByRole('link', { name: 'Retour à mes erreurs' }).click();
  await expect(page.locator('.mistake')).toHaveCount(0);
  await openPage(page, '/lecon/bases-01-salutations/exercices');
  await expect(page.locator('.interlude')).toContainText('exercice 3 sur 11');
});

test('une erreur corrigée en cours de leçon ne revient pas à la fin', async ({ page }) => {
  await answerGoodNight(page);
  await openPage(page, '/revision/erreurs');
  await page.getByRole('link', { name: 'Refaire la question' }).click();
  await solveExercise(page, page.locator('.exercise[data-exercise-id]'), lesson.exercises[1]);
  await nextButton(page).click();
  await playLesson(page, 'bases-01-salutations');
  expect((await savedState(page)).srs.mistakes).toEqual([]);
});

test('accueil : ouvrir une leçon sans répondre n\'affiche pas « Reprendre »', async ({ page }) => {
  await openPage(page, '/lecon/bases-01-salutations/exercices');
  await openPage(page, '/');
  await expect(page.getByRole('link', { name: 'Commencer ma première leçon' })).toBeVisible();
});

test('@essentiel accueil : mini-exercice, écoute lente, transcription et explication', async ({ page }) => {
  await page.addInitScript(() => {
    window.spoken = [];
    // Objet entier remplacé : WebKit peut oublier une méthode ajoutée à l'original.
    const fake = { getVoices: () => [], cancel() {}, addEventListener() {}, speak(u) { window.spoken.push([u.text, u.rate]); setTimeout(() => u.onend?.(), 0); } };
    Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
  });
  await openPage(page, '/');
  const mini = page.locator('.mini');
  await expect(mini.getByText('See you tomorrow!')).toBeHidden();
  await mini.getByRole('button', { name: 'Écouter la phrase' }).click();
  await expect.poll(() => page.evaluate(() => window.spoken)).toEqual([['See you tomorrow!', 1]]);
  await mini.getByRole('button', { name: 'Écouter lentement' }).click();
  await expect.poll(async () => (await page.evaluate(() => window.spoken)).at(-1)[1]).toBeCloseTo(0.7);
  await mini.getByRole('button', { name: 'Lire la phrase' }).click();
  await expect(mini.getByText('See you tomorrow!')).toBeVisible();
  await mini.getByRole('button', { name: 'Bonne nuit !' }).click();
  await expect(mini).toContainText('Pas tout à fait');
  await expect(mini).toContainText('« Good night »');
  await mini.getByRole('button', { name: 'Une autre phrase' }).click();
  await mini.getByRole('button', { name: "Pouvez-vous répéter, s'il vous plaît ?" }).click();
  await expect(mini).toContainText('Bonne réponse !');
  // Un essai : rien n'est noté dans la progression.
  expect((await savedState(page)).srs.mistakes).toEqual([]);
});

test('téléphone : trois rubriques d\'abord, le reste derrière « Plus »', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Barre du bas : téléphone seulement');
  await openPage(page, '/');
  await expect(page.locator('.nav--bottom .nav__link')).toHaveText(['Apprendre', 'Parcours', 'Réviser', 'Plus']);
  await page.locator('.nav--bottom').getByRole('link', { name: 'Plus' }).click();
  for (const name of ['Test de niveau', 'Récompenses', 'Profil', 'Boutique', 'Classement']) {
    await expect(page.locator('main').getByRole('link', { name })).toBeVisible();
  }
  await page.locator('main').getByRole('link', { name: 'Boutique' }).click();
  await expect(page.locator('main h1')).toHaveText('Boutique');
  await expect(page.locator('.nav--bottom [aria-current="page"]')).toHaveText('Plus');
});

/** Passe le test en répondant juste jusqu'au niveau voulu, faux au-dessus. */
const bank = JSON.parse(readFileSync(new URL('../../content/placement/questions.json', import.meta.url), 'utf8')).questions;
async function takePlacement(page, target) {
  const levels = ['A1', 'A2', 'B1', 'B2', 'C1'];
  await openPage(page, '/test-de-niveau');
  await page.getByRole('button', { name: 'Commencer le test' }).click();
  for (let i = 0; i < 25; i++) {
    if (await page.locator('.placement__level').count()) return;
    const prompt = await page.locator('.placement legend').textContent();
    const options = await page.locator('.placement .choice label').allTextContents();
    const question = bank.find((q) => q.prompt === prompt && q.choices.every((c) => options.includes(c.text)));
    if (levels.indexOf(question.level) <= levels.indexOf(target)) {
      await page.getByLabel(question.choices.find((c) => c.correct).text, { exact: true }).check();
      await page.getByRole('button', { name: 'Valider' }).click();
    } else {
      await page.getByRole('button', { name: 'Je ne sais pas' }).click();
    }
  }
}

for (const [level, activity] of [['A1'], ['A2'], ['B1', 'activite-b1-reunion'], ['B2', 'activite-b2-reclamation'], ['C1', 'activite-c1-desaccord']]) {
  test(`test de niveau ${level} : la recommandation mène à un écran utilisable`, async ({ page }) => {
    await takePlacement(page, level);
    await expect(page.locator('.placement__level')).toContainText(level);
    await expect(page.locator('.placement__result')).toContainText('Ce test évalue');
    if (activity) await expect(page.locator('.next-step')).toContainText(`Le parcours ${level} complet est encore en préparation`);
    // Tous les liens de la carte s'ouvrent sur une vraie page.
    const links = await page.locator('.next-step a').evaluateAll((all) => all.map((a) => a.getAttribute('href').slice(1)));
    expect(links.length).toBeGreaterThan(1);
    for (const path of links) {
      await openPage(page, path);
      await expect(page.locator('main h1')).not.toHaveText('Page introuvable');
    }
    if (!activity) {
      expect(links[0]).toMatch(/^\/lecon\//);
      return;
    }
    // L'activité se joue jusqu'au bout.
    expect(links[0]).toBe(`/activite/${activity}`);
    const { exercises } = JSON.parse(readFileSync(new URL(`../../content/activities/${activity}.json`, import.meta.url), 'utf8'));
    await openPage(page, links[0]);
    for (const exercise of exercises) {
      await expect(page.locator('.exercise')).toHaveAttribute('data-exercise-id', exercise.id);
      await solveExercise(page, page.locator('.exercise'), exercise);
      await nextButton(page).click();
    }
    await expect(page.locator('.interlude')).toContainText('Tout est réussi');
  });
}

test('support informatique : la mise en situation complète, sans faute', async ({ page }) => {
  expect(await playLesson(page, 'informatique-04-support-wifi')).toEqual([]);
  expect((await savedState(page)).progress.lessons['informatique-04-support-wifi'].status).toBe('completed');
});

test('ticket : modèle inséré, points manquants expliqués, erreur retrouvée', async ({ page }) => {
  const support = readLesson('informatique-04-support-wifi');
  const index = support.exercises.findIndex((e) => e.type === 'writing');
  await openPage(page, '/');
  await page.evaluate(({ l, index }) => {
    const state = JSON.parse(localStorage.getItem('apprendre-anglais'));
    state.progress.session = {
      lessonId: l.id, mode: 'full', signature: [...l.exercises, ...l.checkpoint.exercises].map((e) => e.id).join('|'), phase: 'lesson',
      results: { lesson: l.exercises.slice(0, index).map((e) => ({ id: e.id, success: true, score: 1, skipped: false })), retry: [], checkpoint: [] },
      retryIds: [], rewards: { xp: 0, tokens: 0, notes: [] }, summary: null, updatedAt: new Date().toISOString(),
    };
    localStorage.setItem('apprendre-anglais', JSON.stringify(state));
  }, { l: support, index });
  await page.reload();
  await openPage(page, `/lecon/${support.id}/exercices`);
  await page.locator('.interlude .btn--primary').click();
  await page.getByRole('button', { name: 'Utiliser ce modèle' }).click();
  const field = page.getByLabel('Votre texte en anglais');
  await expect(field).toHaveValue(/User: \nDevice: /);
  // Le curseur est sur la première rubrique.
  await page.keyboard.type('Nadia');
  await expect(field).toHaveValue(/^User: Nadia\n/);
  await page.getByRole('button', { name: 'Vérifier', exact: true }).click();
  await expect(page.locator('.writing-point--found')).toHaveCount(1);
  await expect(page.locator('.writing-point--missing')).toHaveCount(5);
  await expect(page.locator('.writing-points')).toContainText('Décrivez le symptôme');
  await page.getByRole('button', { name: 'Valider mon auto-évaluation' }).click();
  await openPage(page, '/revision/erreurs');
  await expect(page.locator('.mistake')).toContainText('User: Nadia');
});

test('micro refusé : l\'exercice continue sans micro', async ({ page }) => {
  await page.addInitScript(() => {
    class Refused {
      start() { setTimeout(() => { this.onerror?.({ error: 'not-allowed' }); this.onend?.(); }, 20); }
      stop() {}
      abort() {}
    }
    window.SpeechRecognition = Refused;
    window.webkitSpeechRecognition = Refused;
  });
  await playLesson(page, 'bases-01-salutations', {
    'prononcer-hello': async (p) => {
      await p.getByRole('button', { name: 'Activer le micro' }).click();
      await p.getByRole('button', { name: 'Parler', exact: true }).click();
      await expect(p.locator('.mic-notice')).toContainText('refusé');
      await p.getByRole('button', { name: 'Bien réussi' }).click();
    },
    'jeu-de-role-collegue': async (p, card) => {
      await p.getByRole('button', { name: 'Répondre au micro' }).click();
      await expect(card.locator('.mic-notice')).toContainText('refusé');
      await solveExercise(p, card, lesson.exercises.find((e) => e.id === 'jeu-de-role-collegue'));
    },
  });
  await expect(page.locator('.results')).toContainText('100 %');
});

test('sans synthèse vocale : la phrase et la transcription sont affichées', async ({ page }) => {
  await page.addInitScript(() => { delete window.speechSynthesis; delete window.SpeechSynthesisUtterance; });
  await openPage(page, '/');
  test.skip(await page.evaluate(() => 'speechSynthesis' in window), 'Synthèse vocale impossible à retirer dans ce navigateur');
  await expect(page.locator('.mini')).toContainText('See you tomorrow!');
  await openPage(page, '/activite/activite-b1-reunion');
  await expect(page.locator('.exercise .reading-text')).toBeVisible();
});

test('hors ligne : révision, activité et mise en situation', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Service worker piloté par Playwright : Chromium seulement');
  await openPage(page, '/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await answerGoodNight(page);
  await openPage(page, '/revision/erreurs');
  await expect(page.locator('.mistake')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.mistake')).toHaveCount(1);
  for (const path of ['/activite/activite-b2-reclamation', '/lecon/informatique-04-support-wifi/exercices', '/plus']) {
    await openPage(page, path);
    await expect(page.locator('main h1')).not.toHaveText('Page introuvable');
  }
  await context.setOffline(false);
});

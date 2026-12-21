/**
 * Tests ciblés des parcours d'apprentissage :
 *   - premier clic depuis l'accueil ;
 *   - reprise après actualisation, sans récompense en double ;
 *   - avancement séparé exercices / mini-bilan, et nouvelle tentative du bilan ;
 *   - hors ligne : une leçon jamais ouverte ;
 *   - clavier et écrans principaux sur téléphone.
 *
 * Les tests marqués @essentiel sont aussi joués sur WebKit (Safari d'iPhone,
 * émulé) dans la CI : voir playwright.config.js.
 */
import { test, expect } from '@playwright/test';
import { firstAnswer, openPage, playLesson, readLesson, solveExercise } from './helpers.js';

const LESSON = 'bases-01-salutations';
const lesson = readLesson(LESSON);
const savedState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('apprendre-anglais')));

/** Passe l'écran de découverte (ou de reprise) s'il est affiché. */
async function passInterludes(page) {
  for (let i = 0; i < 3; i++) {
    await page.locator('.exercise[data-exercise-id], .interlude').first().waitFor();
    if (!await page.locator('.interlude').count()) return;
    await page.locator('.interlude .btn--primary').click();
  }
}

/** Répond juste à l'exercice affiché, sans cliquer sur « Continuer ». */
async function answerCurrent(page) {
  const card = page.locator('.exercise[data-exercise-id]');
  const id = await card.getAttribute('data-exercise-id');
  await solveExercise(page, card, lesson.exercises.find((e) => e.id === id));
  await expect(page.getByRole('button', { name: 'Continuer', exact: true })).toBeVisible();
  return id;
}

test('@essentiel premier clic : l\'accueil ouvre la première leçon', async ({ page }) => {
  await openPage(page, '/');
  const start = page.getByRole('link', { name: 'Commencer ma première leçon' });
  await expect(start).toBeInViewport();
  // Le test de niveau reste proposé, en second.
  await expect(page.getByRole('link', { name: 'Faire le test de niveau' })).toBeVisible();
  await start.click();
  await expect(page).toHaveURL(/#\/lecon\/bases-01-salutations$/);
  await expect(page.locator('main h1')).toHaveText('Dire bonjour et au revoir');
  // Les deux parties sont annoncées séparément, d'après les données.
  await expect(page.locator('.lesson__cta')).toContainText(`${lesson.exercises.length} exercices, puis un mini-bilan de ${lesson.checkpoint.exercises.length} questions`);
  await expect(page.getByRole('link', { name: /Commencer la leçon/ })).toBeVisible();
});

test('@essentiel reprise après actualisation, sans récompense en double', async ({ page }) => {
  await openPage(page, `/lecon/${LESSON}/exercices`);
  await passInterludes(page);
  // Compteurs séparés dès le premier exercice.
  await expect(page.locator('.phase-overview')).toContainText(`Exercices 0 / ${lesson.exercises.length}`);
  await expect(page.locator('.phase-overview')).toContainText(`Mini-bilan 0 / ${lesson.checkpoint.exercises.length}`);
  await expect(page.locator('.exercise__counter')).toHaveText(`Exercice 1 sur ${lesson.exercises.length}`);

  // Exercice 1 : réponse, puis « Continuer ».
  await answerCurrent(page);
  await page.getByRole('button', { name: 'Continuer', exact: true }).click();
  await passInterludes(page);
  // Exercice 2 : réponse, mais actualisation AVANT « Continuer ».
  const second = await answerCurrent(page);
  const before = (await savedState(page)).stats;
  expect(before.xp).toBe(20);

  await page.reload();
  await expect(page.locator('.interlude')).toContainText(`exercice 3 sur ${lesson.exercises.length}`);
  // Rien n'a été redonné par l'actualisation.
  let after = (await savedState(page)).stats;
  expect(after.xp).toBe(before.xp);
  expect(after.tokens).toBe(before.tokens);
  await page.locator('.interlude .btn--primary').click();
  await passInterludes(page);
  const third = page.locator('.exercise[data-exercise-id]');
  await expect(third).not.toHaveAttribute('data-exercise-id', second);
  await expect(third).toHaveAttribute('data-exercise-id', lesson.exercises[2].id);

  // L'accueil et le tableau de bord proposent de reprendre au bon endroit.
  await openPage(page, '/');
  await expect(page.getByRole('link', { name: 'Reprendre ma leçon' })).toBeVisible();
  await expect(page.locator('.hero__detail')).toHaveText(`Dire bonjour et au revoir · exercice 3 sur ${lesson.exercises.length}`);
  await openPage(page, '/tableau-de-bord');
  // La prochaine action est AVANT les compteurs.
  const order = await page.evaluate(() => {
    const cont = document.querySelector('.continue');
    const stats = document.querySelector('.stat-grid');
    return Boolean(cont.compareDocumentPosition(stats) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(order).toBe(true);
  after = (await savedState(page)).stats;
  expect(after.xp).toBe(before.xp);
});

test('fin de leçon : actualiser les résultats ne redonne rien', async ({ page }) => {
  const failures = await playLesson(page, LESSON);
  expect(failures).toEqual([]);
  const done = await savedState(page);
  await expect(page.locator('.next-step')).toContainText('Leçon suivante');
  await page.reload();
  await expect(page.locator('.results__title')).toBeVisible();
  const again = await savedState(page);
  expect(again.stats.xp).toBe(done.stats.xp);
  expect(again.stats.tokens).toBe(done.stats.tokens);
  expect(again.inventory.puzzlePieces.bases).toEqual(done.inventory.puzzlePieces.bases);
  expect(again.progress.lessons[LESSON].attempts).toBe(done.progress.lessons[LESSON].attempts);
});

test('mini-bilan : avancement séparé et nouvelle tentative', async ({ page }) => {
  // On répond « Je ne sais pas » à tout le mini-bilan : il est raté.
  const skip = async (p) => p.getByRole('button', { name: 'Je ne sais pas' }).click();
  const overrides = Object.fromEntries(lesson.checkpoint.exercises.map((e) => [e.id, skip]));
  // Avant le bilan, on vérifie le compteur propre au mini-bilan.
  overrides[lesson.checkpoint.exercises[0].id] = async (p) => {
    await expect(p.locator('.exercise__counter')).toHaveText(`Mini-bilan : question 1 sur ${lesson.checkpoint.exercises.length}`);
    await expect(p.locator('.phase-overview')).toContainText(`Exercices ${lesson.exercises.length} / ${lesson.exercises.length}`);
    await skip(p);
  };
  await playLesson(page, LESSON, overrides);
  await expect(page.locator('.results__parts')).toContainText(`Mini-bilan : 0 bonne(s) réponse(s) sur ${lesson.checkpoint.exercises.length}`);
  // L'action principale est de retenter le mini-bilan.
  const retry = page.locator('.next-step .btn--primary');
  await expect(retry).toHaveText('Retenter le mini-bilan');
  await retry.click();
  await expect(page).toHaveURL(/\/bilan$/);
  await expect(page.locator('.exercise__counter')).toHaveText(`Mini-bilan : question 1 sur ${lesson.checkpoint.exercises.length}`);
  // En mode « bilan seul », seul l'avancement du mini-bilan est affiché.
  await expect(page.locator('.phase-overview__item')).toHaveCount(1);
});

test('hors ligne : une leçon jamais ouverte s\'ouvre sans réseau', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Service worker piloté par Playwright : Chromium seulement');
  await openPage(page, '/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  // L'appli annonce qu'elle est prête hors ligne.
  await expect(page.getByText('Le site est prêt à fonctionner sans connexion.')).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  // Leçon nouvelle, jamais ouverte : page, exercices (moteur chargé à la demande).
  await openPage(page, '/lecon/informatique-03-imprimante');
  await expect(page.locator('main h1')).toHaveText('Imprimante hors ligne');
  await openPage(page, '/lecon/informatique-03-imprimante/exercices');
  await expect(page.locator('.group-intro')).toBeVisible();
  await context.setOffline(false);
});

test('clavier : de l\'accueil au premier exercice sans souris', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Test du clavier sur ordinateur');
  await openPage(page, '/');
  /** Appuie sur Tab jusqu'à l'élément voulu (20 fois au plus). */
  const tabTo = async (name) => {
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab');
      const text = await page.evaluate(() => document.activeElement?.textContent ?? '');
      if (name.test(text)) return;
    }
    throw new Error(`Élément introuvable au clavier : ${name}`);
  };
  await tabTo(/Commencer ma première leçon/);
  await page.keyboard.press('Enter');
  await expect(page.locator('main h1')).toBeFocused();
  await tabTo(/Commencer la leçon/);
  await page.keyboard.press('Enter');
  await expect(page.locator('.group-intro h2')).toBeFocused();
  await tabTo(/Je m'entraîne/);
  await page.keyboard.press('Enter');
  await expect(page.locator('.exercise__instruction')).toBeFocused();
  // Répondre au clavier : aller sur les choix (Tab), choisir avec les
  // flèches, puis « Vérifier ».
  for (let i = 0; i < 20 && await page.evaluate(() => document.activeElement?.type !== 'radio'); i++) await page.keyboard.press('Tab');
  const target = page.getByLabel("L'après-midi", { exact: true });
  for (let i = 0; i < 4 && !await target.isChecked(); i++) await page.keyboard.press('ArrowDown');
  await expect(target).toBeChecked();
  await tabTo(/^Vérifier$/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Continuer', exact: true })).toBeFocused();
});

test('@essentiel téléphone : écrans principaux sans défilement horizontal', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Vérification propre au téléphone');
  for (const path of ['/', '/tableau-de-bord', '/parcours', '/parcours/informatique', `/lecon/${LESSON}`, '/coffre', '/profil', '/plus', '/revision', '/activite/activite-b1-reunion']) {
    await openPage(page, path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(1);
  }
  // Les boutons de la barre du bas sont assez grands pour le doigt (44 px).
  const sizes = await page.locator('.nav--bottom .nav__link').evaluateAll((links) => links.map((l) => l.getBoundingClientRect().height));
  for (const size of sizes) expect(size).toBeGreaterThanOrEqual(44);
});

test('@essentiel téléphone : le clavier ne cache pas « Vérifier »', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Vérification propre au téléphone');
  // Séance déjà avancée jusqu'à la dictée (exercice écrit).
  const index = lesson.exercises.findIndex((e) => e.type === 'dictation');
  await openPage(page, '/');
  await page.evaluate(({ l, index }) => {
    const state = JSON.parse(localStorage.getItem('apprendre-anglais'));
    state.progress.session = {
      lessonId: l.id, mode: 'full',
      signature: [...l.exercises, ...l.checkpoint.exercises].map((e) => e.id).join('|'),
      phase: 'lesson',
      results: { lesson: l.exercises.slice(0, index).map((e) => ({ id: e.id, success: true, score: 1, skipped: false })), retry: [], checkpoint: [] },
      retryIds: [], rewards: { xp: 0, tokens: 0, notes: [] }, summary: null, updatedAt: new Date().toISOString(),
    };
    localStorage.setItem('apprendre-anglais', JSON.stringify(state));
  }, { l: lesson, index });
  // Rechargement d'abord : le site relit la progression enregistrée.
  // (Changer d'adresse avant de recharger ouvrirait la séance avec l'ancien
  // état en mémoire, qui pourrait écraser la séance injectée.)
  await page.reload();
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy', 'true');
  await page.goto(`#/lecon/${LESSON}/exercices`);
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy', 'true');
  await passInterludes(page);
  await expect(page.locator('.exercise')).toHaveAttribute('data-exercise-id', lesson.exercises[index].id);
  const input = page.locator('.exercise .answer-input').last();
  await input.click();
  await input.fill(firstAnswer(lesson.exercises[index].text));
  // Pendant la saisie, la barre du bas laisse la place ; « Vérifier » reste visible.
  await expect(page.locator('.nav--bottom')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Vérifier', exact: true })).toBeInViewport();
});

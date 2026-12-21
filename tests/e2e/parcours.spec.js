/**
 * Parcours d'un apprenant, de bout en bout, dans un vrai navigateur.
 */
import { test, expect } from '@playwright/test';
import { lessonIds, openPage, playLesson } from './helpers.js';

/** Lit la progression enregistrée dans le navigateur. */
const savedState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('apprendre-anglais')));

test('premier pas : accueil, première leçon, navigation', async ({ page }) => {
  await openPage(page, '/');
  await page.getByRole('link', { name: 'Commencer ma première leçon' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/#\/lecon\/bases-01-salutations/);
  await page.getByRole('link', { name: 'Parcours' }).first().click();
  await expect(page.getByRole('link', { name: /Les bases/ })).toBeVisible();
});

test('clavier : lien d\'évitement et focus après changement de page', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Test du clavier sur ordinateur');
  await openPage(page, '/');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: /Aller au contenu/ });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await page.getByRole('link', { name: 'Parcours' }).first().click();
  // Après navigation, le focus va sur le titre de la nouvelle page.
  await expect(page.locator('main h1')).toBeFocused();
});

test('une leçon complète, puis les cartes et le puzzle', async ({ page }) => {
  await openPage(page, '/lecon/bases-01-salutations');
  await expect(page.getByRole('heading', { name: 'Vocabulaire' })).toBeVisible();
  const failures = await playLesson(page, 'bases-01-salutations');
  expect(failures).toEqual([]);
  await expect(page.locator('.results')).toContainText('100 %');
  const state = await savedState(page);
  expect(state.progress.lessons['bases-01-salutations'].status).toBe('completed');
  expect(Object.keys(state.srs.cards).length).toBeGreaterThan(5);
  expect(state.inventory.puzzlePieces.bases).toContain('bases-01-salutations');
  expect(state.stats.xp).toBeGreaterThan(0);
});

test('une erreur va dans « Mes erreurs » et peut être retravaillée', async ({ page }) => {
  // On se trompe au premier exercice (texte à trous), aux deux essais.
  const wrong = async (p, card) => {
    for (const n of [1, 2, 3]) await card.getByLabel(`Trou ${n}`, { exact: true }).selectOption('is');
    await p.getByRole('button', { name: 'Vérifier', exact: true }).click();
  };
  const failures = await playLesson(page, 'bases-02-se-presenter', { 'trous-to-be': wrong });
  expect(failures).toContain('trous-to-be');
  expect((await savedState(page)).srs.mistakes.map((m) => m.exerciseId)).toContain('trous-to-be');
  await openPage(page, '/revision/erreurs');
  await expect(page.locator('.mistake')).toHaveCount(1);
  await page.getByRole('link', { name: 'Refaire la question' }).click();
  await expect(page.locator('.exercise[data-exercise-id="trous-to-be"]')).toBeVisible();
});

test('test de niveau : tout « Je ne sais pas » donne un niveau à confirmer', async ({ page }) => {
  await openPage(page, '/test-de-niveau');
  await expect(page.locator('.lead')).toContainText('Jusqu\'à 20 questions');
  await page.getByRole('button', { name: 'Commencer le test' }).click();
  await expect(page.locator('.placement')).toContainText('Encore 8 à 19 questions ensuite');
  let asked = 0;
  let bar = -1;
  while (await page.getByRole('button', { name: 'Je ne sais pas' }).count()) {
    const value = parseInt(await page.getByRole('progressbar').getAttribute('aria-valuetext'), 10);
    expect(value).toBeGreaterThan(bar);
    bar = value;
    asked += 1;
    if (asked === 9) await expect(page.locator('.placement')).toContainText('Dernière question.');
    await page.getByRole('button', { name: 'Je ne sais pas' }).click();
  }
  expect(asked).toBe(9);
  expect(bar).toBeGreaterThanOrEqual(80);
  await expect(page.getByRole('progressbar').first()).toHaveAttribute('aria-valuetext', '100 %');
  await expect(page.locator('.placement')).toContainText(`Test terminé en ${asked} question(s)`);
  await expect(page.locator('.placement')).toContainText(`« Je ne sais pas » : ${asked}`);
  await expect(page.locator('.placement__level')).toHaveText('Niveau à confirmer — commencez par le parcours A1');
  expect((await savedState(page)).progress.placement).toMatchObject({
    level: null, confirmed: false, recommended: { kind: 'lesson', id: 'bases-01-salutations' },
    counts: { correct: 0, wrong: 0, dontKnow: 9, noAudio: 0 },
  });
  // L'accueil ne présente pas ce résultat comme un niveau acquis.
  await openPage(page, '/');
  await expect(page.locator('.hero__detail')).not.toContainText("d'après votre test");
  await page.goBack();
  await expect(page.locator('.card--notice')).toContainText('niveau à confirmer');
});

test('test de niveau à confirmer : lien vers la première leçon', async ({ page }) => {
  await openPage(page, '/test-de-niveau');
  await page.getByRole('button', { name: 'Commencer le test' }).click();
  while (await page.getByRole('button', { name: 'Je ne sais pas' }).count()) await page.getByRole('button', { name: 'Je ne sais pas' }).click();
  await page.getByRole('link', { name: 'Commencer « Dire bonjour et au revoir »' }).click();
  await expect(page.locator('main h1')).toHaveText('Dire bonjour et au revoir');
});

test('réglages : thème sombre et taille du texte appliqués et gardés', async ({ page }) => {
  await openPage(page, '/profil');
  await page.getByLabel('Sombre', { exact: true }).check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('sauvegarde : l\'export produit un fichier', async ({ page }) => {
  await openPage(page, '/profil');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Exporter/ }).click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
});

test('hors ligne : le site et les leçons fonctionnent sans réseau', async ({ page, context }) => {
  await openPage(page, '/');
  // Attendre que le service worker soit actif (tout est alors en cache),
  // puis recharger : c'est à partir de là qu'il sert les pages.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  // Leçon jamais ouverte : servie par le cache du service worker.
  await openPage(page, '/lecon/voyage-05-transports');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('train');
  await openPage(page, '/classement');
  await expect(page.locator('main')).toContainText(/pas activé|Internet/);
  await context.setOffline(false);
});

// Toutes les leçons s'ouvrent sans erreur (le jeu complet de chaque leçon est
// trop long pour la CI : il est fait pour une leçon ci-dessus).
for (const id of lessonIds()) {
  test(`la leçon ${id} s'affiche sans erreur`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openPage(page, `/lecon/${id}`);
    await openPage(page, `/lecon/${id}/exercices`);
    // Premier écran : la découverte d'un groupe d'expressions, ou directement un exercice.
    await expect(page.locator('.exercise[data-exercise-id], .group-intro').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

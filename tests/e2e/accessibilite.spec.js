/**
 * Audit automatique d'accessibilité (WCAG 2.1 niveaux A et AA) avec axe-core,
 * sur toutes les pages, en thème clair et en thème sombre.
 * Un audit automatique trouve environ un tiers des problèmes : il complète,
 * sans les remplacer, les vérifications au clavier et au lecteur d'écran
 * décrites dans docs/ACCESSIBILITE.md.
 */
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openPage } from './helpers.js';

const PAGES = [
  '/', '/tableau-de-bord', '/test-de-niveau', '/parcours', '/parcours/bases', '/parcours/voyage',
  '/parcours/informatique', '/parcours/vie-quotidienne',
  '/lecon/bases-01-salutations', '/lecon/voyage-03-hotel', '/lecon/bases-07-famille/exercices',
  // Découverte d'un groupe d'expressions (premier écran de la leçon 1), nouvelles leçons.
  '/lecon/bases-01-salutations/exercices', '/lecon/informatique-01-wifi-en-panne', '/lecon/vie-quotidienne-01-rendez-vous',
  '/revision', '/revision/cartes', '/revision/erreurs', '/coffre', '/plus', '/activite/activite-b1-reunion', '/lecon/informatique-04-support-wifi', '/boutique', '/classement', '/compte',
  '/profil', '/a-propos', '/confidentialite', '/page-qui-n-existe-pas',
];

async function audit(page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  // Message lisible : règle, gravité et les premiers éléments en cause.
  const report = results.violations.map((v) => `${v.id} (${v.impact}) : ${v.help}\n    ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join('\n    ')}`);
  expect(report, report.join('\n')).toEqual([]);
}

for (const scheme of ['light', 'dark']) {
  test.describe(`thème ${scheme === 'light' ? 'clair' : 'sombre'}`, () => {
    test.use({ colorScheme: scheme });
    for (const path of PAGES) {
      test(`page ${path}`, async ({ page }) => {
        await openPage(page, path);
        await audit(page);
      });
    }
  });
}

test('exercices : chaque type, une fois corrigé, reste accessible', async ({ page }) => {
  // La leçon exemple contient un exercice de chaque type : on audite les
  // premiers états (avant et après correction).
  await openPage(page, '/lecon/voyage-03-hotel/exercices');
  await audit(page);
  await page.getByRole('button', { name: 'Vérifier', exact: true }).click();
  await audit(page);
});

test('exercices : écran de reprise après actualisation', async ({ page }) => {
  await openPage(page, '/lecon/bases-01-salutations/exercices');
  await page.locator('.interlude .btn--primary').click();
  await page.getByLabel("L'après-midi", { exact: true }).check();
  await page.getByRole('button', { name: 'Vérifier', exact: true }).click();
  await page.reload();
  await expect(page.locator('.interlude')).toContainText('On reprend');
  await audit(page);
});

test('test de niveau : écran de question', async ({ page }) => {
  await openPage(page, '/test-de-niveau');
  await page.getByRole('button', { name: 'Commencer le test' }).click();
  await expect(page.getByRole('heading', { name: /Question 1/ })).toBeFocused();
  await audit(page);
});

test.describe('écran étroit (320 px, équivalent d\'un zoom à 400 %)', () => {
  test.use({ viewport: { width: 320, height: 640 } });
  for (const path of PAGES) {
    test(`pas de défilement horizontal : ${path}`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'Vérifié une seule fois');
      await openPage(page, path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, 'la page déborde horizontalement').toBeLessThanOrEqual(0);
    });
  }
});

test('textes agrandis (taille maximale) : pas de défilement horizontal', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Vérifié une seule fois');
  await page.setViewportSize({ width: 360, height: 740 });
  await openPage(page, '/profil');
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('apprendre-anglais'));
    state.settings.textScale = 1.3;
    state.settings.dyslexiaFont = true;
    localStorage.setItem('apprendre-anglais', JSON.stringify(state));
  });
  for (const path of ['/lecon/voyage-03-hotel', '/lecon/voyage-03-hotel/exercices', '/tableau-de-bord', '/boutique']) {
    await page.goto(`#${path}`);
    await page.reload();
    await expect(page.locator('main h1').first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} déborde`).toBeLessThanOrEqual(0);
  }
});

// Lecture à voix haute : comportements propres à l'iPhone (Safari), simulés.
//
// Sur iOS, la synthèse vocale :
//   - n'accepte la première lecture que si elle démarre tout de suite après
//     l'appui (sinon elle l'ignore sans rien dire) ;
//   - peut renvoyer une liste de voix vide au début, sans jamais prévenir ;
//   - peut lister une voix (« Enhanced ») qui ne répond pas.
// On remplace speechSynthesis par une imitation qui se comporte ainsi.
import { test, expect } from '@playwright/test';
import { openPage } from './helpers.js';

/** Installe la fausse synthèse « façon iPhone » avant le chargement de la page. */
async function fakeIphoneSpeech(page, { voices = [] } = {}) {
  await page.addInitScript((voiceList) => {
    window.spoken = [];
    window.ignored = 0;
    // « Juste après l'appui » : pendant le traitement du clic, avant toute attente.
    let inGesture = false;
    let unlocked = false;
    document.addEventListener('click', () => {
      inGesture = true;
      setTimeout(() => { inGesture = false; }, 0);
    }, true);
    let list = [];
    setTimeout(() => { list = voiceList; }, 50); // voix connues un peu après le chargement
    const fake = {
      speaking: false, pending: false, paused: false,
      getVoices: () => list,
      addEventListener() {}, // iOS : « voiceschanged » ne vient jamais
      cancel() {}, resume() {},
      speak(u) {
        if (!unlocked && !inGesture) { window.ignored += 1; return; } // ignoré sans erreur
        unlocked = true;
        if (u.voice?.name?.includes('Enhanced')) return; // voix listée mais muette
        window.spoken.push(u.text);
        setTimeout(() => { u.onstart?.(); u.onend?.(); }, 0);
      },
    };
    Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
    // Phrase « maison » : la vraie refuserait une fausse voix.
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  }, voices);
}

test('@essentiel iPhone : la lecture démarre dès l\'appui, même sans liste de voix', async ({ page }) => {
  await fakeIphoneSpeech(page);
  await openPage(page, '/');
  await page.locator('.mini').getByRole('button', { name: 'Écouter la phrase' }).click();
  await expect.poll(() => page.evaluate(() => window.spoken)).toEqual(['See you tomorrow!']);
  expect(await page.evaluate(() => window.ignored)).toBe(0);
  await expect(page.getByText("La lecture n'a pas marché")).toBeHidden();
});

test('iPhone : une voix listée mais muette est remplacée par la voix du système', async ({ page }) => {
  test.slow(); // attend le délai de 5 s avant le second essai
  await fakeIphoneSpeech(page, {
    voices: [{ name: 'Karen (Enhanced)', lang: 'en-AU', localService: true, default: false }],
  });
  await openPage(page, '/');
  await page.waitForFunction(() => window.speechSynthesis.getVoices().length > 0);
  await page.locator('.mini').getByRole('button', { name: 'Écouter la phrase' }).click();
  await expect.poll(() => page.evaluate(() => window.spoken), { timeout: 10000 }).toEqual(['See you tomorrow!']);
});

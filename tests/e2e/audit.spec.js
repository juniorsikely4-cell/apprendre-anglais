/**
 * Points vérifiés à la suite d'un audit : test de niveau sans son, micro et
 * enregistrement, progression (onglet fermé, autre leçon, export et import),
 * récompenses, et serveur coupé après la première visite.
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { lessonIds, openPage, playLesson, readLesson, skipInterludes, solveExercise } from './helpers.js';

const savedState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('apprendre-anglais')));
const bank = JSON.parse(readFileSync(new URL('../../content/placement/questions.json', import.meta.url), 'utf8')).questions;
const next = (page) => page.getByRole('button', { name: 'Continuer', exact: true });

/** Remplace la synthèse vocale : 'erreur', 'francais' (aucune voix anglaise), 'muet' (aucun signe) ou 'ok'. */
const fakeVoice = (mode) => {
  window.spoken = [];
  const voice = { name: 'Thomas', lang: 'fr-FR', localService: true, default: true };
  const fake = {
    getVoices: () => (mode === 'francais' ? [voice] : []),
    addEventListener() {},
    cancel() {},
    speak(u) {
      window.spoken.push([u.text, u.rate]);
      if (mode === 'erreur') setTimeout(() => u.onerror?.({ error: 'synthesis-failed' }), 10);
      if (mode === 'ok') setTimeout(() => { u.onstart?.(); u.onend?.(); }, 10);
    },
  };
  Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
};
const noVoice = () => {
  delete window.speechSynthesis;
  delete Window.prototype.speechSynthesis;
  delete window.SpeechSynthesisUtterance;
};

/** Question affichée du test de niveau, retrouvée dans la banque. */
async function currentQuestion(page) {
  const prompt = await page.locator('.placement legend').textContent();
  const options = await page.locator('.placement .choice label').allTextContents();
  return bank.find((q) => q.prompt === prompt && q.choices.every((c) => options.includes(c.text)));
}
/** Répond juste jusqu'à une question à écouter. Le hasard peut l'éviter : on recommence alors. */
async function reachListening(page) {
  for (let attempt = 0; attempt < 12; attempt++) {
    await openPage(page, '/test-de-niveau');
    await page.reload();
    await page.getByRole('button', { name: /Commencer le test|Refaire le test/ }).click();
    while (!await page.locator('.placement__level').count()) {
      if (await page.locator('.placement__listen').count()) return;
      const q = await currentQuestion(page);
      await page.getByLabel(q.choices.find((c) => c.correct).text, { exact: true }).check();
      await page.getByRole('button', { name: 'Valider' }).click();
    }
  }
  throw new Error('Aucune question à écouter');
}

test('@essentiel test de niveau sans synthèse vocale : questions d\'écoute remplacées', async ({ page }) => {
  await page.addInitScript(noVoice);
  await openPage(page, '/test-de-niveau');
  test.skip(await page.evaluate(() => 'speechSynthesis' in window), 'Synthèse vocale impossible à retirer dans ce navigateur');
  await expect(page.locator('main')).toContainText('les questions à écouter sont remplacées');
  await page.getByRole('button', { name: 'Commencer le test' }).click();
  while (!await page.locator('.placement__level').count()) {
    const q = await currentQuestion(page);
    expect(q.listen).toBeUndefined();
    await page.getByLabel(q.choices.find((c) => c.correct).text, { exact: true }).check();
    await page.getByRole('button', { name: 'Valider' }).click();
  }
  await expect(page.locator('.placement__level')).toContainText('C1');
  await expect(page.locator('.placement__result')).not.toContainText('vous avez compris');
  await expect(page.locator('.placement__result')).toContainText("L'écoute n'a pas été évaluée");
});

for (const [mode, label] of [['erreur', 'lecture en erreur'], ['francais', 'aucune voix anglaise'], ['muet', 'voix sans réponse']]) {
  test(`test de niveau, ${label} : question remplacée sans pénalité`, async ({ page }) => {
    await page.addInitScript(fakeVoice, mode);
    await reachListening(page);
    const number = await page.locator('.placement h2').textContent();
    const before = await currentQuestion(page);
    await page.getByRole('button', { name: 'Écouter la phrase' }).click();
    await expect(page.locator('.placement__audio-help')).toContainText('ne compte pas comme une erreur', { timeout: 9000 });
    const replace = page.getByRole('button', { name: 'Remplacer la question' });
    if (await replace.count()) {
      await replace.click();
      // Même numéro, même niveau, plus aucune écoute ensuite.
      await expect(page.locator('.placement h2')).toHaveText(number);
      expect((await currentQuestion(page)).level).toBe(before.level);
    } else {
      // Dernière question de son niveau : le bouton annonce la fin du test.
      await page.getByRole('button', { name: 'Passer et voir mon résultat' }).click();
      await expect(page.locator('.placement__level')).toBeVisible();
    }
    while (!await page.locator('.placement__level').count()) {
      await expect(page.locator('.placement__listen')).toHaveCount(0);
      await page.getByRole('button', { name: 'Je ne sais pas' }).click();
    }
    await expect(page.locator('.placement')).toContainText('Audio indisponible (question retirée, sans pénalité) : 1');
    expect((await savedState(page)).progress.placement.counts.noAudio).toBe(1);
  });
}

test('test de niveau : lire la phrase évalue la compréhension écrite', async ({ page }) => {
  await page.addInitScript(fakeVoice, 'ok');
  await reachListening(page);
  const q = await currentQuestion(page);
  await page.getByRole('button', { name: 'Écouter lentement' }).click();
  await expect.poll(async () => (await page.evaluate(() => window.spoken)).at(-1)?.[1]).toBeCloseTo(0.7);
  await expect(page.getByText(q.listen)).toBeHidden();
  await page.getByRole('button', { name: 'Je ne peux pas écouter' }).click();
  await page.getByRole('button', { name: 'Lire la phrase' }).click();
  await expect(page.getByText(q.listen)).toBeVisible();
  await expect(page.locator('.placement__audio-help')).toContainText('compréhension écrite');
  await page.getByLabel(q.choices.find((c) => c.correct).text, { exact: true }).check();
  await page.getByRole('button', { name: 'Valider' }).click();
  while (await page.getByRole('button', { name: 'Je ne sais pas' }).count()) await page.getByRole('button', { name: 'Je ne sais pas' }).click();
  expect((await savedState(page)).progress.placement.skills.reading).toEqual({ asked: 1, correct: 1 });
});

test('leçon et accueil : la voix échoue, la transcription s\'ouvre', async ({ page }) => {
  await page.addInitScript(fakeVoice, 'erreur');
  await openPage(page, '/');
  await page.getByRole('button', { name: 'Écouter la phrase' }).click();
  await expect(page.locator('.mini__text')).toBeVisible();
  await expect(page.locator('.mini')).toContainText("La lecture n'a pas marché");
  await openPage(page, '/lecon/bases-01-salutations/exercices');
  await page.getByRole('button', { name: 'Écouter : hello' }).click();
  await expect(page.locator('.toast--error')).toContainText("La lecture n'a pas marché");
  await page.locator('.interlude .btn--primary').click();
  await page.getByRole('button', { name: 'Écouter', exact: true }).click();
  await expect(page.getByText('Good afternoon, Mrs Lee. How are you?')).toBeVisible();
  // L'exercice reste faisable.
  await solveExercise(page, page.locator('.exercise'), readLesson('bases-01-salutations').exercises[0]);
  await expect(next(page)).toBeVisible();
});

/** Ouvre une leçon directement à un exercice, comme si les précédents étaient faits. */
async function openAt(page, lessonId, exerciseId) {
  const lesson = readLesson(lessonId);
  const index = lesson.exercises.findIndex((e) => e.id === exerciseId);
  await openPage(page, '/');
  await page.evaluate(({ l, i }) => {
    const state = JSON.parse(localStorage.getItem('apprendre-anglais'));
    state.progress.session = {
      lessonId: l.id, mode: 'full', signature: [...l.exercises, ...l.checkpoint.exercises].map((e) => e.id).join('|'), phase: 'lesson',
      results: { lesson: l.exercises.slice(0, i).map((e) => ({ id: e.id, success: true, score: 1, skipped: false })), retry: [], checkpoint: [] },
      retryIds: [], rewards: { xp: 0, tokens: 0, notes: [] }, summary: null, updatedAt: new Date().toISOString(),
    };
    localStorage.setItem('apprendre-anglais', JSON.stringify(state));
  }, { l: lesson, i: index });
  await page.reload();
  await openPage(page, `/lecon/${lessonId}/exercices`);
  await skipInterludes(page);
  await expect(page.locator('.exercise')).toHaveAttribute('data-exercise-id', exerciseId);
}

test('micro accepté : la reconnaissance vocale (simulée) valide la phrase', async ({ page }) => {
  await page.addInitScript(() => {
    class Heard {
      start() { setTimeout(() => { this.onresult?.({ results: [Object.assign([{ transcript: 'hello how are you', confidence: 0.9 }], { isFinal: true })] }); this.onend?.(); }, 20); }
      stop() {}
      abort() {}
    }
    window.SpeechRecognition = Heard;
    window.webkitSpeechRecognition = Heard;
  });
  await openAt(page, 'bases-01-salutations', 'prononcer-hello');
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  await page.getByRole('button', { name: 'Parler', exact: true }).click();
  await expect(page.locator('.speech-score')).toContainText('100 %');
  await expect(next(page)).toBeVisible();
});

test('enregistrement : réécoute, puis micro éteint en quittant', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Micro factice : Chromium seulement');
  await page.addInitScript(() => {
    window.tracks = [];
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (window.delay) await new Promise((r) => setTimeout(r, window.delay));
      const stream = await original(c);
      window.tracks.push(...stream.getTracks());
      return stream;
    };
  });
  await openAt(page, 'bases-01-salutations', 'repeter-salutations');
  const live = () => page.evaluate(() => window.tracks.map((x) => x.readyState));
  await page.getByRole('button', { name: "M'enregistrer" }).click();
  await expect.poll(live).toEqual(['live']);
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: "Arrêter l'enregistrement" }).click();
  await expect.poll(live).toEqual(['ended']);
  await page.getByRole('button', { name: 'Réécouter ma voix' }).click();
  await expect.poll(() => page.evaluate(() => document.querySelector('.recorder audio').currentTime)).toBeGreaterThan(0);
  // Nouvel enregistrement, puis on quitte la page sans l'arrêter.
  await page.getByRole('button', { name: 'Me réenregistrer' }).click();
  await expect.poll(live).toEqual(['ended', 'live']);
  await openPage(page, '/parcours');
  await expect.poll(live).toEqual(['ended', 'ended']);
  // Page quittée pendant la demande d'autorisation : le micro ne reste pas allumé.
  await openPage(page, '/lecon/bases-01-salutations/exercices');
  await skipInterludes(page);
  await page.evaluate(() => { window.delay = 800; });
  await page.getByRole('button', { name: "M'enregistrer" }).click();
  await openPage(page, '/parcours');
  await expect.poll(live).toEqual(['ended', 'ended', 'ended']);
});

test('enregistrement refusé : l\'exercice continue', async ({ page }) => {
  await page.addInitScript(() => {
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('non', 'NotAllowedError'));
  });
  await openAt(page, 'bases-01-salutations', 'repeter-salutations');
  const record = page.getByRole('button', { name: "M'enregistrer" });
  if (await record.count()) {
    await record.click();
    await expect(page.locator('.recorder')).toContainText('Vous pouvez continuer sans');
  }
  await solveExercise(page, page.locator('.exercise'), readLesson('bases-01-salutations').exercises.find((e) => e.id === 'repeter-salutations'));
  await expect(next(page)).toBeVisible();
});

test('@essentiel progression gardée : onglet fermé, puis une autre leçon commencée', async ({ page, context }) => {
  const [a, b] = ['bases-01-salutations', 'bases-02-se-presenter'];
  const answerFirst = async (p, id) => {
    await openPage(p, `/lecon/${id}/exercices`);
    await skipInterludes(p);
    const card = p.locator('.exercise[data-exercise-id]');
    const exercise = readLesson(id).exercises[0];
    await solveExercise(p, card, exercise);
    await expect(next(p)).toBeVisible();
  };
  await answerFirst(page, a);
  await page.close();
  const tab = await context.newPage();
  await openPage(tab, '/');
  await expect(tab.locator('.hero__detail')).toContainText('exercice 2 sur 11');
  // Une autre leçon commencée n'efface plus la première.
  await answerFirst(tab, b);
  await openPage(tab, `/lecon/${a}/exercices`);
  await expect(tab.locator('.interlude')).toContainText('exercice 2 sur 11');
  await openPage(tab, `/lecon/${b}/exercices`);
  await expect(tab.locator('.interlude')).toContainText('exercice 2 sur');
});

test('export puis import dans un profil vierge ; fichier invalide et annulation', async ({ page, browser }, info) => {
  await openPage(page, '/lecon/bases-01-salutations/exercices');
  await page.locator('.interlude .btn--primary').click();
  await page.getByRole('button', { name: 'Je ne sais pas' }).click();
  await openPage(page, '/profil');
  await page.getByLabel('Sombre', { exact: true }).check();
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: /Exporter/ }).click();
  const file = info.outputPath('progression.json');
  await (await waiting).saveAs(file);
  const original = await savedState(page);

  const fresh = await (await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport })).newPage();
  await openPage(fresh, '/profil');
  const input = fresh.locator('input[type="file"]');
  const untouched = await savedState(fresh);
  // Fichiers invalides : message clair, rien ne change.
  await input.setInputFiles({ name: 'photo.json', mimeType: 'application/json', buffer: Buffer.from('pas du json') });
  await expect(fresh.locator('.toast').last()).toContainText("n'a pas pu être importé");
  await input.setInputFiles({ name: 'autre.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"autre","data":{}}') });
  await expect(fresh.locator('.toast').last()).toContainText("ce n'est pas une sauvegarde de ce site");
  // Annulation.
  await input.setInputFiles(file);
  await fresh.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
  expect(await savedState(fresh)).toEqual(untouched);
  // Import.
  await input.setInputFiles(file);
  await fresh.getByRole('dialog').getByRole('button', { name: 'Confirmer' }).click();
  await expect(fresh.locator('html')).toHaveAttribute('data-theme', 'dark');
  const restored = await savedState(fresh);
  expect(restored.progress).toEqual(original.progress);
  expect(restored.srs).toEqual(original.srs);
  expect(restored.settings).toEqual(original.settings);
  await openPage(fresh, '/');
  await expect(fresh.locator('.hero__detail')).toContainText('exercice 2 sur 11');
  await openPage(fresh, '/revision/erreurs');
  await expect(fresh.locator('.mistake')).toHaveCount(1);
  await fresh.context().close();
});

test('récompenses : coffre du jour et flashcards ne paient qu\'une fois', async ({ page }) => {
  await openPage(page, '/');
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('apprendre-anglais'));
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    state.stats.dailyXp[today] = 50;
    state.srs.cards = { 'bases-01-salutations:hello': { box: 1, due: '2020-01-01' } };
    localStorage.setItem('apprendre-anglais', JSON.stringify(state));
  });
  await page.reload();
  await openPage(page, '/revision/cartes');
  await page.getByRole('button', { name: 'Retourner la carte' }).click();
  await page.getByRole('button', { name: 'Je savais' }).click();
  await expect(page.locator('.interlude')).toContainText('1 carte(s) sue(s) sur 1');
  const afterCard = await savedState(page);
  expect(afterCard.srs.cards['bases-01-salutations:hello'].box).toBe(2);
  await page.reload();
  await expect(page.locator('.interlude')).toContainText('Aucune carte à réviser');
  expect((await savedState(page)).stats).toEqual(afterCard.stats);

  await openPage(page, '/coffre');
  await page.getByRole('button', { name: /Ouvrir/ }).first().click();
  await expect.poll(async () => (await savedState(page)).stats.chestOpenedOn).not.toBeNull();
  const opened = (await savedState(page)).stats;
  expect(opened.tokens).toBeGreaterThan(afterCard.stats.tokens);
  await page.reload();
  await expect(page.locator('main h1')).toBeVisible();
  await expect(page.getByRole('button', { name: /Ouvrir le coffre/ })).toHaveCount(0);
  expect((await savedState(page)).stats).toEqual(opened);
});

test('formulaire du compte absent ou valide : une adresse incorrecte est refusée', async ({ page }) => {
  await openPage(page, '/compte');
  const email = page.getByLabel('Votre adresse e-mail');
  test.skip(!await email.count(), 'Comptes non configurés dans cette construction');
  await email.fill('pas-une-adresse');
  await page.getByRole('button', { name: 'Recevoir le lien de connexion' }).click();
  await expect(email).toBeFocused();
});

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
/** Petit serveur du site construit, que le test peut couper. */
async function startSite() {
  const dist = fileURLToPath(new URL('../../dist', import.meta.url));
  const sockets = new Set();
  const server = createServer((request, response) => {
    let path = new URL(request.url, 'http://x').pathname.replace('/apprendre-anglais/', '/');
    if (path.endsWith('/')) path += 'index.html';
    const file = join(dist, path);
    if (!existsSync(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  server.on('connection', (socket) => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address();
  return {
    url: `http://localhost:${port}/apprendre-anglais/`,
    stop: () => new Promise((resolve) => { server.close(resolve); for (const socket of sockets) socket.destroy(); }),
  };
}

test('@essentiel serveur coupé après la première visite : le site entier marche', async ({ page }) => {
  const site = await startSite();
  await page.goto(site.url);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await site.stop();
  await page.reload();
  await expect(page.locator('.hero__primary')).toBeVisible();
  // Leçon jamais ouverte, une réponse, l'erreur, puis tout est encore là.
  await page.goto(`${site.url}#/lecon/voyage-05-transports/exercices`);
  await skipInterludes(page);
  await page.getByRole('button', { name: 'Je ne sais pas' }).click();
  await page.goto(`${site.url}#/revision/erreurs`);
  await expect(page.locator('.mistake')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.mistake')).toHaveCount(1);
});

test('@essentiel réseau coupé par le navigateur : résultat noté selon le moteur', async ({ page, context, browserName }) => {
  await openPage(page, '/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  const outcome = await page.reload({ timeout: 15_000 }).then(() => 'rechargement réussi', (error) => `rechargement impossible : ${error.message.split('\n')[0]}`);
  await context.setOffline(false);
  // eslint-disable-next-line no-console
  console.log(`[hors ligne simulé] ${browserName} : ${outcome}`);
  // WebKit : la coupure simulée par Playwright bloque aussi les réponses du
  // service worker. Le test précédent (serveur vraiment coupé) fait foi.
  if (browserName === 'chromium') expect(outcome).toBe('rechargement réussi');
  await page.reload();
  await expect(page.locator('.hero__primary')).toBeVisible();
});

// Chaque leçon jouée en entier, mini-bilan compris (une seule taille d'écran : c'est long).
for (const id of lessonIds()) {
  test(`leçon jouée jusqu'au mini-bilan : ${id}`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'Joué une seule fois');
    test.setTimeout(120_000);
    expect(await playLesson(page, id)).toEqual([]);
    const state = await savedState(page);
    expect(state.progress.lessons[id].status).toBe('completed');
    expect(state.srs.mistakes).toEqual([]);
  });
}

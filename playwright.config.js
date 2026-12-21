/**
 * Tests de bout en bout : un vrai navigateur (Chromium) ouvre le site
 * construit, comme un visiteur. Lancement : npm run test:e2e
 * (la première fois sur votre ordinateur : npx playwright install chromium).
 */
import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

// Micro factice de Chromium : un vrai enregistrement (MediaRecorder) d'un son
// de synthèse. Ce n'est pas un essai avec un vrai micro.
const launchOptions = { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] };

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  // Sur GitHub, une seconde chance en cas de lenteur passagère de la machine.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/apprendre-anglais/`,
    locale: 'fr-FR',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'], launchOptions } },
    { name: 'ordinateur', use: { ...devices['Desktop Chrome'], launchOptions } },
    // WebKit (moteur de Safari) en émulation d'iPhone : les tests marqués
    // @essentiel. Ce n'est PAS un vrai iPhone (pas de vraie voix, pas de
    // vrai micro, pas de clavier virtuel) : voir docs/MAINTENANCE.md.
    // Lancé dans la CI ; en local : WEBKIT=1 npm run test:e2e
    // (après npx playwright install webkit).
    ...(process.env.CI || process.env.WEBKIT
      ? [{ name: 'iphone-webkit', use: { ...devices['iPhone 13'] }, grep: /@essentiel/ }]
      : []),
  ],
  // Construit le site puis le sert localement, comme sur GitHub Pages.
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/apprendre-anglais/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

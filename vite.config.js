/**
 * Configuration de Vite, l'outil qui sert le site en développement
 * (npm run dev) et le construit pour la mise en ligne (npm run build).
 */
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import contentPlugin from './scripts/vite-plugin-content.js';

// Adresse du site sur GitHub Pages : https://<compte>.github.io/apprendre-anglais/
// Tous les fichiers sont donc servis sous /apprendre-anglais/. Si le dépôt est
// renommé, il suffit de changer cette valeur (ou de définir BASE_PATH).
const base = process.env.BASE_PATH ?? '/apprendre-anglais/';

// Nom du site : modifiable ici et dans src/i18n/fr.json (clé app.name).
const APP_NAME = 'Anglais pas à pas';

export default defineConfig({
  base,
  plugins: [
    contentPlugin({ contentDir: 'content' }),

    // PWA : génère le manifeste (application installable) et le service worker
    // (fonctionnement hors ligne) grâce à Workbox.
    VitePWA({
      // « prompt » : quand une nouvelle version est publiée, on demande à
      // l'utilisateur de recharger au lieu de changer la page sous ses yeux
      // (il pourrait être au milieu d'un exercice).
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'logo.svg', 'logo-dark.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: APP_NAME,
        short_name: 'Anglais',
        description: "Apprendre l'anglais gratuitement, du niveau débutant au niveau avancé.",
        lang: 'fr',
        dir: 'ltr',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#ffffff',
        theme_color: '#2353a8',
        categories: ['education'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Tout ce qui est listé ici est téléchargé dès la première visite,
        // y compris chaque leçon : le site marche ensuite sans connexion.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json,webmanifest}'],
        // Le routeur utilise des adresses avec # : la page index.html suffit toujours.
        // Sauf la bibliothèque Supabase (comptes) : elle ne sert qu'en ligne,
        // inutile de la faire télécharger à tout le monde.
        // Idem pour la police OpenDyslexic (≈ 230 Ko, la moitié du
        // téléchargement hors ligne) : elle ne sert qu'aux personnes qui
        // activent ce réglage ; elle est mise en cache dès sa première utilisation
        // (voir runtimeCaching ci-dessous).
        globIgnores: ['**/supabase-*.js', '**/opendyslexic-*'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        // Les éventuels enregistrements audio sont mis en cache à la première écoute.
        runtimeCaching: [
          {
            // Police OpenDyslexic : gardée après le premier affichage, pour le hors-ligne.
            urlPattern: ({ url }) => url.pathname.includes('/assets/opendyslexic-'),
            handler: 'CacheFirst',
            options: { cacheName: 'polices-facultatives', expiration: { maxEntries: 8 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/audio/'),
            handler: 'CacheFirst',
            options: { cacheName: 'audio', expiration: { maxEntries: 500 } },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2020',
    // Un fichier par leçon : on ne télécharge que ce qu'on ouvre.
    chunkSizeWarningLimit: 300,
    rollupOptions: {
      output: {
        // Nom reconnaissable pour le fichier de la bibliothèque Supabase (voir globIgnores).
        chunkFileNames: (chunk) => (chunk.moduleIds.some((id) => id.includes('@supabase'))
          ? 'assets/supabase-[hash].js'
          : 'assets/[name]-[hash].js'),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.js'],
  },
});

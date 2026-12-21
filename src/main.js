/**
 * Point d'entrée : c'est le premier fichier JavaScript exécuté.
 * Il charge les styles et les polices, applique les réglages, construit la
 * structure de la page, démarre le routeur et le mode hors ligne.
 */

// Polices hébergées avec le site (pas d'appel à Google Fonts).
// Ces fichiers déclarent une « plage de caractères » (unicode-range) pour
// chaque sous-ensemble : le navigateur ne télécharge le sous-ensemble
// « latin étendu » que si la page contient de tels caractères (ex. alphabet
// phonétique). Mesure : 2 fichiers (≈ 18 Ko) de moins au premier affichage.
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import '@fontsource/atkinson-hyperlegible/400-italic.css';
// Police pour la dyslexie : téléchargée seulement si le réglage est activé
// (et alors mise en cache pour le hors-ligne, voir vite.config.js).
import '@fontsource/opendyslexic/latin-400.css';
import '@fontsource/opendyslexic/latin-700.css';

import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/components.css';
import './styles/pages.css';
import './styles/exercises.css';
import './styles/gamification.css';

import { h } from './core/dom.js';
import { setupPwa } from './core/pwa.js';
import { applySettings, watchSystemPreferences } from './core/settings.js';
import { createLayout } from './components/layout.js';
import { showToast } from './components/toast.js';
import { t } from './i18n/i18n.js';
import { startRouter } from './router.js';
import { store } from './storage/index.js';
import { stopSpeaking } from './voice/tts.js';
import { stopListening } from './voice/stt.js';
import { stopRecording } from './voice/recorder.js';
import { startGamification } from './gamification/rewards.js';
import { startRewardNotifications } from './gamification/notify.js';
import { applyShopTheme } from './gamification/theme.js';
import { getUser, isAccountConfigured, isReturningFromMagicLink } from './account/session.js';
import { startSync } from './account/sync.js';

/**
 * Liste des pages. Chaque page est chargée seulement quand on la visite
 * (import() dynamique) : le premier affichage du site est plus rapide.
 * Ordre important : la première route qui correspond est utilisée.
 */
const routes = [
  { path: '/', load: () => import('./pages/home.js') },
  { path: '/tableau-de-bord', load: () => import('./pages/dashboard.js') },
  { path: '/test-de-niveau', load: () => import('./pages/placement.js') },
  { path: '/parcours', load: () => import('./pages/map.js') },
  { path: '/parcours/:module', load: () => import('./pages/module.js') },
  { path: '/lecon/:id', load: () => import('./pages/lesson.js') },
  { path: '/lecon/:id/exercices', load: () => import('./pages/exercise.js') },
  { path: '/lecon/:id/bilan', load: () => import('./pages/exercise.js') },
  { path: '/revision', load: () => import('./pages/review.js') },
  { path: '/revision/cartes', load: () => import('./pages/review.js') },
  { path: '/revision/erreurs', load: () => import('./pages/review.js') },
  { path: '/revision/erreurs/seance', load: () => import('./pages/review.js') },
  { path: '/revision/erreurs/:lesson/:exercise', load: () => import('./pages/review.js') },
  { path: '/activite/:id', load: () => import('./pages/activity.js') },
  { path: '/plus', load: () => import('./pages/more.js') },
  { path: '/coffre', load: () => import('./pages/chest.js') },
  { path: '/boutique', load: () => import('./pages/shop.js') },
  { path: '/classement', load: () => import('./pages/leaderboard.js') },
  { path: '/compte', load: () => import('./pages/account.js') },
  { path: '/profil', load: () => import('./pages/profile.js') },
  { path: '/a-propos', load: () => import('./pages/about.js') },
  { path: '/confidentialite', load: () => import('./pages/privacy.js') },
];
const notFound = { path: '*', load: () => import('./pages/not-found.js') };

function renderError() {
  return h('section', { class: 'page' },
    h('h1', {}, t('app.errorTitle')),
    h('p', {}, t('app.errorText')),
  );
}

// 1. Réglages d'affichage, appliqués avant tout affichage pour éviter un
//    « flash » de mauvais thème.
applySettings(store.get().settings);
watchSystemPreferences(() => store.get().settings);
applyShopTheme(store.get().inventory.equipped.theme);
let previousSettings = store.get().settings;
let previousTheme = store.get().inventory.equipped.theme;
store.subscribe((state) => {
  if (state.settings !== previousSettings) {
    previousSettings = state.settings;
    applySettings(state.settings);
  }
  if (state.inventory.equipped.theme !== previousTheme) {
    previousTheme = state.inventory.equipped.theme;
    applyShopTheme(previousTheme);
  }
});

// Téléphone : pendant la saisie au clavier virtuel, la barre du bas est
// masquée (classe keyboard-open, voir layout.css) pour laisser la place à
// la question et au bouton « Vérifier ».
if (window.matchMedia('(pointer: coarse)').matches) {
  const isTextField = (el) => el?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea');
  document.addEventListener('focusin', (event) => {
    if (isTextField(event.target)) document.documentElement.classList.add('keyboard-open');
  });
  document.addEventListener('focusout', () => {
    // Petit délai : le focus peut passer directement à un autre champ.
    setTimeout(() => {
      if (!isTextField(document.activeElement)) document.documentElement.classList.remove('keyboard-open');
    }, 100);
  });
}

// 2. Structure de la page.
const layout = createLayout();
document.getElementById('app').replaceChildren(layout.root);

// 3. Avertissements sur le stockage.
if (store.loadError) {
  showToast(store.loadError.message, { kind: 'error', duration: 15000 });
} else if (!store.persistent) {
  showToast(t('app.storageUnavailable'), { kind: 'error', duration: 15000 });
}

// 4. Gamification : écoute des progrès (XP, jetons, série, badges) et annonces.
startGamification();
startRewardNotifications();

// 5. Compte facultatif : retour d'un lien magique et synchronisation.
//    Sans compte, rien n'est chargé ni envoyé.
if (isAccountConfigured()) {
  if (isReturningFromMagicLink()) {
    // On arrive depuis l'e-mail : on affiche la page Compte, qui termine la connexion.
    if (!window.location.hash || window.location.hash === '#/') window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/compte`);
    getUser().catch(() => null);
  }
  startSync();
}

// 6. Routeur.
startRouter({
  routes,
  notFound,
  outlet: layout.main,
  announcer: layout.announcer,
  appName: t('app.name'),
  // En changeant de page, on coupe toute voix, écoute ou enregistrement en
  // cours (et le voyant du micro s'éteint).
  onBeforeNavigate: () => {
    stopSpeaking();
    stopListening();
    stopRecording();
  },
  onNavigate: layout.setActive,
  renderError,
});

// 7. Mode hors ligne et mises à jour (seulement dans la version construite :
//    en développement, le service worker gênerait le rechargement automatique).
if (import.meta.env.PROD) {
  setupPwa({
    onNeedRefresh: (reload) => showToast(t('app.updateAvailable'), { action: { label: t('app.updateReload'), onClick: reload } }),
    onOfflineReady: () => showToast(t('app.offlineReady'), { kind: 'success' }),
  });
}

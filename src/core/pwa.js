/**
 * Fonctions propres à l'application installable (PWA).
 *
 * 1. Service worker : c'est un petit programme que le navigateur garde en
 *    mémoire. Il intercepte les demandes de fichiers et répond depuis son
 *    cache : le site fonctionne ainsi sans connexion. Il est généré
 *    automatiquement par vite-plugin-pwa.
 * 2. Mises à jour : quand une nouvelle version est publiée, on propose de
 *    recharger plutôt que de le faire de force.
 * 3. Installation : Chrome et Edge déclenchent l'événement
 *    « beforeinstallprompt ». On le garde de côté pour proposer un bouton
 *    « Installer » au bon moment. Safari (iPhone) n'a pas cet événement : on
 *    affiche alors la manipulation à faire.
 */
import { registerSW } from 'virtual:pwa-register';
import { emit } from './events.js';

let deferredInstallPrompt = null;

export function setupPwa({ onNeedRefresh, onOfflineReady }) {
  const updateServiceWorker = registerSW({
    onNeedRefresh() {
      onNeedRefresh(() => updateServiceWorker(true));
    },
    onOfflineReady,
  });

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // on affichera notre propre bouton
    deferredInstallPrompt = event;
    emit('pwa:installable', true);
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    emit('pwa:installable', false);
  });
}

/** true si le site tourne déjà comme application installée. */
export function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

/** true si le navigateur permet d'afficher la fenêtre d'installation. */
export function canPromptInstall() {
  return deferredInstallPrompt !== null;
}

/** true sur iPhone et iPad, où l'installation se fait à la main. */
export function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Affiche la fenêtre d'installation. Renvoie true si l'utilisateur accepte. */
export async function promptInstall() {
  if (!deferredInstallPrompt) return false;
  deferredInstallPrompt.prompt();
  const { outcome } = await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  emit('pwa:installable', false);
  return outcome === 'accepted';
}

/**
 * Protection contre l'effacement automatique des données.
 * Renvoie 'granted', 'denied' ou 'unsupported'.
 */
export async function getPersistStatus() {
  if (!navigator.storage?.persisted) return 'unsupported';
  return (await navigator.storage.persisted()) ? 'granted' : 'denied';
}

export async function requestPersist() {
  if (!navigator.storage?.persist) return 'unsupported';
  return (await navigator.storage.persist()) ? 'granted' : 'denied';
}

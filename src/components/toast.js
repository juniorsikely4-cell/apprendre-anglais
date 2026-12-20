/**
 * Notifications temporaires (« toasts ») en bas de l'écran.
 *
 * Accessibilité : la zone est une région « live » : les lecteurs d'écran
 * lisent le message sans que le focus ne bouge. Les messages avec un bouton
 * restent affichés jusqu'à ce qu'on les ferme : on laisse ainsi le temps
 * d'agir à tout le monde (critère WCAG 2.2.1).
 */
import { h } from '../core/dom.js';
import { t } from '../i18n/i18n.js';

let region = null;

/** Au-delà, les plus anciens messages sont retirés pour ne pas couvrir l'écran. */
const MAX_TOASTS = 2;

export function createToastRegion() {
  region = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
  return region;
}

/**
 * Affiche un message.
 * @param {string} message
 * @param {object} [options]
 * @param {{label: string, onClick: Function}} [options.action] bouton facultatif
 * @param {'info'|'success'|'error'} [options.kind]
 * @param {number} [options.duration] durée en ms (ignorée s'il y a un bouton)
 */
export function showToast(message, { action, kind = 'info', duration = 5000 } = {}) {
  if (!region) return;
  const toast = h('div', { class: ['toast', `toast--${kind}`] }, h('p', {}, message));
  const close = () => toast.remove();
  if (action) {
    toast.append(
      h('div', { class: 'toast__actions' },
        h('button', { class: 'btn btn--small btn--primary', type: 'button', onclick: () => { close(); action.onClick(); } }, action.label),
        h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: close }, t('app.close')),
      ),
    );
  } else {
    setTimeout(close, duration);
  }
  region.append(toast);
  while (region.children.length > MAX_TOASTS) region.firstElementChild.remove();
}

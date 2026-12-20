/**
 * Boîte de confirmation accessible, basée sur l'élément natif <dialog>.
 *
 * L'élément <dialog> ouvert avec showModal() gère seul ce qui est difficile
 * à faire correctement : le focus reste piégé dans la boîte, la touche
 * Échap ferme, et le reste de la page devient inaccessible au clavier.
 */
import { h, uid } from '../core/dom.js';
import { t } from '../i18n/i18n.js';

/**
 * Pose une question et attend la réponse.
 * @returns {Promise<boolean>} true si l'utilisateur confirme.
 */
export function confirmDialog(message, { confirmLabel = t('app.confirm'), danger = false } = {}) {
  return new Promise((resolve) => {
    const textId = uid('dialog-text');
    const dialog = h('dialog', { class: 'dialog', 'aria-describedby': textId },
      h('p', { id: textId }, message),
      h('form', { method: 'dialog', class: 'dialog__actions' },
        h('button', { class: 'btn btn--ghost', value: 'cancel', autofocus: true }, t('app.cancel')),
        h('button', { class: ['btn', danger ? 'btn--danger' : 'btn--primary'], value: 'confirm' }, confirmLabel),
      ),
    );
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'confirm');
      dialog.remove();
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

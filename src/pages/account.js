/**
 * Page « Compte » (facultatif) : connexion par lien magique, pseudo public,
 * synchronisation, déconnexion et suppression du compte.
 *
 * Sans compte, tout le site fonctionne : le compte sert seulement à
 * retrouver sa progression sur un autre appareil et à apparaître au classement.
 */
import { h, icon, uid } from '../core/dom.js';
import { on } from '../core/events.js';
import { confirmDialog } from '../components/dialog.js';
import { showToast } from '../components/toast.js';
import { avatarView } from '../components/rewards-ui.js';
import { formatDate, t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';
import {
  consumeLinkError, deleteAccount, getUser, isAccountConfigured, isPseudoAvailable,
  loadProfile, saveProfile, sendMagicLink, signOut,
} from '../account/session.js';
import { syncNow } from '../account/sync.js';

/** Forme acceptée pour un pseudo (la même règle est vérifiée par la base). */
export const PSEUDO_PATTERN = /^[A-Za-zÀ-ÖØ-öø-ÿ0-9_ .-]{3,20}$/;

/** Message d'information encadré. */
function notice(text, iconName = 'info') {
  return h('div', { class: 'card card--notice' },
    icon(`icons/ui/${iconName}.svg`, 'icon--large'),
    h('p', {}, text),
  );
}

/** Formulaire de connexion : l'adresse e-mail, puis « vérifiez vos e-mails ». */
function signInSection() {
  const inputId = uid('email');
  const helpId = uid('email-help');
  const status = h('p', { class: 'form-status', role: 'status' });
  const input = h('input', {
    id: inputId, type: 'email', required: true, autocomplete: 'email', inputmode: 'email',
    'aria-describedby': helpId,
  });
  const button = h('button', { class: 'btn btn--primary', type: 'submit' }, t('account.sendLink'));
  const form = h('form', {
    class: 'stack',
    onsubmit: async (event) => {
      event.preventDefault();
      const email = input.value.trim();
      if (!input.checkValidity()) {
        status.textContent = t('account.emailInvalid');
        input.focus();
        return;
      }
      if (!navigator.onLine) {
        status.textContent = t('account.offline');
        return;
      }
      button.disabled = true;
      status.textContent = t('account.sending');
      try {
        await sendMagicLink(email);
        form.replaceChildren(
          h('h3', { tabindex: '-1' }, t('account.linkSentTitle')),
          h('p', {}, t('account.linkSentText', { email })),
          h('p', { class: 'field__help' }, t('account.linkSentHelp')),
        );
        form.querySelector('h3').focus();
      } catch (error) {
        // 429 : trop de demandes (limite d'envoi d'e-mails de Supabase).
        status.textContent = error?.status === 429 ? t('account.tooManyRequests') : t('account.sendError');
        button.disabled = false;
      }
    },
  },
  h('div', { class: 'field' },
    h('label', { for: inputId }, t('account.emailLabel')),
    input,
    h('p', { id: helpId, class: 'field__help' }, t('account.emailHelp')),
  ),
  button,
  status,
  );

  return h('section', { class: 'card', 'aria-labelledby': 'signin-title' },
    h('h2', { id: 'signin-title' }, t('account.signInTitle')),
    h('p', {}, t('account.why')),
    h('ul', {}, t('account.benefits').map((item) => h('li', {}, item))),
    form,
    h('p', { class: 'field__help' }, t('account.privacyNote'), ' ', h('a', { href: href('/confidentialite') }, t('nav.privacy'))),
  );
}

/** Pseudo public et présence au classement. */
function profileSection(profile) {
  const state = store.get();
  const inputId = uid('pseudo');
  const helpId = uid('pseudo-help');
  const checkId = uid('show');
  const status = h('p', { class: 'form-status', role: 'status' });
  const input = h('input', {
    id: inputId, type: 'text', required: true, minlength: '3', maxlength: '20', autocomplete: 'nickname',
    value: profile?.pseudo ?? state.profile.pseudo ?? '', 'aria-describedby': helpId,
  });
  const checkbox = h('input', { id: checkId, type: 'checkbox', checked: profile?.show_in_leaderboard ?? true });

  const form = h('form', {
    class: 'stack',
    onsubmit: async (event) => {
      event.preventDefault();
      const pseudo = input.value.trim().replace(/\s+/g, ' ');
      if (!PSEUDO_PATTERN.test(pseudo)) {
        status.textContent = t('account.pseudoInvalid');
        input.focus();
        return;
      }
      status.textContent = t('account.saving');
      try {
        if (pseudo.toLowerCase() !== profile?.pseudo?.toLowerCase() && !(await isPseudoAvailable(pseudo))) {
          status.textContent = t('account.pseudoTaken');
          input.focus();
          return;
        }
        const avatar = store.get().profile.avatar;
        const result = await saveProfile({ pseudo, avatar, showInLeaderboard: checkbox.checked });
        if (result === 'ok') {
          profile = { pseudo, avatar, show_in_leaderboard: checkbox.checked };
          store.update((s) => {
            s.profile.pseudo = pseudo;
            s.account.lastAvatar = avatar;
          });
          status.textContent = t('account.profileSaved');
        } else {
          status.textContent = t(result === 'taken' ? 'account.pseudoTaken' : 'account.pseudoInvalid');
        }
      } catch {
        status.textContent = t('account.genericError');
      }
    },
  },
  h('div', { class: 'field' },
    h('label', { for: inputId }, t('account.pseudoLabel')),
    input,
    h('p', { id: helpId, class: 'field__help' }, t('account.pseudoHelp')),
  ),
  h('div', { class: 'checkbox' },
    checkbox,
    h('label', { for: checkId }, t('account.showInLeaderboard')),
  ),
  h('button', { class: 'btn btn--primary', type: 'submit' }, t('app.confirm')),
  status,
  );

  return h('section', { class: 'card', 'aria-labelledby': 'public-title' },
    h('h2', { id: 'public-title' }, t('account.publicTitle')),
    h('div', { class: 'greeting' },
      avatarView(state.profile.avatar, { size: 64, alt: t('profile.avatarAlt') }),
      h('a', { href: href('/boutique') }, t('profile.changeAvatar')),
    ),
    profile ? null : h('p', {}, t('account.choosePseudo')),
    form,
  );
}

/** Texte de l'état de la synchronisation. */
function syncText() {
  const { lastSyncAt, pendingActivities } = store.get().account;
  const parts = [lastSyncAt ? t('account.lastSync', { date: formatDate(lastSyncAt) }) : t('account.neverSynced')];
  if (pendingActivities.length) parts.push(t('account.pending', { count: pendingActivities.length }));
  return parts.join(' ');
}

/** Synchronisation, déconnexion. */
function syncSection(user, context) {
  const text = h('p', { role: 'status' }, syncText());
  const button = h('button', {
    class: 'btn btn--secondary', type: 'button',
    onclick: async () => {
      button.disabled = true;
      text.textContent = t('account.syncing');
      const result = await syncNow();
      button.disabled = false;
      text.textContent = result.ok ? syncText()
        : t(result.reason === 'offline' ? 'account.offline' : 'account.syncError');
    },
  }, t('account.syncNow'));
  context.onLeave(on('account:synced', () => { text.textContent = syncText(); }));

  return h('section', { class: 'card', 'aria-labelledby': 'sync-title' },
    h('h2', { id: 'sync-title' }, t('account.syncTitle')),
    h('p', {}, t('account.signedInAs', { email: user.email })),
    h('p', {}, t('account.syncExplain')),
    text,
    h('div', { class: 'button-row' },
      button,
      h('button', {
        class: 'btn btn--secondary', type: 'button',
        onclick: async () => {
          await syncNow(); // on envoie ce qui reste avant de partir
          await signOut();
          showToast(t('account.signedOut'), { kind: 'success' });
          context.refresh();
        },
      }, t('account.signOut')),
    ),
  );
}

/** Suppression définitive du compte et des données du serveur. */
function deleteSection(context) {
  return h('section', { class: 'card card--danger', 'aria-labelledby': 'delete-title' },
    h('h2', { id: 'delete-title' }, t('account.deleteTitle')),
    h('p', {}, t('account.deleteText')),
    h('button', {
      class: 'btn btn--danger', type: 'button',
      onclick: async () => {
        if (!(await confirmDialog(t('account.deleteConfirm'), { confirmLabel: t('account.deleteButton'), danger: true }))) return;
        try {
          await deleteAccount();
          store.update((s) => {
            s.account.pendingActivities = [];
            s.account.lastSyncAt = null;
            s.account.lastAvatar = null;
          });
          showToast(t('account.deleted'), { kind: 'success', duration: 10000 });
          context.refresh();
        } catch {
          showToast(t('account.genericError'), { kind: 'error' });
        }
      },
    }, t('account.deleteButton')),
  );
}

export default {
  title: () => t('account.title'),
  async render(context) {
    const page = h('section', { class: 'page' }, h('h1', {}, t('account.title')));
    if (!isAccountConfigured()) {
      page.append(notice(t('account.notConfigured')));
      return page;
    }
    let user = null;
    try {
      user = await getUser();
    } catch {
      user = null;
    }
    if (consumeLinkError()) page.append(notice(t('account.linkFailed'), 'x'));
    if (!user) {
      if (!navigator.onLine) page.append(notice(t('account.offline'), 'wifi-off'));
      page.append(signInSection());
      return page;
    }
    let profile = null;
    try {
      profile = await loadProfile();
    } catch {
      page.append(notice(t('account.genericError'), 'x'));
    }
    page.append(profileSection(profile), syncSection(user, context), deleteSection(context));
    return page;
  },
};

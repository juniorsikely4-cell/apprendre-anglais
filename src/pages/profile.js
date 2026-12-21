/**
 * Profil et réglages : pseudo, affichage, apprentissage, données personnelles.
 *
 * Chaque réglage est enregistré dès qu'il change (pas de bouton
 * « Enregistrer » à chercher) et appliqué immédiatement à la page.
 */
import { DAILY_GOALS, SPEECH_RATES, TEXT_SCALES } from '../config.js';
import { h, icon, uid } from '../core/dom.js';
import { canPromptInstall, getPersistStatus, isInstalled, isIos, promptInstall, requestPersist } from '../core/pwa.js';
import { emit, on } from '../core/events.js';
import { confirmDialog } from '../components/dialog.js';
import { reportAudioFailure } from '../components/audio-button.js';
import { showToast } from '../components/toast.js';
import { formatDate, t } from '../i18n/i18n.js';
import { downloadBackup, parseBackup } from '../storage/backup.js';
import { store } from '../storage/index.js';
import { href } from '../router.js';
import { getEnglishVoices, isTtsSupported, speak } from '../voice/tts.js';
import { isSttSupported } from '../voice/stt.js';
import { voiceLang } from '../voice/voices.js';
import { avatarView } from '../components/rewards-ui.js';

/** Enregistre un réglage. */
function setSetting(name, value) {
  store.update((s) => {
    s.settings[name] = value;
  });
}

/**
 * Groupe de boutons radio dans un <fieldset> : la <legend> sert de titre
 * au groupe pour les lecteurs d'écran, et les flèches du clavier permettent
 * de passer d'une option à l'autre.
 */
function radioGroup({ legend, name, options, value, onChange }) {
  return h('fieldset', { class: 'field radio-group' },
    h('legend', {}, legend),
    options.map((option) => {
      const id = uid(name);
      return h('div', { class: 'radio' },
        h('input', {
          type: 'radio', id, name, value: String(option.value), checked: option.value === value,
          onchange: () => onChange(option.value),
        }),
        h('label', { for: id }, option.label),
      );
    }),
  );
}

/** Liste déroulante avec son libellé. */
function selectField({ label, options, value, onChange }) {
  const id = uid('select');
  return h('div', { class: 'field' },
    h('label', { for: id }, label),
    h('select', { id, value: String(value), onchange: (e) => onChange(e.target.value) },
      options.map((o) => h('option', { value: String(o.value) }, o.label)),
    ),
  );
}

function pseudoSection(state) {
  const inputId = uid('pseudo');
  const helpId = uid('pseudo-help');
  const input = h('input', {
    id: inputId, type: 'text', value: state.profile.pseudo, maxlength: '20', autocomplete: 'nickname',
    'aria-describedby': helpId,
  });
  return h('section', { class: 'card', 'aria-labelledby': 'pseudo-title' },
    h('h2', { id: 'pseudo-title' }, t('profile.pseudoTitle')),
    h('div', { class: 'greeting' },
      avatarView(state.profile.avatar, { size: 64, alt: t('profile.avatarAlt') }),
      h('a', { href: href('/boutique') }, t('profile.changeAvatar')),
    ),
    h('form', {
      class: 'inline-form',
      onsubmit: (event) => {
        event.preventDefault();
        const pseudo = input.value.trim().slice(0, 20);
        store.update((s) => { s.profile.pseudo = pseudo; });
        showToast(t('profile.pseudoSaved'), { kind: 'success' });
      },
    },
    h('div', { class: 'field' },
      h('label', { for: inputId }, t('profile.pseudoLabel')),
      input,
      h('p', { id: helpId, class: 'field__help' }, t('profile.pseudoHelp')),
    ),
    h('button', { class: 'btn btn--primary', type: 'submit' }, t('app.confirm')),
    ),
  );
}

/** Lien vers le compte facultatif (synchronisation, classement). */
function accountSection() {
  return h('section', { class: 'card', 'aria-labelledby': 'account-title' },
    h('h2', { id: 'account-title' }, t('profile.accountTitle')),
    h('p', {}, t('profile.accountText')),
    h('a', { class: 'btn btn--secondary', href: href('/compte') }, icon('icons/ui/user.svg'), t('profile.accountLink')),
  );
}

function displaySection(settings) {
  return h('section', { class: 'card', 'aria-labelledby': 'display-title' },
    h('h2', { id: 'display-title' }, t('profile.displayTitle')),
    radioGroup({
      legend: t('profile.theme'), name: 'theme', value: settings.theme,
      options: [
        { value: 'auto', label: t('profile.themeAuto') },
        { value: 'light', label: t('profile.themeLight') },
        { value: 'dark', label: t('profile.themeDark') },
      ],
      onChange: (v) => setSetting('theme', v),
    }),
    selectField({
      label: t('profile.textSize'), value: settings.textScale,
      // Les clés « 0.9 », « 1.15 » contiennent un point : on lit l'objet entier.
      options: TEXT_SCALES.map((v) => ({ value: v, label: t('profile.textSizes')[String(v)] })),
      onChange: (v) => setSetting('textScale', Number(v)),
    }),
    (() => {
      const id = uid('dyslexia');
      return h('div', { class: 'field checkbox' },
        h('input', { type: 'checkbox', id, checked: settings.dyslexiaFont, onchange: (e) => setSetting('dyslexiaFont', e.target.checked) }),
        h('label', { for: id }, t('profile.dyslexiaFont')),
      );
    })(),
    radioGroup({
      legend: t('profile.motion'), name: 'motion', value: settings.reducedMotion,
      options: [
        { value: 'auto', label: t('profile.motionAuto') },
        { value: 'on', label: t('profile.motionOn') },
        { value: 'off', label: t('profile.motionOff') },
      ],
      onChange: (v) => setSetting('reducedMotion', v),
    }),
  );
}

function learningSection(settings) {
  return h('section', { class: 'card', 'aria-labelledby': 'learning-title' },
    h('h2', { id: 'learning-title' }, t('profile.learningTitle')),
    selectField({
      label: t('profile.dailyGoal'), value: settings.dailyGoal,
      options: DAILY_GOALS.map((xp) => ({ value: xp, label: t('profile.dailyGoalOption', { xp }) })),
      onChange: (v) => setSetting('dailyGoal', Number(v)),
    }),
  );
}

/**
 * Voix et micro : accent, vitesse, choix de la voix, reconnaissance vocale.
 * La liste des voix dépend de l'appareil : elle est remplie dès qu'elle est
 * connue (elle se charge un peu après la page dans Chrome).
 */
function voiceSection(settings) {
  const voiceId = uid('voice');
  const voiceSelect = h('select', {
    id: voiceId,
    onchange: (e) => setSetting('voiceName', e.target.value || null),
  }, h('option', { value: '' }, t('profile.voiceAuto')));
  const voiceHelp = h('p', { class: 'muted' });
  const testButton = h('button', {
    class: 'btn btn--secondary btn--small', type: 'button',
    onclick: async () => { if (!await speak(t('voice.testSentence'))) reportAudioFailure(); },
  }, icon('icons/ui/volume.svg'), t('voice.testVoice'));

  if (isTtsSupported()) {
    getEnglishVoices().then((voices) => {
      // Voix de l'accent choisi d'abord, puis les autres voix anglaises.
      const sorted = [...voices].sort((a, b) => Number(voiceLang(b) === settings.accent.toLowerCase()) - Number(voiceLang(a) === settings.accent.toLowerCase())
        || a.name.localeCompare(b.name));
      voiceSelect.append(...sorted.map((voice) => h('option', { value: voice.name, selected: voice.name === settings.voiceName },
        `${voice.name} (${voice.lang})`)));
      voiceHelp.textContent = voices.length ? t('profile.voiceHelp') : t('profile.voiceNone');
    });
  } else {
    voiceSelect.disabled = true;
    testButton.disabled = true;
    voiceHelp.textContent = t('voice.noTts');
  }

  const sttSupported = isSttSupported();
  return h('section', { class: 'card', 'aria-labelledby': 'voice-title' },
    h('h2', { id: 'voice-title' }, t('profile.voiceTitle')),
    radioGroup({
      legend: t('profile.accent'), name: 'accent', value: settings.accent,
      options: [
        { value: 'en-GB', label: t('profile.accentGB') },
        { value: 'en-US', label: t('profile.accentUS') },
      ],
      onChange: (v) => setSetting('accent', v),
    }),
    radioGroup({
      legend: t('profile.speechRate'), name: 'rate', value: settings.speechRate,
      options: SPEECH_RATES.map((v) => ({ value: v, label: v < 1 ? t('profile.speechRateSlow') : t('profile.speechRateNormal') })),
      onChange: (v) => setSetting('speechRate', v),
    }),
    h('div', { class: 'field' }, h('label', { for: voiceId }, t('profile.voiceName')), voiceSelect, voiceHelp),
    h('p', {}, testButton),
    sttSupported
      ? radioGroup({
        legend: t('profile.speechRecognition'), name: 'stt', value: settings.speechRecognition,
        options: [
          { value: 'ask', label: t('profile.sttAsk') },
          { value: 'on', label: t('profile.sttOn') },
          { value: 'off', label: t('profile.sttOff') },
        ],
        onChange: (v) => setSetting('speechRecognition', v),
      })
      : null,
    h('p', { class: 'muted' }, sttSupported ? t('profile.sttHelp') : t('profile.sttUnsupported'),
      ' ', h('a', { href: href('/confidentialite') }, t('voice.privacyLink'))),
  );
}

function dataSection(state) {
  const lastExport = h('p', { class: 'muted' },
    state.meta.lastExportAt ? t('profile.lastExport', { date: formatDate(state.meta.lastExportAt) }) : t('profile.neverExported'));

  const fileInput = h('input', {
    type: 'file', accept: 'application/json,.json', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true',
    onchange: async (event) => {
      const file = event.target.files[0];
      event.target.value = ''; // permet de réimporter le même fichier
      if (!file) return;
      try {
        const data = parseBackup(await file.text());
        if (!(await confirmDialog(t('profile.importConfirm'), { danger: true }))) return;
        store.replace(data);
        emit('progress:replaced');
        showToast(t('profile.importDone'), { kind: 'success' });
        window.dispatchEvent(new HashChangeEvent('hashchange')); // réaffiche la page
      } catch (error) {
        showToast(t('profile.importError', { reason: error.message }), { kind: 'error' });
      }
    },
  });

  return h('section', { class: 'card', 'aria-labelledby': 'data-title' },
    h('h2', { id: 'data-title' }, t('profile.dataTitle')),
    h('p', {}, t('profile.dataIntro')),
    lastExport,
    h('div', { class: 'button-row' },
      h('button', {
        class: 'btn btn--primary', type: 'button',
        onclick: () => {
          downloadBackup(store.get());
          store.update((s) => { s.meta.lastExportAt = new Date().toISOString(); });
          lastExport.textContent = t('profile.lastExport', { date: formatDate(new Date().toISOString()) });
          showToast(t('profile.exportDone'), { kind: 'success' });
        },
      }, icon('icons/ui/download.svg'), t('profile.export')),
      h('button', { class: 'btn btn--secondary', type: 'button', onclick: () => fileInput.click() },
        icon('icons/ui/upload.svg'), t('profile.import')),
      fileInput,
    ),
  );
}

function persistSection() {
  const status = h('p', {}, t('app.loading'));
  const button = h('button', {
    class: 'btn btn--secondary', type: 'button', hidden: true,
    onclick: async () => show(await requestPersist()),
  }, t('profile.persistAsk'));
  const show = (result) => {
    status.textContent = { granted: t('profile.persistGranted'), denied: t('profile.persistDenied'), unsupported: t('profile.persistUnknown') }[result];
    button.hidden = result !== 'denied';
  };
  getPersistStatus().then(show);
  return h('section', { class: 'card', 'aria-labelledby': 'persist-title' },
    h('h2', { id: 'persist-title' }, t('profile.persistTitle')), status, button);
}

function installSection(context) {
  const body = h('div');
  const refresh = () => {
    if (isInstalled()) {
      body.replaceChildren(h('p', {}, t('profile.installed')));
    } else if (canPromptInstall()) {
      body.replaceChildren(
        h('p', {}, t('profile.installText')),
        h('button', { class: 'btn btn--primary', type: 'button', onclick: () => promptInstall() }, t('profile.installButton')),
      );
    } else if (isIos()) {
      body.replaceChildren(h('p', {}, t('profile.installText')), h('p', {}, t('profile.installIos')));
    } else {
      body.replaceChildren(h('p', {}, t('profile.installText')));
    }
  };
  refresh();
  context.onLeave(on('pwa:installable', refresh));
  return h('section', { class: 'card', 'aria-labelledby': 'install-title' },
    h('h2', { id: 'install-title' }, t('profile.installTitle')), body);
}

function resetSection() {
  return h('section', { class: 'card card--danger', 'aria-labelledby': 'reset-title' },
    h('h2', { id: 'reset-title' }, t('profile.resetTitle')),
    h('p', {}, t('profile.resetText')),
    h('button', {
      class: 'btn btn--danger', type: 'button',
      onclick: async () => {
        if (!(await confirmDialog(t('profile.resetConfirm'), { danger: true, confirmLabel: t('profile.resetButton') }))) return;
        store.reset();
        emit('progress:replaced');
        showToast(t('profile.resetDone'));
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      },
    }, t('profile.resetButton')),
  );
}

export default {
  title: () => t('profile.title'),
  render(context) {
    const state = store.get();
    return h('section', { class: 'page' },
      h('h1', {}, t('profile.title')),
      pseudoSection(state),
      accountSection(),
      displaySection(state.settings),
      learningSection(state.settings),
      voiceSection(state.settings),
      dataSection(state),
      persistSection(),
      installSection(context),
      resetSection(),
    );
  },
};

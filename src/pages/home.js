/**
 * Page d'accueil : présentation du site et premiers pas.
 */
import { h, icon } from '../core/dom.js';
import { t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';

const FEATURE_ICONS = ['map', 'star', 'trophy', 'download'];

export default {
  title: () => '',
  render() {
    const state = store.get();
    const returning = state.meta.onboardingDone;

    const start = () => {
      store.update((s) => {
        s.meta.onboardingDone = true;
      });
      // Bon moment pour demander au navigateur de ne pas effacer les données :
      // l'utilisateur vient de cliquer (certains navigateurs l'exigent).
      navigator.storage?.persist?.().catch(() => {});
    };

    return h('section', { class: 'page page--home' },
      h('div', { class: 'hero' },
        h('h1', {}, t('home.title')),
        h('p', { class: 'hero__intro' }, t('home.intro')),
        h('div', { class: 'button-row' },
          h('a', { class: 'btn btn--primary btn--large', href: href('/tableau-de-bord'), onclick: start },
            returning ? t('home.continue') : t('home.start')),
          h('a', { class: 'btn btn--secondary btn--large', href: href('/test-de-niveau'), onclick: start }, t('home.placement')),
        ),
        h('p', { class: 'hero__note' }, t('home.privacyNote')),
      ),
      h('h2', {}, t('home.featuresTitle')),
      h('ul', { class: 'feature-grid' },
        t('home.features').map((feature, i) => h('li', { class: 'card feature' },
          icon(`icons/ui/${FEATURE_ICONS[i]}.svg`, 'icon--large icon--accent'),
          h('h3', {}, feature.title),
          h('p', {}, feature.text),
        )),
      ),
    );
  },
};

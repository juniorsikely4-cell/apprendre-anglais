/**
 * Page d'accueil : présentation du site et premier pas.
 *
 * - Nouvel utilisateur : UN clic ouvre la première leçon ; le test de
 *   niveau reste proposé en second.
 * - Au retour : « Reprendre » avec le titre de la leçon (et l'exercice où
 *   l'on s'était arrêté), ou la leçon suivante si la dernière est terminée.
 * Les chiffres affichés (leçons, niveaux) viennent de l'index du contenu.
 */
import { h, icon } from '../core/dom.js';
import { catalogStats, contentForNextAction, loadLesson } from '../core/content.js';
import { nextAction } from '../core/next-action.js';
import { t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';

const FEATURE_ICONS = ['map', 'star', 'trophy', 'download'];

/** Texte du bouton principal selon la prochaine action. */
function primaryLabel(action) {
  if (action.kind === 'start') return t('home.startLesson', { title: action.lesson.title });
  if (action.kind === 'resume') return t('home.resume', { title: action.lesson.title });
  if (action.kind === 'next') return t('home.nextLesson', { title: action.lesson.title });
  return t('home.allDone');
}

/** Précision sous le bouton : où l'on en est dans la séance interrompue. */
function resumeDetail(action) {
  const session = action.session;
  if (!session) return action.kind === 'next' ? t('home.nextDetail') : null;
  if (session.phase === 'checkpoint') return t('lesson.resumeCheckpoint', { current: session.results.checkpoint.length + 1, total: action.lesson.checkpointCount });
  if (session.phase === 'retry') return t('exercise.resumeRetry');
  return t('lesson.resumeMain', { current: Math.min(session.results.lesson.length + 1, action.lesson.mainCount), total: action.lesson.mainCount });
}

/**
 * Prépare en arrière-plan ce dont le premier clic aura besoin (page Leçon et
 * contenu de la leçon) : l'ouverture paraît alors immédiate.
 */
function prefetch(action) {
  if (!action.lesson) return;
  const run = () => {
    import('./lesson.js').catch(() => {});
    loadLesson(action.lesson.id).catch(() => {});
    if (action.session) import('./exercise.js').catch(() => {});
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2000 });
  else setTimeout(run, 500);
}

export default {
  title: () => '',
  render() {
    const state = store.get();
    const action = nextAction(state, contentForNextAction());
    const stats = catalogStats();

    const start = () => {
      store.update((s) => {
        s.meta.onboardingDone = true;
      });
      // Bon moment pour demander au navigateur de ne pas effacer les données :
      // l'utilisateur vient de cliquer (certains navigateurs l'exigent).
      navigator.storage?.persist?.().catch(() => {});
    };
    prefetch(action);

    const detail = resumeDetail(action);
    const features = [...t('home.features')];
    // Première carte : ce qui est réellement disponible aujourd'hui.
    features[0] = {
      title: t('home.catalogTitle', { count: stats.lessonCount, levels: stats.levels.join(' · ') }),
      text: t('home.catalogText', {
        available: stats.available.map((m) => m.title).join(', '),
        planned: stats.planned.length,
      }),
    };

    return h('section', { class: 'page page--home' },
      h('div', { class: 'hero' },
        h('h1', {}, t('home.title')),
        h('p', { class: 'hero__intro' }, t('home.intro')),
        h('div', { class: 'hero__actions' },
          h('a', { class: 'btn btn--primary btn--large hero__primary', href: href(action.path), onclick: start },
            primaryLabel(action), icon('icons/ui/arrow-right.svg')),
          detail ? h('p', { class: 'hero__detail' }, detail) : null,
          h('div', { class: 'button-row' },
            h('a', { class: 'btn btn--secondary', href: href('/test-de-niveau'), onclick: start }, t('home.placement')),
            action.kind === 'start' ? null : h('a', { class: 'btn btn--ghost', href: href('/tableau-de-bord') }, t('home.dashboard')),
          ),
        ),
        h('p', { class: 'hero__note' }, t('home.privacyNote')),
      ),
      h('h2', {}, t('home.featuresTitle')),
      h('ul', { class: 'feature-grid' },
        features.map((feature, i) => h('li', { class: 'card feature' },
          icon(`icons/ui/${FEATURE_ICONS[i]}.svg`, 'icon--large icon--accent'),
          h('h3', {}, feature.title),
          h('p', {}, feature.text),
        )),
      ),
    );
  },
};

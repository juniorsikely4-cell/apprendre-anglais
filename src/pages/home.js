/**
 * Page d'accueil : présentation du site et premier pas.
 *
 * - Nouvel utilisateur : « Commencer ma première leçon » ; le test de
 *   niveau reste proposé en second.
 * - Leçon réellement en cours : « Reprendre ma leçon », avec l'exercice où
 *   l'élève s'est arrêté ; leçon terminée : la suite logique.
 * - Un mini-exercice permet d'essayer tout de suite, sans compte.
 * Les chiffres affichés (leçons, niveaux) viennent de l'index du contenu.
 */
import { h, icon } from '../core/dom.js';
import { catalogStats, contentForNextAction, loadLesson } from '../core/content.js';
import { nextAction } from '../core/next-action.js';
import { forgetFinishedSession, sessionPosition } from '../components/next-step.js';
import { t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';
import { stopSpeaking } from '../voice/tts.js';

const FEATURE_ICONS = ['map', 'star', 'trophy', 'download'];

/** Texte du bouton principal selon la prochaine action. */
function primaryLabel(action) {
  switch (action.kind) {
    case 'start': return t('home.startFirst');
    case 'resume': return t('home.resumeLesson');
    case 'retry': return t('home.retryLesson');
    case 'next': return t('home.nextLesson', { title: action.lesson.title });
    default: return t('home.allDone');
  }
}

/** Précision sous le bouton : quelle leçon, et où l'élève s'est arrêté. */
function primaryDetail(action) {
  const { lesson } = action;
  switch (action.kind) {
    case 'start': return action.level
      ? t('home.startDetailPlacement', { title: lesson.title, level: action.level })
      : t('home.startDetail', { title: lesson.title, level: lesson.level, count: lesson.duration });
    case 'resume': return t('home.resumeDetail', { title: lesson.title, where: sessionPosition(action) });
    case 'retry': return t('home.retryDetail', { title: lesson.title, score: action.score });
    case 'next': return t(action.justCompleted ? 'home.nextDetail' : 'home.nextOpen');
    default: return null;
  }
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

/**
 * Mini-exercice : la carte s'affiche tout de suite, son contenu arrive juste
 * après. Le bouton principal n'attend donc jamais après lui.
 */
function miniCard() {
  const body = h('div', { class: 'mini__body' });
  import('../components/mini-exercise.js').then((module) => module.fillMiniExercise(body)).catch(() => body.closest('.mini')?.remove());
  return h('section', { class: 'card mini', 'aria-labelledby': 'mini-title' },
    h('h2', { id: 'mini-title' }, t('mini.title')),
    h('p', {}, t('mini.intro')),
    body,
  );
}

export default {
  title: () => '',
  render(context) {
    context.onLeave(stopSpeaking);
    const state = store.get();
    const action = nextAction(state, contentForNextAction());
    const stats = catalogStats();

    const mistakes = state.srs.mistakes.length;

    const start = () => {
      store.update((s) => {
        s.meta.onboardingDone = true;
      });
      if (action.kind === 'retry') forgetFinishedSession(action.lesson.id);
      // Bon moment pour demander au navigateur de ne pas effacer les données :
      // l'utilisateur vient de cliquer (certains navigateurs l'exigent).
      navigator.storage?.persist?.().catch(() => {});
    };
    prefetch(action);

    const detail = primaryDetail(action);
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
            mistakes ? h('a', { class: 'btn btn--secondary', href: href('/revision/erreurs') }, t('home.mistakes', { count: mistakes })) : null,
            h('a', { class: 'btn btn--secondary', href: href('/test-de-niveau') }, t('home.placement')),
          ),
        ),
        h('p', { class: 'hero__note' }, t('home.privacyNote')),
      ),
      miniCard(),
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

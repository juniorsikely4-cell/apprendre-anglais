/**
 * Tableau de bord : objectif du jour, série, compteurs et reprise de la leçon en cours.
 */
import { EXPORT_REMINDER_DAYS } from '../config.js';
import { daysBetween, localDateKey } from '../core/dates.js';
import { h, icon } from '../core/dom.js';
import { contentForNextAction } from '../core/content.js';
import { nextAction } from '../core/next-action.js';
import { hasProgress, totalCompleted, xpToday } from '../core/progress.js';
import { progressBar } from '../components/progress-bar.js';
import { showToast } from '../components/toast.js';
import { formatNumber, t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { downloadBackup } from '../storage/backup.js';
import { store } from '../storage/index.js';
import { avatarView } from '../components/rewards-ui.js';
import { RULES } from '../gamification/rules.js';
import { levelInfo } from '../gamification/levels.js';
import { freeJokerAvailable, streakStatus } from '../gamification/streak.js';
import { dailyChestStatus } from '../gamification/rewards.js';

function statCard(iconName, label, value, modifier) {
  return h('li', { class: ['card', 'stat', `stat--${modifier}`] },
    icon(`icons/ui/${iconName}.svg`, 'icon--large'),
    h('span', { class: 'stat__value' }, value),
    h('span', { class: 'stat__label' }, label),
  );
}

/** Phrase qui décrit la série du jour. */
function streakMessage(streak, state) {
  if (streak.activeToday) return t('dashboard.streakActive', { count: streak.current });
  if (streak.protectedByJoker) return t('dashboard.streakProtected', { count: streak.current });
  if (streak.current > 0) return t('dashboard.streakToday', { count: streak.current });
  return state.streak.best > 0 ? t('dashboard.streakLost', { best: state.streak.best }) : t('dashboard.streakNone');
}

/** Faut-il rappeler d'exporter la progression ? */
function needsExportReminder(state) {
  if (!hasProgress(state)) return false;
  const reference = state.meta.lastExportAt ?? state.createdAt;
  return daysBetween(localDateKey(new Date(reference)), localDateKey()) >= EXPORT_REMINDER_DAYS;
}

export default {
  title: () => t('dashboard.title'),
  render() {
    const state = store.get();
    const goal = state.settings.dailyGoal;
    const done = xpToday(state);
    const pseudo = state.profile.pseudo.trim();
    const streak = streakStatus(state.streak, localDateKey());
    const level = levelInfo(state.stats.xp, RULES.levels);
    const chestStatus = dailyChestStatus(state);

    // Prochaine action d'apprentissage : affichée EN PREMIER, avant les compteurs.
    const action = nextAction(state, contentForNextAction());
    const session = action.session;
    let detail = null;
    if (session) {
      detail = session.phase === 'checkpoint'
        ? t('lesson.resumeCheckpoint', { current: session.results.checkpoint.length + 1, total: action.lesson.checkpointCount })
        : session.phase === 'retry'
          ? t('exercise.resumeRetry')
          : t('lesson.resumeMain', { current: Math.min(session.results.lesson.length + 1, action.lesson.mainCount), total: action.lesson.mainCount });
    }
    const titleKey = { resume: 'dashboard.continueTitle', next: 'dashboard.nextTitle', start: 'dashboard.suggestedTitle', done: 'dashboard.doneTitle' }[action.kind];
    const nextCard = h('section', { class: 'card continue', 'aria-labelledby': 'next-title' },
      h('h2', { id: 'next-title' }, t(titleKey)),
      action.kind === 'start' ? h('p', {}, t('dashboard.suggestedText')) : null,
      detail ? h('p', { class: 'tag tag--started' }, icon('icons/ui/clock.svg'), detail) : null,
      h('a', { class: 'btn btn--primary btn--large', href: href(action.path) },
        action.lesson ? t({ next: 'dashboard.nextLesson', start: 'dashboard.startLesson' }[action.kind] ?? 'dashboard.continueLesson', { title: action.lesson.title }) : t('dashboard.openMap'),
        icon('icons/ui/arrow-right.svg')),
      action.kind === 'start'
        ? h('p', {}, h('a', { href: href('/test-de-niveau') }, t('home.placement')))
        : null,
    );

    const exportReminder = needsExportReminder(state)
      ? h('section', { class: 'card card--warning' },
        h('h2', {}, t('dashboard.exportReminderTitle')),
        h('p', {}, t('dashboard.exportReminderText')),
        h('button', {
          class: 'btn btn--secondary', type: 'button',
          onclick: () => {
            downloadBackup(store.get());
            store.update((s) => { s.meta.lastExportAt = new Date().toISOString(); });
            showToast(t('profile.exportDone'), { kind: 'success' });
          },
        }, icon('icons/ui/download.svg'), t('dashboard.exportNow')),
      )
      : null;

    return h('section', { class: 'page' },
      h('div', { class: 'greeting' },
        avatarView(state.profile.avatar, { size: 56 }),
        h('h1', {}, pseudo ? t('dashboard.greetingNamed', { name: pseudo }) : t('dashboard.greeting')),
      ),

      nextCard,

      h('section', { class: 'card goal', 'aria-labelledby': 'goal-title' },
        h('h2', { id: 'goal-title' }, icon('icons/ui/target.svg'), t('dashboard.dailyGoal')),
        progressBar({ value: done, max: goal, label: t('dashboard.dailyGoal') }),
        h('p', {}, done >= goal ? t('dashboard.dailyGoalDone') : t('dashboard.dailyGoalProgress', { done, goal })),
        chestStatus === 'ready'
          ? h('p', {}, h('a', { class: 'btn btn--primary', href: href('/coffre') }, icon('icons/ui/chest.svg'), t('dashboard.openChest')))
          : h('p', { class: 'muted' }, chestStatus === 'opened' ? t('dashboard.chestOpened') : t('dashboard.chestLocked')),
      ),

      h('ul', { class: 'stat-grid' },
        statCard('flame', t('dashboard.streak'), t('dashboard.streakDays', { count: streak.current }), 'streak'),
        statCard('star', t('dashboard.level'), formatNumber(level.level), 'xp'),
        statCard('coin', t('dashboard.tokens'), formatNumber(state.stats.tokens), 'tokens'),
        statCard('check', t('dashboard.lessonsDone'), formatNumber(totalCompleted(state)), 'lessons'),
      ),

      h('section', { class: 'card', 'aria-labelledby': 'level-title' },
        h('h2', { id: 'level-title' }, icon('icons/ui/star.svg'), t('dashboard.levelTitle', { level: level.level })),
        progressBar({ value: level.into, max: level.needed, label: t('dashboard.levelProgressLabel', { level: level.level + 1 }) }),
        h('p', {}, t('dashboard.levelProgress', { into: formatNumber(level.into), needed: formatNumber(level.needed), next: level.level + 1, xp: formatNumber(state.stats.xp) })),
      ),

      h('section', { class: 'card', 'aria-labelledby': 'streak-title' },
        h('h2', { id: 'streak-title' }, icon('icons/ui/flame.svg'), t('dashboard.streakTitle')),
        h('p', {}, streakMessage(streak, state)),
        h('p', { class: 'muted' }, t('dashboard.streakRule', { min: RULES.streak.minXpPerDay }),
          ' ', freeJokerAvailable(state.streak, localDateKey()) ? t('dashboard.jokerFree') : t('dashboard.jokerUsed'),
          (state.streak.extraJokers ?? 0) ? ` ${t('dashboard.jokerBought', { count: state.streak.extraJokers })}` : ''),
      ),

      exportReminder,

      h('p', {}, h('a', { class: 'btn btn--secondary', href: href('/parcours') }, icon('icons/ui/map.svg'), t('dashboard.openMap'))),
    );
  },
};

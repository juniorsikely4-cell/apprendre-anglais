/**
 * Tableau de bord : objectif du jour, série, compteurs et reprise de la leçon en cours.
 */
import { EXPORT_REMINDER_DAYS } from '../config.js';
import { daysBetween, localDateKey } from '../core/dates.js';
import { h, icon } from '../core/dom.js';
import { getLessonSummary, getLessonsOfModule, getModules } from '../core/content.js';
import { hasProgress, suggestedLesson, totalCompleted, xpToday } from '../core/progress.js';
import { progressBar } from '../components/progress-bar.js';
import { showToast } from '../components/toast.js';
import { formatNumber, t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { downloadBackup } from '../storage/backup.js';
import { store } from '../storage/index.js';

function statCard(iconName, label, value, modifier) {
  return h('li', { class: ['card', 'stat', `stat--${modifier}`] },
    icon(`icons/ui/${iconName}.svg`, 'icon--large'),
    h('span', { class: 'stat__value' }, value),
    h('span', { class: 'stat__label' }, label),
  );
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

    // Reprise : la dernière leçon ouverte si elle n'est pas terminée, sinon la suivante conseillée.
    const last = state.progress.lastLessonId ? getLessonSummary(state.progress.lastLessonId) : null;
    const lastIsOpen = last && state.progress.lessons[last.id]?.status !== 'completed';
    const next = lastIsOpen ? last : suggestedLesson(state, getModules(), getLessonsOfModule);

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
      h('h1', {}, pseudo ? t('dashboard.greetingNamed', { name: pseudo }) : t('dashboard.greeting')),

      h('section', { class: 'card goal', 'aria-labelledby': 'goal-title' },
        h('h2', { id: 'goal-title' }, icon('icons/ui/target.svg'), t('dashboard.dailyGoal')),
        progressBar({ value: done, max: goal, label: t('dashboard.dailyGoal') }),
        h('p', {}, done >= goal ? t('dashboard.dailyGoalDone') : t('dashboard.dailyGoalProgress', { done, goal })),
      ),

      h('ul', { class: 'stat-grid' },
        statCard('flame', t('dashboard.streak'), t('dashboard.streakDays', { count: state.streak.current }), 'streak'),
        statCard('star', t('dashboard.xp'), formatNumber(state.stats.xp), 'xp'),
        statCard('coin', t('dashboard.tokens'), formatNumber(state.stats.tokens), 'tokens'),
        statCard('check', t('dashboard.lessonsDone'), formatNumber(totalCompleted(state)), 'lessons'),
      ),

      next
        ? h('section', { class: 'card continue' },
          h('h2', {}, lastIsOpen ? t('dashboard.continueTitle') : t('dashboard.suggestedTitle')),
          lastIsOpen ? null : h('p', {}, t('dashboard.suggestedText')),
          h('a', { class: 'btn btn--primary', href: href(`/lecon/${next.id}`) },
            t('dashboard.continueLesson', { title: next.title }), icon('icons/ui/arrow-right.svg')),
        )
        : null,

      exportReminder,

      h('p', {}, h('a', { class: 'btn btn--secondary', href: href('/parcours') }, icon('icons/ui/map.svg'), t('dashboard.openMap'))),
    );
  },
};

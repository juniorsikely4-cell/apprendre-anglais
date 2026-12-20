/**
 * Annonces des récompenses importantes (petites notifications en bas de
 * l'écran, lues aussi par les lecteurs d'écran).
 *
 * On n'annonce PAS chaque gain d'XP (ce serait trop bavard) : seulement les
 * moments marquants, et jamais au milieu d'une leçon ou d'une révision (le
 * détail s'affiche alors sur l'écran de fin).
 */
import { on } from '../core/events.js';
import { getModule } from '../core/content.js';
import { showToast } from '../components/toast.js';
import { t } from '../i18n/i18n.js';
import { isCollectingRewards } from './rewards.js';

/** Texte d'une annonce, ou null si elle ne mérite pas de notification. */
export function noteMessage(note) {
  switch (note.kind) {
    case 'levelUp': return t('rewards.levelUp', { level: note.level, tokens: note.tokens });
    case 'badge': return t('rewards.badge', { name: note.badge.name });
    case 'goal': return t('rewards.goal');
    case 'milestone': return t('rewards.milestone', { days: note.days, tokens: note.tokens });
    case 'joker': return t('rewards.joker', { count: note.count });
    case 'puzzle': return t('rewards.puzzle', { module: getModule(note.moduleId)?.title ?? note.moduleId, tokens: note.tokens });
    default: return null;
  }
}

/** Démarre les annonces. */
export function startRewardNotifications() {
  on('rewards', ({ notes }) => {
    // Pendant une leçon ou une révision, pas d'interruption : tout est
    // résumé sur l'écran de fin (et lu par les lecteurs d'écran à ce moment-là).
    if (isCollectingRewards()) return;
    for (const note of notes) {
      const message = noteMessage(note);
      if (message) showToast(message, { kind: 'success', duration: 6000 });
    }
  });
}

/**
 * Récompenses : XP, jetons, série, niveaux, pièces de puzzle et badges.
 *
 * Ce module ÉCOUTE les événements de l'apprentissage (exercice réussi,
 * leçon terminée, carte révisée…) et applique les barèmes de
 * content/gamification/rules.json. Les pages d'exercices n'ont donc rien à
 * savoir de la gamification.
 *
 * À chaque gain, il émet l'événement « rewards » :
 *   { reason, xp, tokens, notes: [{ kind, … }] }
 * où notes liste ce qui mérite d'être annoncé : niveau atteint, badge
 * obtenu, objectif du jour atteint, pièce de puzzle, joker utilisé…
 *
 * Remarque : en phase 6, avec un compte, c'est le SERVEUR qui recalculera
 * les XP du classement à partir des mêmes événements (anti-triche). Les
 * valeurs locales servent à l'affichage et au mode sans compte.
 */
import { localDateKey } from '../core/dates.js';
import { emit, on } from '../core/events.js';
import { getLessonSummary, getLessonsOfModule } from '../core/content.js';
import { store } from '../storage/index.js';
import { BADGES, RULES, shopItem } from './rules.js';
import { badgeStats, newlyEarnedBadges } from './badges.js';
import { levelInfo } from './levels.js';
import { puzzleProgress } from './puzzle.js';
import { registerActiveDay } from './streak.js';

/** Nombre de jours d'historique d'XP conservés (graphiques, classement de la semaine). */
const DAILY_HISTORY_DAYS = 400;

/** Ajoute 1 à un compteur de badges. */
function increment(s, name, amount = 1) {
  s.stats.counters[name] = (s.stats.counters[name] ?? 0) + amount;
}

/**
 * Vérifie les puzzles : ajoute la pièce d'une leçon terminée et signale un
 * puzzle complet. Modifie s (brouillon de la progression) et notes.
 */
function addPuzzlePiece(s, moduleId, lessonId, notes, { silent = false } = {}) {
  const pieces = s.inventory.puzzlePieces[moduleId] ?? [];
  if (!pieces.includes(lessonId)) {
    s.inventory.puzzlePieces[moduleId] = [...pieces, lessonId];
    if (!silent) notes.push({ kind: 'piece', moduleId, lessonId });
  }
  const lessonIds = getLessonsOfModule(moduleId).map((l) => l.id);
  if (puzzleProgress(s, moduleId, lessonIds).complete && !s.inventory.completedPuzzles.includes(moduleId)) {
    s.inventory.completedPuzzles.push(moduleId);
    if (!silent) {
      s.stats.tokens += RULES.tokens.puzzleCompleted;
      notes.push({ kind: 'puzzle', moduleId, tokens: RULES.tokens.puzzleCompleted });
    }
  }
}

/** Badges gagnés : ajoutés à l'inventaire. */
function checkBadges(s, notes, { silent = false } = {}) {
  const owned = s.inventory.badges.map((b) => b.id);
  for (const badge of newlyEarnedBadges(BADGES, badgeStats(s, RULES), owned)) {
    s.inventory.badges.push({ id: badge.id, date: localDateKey() });
    if (!silent) notes.push({ kind: 'badge', badge });
  }
}

/**
 * Applique un gain d'XP et de jetons, puis tout ce qui en découle :
 * série du jour, objectif quotidien, niveaux, paliers de série, badges.
 * À appeler dans store.update.
 */
function applyGain(s, { xp = 0, tokens = 0 }, notes) {
  const today = localDateKey();
  const levelBefore = levelInfo(s.stats.xp, RULES.levels).level;
  const dayBefore = s.stats.dailyXp[today] ?? 0;

  s.stats.xp += xp;
  s.stats.tokens += tokens;
  s.stats.dailyXp[today] = dayBefore + xp;
  const days = Object.keys(s.stats.dailyXp).sort();
  for (const old of days.slice(0, Math.max(0, days.length - DAILY_HISTORY_DAYS))) delete s.stats.dailyXp[old];
  const dayAfter = s.stats.dailyXp[today];

  // Série : la journée compte dès que le minimum d'XP du jour est atteint.
  if (dayBefore < RULES.streak.minXpPerDay && dayAfter >= RULES.streak.minXpPerDay) {
    const previous = s.streak.current;
    const result = registerActiveDay(s.streak, today);
    s.streak = result.streak;
    if (result.jokersUsed) notes.push({ kind: 'joker', count: result.jokersUsed });
    if (s.streak.current !== previous || result.jokersUsed) notes.push({ kind: 'streak', current: s.streak.current });
    const milestone = RULES.tokens.streakMilestones[String(s.streak.current)];
    if (milestone && s.streak.current > previous) {
      s.stats.tokens += milestone;
      notes.push({ kind: 'milestone', days: s.streak.current, tokens: milestone });
    }
  }

  // Objectif du jour atteint : le coffre du jour s'ouvre.
  const goal = s.settings.dailyGoal;
  if (dayBefore < goal && dayAfter >= goal) {
    increment(s, 'dailyGoals');
    notes.push({ kind: 'goal' });
  }

  // Niveaux : quelques jetons à chaque nouveau niveau.
  const levelAfter = levelInfo(s.stats.xp, RULES.levels).level;
  for (let level = levelBefore + 1; level <= levelAfter; level++) {
    s.stats.tokens += RULES.tokens.levelUp;
    notes.push({ kind: 'levelUp', level, tokens: RULES.tokens.levelUp });
  }

  checkBadges(s, notes);
}

/**
 * Donne une récompense et prévient le reste du site.
 * @param {string} reason origine (exercise, lesson, perfect, card, mistake, chest…)
 * @param {{xp?: number, tokens?: number}} gain
 * @param {Function} [extra] modifications supplémentaires (s, notes) => void
 */
export function grant(reason, gain, extra) {
  const notes = [];
  const before = store.get();
  const xpBefore = before.stats.xp;
  const tokensBefore = before.stats.tokens;
  store.update((s) => {
    extra?.(s, notes);
    applyGain(s, gain, notes);
  });
  const after = store.get();
  const detail = { reason, xp: after.stats.xp - xpBefore, tokens: after.stats.tokens - tokensBefore, notes };
  emit('rewards', detail);
  return detail;
}

/* ------------------------------------------------------------------ */
/* Dépenses                                                             */
/* ------------------------------------------------------------------ */

/** Dépense des jetons. Renvoie false (sans rien changer) s'il n'y en a pas assez. */
export function spendTokens(amount, reason = 'spend') {
  if (store.get().stats.tokens < amount) return false;
  store.update((s) => {
    s.stats.tokens -= amount;
    if (reason === 'hint') increment(s, 'hintsUsed');
  });
  emit('rewards', { reason, xp: 0, tokens: -amount, notes: [] });
  return true;
}

/**
 * Achète un article de la boutique.
 * @returns {'ok' | 'not-enough' | 'owned' | 'max' | 'unknown'}
 */
export function buyItem(itemId) {
  const item = shopItem(itemId);
  if (!item) return 'unknown';
  const state = store.get();
  if (item.type === 'joker') {
    if ((state.streak.extraJokers ?? 0) >= RULES.streak.maxBoughtJokers) return 'max';
  } else if (state.inventory.items.includes(item.id)) {
    return 'owned';
  }
  if (state.stats.tokens < item.price) return 'not-enough';
  store.update((s) => {
    s.stats.tokens -= item.price;
    if (item.type === 'joker') s.streak.extraJokers = (s.streak.extraJokers ?? 0) + 1;
    else s.inventory.items.push(item.id);
  });
  emit('rewards', { reason: 'purchase', xp: 0, tokens: -item.price, notes: [] });
  return 'ok';
}

/** Équipe un thème ou un avatar acheté ('default' = celui d'origine). */
export function equip(type, itemId) {
  const owned = itemId === 'default' || store.get().inventory.items.includes(itemId);
  if (!owned) return false;
  store.update((s) => {
    if (type === 'theme') s.inventory.equipped.theme = itemId;
    if (type === 'avatar') s.profile.avatar = itemId;
  });
  return true;
}

/* ------------------------------------------------------------------ */
/* Coffre du jour                                                       */
/* ------------------------------------------------------------------ */

/** Le coffre du jour peut-il être ouvert ? (objectif atteint, pas encore ouvert) */
export function dailyChestStatus(state = store.get()) {
  const today = localDateKey();
  if (state.stats.chestOpenedOn === today) return 'opened';
  return (state.stats.dailyXp[today] ?? 0) >= state.settings.dailyGoal ? 'ready' : 'locked';
}

/** Ouvre le coffre du jour : un nombre de jetons tiré au hasard. */
export function openDailyChest(random = Math.random) {
  if (dailyChestStatus() !== 'ready') return null;
  const { min, max } = RULES.tokens.dailyChest;
  const tokens = min + Math.floor(random() * (max - min + 1));
  return grant('chest', { tokens }, (s) => {
    s.stats.chestOpenedOn = localDateKey();
    increment(s, 'chestsOpened');
  });
}

/* ------------------------------------------------------------------ */
/* Écoute des événements                                                */
/* ------------------------------------------------------------------ */

function onExerciseAnswered({ lessonId, success, firstTry, type, mic }) {
  if (!success) return;
  let xp = firstTry ? RULES.xp.exerciseFirstTry : RULES.xp.exerciseSecondTry;
  // Leçon déjà terminée : on peut la refaire, mais elle rapporte moins.
  if (store.get().progress.lessons[lessonId]?.status === 'completed') xp = Math.round(xp * RULES.xp.replayFactor);
  grant('exercise', { xp }, (s) => {
    if (type === 'pronunciation' && mic) increment(s, 'pronunciationsPassed');
  });
}

function onLessonCompleted({ lessonId, module }) {
  grant('lesson', { xp: RULES.xp.lessonCompleted, tokens: RULES.tokens.lessonCompleted }, (s, notes) => {
    addPuzzlePiece(s, module, lessonId, notes);
  });
}

function onLessonFinished({ lessonId, score, passed }) {
  const entry = store.get().progress.lessons[lessonId];
  if (!passed || score < 100 || entry?.perfectRewarded) return;
  grant('perfect', { xp: RULES.xp.perfectLessonBonus, tokens: RULES.tokens.perfectLesson }, (s, notes) => {
    s.progress.lessons[lessonId].perfectRewarded = true;
    increment(s, 'perfectLessons');
    notes.push({ kind: 'perfect' });
  });
}

function onCardReviewed() {
  grant('card', { xp: RULES.xp.cardReviewed }, (s) => increment(s, 'cardsReviewed'));
}

function onMistakeResolved() {
  grant('mistake', { xp: RULES.xp.mistakeResolved }, (s) => increment(s, 'mistakesResolved'));
}

/**
 * Remet en cohérence une progression ancienne ou importée : jetons de
 * bienvenue, pièces des leçons déjà terminées, badges déjà mérités.
 * Rien n'est annoncé : c'est un rattrapage silencieux.
 */
function reconcile() {
  store.update((s) => {
    if (!s.meta.welcomeTokensGiven) {
      s.stats.tokens += RULES.tokens.welcome;
      s.meta.welcomeTokensGiven = true;
    }
    for (const [lessonId, entry] of Object.entries(s.progress.lessons)) {
      if (entry.status !== 'completed') continue;
      const module = getLessonSummary(lessonId)?.module;
      if (module) addPuzzlePiece(s, module, lessonId, [], { silent: true });
    }
    // Un avatar ou un thème retiré de la boutique : on revient à celui d'origine.
    if (s.inventory.equipped.theme !== 'default' && !shopItem(s.inventory.equipped.theme)) s.inventory.equipped.theme = 'default';
    if (s.profile.avatar !== 'default' && !shopItem(s.profile.avatar)) s.profile.avatar = 'default';
    checkBadges(s, [], { silent: true });
  });
}

let started = false;

/** Démarre la gamification (une seule fois, au lancement du site). */
export function startGamification() {
  if (started) return;
  started = true;
  reconcile();
  on('exercise:answered', onExerciseAnswered);
  on('lesson:completed', onLessonCompleted);
  on('lesson:finished', onLessonFinished);
  on('card:reviewed', onCardReviewed);
  on('mistake:resolved', onMistakeResolved);
  // Après un import de sauvegarde, on remet aussi en cohérence.
  on('progress:replaced', reconcile);
}

/**
 * Additionne les récompenses reçues pendant un moment (une leçon, une
 * séance de révision) pour les afficher à la fin.
 * @returns {{ stop: () => { xp: number, tokens: number, notes: object[] } }}
 */
let activeCollectors = 0;

/** true pendant une leçon ou une révision (les gains seront résumés à la fin). */
export function isCollectingRewards() {
  return activeCollectors > 0;
}

export function collectRewards() {
  const total = { xp: 0, tokens: 0, notes: [] };
  let stopped = false;
  activeCollectors += 1;
  const off = on('rewards', (detail) => {
    if (detail.xp < 0 || detail.tokens < 0) return; // dépenses (indices) : comptées à part
    total.xp += detail.xp;
    total.tokens += detail.tokens;
    total.notes.push(...detail.notes);
  });
  return {
    stop() {
      if (!stopped) {
        stopped = true;
        activeCollectors -= 1;
        off();
      }
      return total;
    },
  };
}

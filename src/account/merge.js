/**
 * Fusion de deux progressions : celle de cet appareil et celle enregistrée
 * sur le compte (venant peut-être d'un autre appareil).
 *
 * Règle générale : on ne perd JAMAIS un progrès. Pour chaque élément, on
 * garde le plus avancé des deux :
 *   - leçons : « terminée » l'emporte, meilleur score le plus haut ;
 *   - cartes de révision : la plus avancée (boîte la plus haute) ;
 *   - XP, jetons, compteurs : le plus grand ;
 *   - série : celle de la dernière activité ;
 *   - leçon en cours : celle de cet appareil, sinon celle du compte ;
 *   - erreurs à revoir : la plus récente par question, sauf si elle a été
 *     corrigée depuis sur l'un des appareils ;
 *   - pièces de puzzle, badges, achats : la réunion des deux.
 * Les réglages (thème, taille du texte…) restent ceux de cet appareil.
 *
 * Fonction pure, testée dans tests/unit/account.test.js.
 */

import { MAX_MISTAKES, mistakeKey, mistakeTime, trimResolved } from '../core/mistakes.js';

const max = (a, b) => Math.max(a ?? 0, b ?? 0);
const union = (a = [], b = []) => [...new Set([...a, ...b])];

function mergeLessons(local = {}, remote = {}) {
  const result = { ...remote };
  for (const [id, mine] of Object.entries(local)) {
    const theirs = remote[id];
    if (!theirs) {
      result[id] = mine;
      continue;
    }
    const completed = mine.status === 'completed' || theirs.status === 'completed';
    result[id] = {
      ...theirs,
      ...mine,
      status: completed ? 'completed' : 'started',
      bestScore: max(mine.bestScore, theirs.bestScore),
      attempts: max(mine.attempts, theirs.attempts),
      completedAt: [mine.completedAt, theirs.completedAt].filter(Boolean).sort()[0],
      perfectRewarded: Boolean(mine.perfectRewarded || theirs.perfectRewarded) || undefined,
    };
    if (!result[id].completedAt) delete result[id].completedAt;
    if (!result[id].perfectRewarded) delete result[id].perfectRewarded;
  }
  return result;
}

function mergeCards(local = {}, remote = {}) {
  const result = { ...remote };
  for (const [key, mine] of Object.entries(local)) {
    const theirs = remote[key];
    // La carte la plus avancée gagne ; à boîte égale, la révision la plus lointaine.
    result[key] = !theirs || mine.box > theirs.box || (mine.box === theirs.box && mine.due > theirs.due) ? mine : theirs;
  }
  return result;
}

/** Le plus récent des deux (dates ISO comparées comme du texte), ou celui qui existe. */
function newest(a, b, field) {
  if (!a || !b) return a ?? b ?? null;
  return (b[field] ?? '') > (a[field] ?? '') ? b : a;
}

/** Leçons entamées mises de côté : la version la plus récente de chacune, sauf si la leçon est finie depuis. */
function mergeParked(local, remote) {
  const result = {};
  for (const id of new Set([...Object.keys(local.parked ?? {}), ...Object.keys(remote.parked ?? {})])) {
    const session = newest(local.parked?.[id], remote.parked?.[id], 'updatedAt');
    const doneAt = [local.lessons[id]?.completedAt, remote.lessons[id]?.completedAt].filter(Boolean).sort().at(-1);
    if (!doneAt || session.updatedAt > doneAt) result[id] = session;
  }
  return result;
}

function mergeByKeyMax(local = {}, remote = {}) {
  const result = { ...remote };
  for (const [key, value] of Object.entries(local)) result[key] = max(value, remote[key]);
  return result;
}

function mergeStreak(local, remote) {
  const localDate = local.lastActiveDate ?? '';
  const remoteDate = remote.lastActiveDate ?? '';
  const newest = localDate > remoteDate || (localDate === remoteDate && local.current >= remote.current) ? local : remote;
  const jokerWeek = [local.jokerWeek, remote.jokerWeek].filter(Boolean).sort().pop() ?? null;
  return {
    ...newest,
    best: max(local.best, remote.best),
    jokerWeek,
    // Jokers achetés : on garde le plus petit nombre (un joker utilisé sur un appareil est dépensé).
    extraJokers: Math.min(local.extraJokers ?? 0, remote.extraJokers ?? 0),
  };
}

function mergeBadges(local = [], remote = []) {
  const byId = new Map();
  for (const badge of [...remote, ...local]) {
    const known = byId.get(badge.id);
    if (!known || badge.date < known.date) byId.set(badge.id, badge);
  }
  return [...byId.values()];
}

function mergePuzzles(local = {}, remote = {}) {
  const result = { ...remote };
  for (const [moduleId, pieces] of Object.entries(local)) result[moduleId] = union(remote[moduleId], pieces);
  return result;
}

/** Erreurs corrigées : la date la plus récente des deux appareils. */
function mergeResolved(local = {}, remote = {}) {
  const result = { ...remote };
  for (const [key, date] of Object.entries(local)) if (!result[key] || date > result[key]) result[key] = date;
  return trimResolved(result);
}

/**
 * Erreurs : une seule ligne par question, la plus récente. Une erreur
 * corrigée depuis (sur l'un des appareils) ne revient pas.
 */
function mergeMistakes(local = [], remote = [], resolved = {}) {
  const byKey = new Map();
  for (const mistake of [...remote, ...local]) {
    const key = mistakeKey(mistake.lessonId, mistake.exerciseId);
    if (resolved[key] && resolved[key] >= mistakeTime(mistake)) continue;
    const known = byKey.get(key);
    if (!known) byKey.set(key, mistake);
    else byKey.set(key, { ...(mistakeTime(mistake) >= mistakeTime(known) ? mistake : known), ...(known.count || mistake.count ? { count: max(known.count, mistake.count) } : {}) });
  }
  return [...byKey.values()].sort((a, b) => mistakeTime(a).localeCompare(mistakeTime(b))).slice(-MAX_MISTAKES);
}

/**
 * Fusionne la progression de l'appareil (local) et celle du compte (remote).
 * Les deux doivent déjà être au format actuel (passées par migrate()).
 */
export function mergeStates(local, remote) {
  if (!remote) return local;
  const resolved = mergeResolved(local.srs.resolved, remote.srs.resolved);
  return {
    ...local,
    createdAt: [local.createdAt, remote.createdAt].filter(Boolean).sort()[0] ?? local.createdAt,
    settings: local.settings,
    profile: local.profile,
    progress: {
      ...local.progress,
      lessons: mergeLessons(local.progress.lessons, remote.progress.lessons),
      lastLessonId: local.progress.lastLessonId ?? remote.progress.lastLessonId,
      placement: newest(local.progress.placement, remote.progress.placement, 'date'),
      // Position dans une leçon : retrouvée sur un appareil où rien n'est en cours.
      session: local.progress.session ?? remote.progress.session ?? null,
      parked: mergeParked(local.progress, remote.progress),
    },
    stats: {
      ...local.stats,
      xp: max(local.stats.xp, remote.stats.xp),
      tokens: max(local.stats.tokens, remote.stats.tokens),
      dailyXp: mergeByKeyMax(local.stats.dailyXp, remote.stats.dailyXp),
      counters: mergeByKeyMax(local.stats.counters, remote.stats.counters),
      chestOpenedOn: [local.stats.chestOpenedOn, remote.stats.chestOpenedOn].filter(Boolean).sort().pop() ?? null,
    },
    streak: mergeStreak(local.streak, remote.streak),
    srs: {
      cards: mergeCards(local.srs.cards, remote.srs.cards),
      mistakes: mergeMistakes(local.srs.mistakes, remote.srs.mistakes, resolved),
      resolved,
    },
    inventory: {
      ...local.inventory,
      puzzlePieces: mergePuzzles(local.inventory.puzzlePieces, remote.inventory.puzzlePieces),
      completedPuzzles: union(local.inventory.completedPuzzles, remote.inventory.completedPuzzles),
      badges: mergeBadges(local.inventory.badges, remote.inventory.badges),
      items: union(local.inventory.items, remote.inventory.items),
    },
    account: local.account,
    meta: {
      ...local.meta,
      welcomeTokensGiven: Boolean(local.meta.welcomeTokensGiven || remote.meta.welcomeTokensGiven),
    },
  };
}

/** Ce qui est envoyé au compte : tout, sauf la file d'attente propre à l'appareil. */
export function snapshotForServer(state) {
  const { account, ...rest } = state;
  return rest;
}

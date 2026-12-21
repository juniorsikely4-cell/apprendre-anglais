/**
 * Séance de leçon en cours : où en est l'apprenant dans les exercices.
 *
 * Pourquoi ? Si la page est actualisée, fermée ou mise à jour au milieu
 * d'une leçon, on reprend au prochain exercice à traiter au lieu de tout
 * recommencer.
 *
 * Anti-doublon : chaque réponse est enregistrée dans la séance AVANT que
 * les XP soient donnés (voir recordAnswer). Un exercice déjà enregistré
 * n'est jamais rejoué ni récompensé une deuxième fois après une reprise.
 * Si la page se ferme entre les deux, on perd au pire les XP d'une réponse,
 * on ne les gagne jamais deux fois.
 *
 * Une seule séance est active (store.progress.session). Si l'élève ouvre une
 * autre leçon, la séance entamée est mise de côté dans store.progress.parked,
 * et retrouvée quand il y revient.
 *
 * Forme enregistrée :
 * {
 *   lessonId, mode: 'full' | 'checkpoint', signature,
 *   phase: 'lesson' | 'retry' | 'checkpoint' | 'done',
 *   results: { lesson: [r], retry: [r], checkpoint: [r] }, // r = { id, success, score, skipped, noted }
 *   retryIds: [],            // exercices ratés reproposés en « deuxième chance »
 *   rewards: { xp, tokens, notes }, // gains de la séance, pour le résumé final
 *   summary: null | {…},     // résultat final, une fois la leçon finie
 *   updatedAt
 * }
 */
import { store } from '../storage/index.js';
import { addMistake } from './mistakes.js';

/**
 * Empreinte des exercices d'une leçon. Si la leçon change (nouvelle version
 * publiée), une séance enregistrée avec l'ancienne empreinte est abandonnée :
 * ses positions ne correspondraient plus aux nouveaux exercices.
 */
export function lessonSignature(lesson) {
  return [...lesson.exercises, ...lesson.checkpoint.exercises].map((e) => e.id).join('|');
}

/** Crée une séance vide (fonction pure, testée). */
export function createSession(lesson, mode, now = new Date()) {
  return {
    lessonId: lesson.id,
    mode,
    signature: lessonSignature(lesson),
    phase: mode === 'checkpoint' ? 'checkpoint' : 'lesson',
    results: { lesson: [], retry: [], checkpoint: [] },
    retryIds: [],
    rewards: { xp: 0, tokens: 0, notes: [] },
    summary: null,
    updatedAt: now.toISOString(),
  };
}

/** Nombre de leçons entamées gardées de côté. */
const MAX_PARKED = 8;

/** Séance active si c'est celle de la leçon, sinon celle mise de côté. */
function sessionOf(state, lessonId, mode = null) {
  const fits = (s) => s && s.lessonId === lessonId && (!mode || s.mode === mode);
  const { session, parked } = state.progress;
  if (fits(session)) return session;
  return fits(parked?.[lessonId]) ? parked[lessonId] : null;
}

/** Séance enregistrée pour cette leçon et ce mode, si elle est toujours valable. */
export function findSession(state, lesson, mode) {
  const session = sessionOf(state, lesson.id, mode);
  return session && session.signature === lessonSignature(lesson) ? session : null;
}

/** Met de côté la séance active si elle contient des réponses (sur un brouillon). */
function park(s) {
  const { session } = s.progress;
  if (!session || session.phase === 'done') return;
  if (!Object.values(session.results).some((list) => list.length)) return;
  const others = Object.entries(s.progress.parked ?? {}).filter(([id]) => id !== session.lessonId)
    .sort(([, a], [, b]) => a.updatedAt.localeCompare(b.updatedAt));
  s.progress.parked = Object.fromEntries([...others.slice(-(MAX_PARKED - 1)), [session.lessonId, session]]);
}

/** Reprend une séance mise de côté (sans effet si elle est déjà active). */
export function activateSession(lesson, mode) {
  const found = findSession(store.get(), lesson, mode);
  if (!found || found === store.get().progress.session) return;
  store.update((s) => {
    const session = s.progress.parked[lesson.id];
    delete s.progress.parked[lesson.id];
    park(s);
    s.progress.session = session;
    s.progress.lastLessonId = lesson.id;
  });
}

/**
 * Séance en cours (non terminée) pour une leçon, tous modes confondus.
 * Avec la leçon complète, on vérifie aussi qu'elle n'a pas changé depuis.
 */
export function unfinishedSession(state, lessonId, lesson = null) {
  const session = sessionOf(state, lessonId);
  if (!session || session.phase === 'done') return null;
  if (lesson && session.signature !== lessonSignature(lesson)) return null;
  return session;
}

/**
 * Avancement d'une séance, pour les boutons « Reprendre ».
 * @returns {{ phase, done: number, total: number }} done = exercices déjà traités dans la phase
 */
export function sessionProgress(session, lessonSummary) {
  const exercises = lessonSummary?.mainCount ?? 0;
  const checkpoint = lessonSummary?.checkpointCount ?? 0;
  if (session.phase === 'checkpoint') return { phase: 'checkpoint', done: session.results.checkpoint.length, total: checkpoint };
  if (session.phase === 'retry') return { phase: 'retry', done: session.results.retry.length, total: session.retryIds.length };
  return { phase: session.phase, done: session.results.lesson.length, total: exercises };
}

/** Démarre (ou remplace) la séance d'une leçon. */
export function startSession(lesson, mode) {
  const session = createSession(lesson, mode);
  store.update((s) => {
    park(s);
    s.progress.session = session;
    s.progress.lastLessonId = lesson.id;
  });
  return store.get().progress.session;
}

/**
 * Enregistre une réponse dans la séance. Renvoie false si cette position
 * était déjà enregistrée (le résultat ne doit alors PAS être récompensé).
 * @param {string} lessonId
 * @param {'lesson'|'retry'|'checkpoint'} phase
 * @param {number} index position de l'exercice dans la phase (0 = premier)
 * Une réponse fausse entre dans « Mes erreurs » dans la MÊME écriture : elle
 * y est donc visible tout de suite, même si l'élève quitte la leçon.
 * @param {{id, success, score, skipped, answer}} result
 */
export function recordAnswer(lessonId, phase, index, result) {
  let recorded = false;
  store.update((s) => {
    const session = s.progress.session;
    if (!session || session.lessonId !== lessonId || session.phase !== phase) return;
    const list = session.results[phase];
    if (list.length !== index) return; // déjà enregistrée (ou position incohérente)
    const entry = { id: result.id, success: Boolean(result.success), score: result.score, skipped: Boolean(result.skipped) };
    if (!entry.success) {
      entry.noted = true; // déjà dans « Mes erreurs » (voir recoverSessionMistakes)
      addMistake(s.srs, { lessonId, exerciseId: result.id, answer: result.answer, skipped: result.skipped });
    }
    list.push(entry);
    session.updatedAt = new Date().toISOString();
    recorded = true;
  });
  return recorded;
}

/** Passe à la phase suivante (deuxième chance, mini-bilan…). */
export function setPhase(lessonId, phase, extra = {}) {
  store.update((s) => {
    const session = s.progress.session;
    if (!session || session.lessonId !== lessonId) return;
    session.phase = phase;
    Object.assign(session, extra);
    session.updatedAt = new Date().toISOString();
  });
}

/**
 * Ajoute un gain au total de la séance (résumé affiché à la fin, même après
 * une reprise). Les gains de fin de leçon arrivent juste après le passage à
 * « done » : ils sont donc acceptés aussi dans cette phase.
 */
export function addSessionRewards(lessonId, { xp = 0, tokens = 0, notes = [] }) {
  store.update((s) => {
    const session = s.progress.session;
    if (!session || session.lessonId !== lessonId) return;
    session.rewards.xp += xp;
    session.rewards.tokens += tokens;
    session.rewards.notes.push(...notes);
  });
}

/** Oublie la séance (ex. « Refaire la leçon » après l'avoir finie). */
export function clearSession(lessonId) {
  store.update((s) => {
    if (!lessonId || s.progress.session?.lessonId === lessonId) s.progress.session = null;
    if (lessonId && s.progress.parked) delete s.progress.parked[lessonId];
  });
}

/**
 * Calcule le résultat final d'une séance (fonction pure, testée).
 * Seul le PREMIER passage compte pour le score : la deuxième chance aide à
 * retenir sans changer la note.
 */
export function computeSummary(session, lesson) {
  const percent = (list) => (list.length ? Math.round((list.reduce((sum, r) => sum + r.score, 0) / list.length) * 100) : 0);
  const all = [...session.results.lesson, ...session.results.checkpoint];
  const checkpointScore = percent(session.results.checkpoint);
  return {
    score: percent(all),
    checkpointScore,
    passed: checkpointScore >= lesson.checkpoint.passScore,
    firstTryCount: all.filter((r) => r.success).length,
    total: all.length,
    mainDone: session.results.lesson.filter((r) => r.success).length,
    mainTotal: session.results.lesson.length,
    checkpointDone: session.results.checkpoint.filter((r) => r.success).length,
    checkpointTotal: session.results.checkpoint.length,
    failedIds: all.filter((r) => !r.success).map((r) => r.id),
  };
}

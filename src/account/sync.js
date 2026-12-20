/**
 * Synchronisation avec le compte :
 *   1. File d'attente des activités pour le classement. Chaque exercice
 *      réussi, leçon terminée, carte révisée… est noté localement, puis
 *      envoyé au serveur (qui calcule les XP lui-même). Hors ligne, la file
 *      attend le retour de la connexion.
 *   2. Sauvegarde de la progression : on fusionne celle de l'appareil avec
 *      celle du compte (rien n'est perdu), puis on renvoie le résultat.
 *
 * Tout cela ne fonctionne qu'avec un compte : sans compte, rien n'est envoyé.
 */
import { on, emit } from '../core/events.js';
import { store } from '../storage/index.js';
import { migrate } from '../storage/migrations.js';
import { getClient, getUser, hasStoredSession, saveProfile } from './session.js';
import { mergeStates, snapshotForServer } from './merge.js';

/** Au plus tant d'activités en attente (au-delà, les plus anciennes sont oubliées). */
const MAX_PENDING = 500;
/** Taille d'un envoi (la fonction du serveur en accepte 100 au maximum). */
const BATCH_SIZE = 100;
/** Délai avant une synchronisation automatique après une activité. */
const AUTO_SYNC_DELAY = 20_000;

/** Ajoute une activité à la file (seulement si un compte est connecté sur l'appareil). */
function queue(activity) {
  if (!hasStoredSession()) return;
  store.update((s) => {
    s.account.pendingActivities.push({ ...activity, at: new Date().toISOString() });
    s.account.pendingActivities = s.account.pendingActivities.slice(-MAX_PENDING);
  });
  scheduleSync();
}

/** Envoie la file d'attente au serveur. Renvoie les XP acceptés. */
async function flushActivities(client) {
  let accepted = 0;
  for (;;) {
    const pending = store.get().account.pendingActivities;
    if (!pending.length) return accepted;
    const batch = pending.slice(0, BATCH_SIZE);
    const { data, error } = await client.rpc('record_activity', { activities: batch });
    if (error) throw error;
    accepted += data ?? 0;
    // On retire exactement ce qui vient d'être envoyé (d'autres activités ont pu arriver entre-temps).
    store.update((s) => {
      s.account.pendingActivities = s.account.pendingActivities.slice(batch.length);
    });
  }
}

/** Fusionne la progression locale et celle du compte, puis enregistre le résultat des deux côtés. */
async function syncSnapshot(client, user) {
  const { data, error } = await client.from('progress_snapshots').select('data').eq('user_id', user.id).maybeSingle();
  if (error) throw error;
  const local = store.get();
  if (data?.data) {
    let remote = null;
    try {
      remote = migrate(data.data);
    } catch {
      remote = null; // sauvegarde d'une version plus récente du site : on ne la touche pas
    }
    if (remote) {
      const merged = mergeStates(local, remote);
      if (JSON.stringify(merged) !== JSON.stringify(local)) {
        store.replace(merged);
        emit('progress:replaced');
      }
    }
  }
  const { error: saveError } = await client.from('progress_snapshots').upsert({
    user_id: user.id,
    data: snapshotForServer(store.get()),
    updated_at: new Date().toISOString(),
  });
  if (saveError) throw saveError;
}

let running = null;

/**
 * Synchronise maintenant (activités puis progression).
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
export function syncNow() {
  running ??= (async () => {
    try {
      if (!navigator.onLine) return { ok: false, reason: 'offline' };
      const client = await getClient();
      const user = client && (await getUser());
      if (!user) return { ok: false, reason: 'signed-out' };
      await flushActivities(client);
      await syncSnapshot(client, user);
      // L'avatar choisi dans la boutique suit sur le classement.
      const avatar = store.get().profile.avatar;
      if (store.get().account.lastAvatar !== avatar) {
        const result = await saveProfile({ avatar }).catch(() => null);
        if (result === 'ok') store.update((s) => { s.account.lastAvatar = avatar; });
      }
      store.update((s) => { s.account.lastSyncAt = new Date().toISOString(); });
      emit('account:synced');
      return { ok: true };
    } catch (error) {
      console.warn('Synchronisation impossible :', error);
      return { ok: false, reason: 'error', error };
    } finally {
      running = null;
    }
  })();
  return running;
}

let timer = null;
function scheduleSync(delay = AUTO_SYNC_DELAY) {
  clearTimeout(timer);
  timer = setTimeout(() => syncNow(), delay);
}

let started = false;

/** Démarre l'écoute des activités et la synchronisation automatique. */
export function startSync() {
  if (started) return;
  started = true;
  on('exercise:answered', ({ lessonId, exerciseId, success, firstTry }) => {
    if (success) queue({ kind: 'exercise', lesson: lessonId, exercise: exerciseId, firstTry: Boolean(firstTry) });
  });
  on('lesson:completed', ({ lessonId }) => queue({ kind: 'lesson', lesson: lessonId }));
  on('card:reviewed', () => queue({ kind: 'card' }));
  on('mistake:resolved', ({ lessonId, exerciseId }) => queue({ kind: 'mistake', lesson: lessonId, exercise: exerciseId }));
  on('account:changed', ({ user }) => {
    if (user) scheduleSync(500);
  });
  window.addEventListener('online', () => hasStoredSession() && scheduleSync(2000));
  // En quittant l'onglet, on tente d'envoyer ce qui reste.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && hasStoredSession() && store.get().account.pendingActivities.length) syncNow();
  });
  if (hasStoredSession()) scheduleSync(1500);
}

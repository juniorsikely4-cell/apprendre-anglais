/**
 * Compte (facultatif) : connexion par lien magique avec Supabase.
 *
 * Fonctionnement du lien magique :
 *   1. l'apprenant tape son adresse e-mail ;
 *   2. Supabase lui envoie un e-mail contenant un lien ;
 *   3. en cliquant, il revient sur le site déjà connecté (pas de mot de passe).
 * On utilise le mode « PKCE » : le lien ramène un code dans l'adresse
 * (?code=…), échangé contre une session. Ce code ne fonctionne que dans le
 * navigateur qui a demandé le lien (sécurité).
 *
 * La bibliothèque Supabase n'est chargée qu'au besoin (import dynamique) :
 * sans compte, le site ne contacte jamais Supabase.
 */
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config.js';
import { emit } from '../core/events.js';

/** Clé du navigateur où Supabase garde la session. */
export const AUTH_STORAGE_KEY = 'apprendre-anglais-auth';

/** Les comptes sont-ils activés sur ce site (adresse et clé fournies) ? */
export function isAccountConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

/** Une session est-elle enregistrée dans ce navigateur ? (sans charger Supabase) */
export function hasStoredSession() {
  try {
    return isAccountConfigured() && Boolean(localStorage.getItem(AUTH_STORAGE_KEY));
  } catch {
    return false;
  }
}

/** Le site est-il ouvert depuis un lien magique (?code=…) ? */
export function isReturningFromMagicLink() {
  return new URLSearchParams(window.location.search).has('code');
}

let clientPromise = null;

/** Client Supabase (chargé à la première utilisation). */
export function getClient() {
  if (!isAccountConfigured()) return Promise.resolve(null);
  clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) => {
    const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: AUTH_STORAGE_KEY,
      },
    });
    client.auth.onAuthStateChange((event, session) => {
      currentUser = session?.user ?? null;
      emit('account:changed', { user: currentUser, event });
    });
    return client;
  });
  return clientPromise;
}

let currentUser = null;
let linkFailed = false;

/** Le dernier lien magique a-t-il échoué ? (lu une seule fois) */
export function consumeLinkError() {
  const failed = linkFailed;
  linkFailed = false;
  return failed;
}

/** Utilisateur connecté (ou null). Charge Supabase si besoin. */
export async function getUser() {
  const client = await getClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  currentUser = data.session?.user ?? null;
  // Après un lien magique, on retire ?code=… de l'adresse (plus propre, et
  // évite de réessayer un code déjà utilisé si la page est rechargée).
  if (isReturningFromMagicLink()) {
    const params = new URLSearchParams(window.location.search);
    const failed = params.has('error') || params.has('error_description');
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash || '#/compte'}`);
    if (failed || !currentUser) linkFailed = true;
  }
  return currentUser;
}

/** Utilisateur connu sans attendre (null si pas encore vérifié). */
export function cachedUser() {
  return currentUser;
}

/** Envoie le lien magique. Lève une erreur lisible en cas d'échec. */
export async function sendMagicLink(email) {
  const client = await getClient();
  const { error } = await client.auth.signInWithOtp({
    email,
    options: {
      // Retour sur la page « Compte » du site, à la même adresse.
      emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
      shouldCreateUser: true,
    },
  });
  if (error) throw error;
}

/** Déconnexion (la progression reste sur l'appareil). */
export async function signOut() {
  const client = await getClient();
  await client?.auth.signOut();
  currentUser = null;
  emit('account:changed', { user: null, event: 'SIGNED_OUT' });
}

/** Profil public du compte (pseudo, avatar, présence au classement), ou null. */
export async function loadProfile() {
  const client = await getClient();
  const user = await getUser();
  if (!user) return null;
  const { data, error } = await client.from('profiles').select('pseudo, avatar, show_in_leaderboard').eq('id', user.id).maybeSingle();
  if (error) throw error;
  return data;
}

/** Le pseudo est-il libre ? */
export async function isPseudoAvailable(pseudo) {
  const client = await getClient();
  const { data, error } = await client.rpc('pseudo_available', { candidate: pseudo });
  if (error) throw error;
  return data;
}

/**
 * Crée ou met à jour le profil public.
 * @returns {Promise<'ok' | 'taken' | 'invalid'>}
 */
export async function saveProfile({ pseudo, avatar, showInLeaderboard }) {
  const client = await getClient();
  const user = await getUser();
  if (!user) throw new Error('not-signed-in');
  const row = { updated_at: new Date().toISOString() };
  if (pseudo !== undefined) row.pseudo = pseudo;
  if (avatar !== undefined) row.avatar = avatar;
  if (showInLeaderboard !== undefined) row.show_in_leaderboard = showInLeaderboard;
  // Sans pseudo, on ne peut que modifier un profil existant (le pseudo est obligatoire à la création).
  const { error } = pseudo === undefined
    ? await client.from('profiles').update(row).eq('id', user.id)
    : await client.from('profiles').upsert({ id: user.id, ...row });
  if (!error) return 'ok';
  if (error.code === '23505') return 'taken'; // pseudo déjà utilisé
  if (error.code === '23514' || error.code === '23502') return 'invalid'; // format refusé
  throw error;
}

/** Supprime le compte et toutes les données enregistrées sur le serveur. */
export async function deleteAccount() {
  const client = await getClient();
  const { error } = await client.rpc('delete_my_account');
  if (error) throw error;
  await client.auth.signOut({ scope: 'local' });
  currentUser = null;
  emit('account:changed', { user: null, event: 'DELETED' });
}

/** Classement ('week' ou 'all'). Fonctionne sans compte. */
export async function fetchLeaderboard(period) {
  const client = await getClient();
  if (!client) return [];
  const { data, error } = await client.rpc('leaderboard', { period, max_rows: 50 });
  if (error) throw error;
  return data ?? [];
}

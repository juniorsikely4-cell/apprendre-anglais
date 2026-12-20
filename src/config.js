/**
 * Réglages généraux du site, regroupés ici pour être faciles à trouver.
 */

/** Adresse du dépôt GitHub (lien « code source » et « signaler une erreur »). */
export const REPOSITORY_URL = 'https://github.com/juniorsikely4-cell/apprendre-anglais';

/** Clé sous laquelle la progression est enregistrée dans le navigateur. */
export const STORAGE_KEY = 'apprendre-anglais';

/** Valeurs proposées dans les réglages. */
export const TEXT_SCALES = [0.9, 1, 1.15, 1.3];
export const DAILY_GOALS = [10, 20, 30, 50];
export const SPEECH_RATES = [0.7, 1];

/** Nombre de jours après lequel on rappelle d'exporter sa progression. */
export const EXPORT_REMINDER_DAYS = 14;

/**
 * Supabase (comptes, synchronisation, classement) : FACULTATIF.
 * Les deux valeurs viennent des variables d'environnement au moment de la
 * construction (fichier .env.local en local, « Variables » du dépôt GitHub
 * pour la mise en ligne). Sans elles, le site fonctionne sans comptes.
 * La clé est la clé PUBLIQUE (anon ou publishable) : elle est faite pour être
 * dans le navigateur, la sécurité repose sur les règles RLS de la base.
 * La clé secrète (service_role) ne doit JAMAIS apparaître ici.
 */
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';

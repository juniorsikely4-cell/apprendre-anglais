/**
 * Export et import de la progression dans un fichier JSON.
 *
 * Sans compte, c'est le seul moyen de :
 *   - garder une copie de secours (si le navigateur efface ses données) ;
 *   - transférer sa progression vers un autre appareil.
 */
import { migrate } from './migrations.js';

const APP_ID = 'apprendre-anglais';

/** Fabrique le contenu du fichier de sauvegarde. */
export function serializeBackup(state, now = new Date()) {
  return JSON.stringify({ app: APP_ID, exportedAt: now.toISOString(), data: state }, null, 2);
}

/**
 * Lit un fichier de sauvegarde et renvoie des données prêtes à l'emploi.
 * Lève une erreur avec un message en français si le fichier ne convient pas.
 */
export function parseBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("le fichier n'est pas au format JSON");
  }
  if (!parsed || parsed.app !== APP_ID || typeof parsed.data !== 'object' || parsed.data === null) {
    throw new Error("ce n'est pas une sauvegarde de ce site");
  }
  return migrate(parsed.data);
}

/** Nom de fichier proposé : progression-anglais-2027-01-03.json */
export function backupFileName(now = new Date()) {
  const date = now.toISOString().slice(0, 10);
  return `progression-anglais-${date}.json`;
}

/** Déclenche le téléchargement du fichier dans le navigateur. */
export function downloadBackup(state) {
  const blob = new Blob([serializeBackup(state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = backupFileName();
  document.body.append(link);
  link.click();
  link.remove();
  // On libère la mémoire un peu plus tard (certains navigateurs en ont besoin).
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

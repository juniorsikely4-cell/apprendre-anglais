/**
 * Dates « du jour » selon l'heure locale de l'utilisateur.
 *
 * Pourquoi ne pas utiliser toISOString() ? Elle donne la date en heure
 * universelle (UTC) : à 23 h 30 à Paris en hiver, il est déjà « demain » en
 * UTC. La série quotidienne serait alors faussée.
 */

/** Date locale au format AAAA-MM-JJ, par exemple « 2027-01-03 ». */
export function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Nombre de jours entiers entre deux clés AAAA-MM-JJ (b - a). */
export function daysBetween(keyA, keyB) {
  const toUtc = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(keyB) - toUtc(keyA)) / 86_400_000);
}

/** Ajoute des jours à une clé AAAA-MM-JJ : addDays('2027-01-31', 1) → '2027-02-01'. */
export function addDays(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  return localDateKey(new Date(y, m - 1, d + days));
}

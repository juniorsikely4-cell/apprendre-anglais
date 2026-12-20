/**
 * Application des réglages d'affichage à la page.
 *
 * Les réglages sont posés comme attributs sur la balise <html> :
 *   <html data-theme="dark" data-font="dyslexic" data-motion="reduce">
 * Le CSS (styles/themes.css et base.css) réagit à ces attributs. Le code
 * JavaScript n'a donc jamais à toucher aux couleurs ou aux polices.
 */
export function applySettings(settings, root = document.documentElement) {
  // Thème : « auto » suit le réglage clair/sombre de l'appareil.
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = settings.theme === 'auto' ? (prefersDark ? 'dark' : 'light') : settings.theme;
  root.dataset.theme = theme === 'dark' ? 'dark' : 'light';

  // Taille du texte : toutes les tailles du site sont en « rem », donc
  // relatives à cette valeur. Tout grandit ensemble, sans rien casser.
  root.style.setProperty('--text-scale', String(settings.textScale || 1));
  root.dataset.textSize = (settings.textScale || 1) > 1 ? 'large' : 'normal';

  root.dataset.font = settings.dyslexiaFont ? 'dyslexic' : 'default';

  // Animations : « auto » respecte le réglage « réduire les animations » du système.
  const systemReduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const reduce = settings.reducedMotion === 'off' || (settings.reducedMotion === 'auto' && systemReduce);
  root.dataset.motion = reduce ? 'reduce' : 'full';

  // Couleur de la barre du navigateur sur mobile.
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', root.dataset.theme === 'dark' ? '#0f1420' : '#2353a8');
}

/** Réapplique les réglages si l'utilisateur change le thème de son appareil. */
export function watchSystemPreferences(getSettings) {
  for (const query of ['(prefers-color-scheme: dark)', '(prefers-reduced-motion: reduce)']) {
    window.matchMedia(query).addEventListener('change', () => applySettings(getSettings()));
  }
}

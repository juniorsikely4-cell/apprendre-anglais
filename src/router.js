/**
 * Routeur : affiche la bonne page selon l'adresse.
 *
 * Les adresses utilisent un « # » : …/apprendre-anglais/#/lecon/voyage-03-hotel
 * Tout ce qui suit le # est géré par le navigateur SANS appel au serveur.
 * C'est indispensable sur GitHub Pages (qui ne sait pas rediriger les autres
 * adresses vers index.html) et pour le fonctionnement hors ligne.
 *
 * Accessibilité : à chaque changement de page, le titre de l'onglet change,
 * le focus clavier est placé sur le titre principal (h1) et un lecteur d'écran
 * annonce la nouvelle page.
 */

/**
 * Transforme un modèle d'adresse en expression régulière.
 *   '/lecon/:id' → reconnaît « /lecon/voyage-03-hotel » avec id = 'voyage-03-hotel'
 */
export function compileRoute(pattern) {
  const names = [];
  const regex = pattern
    .split('/')
    .map((part) => {
      if (part.startsWith(':')) {
        names.push(part.slice(1));
        return '([^/]+)';
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { regex: new RegExp(`^${regex}/?$`), names };
}

/** Cherche la route correspondant à un chemin. Renvoie { route, params } ou null. */
export function matchRoute(routes, path) {
  for (const route of routes) {
    route.compiled ??= compileRoute(route.path);
    const match = path.match(route.compiled.regex);
    if (match) {
      const params = {};
      route.compiled.names.forEach((name, i) => {
        params[name] = decodeURIComponent(match[i + 1]);
      });
      return { route, params };
    }
  }
  return null;
}

/** Chemin actuel, sans le # (« / » pour la page d'accueil). */
export function currentPath(hash = window.location.hash) {
  const path = hash.replace(/^#/, '').split('?')[0];
  return path === '' ? '/' : path;
}

/** Aller à une page depuis le code (ex. après un clic sur « Commencer »). */
export function navigate(path) {
  window.location.hash = path;
}

/** Fabrique un lien interne : href('/parcours') → '#/parcours'. */
export function href(path) {
  return `#${path}`;
}

/**
 * Démarre le routeur.
 * @param {object} options
 * @param {Array} options.routes liste de { path, load } où load() importe la page.
 * @param {object} options.notFound route utilisée si aucune ne correspond.
 * @param {HTMLElement} options.outlet élément où afficher les pages (<main>).
 * @param {Function} [options.onBeforeNavigate] appelée avant chaque changement de page (couper le son…).
 * @param {Function} options.onNavigate appelée après chaque affichage (menu actif…).
 * @param {Function} options.renderError affiche une erreur si une page plante.
 */
export function startRouter({ routes, notFound, outlet, announcer, appName, onBeforeNavigate, onNavigate, renderError }) {
  let cleanup = null;
  let navigationId = 0;
  let firstRender = true;

  async function render() {
    const id = ++navigationId;
    const path = currentPath();
    const found = matchRoute(routes, path) ?? { route: notFound, params: {} };

    onBeforeNavigate?.(path);
    // Laisse la page précédente se « ranger » (arrêter un son, un minuteur…).
    if (cleanup) {
      try {
        cleanup();
      } catch (error) {
        console.error(error);
      }
      cleanup = null;
    }

    outlet.setAttribute('aria-busy', 'true');
    let title = appName;
    try {
      const page = (await found.route.load()).default;
      const context = {
        params: found.params,
        path,
        onLeave(fn) {
          cleanup = fn;
        },
        /** Réaffiche la page actuelle (ex. après une connexion ou une déconnexion). */
        refresh: () => render(),
      };
      const node = await page.render(context);
      // Si l'utilisateur a déjà cliqué ailleurs pendant le chargement, on abandonne.
      if (id !== navigationId) return;
      outlet.replaceChildren(node);
      const pageTitle = typeof page.title === 'function' ? page.title(context) : page.title;
      title = pageTitle ? `${pageTitle} · ${appName}` : appName;
    } catch (error) {
      console.error(error);
      if (id !== navigationId) return;
      outlet.replaceChildren(renderError(error));
    }

    outlet.removeAttribute('aria-busy');
    document.title = title;
    window.scrollTo(0, 0);
    onNavigate?.(path);

    // Au premier affichage, on ne déplace pas le focus (l'utilisateur arrive
    // sur le site : le lien « Aller au contenu » reste le premier élément).
    if (!firstRender) {
      const heading = outlet.querySelector('h1');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
      announcer.textContent = title.split(' · ')[0];
    }
    firstRender = false;
  }

  window.addEventListener('hashchange', render);
  return render();
}

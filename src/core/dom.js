/**
 * Création d'éléments HTML en toute sécurité.
 *
 * Le site n'utilise JAMAIS innerHTML avec du contenu : si une leçon contenait
 * « <script>… », ce code serait exécuté (faille dite XSS). La fonction h()
 * crée les éléments un par un et insère les textes comme du texte brut :
 * un « <script> » s'affiche alors tel quel, sans danger.
 *
 * Exemple :
 *   h('button', { class: 'btn', onclick: save }, 'Enregistrer')
 *   → <button class="btn">Enregistrer</button> avec le clic branché.
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  let deferredValue;
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'value') {
      // Pour une liste déroulante, la valeur ne peut être choisie qu'une fois
      // les options ajoutées : on la règle à la fin.
      deferredValue = value;
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'class') {
      el.className = Array.isArray(value) ? value.filter(Boolean).join(' ') : value;
    } else if (key === 'style' && typeof value === 'object') {
      for (const [prop, v] of Object.entries(value)) el.style.setProperty(prop, v);
    } else if (key === 'dataset') {
      Object.assign(el.dataset, value);
    } else if (key === 'checked' || key === 'selected') {
      el[key] = Boolean(value);
    } else {
      el.setAttribute(key, value === true ? '' : value);
    }
  }
  append(el, children);
  if (deferredValue !== undefined) el.value = deferredValue;
  return el;
}

/** Ajoute des enfants : textes, éléments, tableaux (aplatis) ; ignore null/false. */
export function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return parent;
}

/** Vide un élément. */
export function clear(el) {
  el.replaceChildren();
  return el;
}

/**
 * Icône d'interface : un <span> coloré avec la couleur du texte, découpé à la
 * forme du fichier SVG (technique du « masque » CSS). L'icône prend donc
 * automatiquement la bonne couleur en mode clair comme en mode sombre.
 * Elle est décorative : le texte à côté porte le sens (aria-hidden).
 */
export function icon(path, extraClass = '') {
  return h('span', {
    class: ['icon', extraClass],
    'aria-hidden': 'true',
    style: { '--icon': `url("${import.meta.env.BASE_URL}${path}")` },
  });
}

/** Petit identifiant unique, pour relier un champ à son libellé (for/id). */
let counter = 0;
export function uid(prefix = 'id') {
  counter += 1;
  return `${prefix}-${counter}`;
}

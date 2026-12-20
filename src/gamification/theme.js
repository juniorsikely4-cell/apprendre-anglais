/**
 * Thèmes de couleur achetés dans la boutique.
 *
 * Les couleurs d'un thème sont dans content/gamification/shop.json, en
 * version claire et sombre. On les transforme en règles CSS qui remplacent
 * les variables --primary… de styles/tokens.css. Tout le site change donc
 * de couleur d'un coup, sans toucher au reste du CSS.
 *
 * Les contrastes de chaque thème sont vérifiés par npm run check:content.
 */
import { shopItem } from './rules.js';

const STYLE_ID = 'shop-theme';

/** Règles CSS d'un thème (exportée pour les tests). */
export function themeCss(item) {
  const vars = (c) => `--primary: ${c.primary}; --primary-hover: ${c.primaryHover}; --primary-soft: ${c.primarySoft}; --on-primary: ${c.onPrimary};`;
  const selector = `:root[data-shop-theme='${item.id}']`;
  return `${selector} { ${vars(item.colors.light)} }\n${selector}[data-theme='dark'] { ${vars(item.colors.dark)} }`;
}

/** Applique le thème équipé ('default' = couleurs d'origine). */
export function applyShopTheme(themeId, root = document.documentElement) {
  const item = themeId && themeId !== 'default' ? shopItem(themeId) : null;
  let style = document.getElementById(STYLE_ID);
  if (!item || item.type !== 'theme') {
    delete root.dataset.shopTheme;
    style?.remove();
    return;
  }
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.append(style);
  }
  style.textContent = themeCss(item);
  root.dataset.shopTheme = item.id;
}

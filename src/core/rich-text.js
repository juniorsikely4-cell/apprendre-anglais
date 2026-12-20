/**
 * Mise en forme minimale et SÛRE des textes en français des leçons.
 *
 * Syntaxe acceptée (inspirée de Markdown) :
 *   **gras**      *italique*      ~~barré~~ (pour montrer une erreur)
 *   - élément de liste   (ligne qui commence par « - »)
 *   ligne vide = nouveau paragraphe ; retour à la ligne simple = saut de ligne
 *
 * Tout le reste est affiché comme du texte brut : une balise HTML écrite
 * dans une leçon apparaît telle quelle et n'est jamais interprétée.
 *
 * Le travail se fait en deux temps :
 *   1. parseRichText() transforme le texte en une structure simple (testable
 *      sans navigateur) ;
 *   2. renderRichText() fabrique les éléments HTML à partir de cette structure.
 */
import { h } from './dom.js';

/* Gras en premier : « **mot** » ne doit pas être lu comme deux italiques. */
const INLINE_PATTERN = /(\*\*(.+?)\*\*|~~(.+?)~~|\*(.+?)\*)/;

/** Découpe une ligne en morceaux : texte, gras, italique, barré (imbrication possible). */
export function parseInline(text) {
  const parts = [];
  let rest = text;
  while (rest.length > 0) {
    const match = rest.match(INLINE_PATTERN);
    if (!match) {
      parts.push({ type: 'text', text: rest });
      break;
    }
    if (match.index > 0) parts.push({ type: 'text', text: rest.slice(0, match.index) });
    if (match[2] !== undefined) parts.push({ type: 'strong', children: parseInline(match[2]) });
    else if (match[3] !== undefined) parts.push({ type: 'del', children: parseInline(match[3]) });
    else parts.push({ type: 'em', children: parseInline(match[4]) });
    rest = rest.slice(match.index + match[0].length);
  }
  return parts;
}

/** Découpe un texte complet en paragraphes et listes. */
export function parseRichText(source = '') {
  const blocks = [];
  let paragraph = null;
  let list = null;
  const close = () => {
    paragraph = null;
    list = null;
  };
  for (const rawLine of String(source).replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (line === '') {
      close();
      continue;
    }
    if (line.startsWith('- ')) {
      paragraph = null;
      if (!list) {
        list = { type: 'ul', items: [] };
        blocks.push(list);
      }
      list.items.push(parseInline(line.slice(2).trim()));
    } else {
      list = null;
      if (!paragraph) {
        paragraph = { type: 'p', lines: [] };
        blocks.push(paragraph);
      }
      paragraph.lines.push(parseInline(line));
    }
  }
  return blocks;
}

function renderInline(parts) {
  return parts.map((part) => {
    if (part.type === 'text') return part.text;
    return h(part.type, {}, renderInline(part.children));
  });
}

/** Renvoie un fragment HTML prêt à être inséré dans la page. */
export function renderRichText(source) {
  const fragment = document.createDocumentFragment();
  for (const block of parseRichText(source)) {
    if (block.type === 'ul') {
      fragment.append(h('ul', {}, block.items.map((item) => h('li', {}, renderInline(item)))));
    } else {
      const children = [];
      block.lines.forEach((line, i) => {
        if (i > 0) children.push(h('br'));
        children.push(renderInline(line));
      });
      fragment.append(h('p', {}, children));
    }
  }
  return fragment;
}

/**
 * Barre de progression accessible.
 * Le pourcentage est aussi écrit en texte : l'information ne passe jamais
 * uniquement par la couleur ou la longueur de la barre.
 */
import { h } from '../core/dom.js';

export function progressBar({ value, max, label, showText = true }) {
  const safeMax = Math.max(1, max);
  const percent = Math.min(100, Math.round((value / safeMax) * 100));
  return h('div', { class: 'progress' },
    h('div', {
      class: 'progress__track',
      role: 'progressbar',
      'aria-label': label,
      'aria-valuemin': '0',
      'aria-valuemax': String(max),
      'aria-valuenow': String(Math.min(value, max)),
      'aria-valuetext': `${percent} %`,
    }, h('div', { class: 'progress__fill', style: { width: `${percent}%` } })),
    showText ? h('span', { class: 'progress__text' }, `${percent} %`) : null,
  );
}

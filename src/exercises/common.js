/**
 * Outils partagés par tous les types d'exercices.
 *
 * CONTRAT D'UN TYPE D'EXERCICE
 * Chaque fichier de ce dossier (mcq.js, gap-fill.js…) exporte par défaut une
 * fonction render(exercise, ctx) qui renvoie :
 *   {
 *     element,      // ce qu'il faut afficher
 *     giveUp(),     // facultatif : appelée par « Je ne sais pas » (montre la solution)
 *     focus(),      // facultatif : place le focus clavier au bon endroit
 *   }
 * Le contexte ctx fourni par le moteur (engine.js) contient :
 *   ctx.actions   : zone où placer le bouton « Vérifier » ;
 *   ctx.feedback  : zone où afficher la correction (lue par les lecteurs d'écran) ;
 *   ctx.complete(result) : à appeler UNE fois, quand l'exercice est corrigé,
 *                  avec { score: 0 à 1, success: true/false, skipped?: true,
 *                  answer?: texte ou liste de textes }. « answer » est ce que
 *                  l'élève a répondu : « Mes erreurs » le lui remontre.
 *   ctx.clearActions() : retire « Vérifier » et « Je ne sais pas » (utile
 *                  quand l'exercice attend une dernière action, comme une
 *                  auto-évaluation, avant d'appeler complete).
 *   ctx.lesson    : la leçon complète (pour le vocabulaire, par exemple).
 */
import { h, icon, uid } from '../core/dom.js';
import { renderRichText } from '../core/rich-text.js';
import { wordDiff } from '../core/answer-matcher.js';
import { t } from '../i18n/i18n.js';

/** Mélange une liste (algorithme de Fisher-Yates) sans modifier l'originale. */
export function shuffle(list, random = Math.random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Consigne de l'exercice : celle du JSON, sinon une consigne par défaut. */
export function instructionFor(exercise, defaultKey) {
  return exercise.instruction ?? t(`exercise.defaultInstructions.${defaultKey}`);
}

/** Bouton principal « Vérifier » (ou autre libellé). */
export function checkButton(onClick, label = t('exercise.check')) {
  return h('button', { class: 'btn btn--primary btn--large', type: 'button', onclick: onClick }, label);
}

/**
 * Message de correction : icône + texte (jamais la couleur seule), puis
 * détails éventuels. Le titre dit clairement juste / presque / faux.
 */
export function feedbackBox({ status, reason, children = [], explanation }) {
  const kind = { correct: 'success', almost: 'almost', wrong: 'error', skipped: 'error', info: 'info' }[status] ?? 'info';
  const iconName = { success: 'check', almost: 'check', error: 'x', info: 'info' }[kind];
  const title = {
    correct: t('exercise.correct'),
    almost: t('exercise.almost'),
    wrong: t('exercise.wrong'),
    skipped: t('exercise.skipped'),
    info: '',
  }[status];
  const reasonText = reason === 'typo' ? t('exercise.almostTypo') : reason === 'accents' ? t('exercise.almostAccents') : null;
  return h('div', { class: ['feedback', `feedback--${kind}`] },
    title ? h('p', { class: 'feedback__title' }, icon(`icons/ui/${iconName}.svg`), title, reasonText ? ` ${reasonText}` : '') : null,
    children,
    explanation ? h('div', { class: 'feedback__explanation rich-text' }, renderRichText(explanation)) : null,
  );
}

/** Ligne « Réponse attendue : … » en anglais ou en français. */
export function modelLine(label, text, lang) {
  return h('p', { class: 'feedback__model' }, h('strong', {}, label), ' ', h('span', { lang }, text));
}

/**
 * Affiche la différence mot à mot entre la réponse donnée et la réponse
 * attendue. Mots en trop barrés, mots manquants soulignés ; chaque marque a
 * aussi un texte caché pour les lecteurs d'écran.
 */
export function diffLine(given, expected, lang) {
  const parts = wordDiff(given, expected);
  if (parts.every((p) => p.kind === 'same')) return null;
  return h('div', {},
    h('p', { class: 'feedback__diff', lang },
      parts.map((part, i) => [
        i > 0 ? ' ' : '',
        part.kind === 'same'
          ? part.word
          : h(part.kind === 'extra' ? 'del' : 'ins', { class: `diff diff--${part.kind}` },
            h('span', { class: 'visually-hidden' }, part.kind === 'extra'
              ? `(${t('exercise.extraWord', { word: '' }).trim()} `
              : `(${t('exercise.missingWord', { word: '' }).trim()} `),
            part.word,
            h('span', { class: 'visually-hidden' }, ')')),
      ]),
    ),
    h('p', { class: 'feedback__legend' }, t('exercise.diffLegend')),
  );
}

/** Champ de saisie de texte avec son libellé. Entrée = valider. */
export function textField({ label, multiline = false, lang, onEnter, rows = 3 }) {
  const id = uid('answer');
  const input = h(multiline ? 'textarea' : 'input', {
    id,
    class: 'answer-input',
    type: multiline ? null : 'text',
    rows: multiline ? String(rows) : null,
    lang,
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    onkeydown: (event) => {
      // Entrée valide (Maj + Entrée ajoute une ligne dans une zone multiligne).
      if (event.key === 'Enter' && !event.shiftKey && onEnter) {
        event.preventDefault();
        onEnter();
      }
    },
  });
  const field = h('div', { class: 'field' }, h('label', { for: id }, label), input);
  return { field, input };
}

/**
 * Auto-évaluation à trois niveaux (utilisée sans micro : prononciation,
 * répétition). Renvoie un élément ; onChoose reçoit un score 1 / 0,5 / 0.
 */
export function selfAssessment(onChoose, question = t('exercise.selfAssess.question')) {
  const options = [
    { label: t('exercise.selfAssess.good'), score: 1, kind: 'good' },
    { label: t('exercise.selfAssess.medium'), score: 0.5, kind: 'medium' },
    { label: t('exercise.selfAssess.bad'), score: 0, kind: 'bad' },
  ];
  const group = h('div', { class: 'self-assess', role: 'group', 'aria-label': question },
    h('p', { class: 'self-assess__question' }, question),
    h('div', { class: 'button-row' },
      options.map((option) => h('button', {
        class: ['btn', 'btn--secondary', `self-assess--${option.kind}`],
        type: 'button',
        onclick: () => {
          for (const b of group.querySelectorAll('button')) b.disabled = true;
          onChoose(option.score);
        },
      }, option.label)),
    ),
  );
  return group;
}

/** Désactive tous les champs et boutons d'un élément (après correction). */
export function lock(element) {
  for (const el of element.querySelectorAll('input, textarea, select, button')) el.disabled = true;
}

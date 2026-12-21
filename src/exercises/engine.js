/**
 * Moteur d'exercices : enchaîne une série d'exercices dans une page.
 *
 * Pour chaque exercice :
 *   1. affiche la barre d'avancement et l'exercice (via le registre des types) ;
 *   2. ajoute « Je ne sais pas » (on n'est jamais bloqué) et, s'il existe, « Indice » ;
 *   3. attend que l'exercice appelle ctx.complete(result) ;
 *   4. prévient le reste du site (événement « exercise:answered ») ;
 *   5. affiche « Continuer ».
 *
 * « Deuxième chance » : à la fin d'une série, les exercices ratés sont
 * reproposés une fois. Cela aide à retenir, sans changer le score (seul le
 * premier passage compte).
 */
import { h, icon } from '../core/dom.js';
import { emit } from '../core/events.js';
import { cleanAnswer } from '../core/mistakes.js';
import { progressBar } from '../components/progress-bar.js';
import { t } from '../i18n/i18n.js';
import { stopSpeaking } from '../voice/tts.js';
import { RULES } from '../gamification/rules.js';
import { spendTokens } from '../gamification/rewards.js';
import { store } from '../storage/index.js';
import { stopListening } from '../voice/stt.js';
import { stopRecording } from '../voice/recorder.js';
import { EXERCISE_TYPES } from './registry.js';

/** Attend un clic sur un bouton (renvoie une promesse). */
function waitForClick(button) {
  return new Promise((resolve) => button.addEventListener('click', resolve, { once: true }));
}

/**
 * Affiche UN exercice et attend son résultat.
 * @returns {Promise<{success: boolean, score: number, skipped?: boolean}>}
 */
export function playExercise(container, exercise, { lesson, position, total, retry = false, counterText, overview, onResult }) {
  return new Promise((resolve) => {
    const actions = h('div', { class: 'exercise__actions' });
    // Zone lue automatiquement par les lecteurs d'écran à chaque correction.
    const feedback = h('div', { class: 'exercise__feedback', 'aria-live': 'polite' });
    const hintZone = h('div', { class: 'exercise__hint' });
    let completed = false;

    const ctx = {
      lesson,
      actions,
      feedback,
      clearActions() {
        actions.replaceChildren();
      },
      complete(result) {
        if (completed) return; // sécurité : un exercice ne se termine qu'une fois
        completed = true;
        const normalized = { success: Boolean(result.success), score: Math.max(0, Math.min(1, result.score ?? 0)), skipped: Boolean(result.skipped), mic: Boolean(result.mic), answer: cleanAnswer(result.answer) };
        // Le résultat est enregistré tout de suite (avant « Continuer ») : une
        // actualisation de la page à ce moment ne fera pas refaire l'exercice.
        onResult?.(normalized);
        stopSpeaking();
        stopListening();
        stopRecording();
        const continueButton = h('button', { class: 'btn btn--primary btn--large', type: 'button' },
          t('exercise.continue'), icon('icons/ui/arrow-right.svg'));
        actions.replaceChildren(continueButton);
        hintZone.replaceChildren();
        continueButton.focus({ preventScroll: true });
        continueButton.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        waitForClick(continueButton).then(() => resolve(normalized));
      },
    };

    const renderType = EXERCISE_TYPES[exercise.type];
    if (!renderType) {
      // Ne devrait pas arriver (le contenu est vérifié), mais on ne bloque pas.
      container.replaceChildren(h('p', {}, `Type d'exercice inconnu : ${exercise.type}`));
      resolve({ success: false, score: 0, skipped: true });
      return;
    }

    const instance = renderType(exercise, ctx);

    // « Je ne sais pas » : montre la solution, compte comme non réussi.
    if (instance.giveUp) {
      actions.append(h('button', {
        class: 'btn btn--ghost', type: 'button',
        onclick: () => instance.giveUp(),
      }, t('exercise.skip')));
    }

    // Indice payé en jetons (barème : content/gamification/rules.json).
    // Sans assez de jetons, un message l'explique : on peut toujours
    // répondre ou choisir « Je ne sais pas », rien n'est bloqué.
    const hintCost = RULES.costs.hint;
    const hintButton = exercise.hint
      ? h('button', {
        class: 'btn btn--ghost btn--small', type: 'button', 'aria-expanded': 'false',
        onclick: () => {
          if (!spendTokens(hintCost, 'hint')) {
            hintZone.replaceChildren(h('p', { class: 'hint hint--locked', role: 'status' },
              t('exercise.hintNotEnough', { cost: hintCost, tokens: store.get().stats.tokens })));
            return;
          }
          hintZone.replaceChildren(h('p', { class: 'hint' }, icon('icons/ui/lightbulb.svg'), h('strong', {}, `${t('exercise.hintTitle')} : `), exercise.hint));
          hintButton.setAttribute('aria-expanded', 'true');
          hintButton.disabled = true;
        },
      }, icon('icons/ui/lightbulb.svg'), t('exercise.hintWithCost', { cost: hintCost }))
      : null;

    container.replaceChildren(
      h('div', { class: 'exercise__progress' },
        overview ?? null,
        h('p', { class: 'exercise__counter' }, retry ? `${t('exercise.secondChance')} · ` : '', counterText ?? t('exercise.progress', { current: position, total })),
        progressBar({ value: position - 1, max: total, label: t('exercise.progressLabel'), showText: false }),
      ),
      h('div', { class: ['card', 'exercise', `exercise--${exercise.type}`], dataset: { exerciseId: exercise.id } },
        instance.element,
        hintButton ? h('div', { class: 'exercise__hint-row' }, hintButton, hintZone) : null,
        feedback,
        actions,
      ),
    );
    window.scrollTo(0, 0);
    // Téléphone : quand le clavier s'ouvre sur un champ de réponse, il peut
    // cacher le bouton « Vérifier ». On le ramène en vue une fois le clavier
    // affiché (le délai laisse au clavier le temps d'apparaître).
    container.querySelector('.exercise')?.addEventListener('focusin', (event) => {
      if (!event.target.matches('input:not([type=checkbox]):not([type=radio]), textarea')) return;
      setTimeout(() => {
        if (document.activeElement === event.target) actions.scrollIntoView({ block: 'nearest' });
      }, 350);
    });
    // Le focus va sur la consigne pour que le lecteur d'écran la lise, sauf si
    // l'exercice préfère un autre point de départ.
    const heading = container.querySelector('.exercise__instruction');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    } else {
      instance.focus?.();
    }
  });
}

/**
 * Joue une série d'exercices.
 * @param {HTMLElement} container
 * @param {object} options
 * @param {object} options.lesson         la leçon (contexte des exercices)
 * @param {Array}  options.exercises      les exercices à jouer
 * @param {boolean} [options.secondChance] reproposer les exercices ratés à la fin
 * @param {string} [options.phase]        'lesson' | 'checkpoint' | 'review' (transmis aux événements)
 * @returns {Promise<Array<{exercise, success, score, skipped}>>} résultats du PREMIER passage
 */
export async function runSequence(container, { lesson, exercises, secondChance = false, phase = 'lesson' }) {
  const results = [];
  for (let i = 0; i < exercises.length; i++) {
    const exercise = exercises[i];
    const result = await playExercise(container, exercise, { lesson, position: i + 1, total: exercises.length });
    results.push({ exercise, ...result });
    emit('exercise:answered', {
      lessonId: lesson.id, exerciseId: exercise.id, type: exercise.type, skills: exercise.skills ?? [],
      phase, firstTry: true, ...result,
    });
  }

  const failed = results.filter((r) => !r.success).map((r) => r.exercise);
  if (secondChance && failed.length) {
    const start = h('button', { class: 'btn btn--primary btn--large', type: 'button' }, t('exercise.continue'));
    container.replaceChildren(h('section', { class: 'card interlude' },
      h('h2', { tabindex: '-1' }, t('exercise.secondChance')),
      h('p', {}, t('exercise.secondChanceText')),
      start,
    ));
    container.querySelector('h2').focus();
    await waitForClick(start);
    for (let i = 0; i < failed.length; i++) {
      const result = await playExercise(container, failed[i], { lesson, position: i + 1, total: failed.length, retry: true });
      emit('exercise:answered', {
        lessonId: lesson.id, exerciseId: failed[i].id, type: failed[i].type, skills: failed[i].skills ?? [],
        phase, firstTry: false, ...result,
      });
    }
  }
  return results;
}

/** Score moyen d'une série, en pourcentage entier. */
export function scorePercent(results) {
  if (!results.length) return 0;
  return Math.round((results.reduce((sum, r) => sum + r.score, 0) / results.length) * 100);
}

/** Petit écran d'information entre deux séries (ex. avant le bilan). */
export async function interlude(container, { title, text, buttonLabel }) {
  const button = h('button', { class: 'btn btn--primary btn--large', type: 'button' }, buttonLabel);
  container.replaceChildren(h('section', { class: 'card interlude' },
    h('h2', { tabindex: '-1' }, title),
    text ? h('p', {}, text) : null,
    button,
  ));
  container.querySelector('h2').focus();
  await waitForClick(button);
}


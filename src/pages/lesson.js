/**
 * Page d'une leçon : objectifs, vocabulaire, dialogue, grammaire, puis accès
 * aux exercices.
 *
 * Les textes anglais portent l'attribut lang="en" : un lecteur d'écran les
 * lit alors avec une prononciation anglaise, et non française.
 * Chaque mot, exemple et réplique peut être écouté (synthèse vocale).
 */
import { REPOSITORY_URL } from '../config.js';
import { h, icon, uid } from '../core/dom.js';
import { assetUrl, getModule, loadLesson } from '../core/content.js';
import { renderRichText } from '../core/rich-text.js';
import { lessonStatus } from '../core/progress.js';
import { clearSession, unfinishedSession } from '../core/lesson-session.js';
import { audioButton, reportAudioFailure } from '../components/audio-button.js';
import { isTtsSupported, speakSequence, stopSpeaking } from '../voice/tts.js';
import { t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { store } from '../storage/index.js';
import notFound from './not-found.js';

/** Lien vers un ticket GitHub prérempli pour signaler une erreur. */
function reportUrl(lesson) {
  const params = new URLSearchParams({
    template: 'erreur-contenu.yml',
    title: `[Leçon] ${lesson.id} : `,
    lecon: lesson.id,
  });
  return `${REPOSITORY_URL}/issues/new?${params}`;
}

function vocabularySection(lesson) {
  return h('section', { class: 'lesson-section', 'aria-labelledby': 'vocab-title' },
    h('h3', { id: 'vocab-title' }, t('lesson.vocabulary')),
    h('ul', { class: 'vocab-grid' },
      lesson.vocabulary.map((word) => h('li', { class: 'card vocab' },
        word.image
          ? h('img', { class: 'vocab__image', src: assetUrl(word.image.src), alt: word.image.alt, width: 56, height: 56, loading: 'lazy' })
          : null,
        h('div', { class: 'vocab__body' },
          h('p', { class: 'vocab__en' }, h('span', { lang: 'en' }, word.en), ' ', audioButton(word.en.replace(/^…\s*/, ''), { lang: lesson.accent, audio: word.audio })),
          word.ipa ? h('p', { class: 'vocab__ipa' }, word.ipa) : null,
          h('p', { class: 'vocab__fr' }, word.fr),
          word.variant
            ? h('p', {}, h('span', { class: 'tag tag--info' }, word.variant === 'UK' ? t('lesson.variantUK') : t('lesson.variantUS')))
            : null,
          word.example
            ? h('p', { class: 'vocab__example' },
              h('span', { lang: 'en' }, word.example.en), ' ', audioButton(word.example.en, { lang: lesson.accent }),
              h('br'), h('span', { class: 'muted' }, word.example.fr))
            : null,
        ),
      )),
    ),
  );
}

function dialogueSection(dialogue, lessonAccent) {
  const speakers = Object.fromEntries(dialogue.speakers.map((s) => [s.id, s]));
  const listId = uid('dialogue');
  const list = h('ol', { class: 'dialogue', id: listId },
    dialogue.lines.map((line, i) => {
      // On alterne gauche/droite selon l'interlocuteur, comme une messagerie.
      const side = dialogue.speakers.findIndex((s) => s.id === line.speaker) % 2 === 0 ? 'left' : 'right';
      return h('li', { class: ['dialogue__line', `dialogue__line--${side}`], dataset: { index: i } },
        h('p', { class: 'dialogue__speaker' }, speakers[line.speaker]?.name ?? line.speaker),
        h('p', { class: 'dialogue__en' }, h('span', { lang: 'en' }, line.en), ' ',
          audioButton(line.en, { lang: speakers[line.speaker]?.accent ?? lessonAccent, gender: speakers[line.speaker]?.voice })),
        h('p', { class: 'dialogue__fr' }, line.fr),
        line.note ? h('p', { class: 'dialogue__note' }, icon('icons/ui/info.svg'), line.note) : null,
      );
    }),
  );

  // Traductions masquées par défaut : on essaie d'abord de comprendre seul.
  list.classList.add('dialogue--hide-fr');
  const toggle = h('button', {
    class: 'btn btn--secondary btn--small', type: 'button', 'aria-controls': listId, 'aria-pressed': 'false',
    onclick: () => {
      const hidden = list.classList.toggle('dialogue--hide-fr');
      toggle.setAttribute('aria-pressed', String(!hidden));
      toggle.textContent = hidden ? t('lesson.showTranslation') : t('lesson.hideTranslation');
    },
  }, t('lesson.showTranslation'));

  // « Écouter tout le dialogue » : chaque personnage avec sa voix ; la
  // réplique en cours de lecture est mise en évidence.
  const items = dialogue.lines.map((line) => ({
    text: line.en,
    lang: speakers[line.speaker]?.accent ?? lessonAccent,
    gender: speakers[line.speaker]?.voice,
  }));
  const playText = h('span', {}, t('voice.playDialogue'));
  let playing = false;
  const playAll = isTtsSupported()
    ? h('button', {
      class: 'btn btn--primary btn--small', type: 'button', 'aria-pressed': 'false',
      onclick: async () => {
        if (playing) {
          stopSpeaking();
          return;
        }
        playing = true;
        playAll.setAttribute('aria-pressed', 'true');
        playAll.replaceChildren(icon('icons/ui/stop.svg'), playText);
        playText.textContent = t('voice.stopDialogue');
        const lines = list.querySelectorAll('.dialogue__line');
        await speakSequence(items, {
          onFail: reportAudioFailure,
          onItem: (index) => lines.forEach((li, i) => {
            li.classList.toggle('is-speaking', i === index);
            if (i === index) li.scrollIntoView({ block: 'nearest' });
          }),
        });
        playing = false;
        playAll.setAttribute('aria-pressed', 'false');
        playAll.replaceChildren(icon('icons/ui/volume.svg'), playText);
        playText.textContent = t('voice.playDialogue');
      },
    }, icon('icons/ui/volume.svg'), playText)
    : null;

  return h('section', { class: 'lesson-section', 'aria-labelledby': 'dialogue-title' },
    h('h3', { id: 'dialogue-title' }, t('lesson.dialogue'), dialogue.title ? ` : ${dialogue.title}` : ''),
    h('p', { class: 'lead' }, dialogue.context),
    h('div', { class: 'button-row' }, playAll, toggle),
    list,
  );
}

function grammarSection(grammar) {
  return h('section', { class: 'lesson-section', 'aria-labelledby': 'grammar-title' },
    h('h3', { id: 'grammar-title' }, t('lesson.grammar'), ` : ${grammar.title}`),
    h('div', { class: 'card rich-text' }, renderRichText(grammar.explanation)),
    h('h4', {}, t('lesson.examples')),
    h('ul', { class: 'examples' },
      grammar.examples.map((ex) => h('li', {}, h('span', { lang: 'en', class: 'examples__en' }, ex.en), h('span', { class: 'muted' }, ex.fr))),
    ),
    grammar.pitfalls?.length
      ? h('div', { class: 'card card--warning' },
        h('h4', {}, t('lesson.pitfalls')),
        h('ul', {}, grammar.pitfalls.map((p) => h('li', {}, p))),
      )
      : null,
  );
}

export default {
  title: ({ params }) => params.title ?? t('notFound.title'),
  async render(context) {
    const lesson = await loadLesson(context.params.id);
    if (!lesson) return notFound.render(context, t('lesson.notFound'));
    context.params.title = lesson.title; // utilisé par title() pour l'onglet
    const module = getModule(lesson.module);

    // On retient la dernière leçon ouverte pour la proposer au tableau de bord.
    store.update((s) => {
      s.progress.lastLessonId = lesson.id;
    });

    const progress = store.get().progress.lessons[lesson.id] ?? {};
    const completed = lessonStatus(store.get(), lesson.id) === 'completed';
    const session = unfinishedSession(store.get(), lesson.id, lesson);

    // Bouton principal, en haut de page : commencer, reprendre où l'on en
    // était (même après une actualisation) ou refaire la leçon.
    let startLabel = completed ? t('lesson.restartExercises') : t('lesson.startExercises');
    let startPath = `/lecon/${lesson.id}/exercices`;
    let resumeNote = null;
    if (session) {
      startLabel = t('lesson.resume');
      startPath = session.mode === 'checkpoint' ? `/lecon/${lesson.id}/bilan` : startPath;
      resumeNote = session.phase === 'checkpoint'
        ? t('lesson.resumeCheckpoint', { current: session.results.checkpoint.length + 1, total: lesson.checkpoint.exercises.length })
        : session.phase === 'retry'
          ? t('exercise.resumeRetry')
          : t('lesson.resumeMain', { current: session.results.lesson.length + 1, total: lesson.exercises.length });
    }
    const start = h('section', { class: 'card lesson__cta', 'aria-labelledby': 'exercises-title' },
      h('h2', { id: 'exercises-title' }, t('lesson.practiceTitle')),
      h('p', {}, t('lesson.exercisesCount', { main: lesson.exercises.length, checkpoint: lesson.checkpoint.exercises.length })),
      resumeNote ? h('p', { class: 'tag tag--started' }, icon('icons/ui/clock.svg'), resumeNote) : null,
      completed
        ? h('p', { class: 'tag tag--completed' }, icon('icons/ui/check.svg'), t('lesson.completed', { score: progress.bestScore ?? 0 }))
        : null,
      h('a', {
        class: 'btn btn--primary btn--large', href: href(startPath),
        // « Refaire » repart de zéro : on oublie une éventuelle séance terminée.
        onclick: () => { if (!session) clearSession(lesson.id); },
      }, startLabel, icon('icons/ui/arrow-right.svg')),
    );

    return h('article', { class: 'page lesson', style: { '--module-color': module?.color ?? 'var(--primary)' } },
      h('p', { class: 'breadcrumb' },
        h('a', { href: href(`/parcours/${lesson.module}`) }, `← ${module?.title ?? t('map.title')}`)),
      h('header', { class: 'lesson__header' },
        h('h1', {}, lesson.title),
        h('p', { class: 'lesson__en', lang: 'en' }, lesson.titleEn),
        h('p', { class: 'tags' },
          h('span', { class: 'tag' }, t('lesson.level', { level: lesson.level })),
          h('span', { class: 'tag' }, icon('icons/ui/clock.svg'), t('lesson.duration', { count: lesson.duration })),
        ),
      ),

      h('section', { class: 'card objectives', 'aria-labelledby': 'objectives-title' },
        h('h2', { id: 'objectives-title' }, icon('icons/ui/target.svg'), t('lesson.objectives')),
        h('ul', {}, lesson.objectives.map((o) => h('li', {}, o))),
      ),
      start,

      h('h2', { class: 'lesson__sheet-title' }, t('lesson.sheetTitle')),
      h('p', { class: 'muted' }, t('lesson.sheetText')),
      vocabularySection(lesson),
      lesson.dialogue ? dialogueSection(lesson.dialogue, lesson.accent) : null,
      lesson.grammar ? grammarSection(lesson.grammar) : null,

      h('p', { class: 'lesson__report' },
        h('a', { href: reportUrl(lesson), rel: 'noopener', target: '_blank' }, icon('icons/ui/flag.svg'), t('lesson.reportError'),
          h('span', { class: 'visually-hidden' }, ' (nouvel onglet)'))),
    );
  },
};

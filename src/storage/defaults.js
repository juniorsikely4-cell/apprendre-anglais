/**
 * Forme de la progression enregistrée, avec ses valeurs de départ.
 *
 * Tout ce que le site retient d'un utilisateur se trouve dans cet unique
 * objet, enregistré en JSON dans le navigateur. Les sections encore inutilisées
 * (srs, inventory…) seront remplies pendant les phases 3 à 6 : les prévoir dès
 * maintenant évite des migrations inutiles.
 */

/** Numéro de version du format. À augmenter quand la forme change (voir migrations.js). */
export const CURRENT_VERSION = 1;

export function createDefaultState(now = new Date()) {
  return {
    version: CURRENT_VERSION,
    createdAt: now.toISOString(),

    /** Réglages d'affichage et d'apprentissage (page Profil). */
    settings: {
      theme: 'auto', // 'auto' | 'light' | 'dark'
      textScale: 1, // 0.9 | 1 | 1.15 | 1.3
      dyslexiaFont: false,
      reducedMotion: 'auto', // 'auto' | 'on' (animations activées) | 'off' (désactivées)
      accent: 'en-GB', // 'en-GB' | 'en-US'
      speechRate: 1, // 0.7 | 1
      voiceName: null, // nom de la voix choisie (null = choix automatique)
      speechRecognition: 'ask', // 'ask' (demander avant) | 'on' | 'off' : micro et reconnaissance vocale
      dailyGoal: 20, // XP par jour
    },

    profile: {
      pseudo: '',
      avatar: 'default',
    },

    /** Avancement dans les leçons. */
    progress: {
      // lessons[id] = { status: 'started' | 'completed', bestScore, attempts, startedAt, completedAt }
      lessons: {},
      lastLessonId: null,
      placement: null, // résultat du test de niveau (phase 3)
    },

    /** Compteurs de gamification (phase 5). */
    stats: {
      xp: 0,
      tokens: 0,
      dailyXp: {}, // { 'AAAA-MM-JJ': xp gagnés ce jour-là }
    },

    /** Série quotidienne (phase 5). */
    streak: {
      current: 0,
      best: 0,
      lastActiveDate: null,
      jokerWeek: null, // semaine où le joker a été utilisé
    },

    /** Répétition espacée des flashcards (phase 3). */
    srs: {
      cards: {}, // cards['lecon:mot'] = { box, due }
      mistakes: [], // exercices ratés à retravailler
    },

    /** Coffre : pièces de puzzle, badges, objets de la boutique (phase 5). */
    inventory: {
      puzzlePieces: {}, // { moduleId: [lessonId, …] }
      badges: [],
      items: [],
      equipped: { theme: 'default', avatar: 'default' },
    },

    meta: {
      lastExportAt: null,
      onboardingDone: false,
    },
  };
}

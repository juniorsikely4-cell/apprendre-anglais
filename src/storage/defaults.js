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
      // Test de niveau : { level: niveau estimé ou null, confirmed, recommended: { kind, id },
      //   date, scores, counts, skills } (voir core/placement.js, placementRecord)
      placement: null,
      session: null, // leçon en cours : exercice où reprendre (voir core/lesson-session.js)
      parked: {}, // autres leçons entamées, par leçon : même forme que session
    },

    /** Compteurs de gamification. */
    stats: {
      xp: 0,
      tokens: 0,
      dailyXp: {}, // { 'AAAA-MM-JJ': xp gagnés ce jour-là }
      counters: {}, // compteurs des badges : perfectLessons, cardsReviewed, mistakesResolved…
      chestOpenedOn: null, // date du dernier coffre du jour ouvert
    },

    /** Série quotidienne (voir gamification/streak.js). */
    streak: {
      current: 0,
      best: 0,
      lastActiveDate: null,
      jokerWeek: null, // semaine (« 2026-W52 ») où le joker gratuit a servi
      extraJokers: 0, // jokers achetés dans la boutique, pas encore utilisés
    },

    /** Répétition espacée des flashcards (phase 3). */
    srs: {
      cards: {}, // cards['lecon:mot'] = { box, due }
      mistakes: [], // exercices ratés à retravailler (forme : voir core/mistakes.js)
      resolved: {}, // erreurs corrigées : { 'lecon:exercice': date }, pour la synchronisation
    },

    /** Coffre : pièces de puzzle, badges, objets de la boutique. */
    inventory: {
      puzzlePieces: {}, // { moduleId: [lessonId, …] }
      completedPuzzles: [], // modules dont le puzzle est terminé
      badges: [], // [{ id, date }]
      items: [], // identifiants des articles achetés (thèmes, avatars)
      equipped: { theme: 'default' }, // l'avatar choisi est dans profile.avatar
    },

    /** Compte facultatif : synchronisation et classement. */
    account: {
      pendingActivities: [], // activités à envoyer au classement (file d'attente hors ligne)
      lastAvatar: null, // dernier avatar envoyé au classement
      lastSyncAt: null,
    },

    meta: {
      lastExportAt: null,
      onboardingDone: false,
      welcomeTokensGiven: false,
    },
  };
}

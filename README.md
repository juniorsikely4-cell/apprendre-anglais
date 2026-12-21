# Anglais pas à pas

Site **gratuit et open source** pour apprendre l'anglais quand on parle français, du niveau débutant (A1) au niveau avancé (C1). Il couvre l'anglais de voyage, de la vie quotidienne, de l'administration, du travail et de l'informatique.

- Fonctionne sur téléphone et sur ordinateur, **même hors ligne**, et s'installe comme une application.
- Sans publicité, sans achat. La progression reste sur l'appareil ; un compte **facultatif** permet de la synchroniser et d'apparaître au classement.
- Contenu pédagogique séparé du code : **ajouter une leçon = ajouter un fichier JSON** (voir [CONTRIBUTING.md](CONTRIBUTING.md)).

## État du projet

| Phase | Contenu | État |
|---|---|---|
| 1 | Cahier des charges, arborescence, schéma JSON ([docs](docs/PHASE-1-CAHIER-DES-CHARGES.md)) | ✅ |
| 2 | Socle : structure, design, navigation, stockage local, PWA | ✅ |
| 3 | Moteur d'exercices (tous les types), révision Leitner, « mes erreurs » | ✅ |
| 4 | Voix : synthèse, reconnaissance vocale avec score, enregistrement, mode sans micro | ✅ |
| 5 | Gamification : XP et niveaux, jetons, série avec joker, puzzles, coffre, badges, boutique | ✅ |
| 6 | Comptes Supabase (lien magique), synchronisation, classement | ✅ |
| 7 | Contenu : modules Bases et Voyage complets (16 leçons), test de niveau adaptatif | ✅ |
| 8 | Accessibilité WCAG 2.1 AA, tests de bout en bout, documentation | ✅ |

## Lancer le site sur son ordinateur

Prérequis : [Node.js](https://nodejs.org) version 22 ou plus récente.

```bash
npm install        # installe les outils (une seule fois)
npm run dev        # lance le site sur http://localhost:5173/apprendre-anglais/
```

Le site se recharge tout seul à chaque modification d'un fichier, leçons comprises.

### Autres commandes

| Commande | Rôle |
|---|---|
| `npm run check:content` | Vérifie toutes les leçons et tous les modules (format et cohérence) |
| `npm test` | Lance les tests unitaires (quelques secondes) |
| `npm run test:e2e` | Lance les tests dans un vrai navigateur : parcours, hors ligne, accessibilité (environ 2 minutes ; la première fois : `npx playwright install chromium`) |
| `npm run build` | Vérifie le contenu puis construit le site final dans `dist/` |
| `npm run preview` | Affiche le site construit, avec le mode hors ligne (http://localhost:4173/apprendre-anglais/) |

> Le mode hors ligne (service worker) n'est actif qu'avec `npm run build` puis `npm run preview`, pas avec `npm run dev`.

## Publication sur GitHub Pages

La publication est automatique à chaque modification de la branche `main` (fichier [.github/workflows/deploy.yml](.github/workflows/deploy.yml)).

À faire **une seule fois** dans le dépôt GitHub :

1. **Settings > Pages > Build and deployment > Source** : choisir **GitHub Actions**.
2. Le dépôt doit être **public** : GitHub Pages n'est pas disponible pour un dépôt privé avec un compte gratuit.

Le site est ensuite en ligne à l'adresse `https://<compte>.github.io/apprendre-anglais/`.

### Comptes et classement (facultatif)

Ils reposent sur le plan gratuit de Supabase. Le guide pas à pas est dans
[supabase/LISEZMOI.md](supabase/LISEZMOI.md) : exécuter un script SQL, régler
l'adresse du site, puis ajouter deux **Variables** (`VITE_SUPABASE_URL` et
`VITE_SUPABASE_ANON_KEY`) dans GitHub. Sans elles, le site fonctionne sans comptes.

## Organisation des fichiers

```
supabase/          base de données des comptes (script SQL, tests, guide)
content/           le contenu pédagogique (licence CC BY-SA 4.0)
  modules/         un fichier par parcours (bases.json, voyage.json…)
  lessons/         un fichier par leçon (voyage-03-hotel.json…)
  activities/      activités courtes B1 à C1, proposées après le test de niveau
  home/            phrases du mini-exercice de l'accueil
  placement/       questions du test de niveau
  gamification/    barèmes : XP, jetons, badges, boutique
  schemas/         description du format attendu (JSON Schema)
public/            fichiers copiés tels quels : icônes, images, puzzles
src/
  main.js          point d'entrée : démarre tout le reste
  router.js        navigation entre les pages (adresses avec #)
  config.js        réglages généraux
  core/            outils communs : création d'éléments, contenu, dates…
  components/      éléments réutilisables : menu, notifications, barre de progression…
  pages/           une page du site par fichier
  storage/         enregistrement de la progression, export et import
  i18n/fr.json     tous les textes de l'interface
  styles/          apparence (couleurs dans tokens.css)
scripts/           vérification du contenu, plugin de découverte des leçons
tests/unit/        tests unitaires (Vitest)
tests/e2e/         tests dans un navigateur et audit d'accessibilité (Playwright, axe-core)
docs/              cahier des charges, accessibilité, guide de maintenance, suivi des relectures
```

## Voix et micro selon le navigateur

Tout est gratuit et fourni par le navigateur (aucune API payante) :

| Navigateur | Lecture à voix haute | Reconnaissance vocale (score) | S'enregistrer |
|---|---|---|---|
| Chrome, Edge (ordinateur, Android) | ✅ | ✅ (en ligne, via Google ou Microsoft) | ✅ |
| Safari (iPhone, iPad, Mac) | ✅ | ✅ (via Apple) | ✅ |
| Firefox | ✅ | ❌ → mode sans micro | ✅ |

- La reconnaissance vocale n'est utilisée qu'après l'accord de l'utilisateur (réglable dans le Profil).
- Sans micro, chaque exercice oral reste faisable : écouter, répéter, s'enregistrer, se réécouter, s'auto-évaluer (ou dictée).
- Les enregistrements restent sur l'appareil. Pour tester le micro en local, utilisez `http://localhost` (le micro exige localhost ou HTTPS).

## Accessibilité

Le site vise le niveau **WCAG 2.1 AA** : navigation complète au clavier,
lecteurs d'écran, contrastes vérifiés en thème clair et sombre, textes
agrandissables, police adaptée à la dyslexie, animations réductibles, et un
mode sans micro pour chaque exercice oral. Un audit automatique (axe-core)
tourne sur chaque page à chaque modification. Détails, limites connues et
vérifications manuelles : [docs/ACCESSIBILITE.md](docs/ACCESSIBILITE.md).

## Entretenir le projet

Mettre à jour les outils, ajouter du contenu, comprendre une erreur de la CI,
restaurer une version : voir [docs/MAINTENANCE.md](docs/MAINTENANCE.md).

## Choix techniques

- **JavaScript sans framework** (modules ES) et **Vite** pour le développement et la construction.
- **vite-plugin-pwa** (Workbox) : application installable, fonctionnement hors ligne.
- **localStorage** avec un numéro de version et des migrations : la progression survit aux mises à jour du site.
- **Ajv** : validation du contenu avec des messages en français.
- **Vitest** : tests unitaires ; **Playwright** et **axe-core** : tests dans un navigateur et audit d'accessibilité.
- **Supabase** (facultatif, plan gratuit) : comptes par lien magique, synchronisation, classement ; règles RLS et calcul des XP côté serveur.
- Polices **Atkinson Hyperlegible** et **OpenDyslexic**, hébergées avec le site (aucun appel à un service externe).
- Sécurité : aucun contenu n'est inséré comme HTML, et une politique de sécurité du contenu (CSP) bloque tout script externe.

Le détail et la justification de chaque choix se trouvent dans [docs/PHASE-1-CAHIER-DES-CHARGES.md](docs/PHASE-1-CAHIER-DES-CHARGES.md).

## Licences

- Code : [MIT](LICENSE)
- Contenu pédagogique : [CC BY-SA 4.0](LICENSE-CONTENT.md)

# Guide de maintenance

Ce guide s'adresse à la personne qui entretient le site, même débutante.
Chaque tâche courante est décrite pas à pas.

## Le circuit d'une modification

1. Travailler sur une **branche** (pas directement sur `main`).
2. Pousser la branche sur GitHub : l'onglet **Actions** lance
   « Vérifications » (tests unitaires, contenu, construction, tests dans le
   navigateur et accessibilité).
3. Si tout est vert, fusionner dans `main` (ou ouvrir une pull request).
4. Chaque modification de `main` publie automatiquement le site
   (« Publier sur GitHub Pages »), en deux minutes environ.

Les visiteurs reçoivent la nouvelle version à leur prochaine visite : un
message « Une nouvelle version du site est disponible » leur propose de recharger.

## Ajouter ou corriger du contenu

- **Une leçon** : un fichier JSON dans `content/lessons/`, voir
  [CONTRIBUTING.md](../CONTRIBUTING.md). Aucune ligne de code à toucher.
- **Une question du test de niveau** : `content/placement/questions.json`.
- **Un badge, un objet de la boutique, un barème** : `content/gamification/`.
- **Une activité courte** (proposée après le test de niveau) :
  `content/activities/`. Elle s'affiche tant qu'aucune leçon n'est publiée à
  son niveau ; publier une leçon B1 suffit à changer le conseil du test.
- **Une phrase du mini-exercice de l'accueil** : `content/home/mini-exercises.json`.
- **Un texte de l'interface** (bouton, message) : `src/i18n/fr.json` ; pages
  « À propos » et « Confidentialité » : `src/i18n/fr-pages.json`.

Avant de pousser : `npm run check:content` puis `npm test`. Les messages
d'erreur sont en français et donnent le fichier et l'endroit exact.

## Comprendre un échec de la CI

Dans **Actions**, ouvrez l'exécution en rouge, puis l'étape en rouge :

| Étape en échec | Cause probable | Que faire |
|---|---|---|
| Vérification du contenu | Une leçon ne respecte pas le format | Lire le message `✖ content/lessons/…` et corriger le fichier |
| Tests unitaires | Une fonction ne fait plus ce qui est attendu, ou une réponse d'exercice est mal écrite | Le nom du test et la ligne indiquent quoi corriger ; `npm test` en local |
| Tests de bout en bout et accessibilité | Une page a un problème d'accessibilité ou un parcours ne marche plus | Télécharger l'artefact **rapport-tests-navigateur** en bas de la page, ouvrir `index.html` : chaque échec a une capture et une trace |
| Publier | GitHub Pages mal réglé | **Settings > Pages > Source : GitHub Actions** |

Pour reproduire en local : `npm run test:e2e` (la première fois :
`npx playwright install chromium`). Pour un seul test :
`npx playwright test -g "mot du titre du test"`.

## Tests sur WebKit (Safari d'iPhone)

La CI joue les tests marqués `@essentiel` sur WebKit, en émulation d'iPhone
(projet `iphone-webkit` de `playwright.config.js`). En local :
`npx playwright install webkit`, puis `WEBKIT=1 npm run test:e2e`.

Cette émulation n'est pas un vrai iPhone : pas de vraie synthèse vocale, pas
de micro, pas de clavier virtuel. Avant une version importante, vérifiez à la
main sur un iPhone réel : une leçon complète, le micro (accepté puis refusé),
l'installation sur l'écran d'accueil et le hors-ligne.

## Mesurer les performances

Mesurez toujours la version construite (`npm run build`), avec un profil
mobile, une première visite sans cache, puis une visite de retour. Séparez
l'écran initial du téléchargement du service worker (précache) : ce dernier
se fait en arrière-plan. Les gros postes connus : la police OpenDyslexic
(≈ 230 Ko, mise en cache seulement si le réglage est activé) et la
bibliothèque Supabase (chargée seulement pour les comptes).

## Mettre à jour les outils (une fois par trimestre environ)

```bash
npm outdated          # liste ce qui peut être mis à jour
npm update            # mises à jour sans changement majeur (sans risque)
npm test && npm run build && npm run test:e2e
```

Si tout passe, poussez la branche. Pour une version **majeure** (le premier
chiffre change, par exemple Vite 8 → 9), lisez d'abord ses notes de version
et faites-la seule, sur sa propre branche.

`npm audit` signale les failles connues dans les dépendances. La plupart ne
concernent que les outils de développement, qui ne sont pas publiés avec le
site.

## Comptes et classement (Supabase)

- Guide d'installation : [supabase/LISEZMOI.md](../supabase/LISEZMOI.md).
- **Projet en pause** (plan gratuit, après 7 jours sans visite) : un e-mail
  vous prévient ; tableau de bord Supabase > **Restore project**. Le site
  continue de fonctionner sans compte pendant ce temps.
- **Modifier la base** : ne jamais modifier un ancien fichier de
  `supabase/migrations/`. Ajouter un nouveau fichier (`002_…sql`), le tester
  en local (voir le guide), puis l'exécuter dans le **SQL Editor**.
- **Une personne demande la suppression de ses données** : elle peut le faire
  elle-même (page Compte). Sinon : **Authentication > Users**, supprimer
  l'utilisateur ; ses données suivent automatiquement.
- **Clé compromise** : seule la clé publique est dans le site, elle n'est pas
  secrète. Si la clé `service_role` a fuité : **Project Settings > API >
  Roll / Regenerate** immédiatement.

## Revenir à une version précédente

Si une publication casse le site :

1. Onglet **Actions** > « Publier sur GitHub Pages » > choisir une exécution
   réussie plus ancienne > **Re-run all jobs** : l'ancienne version est
   republiée.
2. Ensuite, corriger tranquillement sur une branche, ou annuler le commit
   fautif : `git revert <identifiant du commit>` puis pousser sur `main`.

## Données des visiteurs

La progression est dans le navigateur de chaque visiteur (localStorage), avec
un numéro de version. Si vous changez la **forme** des données enregistrées
(`src/storage/defaults.js`), ajoutez une **migration** dans
`src/storage/migrations.js` et augmentez `CURRENT_VERSION` (dans `defaults.js`) : sinon, les
visiteurs existants pourraient perdre leur progression. Un simple ajout de
champ ne demande rien : les valeurs par défaut sont complétées
automatiquement.

## Où regarder quand…

| Je veux… | Fichier |
|---|---|
| changer une couleur | `src/styles/tokens.css` |
| changer un texte de l'interface | `src/i18n/fr.json` |
| ajouter une page | `src/pages/` + la liste `routes` dans `src/main.js` |
| ajouter un type d'exercice | `src/exercises/` + `content/schemas/lesson.schema.json` |
| changer les points gagnés | `content/gamification/rules.json` |
| changer ce qui est mis en cache hors ligne | `vite.config.js` (section `workbox`) |

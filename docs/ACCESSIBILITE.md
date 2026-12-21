# Accessibilité

Objectif : **WCAG 2.1 niveau AA** (le référentiel utilisé en France par le
RGAA). Ce document décrit ce qui est en place, comment c'est vérifié, et les
limites connues. Il sert aussi de déclaration d'accessibilité.

## État de conformité

**Partiellement conforme**, au sens où aucun audit humain complet n'a encore
été réalisé. Toutes les pages passent sans erreur l'audit automatique
axe-core (WCAG 2.1 A et AA), en thème clair et en thème sombre, sur mobile et
sur ordinateur. Les vérifications manuelles décrites plus bas ont été faites
pendant le développement, mais pas par une personne qui utilise elle-même un
lecteur d'écran au quotidien : c'est le prochain pas souhaitable.

Pour signaler un problème : ouvrez un ticket sur le dépôt GitHub (onglet
**Issues**), en indiquant la page, le navigateur et, le cas échéant, l'outil
d'assistance utilisé. Nous cherchons à répondre sous deux semaines.

## Ce qui est en place

### Navigation et structure
- Lien « Aller au contenu » en premier élément au clavier.
- À chaque changement de page : le titre de l'onglet change, le focus va sur
  le titre principal (h1) et le changement est annoncé aux lecteurs d'écran.
- Repères de page (`header`, `nav`, `main`, `footer`), titres hiérarchisés.
- Tout se fait au clavier : exercices (y compris « remettre dans l'ordre »
  et « associer », par boutons et non par glisser-déposer), onglets du
  classement (flèches gauche et droite), boîtes de dialogue (focus piégé,
  touche Échap).
- Focus toujours visible (contour épais, contrasté dans les deux thèmes).

### Lecture et compréhension
- Langue déclarée : la page est en français (`lang="fr"`) et chaque contenu
  anglais porte `lang="en"`, pour que les lecteurs d'écran le prononcent
  correctement.
- Questions des exercices dans des `fieldset` avec `legend` ; chaque champ a
  une étiquette ; les erreurs et les résultats sont annoncés (`role="status"`).
- Les corrections ne reposent jamais sur la couleur seule : icône et texte
  (« Correct », « Votre choix », « Bonne réponse »).
- Toutes les images ont un texte de remplacement (obligatoire dans le format
  des leçons, vérifié par `npm run check:content`) ; les icônes décoratives
  sont masquées aux lecteurs d'écran.

### Vision
- Contrastes d'au moins 4,5:1 pour le texte, vérifiés automatiquement, y
  compris pour les thèmes de la boutique (refusés par `check:content` s'ils
  sont insuffisants) et les couleurs des modules.
- Thème clair, sombre, ou celui de l'appareil.
- Quatre tailles de texte ; police **Atkinson Hyperlegible** par défaut et
  **OpenDyslexic** au choix.
- Affichage sans défilement horizontal sur un écran de 320 px de large
  (équivalent d'un zoom à 400 %), y compris avec le texte au maximum.

### Audition et parole
- Chaque audio a son texte (dialogues, transcriptions des écoutes,
  phrases des dictées après correction).
- Test de niveau : une question à écouter peut être remplacée ou lue, sans
  pénalité ; si la synthèse vocale est absente ou échoue, c'est proposé d'office.
- Chaque exercice oral a une alternative **sans micro** : écouter, répéter,
  s'enregistrer, s'auto-évaluer, ou une dictée. Le micro n'est jamais exigé.

### Mouvement et temps
- Animations désactivées si l'appareil le demande (`prefers-reduced-motion`)
  ou depuis le profil.
- Aucun exercice chronométré ; les notifications restent jusqu'à leur
  fermeture ou s'effacent sans faire perdre d'information.

## Comment c'est vérifié

| Vérification | Outil | Quand |
|---|---|---|
| Règles WCAG 2.1 A et AA sur 20 pages × 2 thèmes × 2 tailles d'écran | axe-core (`tests/e2e/accessibilite.spec.js`) | À chaque modification (CI) |
| Pas de défilement horizontal à 320 px, et avec le texte agrandi | Playwright | À chaque modification (CI) |
| Focus après navigation, lien d'évitement | Playwright (`tests/e2e/parcours.spec.js`) | À chaque modification (CI) |
| Textes de remplacement, contrastes des thèmes et des modules | `npm run check:content` | À chaque construction |

Un audit automatique ne détecte qu'une partie des problèmes (environ un tiers
selon les études). Avant une version importante, faire aussi les
**vérifications manuelles** ci-dessous.

## Vérifications manuelles (liste à suivre)

1. **Clavier seul** (débrancher la souris) : faire une leçon complète, le
   test de niveau, une révision de cartes, un achat dans la boutique, changer
   un réglage. Le focus doit toujours être visible et ne jamais se perdre.
2. **Lecteur d'écran** : NVDA (gratuit, Windows) avec Firefox ou Chrome,
   VoiceOver (Mac, iPhone) avec Safari, TalkBack (Android) avec Chrome.
   Vérifier que les consignes, les réponses, les corrections et les
   changements de page sont annoncés, et que l'anglais est lu avec une voix
   anglaise.
3. **Zoom à 200 %** dans le navigateur, puis texte au maximum dans le profil.
4. **Mode sombre** et **contraste élevé** de Windows.
5. **Sans micro** : refuser l'accès au micro et vérifier que chaque exercice
   oral reste faisable.

## Limites connues

- Les **voix** dépendent du navigateur et du système : certaines sont peu
  naturelles, et Firefox ne propose pas de reconnaissance vocale (le mode sans
  micro prend le relais).
- Les **images OpenMoji** des exercices d'association sont décrites par leur
  texte de remplacement, mais l'exercice « associer un mot à une image » reste
  par nature plus difficile sans la vue : le même vocabulaire est aussi
  travaillé par d'autres exercices de la leçon.
- Aucun test n'a encore été mené avec des utilisateurs en situation de
  handicap.

# Phase 1 : cahier des charges, arborescence et schéma JSON

> Projet : site gratuit et open source pour apprendre l'anglais, du niveau A1 au niveau C1, destiné aux francophones.
> Statut : **en attente de validation**. Rien n'est codé tant que ce document n'est pas validé.

| Fait | En cours | Reste à faire |
|---|---|---|
| Phase 1 : reformulation, risques, améliorations, arborescence, schémas JSON, leçon exemple validée automatiquement | Ta validation et tes réponses aux questions de la section 7 | Phases 2 à 8 |

---

## 1. Le projet reformulé

Une **application web progressive** (PWA) statique, hébergée gratuitement sur GitHub Pages :

- **Contenu séparé du code.** Chaque leçon est un fichier JSON. Au moment de la construction, Vite trouve seul tous les fichiers de `content/lessons/`. Ajouter une leçon revient donc à ajouter un fichier, puis à pousser le commit.
- **Huit parcours**, de A1 à C1. Chaque leçon suit la même structure : objectifs, vocabulaire avec audio, dialogue modèle, point de grammaire expliqué en français, exercices et mini-bilan.
- **Onze types d'exercices**, tous déclarés en JSON et corrigés par un même moteur. La correction des réponses écrites est tolérante.
- **La voix vient du navigateur** : `speechSynthesis` pour la lecture, `SpeechRecognition` pour la prononciation. Un mode de secours est toujours prévu, et le micro ne bloque jamais la progression.
- **La gamification ne coûte jamais d'argent réel** : jetons, XP, série quotidienne avec joker, puzzles, coffre, boutique, badges et classement.
- **Sans compte, tout fonctionne** : la progression est stockée sur l'appareil, avec export et import. Le compte est facultatif (Supabase gratuit) et sert à synchroniser la progression et à apparaître au classement.
- **Accessibilité WCAG 2.1 AA**, interface en français, contenu en anglais. Licence MIT pour le code, CC BY-SA 4.0 pour le contenu.

---

## 2. Choix techniques et leur raison

| Choix | Pourquoi |
|---|---|
| **JavaScript sans framework** (modules ES) | C'est ta demande. Pour une application de cette taille, un petit routeur et quelques fonctions de rendu suffisent. Il n'y a ni dépendance lourde à mettre à jour, ni concept supplémentaire à apprendre. |
| **Vite** | Serveur de développement instantané, et construction optimisée pour la production. Sa fonction `import.meta.glob('/content/lessons/*.json')` découvre les leçons automatiquement : c'est elle qui permet d'ajouter une leçon sans toucher au code. |
| **Routeur par « hash »** (`/#/lecon/voyage-03-hotel`) | GitHub Pages ne sait pas rediriger les adresses inconnues vers `index.html`. Avec des adresses classiques (`/lecon/…`), recharger une page donnerait une erreur 404. Le `#` évite ce problème et fonctionne aussi hors ligne. |
| **vite-plugin-pwa** (basé sur Workbox, de Google) | Génère le service worker et le manifeste. Toutes les leçons sont mises en cache dès la première visite. Écrire un service worker à la main est une source fréquente de bugs de cache. |
| **localStorage**, avec un numéro de version et des migrations | La progression d'un utilisateur pèse quelques dizaines de Ko, bien en dessous de la limite d'environ 5 Mo. localStorage est bien plus simple qu'IndexedDB. Le numéro de version permet de faire évoluer le format sans perdre les données. |
| **Ajv** (validation JSON Schema) | Vérifie chaque leçon à chaque commit et affiche les erreurs en français. Une leçon mal écrite ne peut pas casser le site en ligne. |
| **Vitest** | Tests du correcteur de réponses, des calculs de série, de la répétition espacée, etc. Même syntaxe que Jest, et intégré à Vite. |
| **Playwright + axe-core** | Tests dans un vrai navigateur, plus un audit d'accessibilité automatique (phase 8). |
| **@supabase/supabase-js** | Client officiel, chargé seulement quand l'utilisateur ouvre la page « Compte » ou « Classement » (phase 6). |
| **Leitner à 5 boîtes** pour les flashcards (révision après 1, 2, 4, 8 et 16 jours) | Facile à comprendre, à expliquer et à maintenir. SM-2 est un peu plus efficace mais plus opaque pour un débutant. Le format de stockage permettra de passer à SM-2 plus tard. |
| **Polices auto-hébergées** : Atkinson Hyperlegible (par défaut) et OpenDyslexic (option) | Les deux sont sous licence libre (SIL OFL). Elles sont hébergées sur le site, sans appel à Google Fonts : rien à déclarer côté RGPD, et elles fonctionnent hors ligne. |
| **Images de vocabulaire OpenMoji** (CC BY-SA 4.0) et **puzzles en SVG maison** | Leur licence est la même que celle du contenu, donc parfaitement compatible. Le SVG est léger et net sur tous les écrans. |

---

## 3. Risques et limites techniques (à connaître avant de commencer)

### 3.1 Bloquants ou structurants

1. **Un dépôt ne publie qu'un seul site GitHub Pages.** Le dépôt `tssr-formation` publie déjà TSSR Formation via `.github/workflows/pages.yml`. Si le site d'anglais y est ajouté tel quel, les deux workflows se remplaceront mutuellement. Ma recommandation est de **créer un dépôt dédié** (voir la question 1 de la section 7).
2. **E-mails de connexion Supabase.** Le service d'e-mail intégré à Supabase n'envoie les e-mails qu'aux membres de l'équipe du projet, avec très peu d'envois par heure. Pour que n'importe qui reçoive un lien magique, il faut brancher un **SMTP gratuit** : Brevo (300 e-mails par jour) ou Resend (100 par jour). Cela se configure dans le tableau de bord, sans coût. Je te guiderai en phase 6.
3. **Un projet Supabase gratuit est mis en pause après 7 jours sans activité.** Le classement devient alors indisponible jusqu'à ce qu'on le réactive. Parade prévue : un workflow GitHub Actions planifié qui fait une requête légère deux fois par semaine. Attention, GitHub désactive lui-même les workflows planifiés après 60 jours sans commit dans le dépôt. En cas de pause, le site continue de fonctionner, seul le classement affiche « indisponible ».

### 3.2 Voix

4. **La reconnaissance vocale n'est pas disponible partout.** Elle fonctionne dans Chrome, Edge et Safari (y compris sur iPhone, avec des limites), mais **pas dans Firefox**. Dans Chrome, l'audio est envoyé aux serveurs de Google pour être transcrit : il faut donc une connexion, et la page de confidentialité doit le dire. L'exercice de prononciation ne fonctionne donc pas hors ligne. Mode de secours : écoute, enregistrement de sa propre voix (qui reste sur l'appareil), puis auto-évaluation.
5. **Le score de prononciation est indicatif.** Il compare *ce que le moteur a compris* au texte attendu, pas les sons eux-mêmes. Le moteur corrige parfois de lui-même vers un mot plausible : il peut être indulgent avec un accent marqué, ou trébucher sur un nom propre. Le site le présentera comme « score de compréhension par la machine ».
6. **Les voix de synthèse varient selon l'appareil.** Leur qualité est très inégale, et certaines voix de Chrome sur ordinateur passent par le réseau. Le site choisit automatiquement la meilleure voix disponible pour l'accent demandé. Le schéma prévoit aussi un champ `audio` (MP3 facultatif) pour remplacer la synthèse plus tard, si quelqu'un enregistre des voix réelles.

### 3.3 Correction et pédagogie

7. **Corriger un texte long sans IA est impossible de façon fiable.** Il y a mille façons justes de traduire un paragraphe. Une phrase courte est corrigée automatiquement. Pour un paragraphe ou un courrier, le site **détecte des points clés** (expressions indispensables listées dans le JSON), puis affiche le modèle pour une **auto-évaluation guidée**. C'est honnête et efficace pédagogiquement.
8. **Le volume de contenu est le vrai chantier.** Les huit modules représentent environ 70 à 90 leçons. Je rédigerai les modules Bases et Voyage (phase 7), mais un contenu pédagogique doit être **relu par un humain** (idéalement un enseignant ou une personne anglophone). Le schéma prévoit un champ `reviewedBy` pour suivre ces relectures. Les niveaux CECRL indiqués sont des estimations, pas une certification.
9. **Le test de placement donne une orientation, pas un niveau officiel.** Il comptera 20 à 30 questions adaptatives, et le site le présentera ainsi.

### 3.4 Données et sécurité

10. **Safari peut effacer le stockage local** d'un site non installé après 7 jours sans visite. Parades : le site demande un stockage persistant (`navigator.storage.persist()`), invite à installer l'application sur l'écran d'accueil, rappelle régulièrement d'exporter sa progression, et propose la synchronisation par compte.
11. **La triche ne peut pas être empêchée à 100 %** dans une application dont le code s'exécute chez l'utilisateur. Pour la limiter fortement, **c'est le serveur qui calcule les XP** à partir d'événements (« exercice X de la leçon Y réussi du premier coup »). Il applique ses propres barèmes, avec un plafond quotidien, un plafond par exercice, un délai minimum entre deux réponses, et il refuse un exercice déjà compté. Le client n'envoie jamais de score. Les jetons et la boutique ne servent pas au classement : tricher dessus n'a pas d'enjeu.
12. **Sécurité du contenu (XSS).** Si une leçon contenait du HTML, elle pourrait injecter du code dans la page. Les textes sont donc toujours insérés comme du **texte brut**. Seule une mise en forme minimale (`**gras**`, `*italique*`, listes) est convertie, par un petit moteur maison qui n'accepte rien d'autre.
13. **Le nombre de pièces de puzzle varie.** Comme les pièces correspondent aux leçons trouvées, ajouter une leçon à un module ajoute une pièce. Les pièces sont enregistrées par identifiant de leçon : aucune progression n'est perdue, le puzzle gagne simplement une pièce manquante.

---

## 4. Améliorations que je propose

| # | Amélioration | Bénéfice |
|---|---|---|
| 1 | **Dépôt dédié** au site d'anglais | Évite le conflit GitHub Pages et garde deux projets lisibles. |
| 2 | **Validation automatique du contenu** (`npm run check:content`), lancée en local et à chaque commit : schéma JSON, identifiant égal au nom du fichier, module existant, identifiants uniques, images présentes, contraste des couleurs | Un contributeur sait immédiatement ce qui ne va pas, en français, avant la mise en ligne. |
| 3 | **Syntaxe compacte des réponses** : `[a\|b]` = l'un ou l'autre, `(mot)` = facultatif | `"I'd like to [book\|reserve] a (double) room"` accepte 4 phrases en une ligne, au lieu de 4 variantes. |
| 4 | **Normalisation automatique** : majuscules, ponctuation, apostrophes typographiques (’ → '), espaces, contractions (I'm = I am, don't = do not, etc.), chiffres et nombres simples | Les auteurs n'ont pas à lister ces variantes. |
| 5 | **Tolérance aux fautes de frappe** (distance de Levenshtein), réglable par exercice : la réponse est acceptée comme « presque juste » et la faute est montrée | Pas de frustration pour une lettre oubliée, tout en restant pédagogique. |
| 6 | **Flashcards alimentées automatiquement** : le vocabulaire de chaque leçon terminée entre dans la révision espacée | Aucun travail en plus pour l'auteur, et une vraie mémorisation à long terme. |
| 7 | **File « Mes erreurs »** : les exercices ratés reviennent dans les révisions | On progresse surtout sur ses erreurs. |
| 8 | **Choix de l'accent UK ou US** dans les réglages, et marquage `variant: UK/US` dans le vocabulaire | Utile pour l'anglais de voyage comme pour l'anglais administratif. |
| 9 | **Bouton « Signaler une erreur »** sur chaque leçon : il ouvre un ticket GitHub prérempli (nom de la leçon, exercice concerné) | Le contenu s'améliore grâce aux utilisateurs, sans serveur. |
| 10 | **Textes de l'interface dans un seul fichier** (`src/i18n/fr.json`) | Plus simple à corriger, et une traduction de l'interface reste possible plus tard (pour des hispanophones, par exemple). |
| 11 | **Badges, boutique et barèmes en JSON** (`content/gamification/`) | Ajouter un badge ou un thème sans toucher au code. |
| 12 | **Enregistrement de sa propre voix** (MediaRecorder, sans envoi) pour la répétition | Fonctionne aussi dans Firefox, contrairement à la reconnaissance vocale. |
| 13 | **Pas d'outil de mesure d'audience par défaut** | Rien à déclarer côté RGPD. Option possible plus tard : GoatCounter, sans cookies, comme sur TSSR Formation. |

---

## 5. Arborescence

```
apprendre-anglais/                      (nom proposé pour le dépôt dédié)
├── .github/
│   ├── workflows/
│   │   ├── deploy.yml                  construit, teste, valide le contenu, publie sur Pages (branche main)
│   │   ├── ci.yml                      mêmes vérifications sur chaque pull request, sans publier
│   │   └── keep-alive.yml              (phase 6) réveille Supabase deux fois par semaine
│   ├── ISSUE_TEMPLATE/
│   │   └── erreur-contenu.yml          formulaire « Signaler une erreur dans une leçon »
│   └── pull_request_template.md
├── content/                            TOUT le contenu pédagogique, sous CC BY-SA 4.0
│   ├── modules/                        un fichier par module : bases.json, voyage.json…
│   ├── lessons/                        un fichier par leçon : voyage-03-hotel.json…
│   ├── placement/placement-test.json   questions du test de niveau
│   ├── gamification/
│   │   ├── badges.json                 définition des badges (conditions, icônes)
│   │   ├── shop.json                   articles de la boutique (indices, thèmes, avatars)
│   │   └── rules.json                  barèmes : jetons, XP, niveaux de joueur
│   └── schemas/                        lesson.schema.json, module.schema.json, etc.
├── public/                             fichiers copiés tels quels
│   ├── icons/                          icônes de la PWA et des modules
│   ├── images/vocab/openmoji/          images de vocabulaire (OpenMoji)
│   ├── puzzles/                        une image SVG par module
│   ├── avatars/                        avatars SVG de la boutique
│   ├── audio/                          (facultatif) enregistrements MP3
│   ├── fonts/                          Atkinson Hyperlegible, OpenDyslexic
│   └── favicon.svg
├── src/
│   ├── main.js                         point d'entrée : démarre le stockage, le routeur, la PWA
│   ├── router.js                       routeur par hash : #/tableau-de-bord, #/lecon/<id>…
│   ├── pages/                          une page = un module qui affiche un écran
│   │   ├── home.js  placement.js  dashboard.js  map.js  lesson.js  exercise.js
│   │   ├── review.js  chest.js  shop.js  leaderboard.js  settings.js
│   │   └── about.js  privacy.js  account.js  not-found.js
│   ├── components/                     éléments réutilisables (en-tête, navigation, boîte de dialogue,
│   │                                   notification, bouton audio, barre de progression, pièce de puzzle…)
│   ├── exercises/
│   │   ├── engine.js                   enchaîne les exercices, calcule le score, émet les événements
│   │   ├── registry.js                 associe chaque « type » JSON à son module d'affichage
│   │   ├── mcq.js  gap-fill.js  translation.js  word-order.js  matching.js  dictation.js
│   │   └── pronunciation.js  shadowing.js  roleplay.js  comprehension.js  flashcards.js
│   ├── core/
│   │   ├── answer-matcher.js           normalisation, contractions, syntaxe [a|b](c), tolérance
│   │   ├── content.js                  chargement et index des modules et leçons (import.meta.glob)
│   │   ├── rich-text.js                mise en forme minimale et sûre (**gras**, *italique*, listes)
│   │   └── events.js                   petit bus d'événements (« exercice réussi », « leçon terminée »)
│   ├── voice/
│   │   ├── capabilities.js             détecte ce que le navigateur sait faire
│   │   ├── tts.js                      synthèse : choix de la voix, vitesse 0,7x et 1x
│   │   ├── stt.js                      reconnaissance vocale et score mot à mot
│   │   └── recorder.js                 enregistrement local (MediaRecorder)
│   ├── gamification/                   tokens.js  xp.js  streak.js  puzzle.js  badges.js  shop.js
│   ├── srs/leitner.js                  répétition espacée
│   ├── storage/
│   │   ├── store.js                    lecture et écriture dans localStorage, avec version
│   │   ├── migrations.js               conversion des anciennes versions de données
│   │   └── backup.js                   export et import en fichier JSON
│   ├── sync/                           (phase 6) supabase.js  sync.js  leaderboard.js
│   ├── i18n/fr.json                    tous les textes de l'interface
│   └── styles/
│       ├── tokens.css                  couleurs, espacements, tailles (variables CSS)
│       ├── base.css  layout.css  components.css
│       └── themes.css                  clair, sombre, thèmes de la boutique
├── supabase/
│   ├── migrations/                     SQL : tables, Row Level Security, fonctions de validation
│   └── README.md                       mise en place pas à pas
├── scripts/
│   └── check-content.js                validation complète du contenu (amélioration 2)
├── tests/
│   ├── unit/                           Vitest
│   └── e2e/                            Playwright + axe-core
├── index.html
├── vite.config.js
├── package.json
├── README.md                           présentation, installation, déploiement
├── CONTRIBUTING.md                     ajouter une leçon pas à pas, conventions, relecture
├── LICENSE                             MIT (code)
└── LICENSE-CONTENT.md                  CC BY-SA 4.0 (dossier content/ et images)
```

**Pourquoi `content/` est à la racine et non dans `public/` :** Vite importe ces fichiers lui-même. Il les vérifie, les regroupe et les ajoute au cache hors ligne. Les contributeurs trouvent aussi le contenu tout de suite en ouvrant le dépôt.

**Convention de nommage des leçons :** `<module>-<numéro sur 2 chiffres>-<sujet>.json`, par exemple `bases-01-alphabet.json`. Les fichiers restent triés dans l'explorateur, et la validation vérifie que `id` est égal au nom du fichier.

---

## 6. Schéma JSON d'une leçon

Les schémas formels sont dans [`schemas/lesson.schema.json`](../content/schemas/lesson.schema.json) et [`schemas/module.schema.json`](../content/schemas/module.schema.json). Chaque champ y porte une description en français. Grâce à la ligne `"$schema"` en tête de fichier, VS Code propose l'**autocomplétion** et souligne les erreurs pendant la saisie.

L'exemple complet [`exemples/lessons/voyage-03-hotel.json`](../content/lessons/voyage-03-hotel.json) contient **un exercice de chaque type**. Il a été validé automatiquement avec Ajv. J'ai aussi vérifié que le schéma **refuse** un QCM sans bonne réponse, un paragraphe à traduire sans points clés, une association d'images sans image, et un champ inconnu (faute de frappe dans un nom de champ).

### 6.1 Structure d'une leçon

| Champ | Obligatoire | Rôle |
|---|---|---|
| `id` | oui | Identique au nom du fichier : `voyage-03-hotel` |
| `module`, `order` | oui | Module de rattachement et position dans celui-ci |
| `level` | oui | `A1` à `C1` |
| `title`, `titleEn` | oui | Titres en français et en anglais |
| `duration` | oui | Durée estimée en minutes |
| `accent` | non | `en-GB` ou `en-US` pour la synthèse vocale |
| `objectives` | oui | 1 à 6 objectifs (« Je sais… ») |
| `vocabulary[]` | oui | `id`, `en`, `fr`, plus `ipa`, `pos`, `variant` UK/US, `example`, `image`, `audio` en facultatif |
| `dialogue` | non | `context`, `speakers[]`, `lines[]` (anglais + français + note culturelle) |
| `grammar` | non | `title`, `explanation` (texte mis en forme), `examples[]`, `pitfalls[]` (erreurs des francophones), `seeAlso[]` |
| `exercises[]` | oui | Les exercices (voir 6.2) |
| `checkpoint` | oui | Mini-bilan : `summary[]`, `passScore` (%), `exercises[]`. Le réussir donne la pièce de puzzle |
| `authors`, `reviewedBy` | non | Traçabilité des contributions et des relectures |

**Champs communs à tous les exercices :** `id`, `type`, plus en facultatif `instruction` (sinon une consigne par défaut s'affiche), `hint` (indice payé en jetons), `explanation` (affichée après la réponse) et `skills[]` (compétences travaillées).

**Syntaxe des réponses acceptées** (exercices écrits et oraux) :

| Écrit dans le JSON | Accepte |
|---|---|
| `I'd like to [book\|reserve] a room` | « I'd like to book a room », « I'd like to reserve a room » |
| `Could I leave my luggage here(, please)?` | avec ou sans « , please » |
| `I'm tired` | aussi « I am tired », « im tired », « I’m tired. » (normalisation automatique) |

La **première** réponse de la liste est la réponse modèle, affichée après correction.

### 6.2 Un exemple par type d'exercice

Les extraits ci-dessous viennent de la leçon exemple (le fichier complet contient tous les champs).

**1. QCM (`mcq`)** : une ou plusieurs bonnes réponses, avec un retour par choix.
```json
{
  "id": "qcm-politesse", "type": "mcq",
  "prompt": "Vous voulez que le réceptionniste appelle un taxi.",
  "choices": [
    { "text": "Call a taxi.", "correct": false, "feedback": "C'est un ordre : impoli." },
    { "text": "Could you call a taxi, please?", "correct": true },
    { "text": "Could you to call a taxi?", "correct": false, "feedback": "Pas de « to » après « could »." }
  ]
}
```

**2. Texte à trous (`gap_fill`)** : chaque `___` correspond à un trou. Si `options` est présent, une liste déroulante remplace la saisie libre.
```json
{
  "id": "trous-arrivee", "type": "gap_fill",
  "text": "I have a ___ under the name Martin. I'd like ___ check in, please.",
  "gaps": [ { "answers": ["booking", "reservation"] }, { "answers": ["to"], "options": ["to", "for", "at"] } ]
}
```

**3. Traduction d'une phrase (`translation`, `length: sentence`)** : correction automatique tolérante.
```json
{
  "id": "traduire-fr-en", "type": "translation", "direction": "fr-en",
  "source": "Pourrais-je laisser mes bagages ici ?",
  "answers": ["Could I leave my [luggage|bags|suitcases] here(, please)?", "Can I leave my [luggage|bags|suitcases] here(, please)?"]
}
```
Le sens EN→FR fonctionne de la même façon, avec `"direction": "en-fr"`.

**4. Traduction longue (`length: paragraph` ou `document`)** : points clés détectés automatiquement, puis auto-évaluation face au modèle. La leçon exemple contient un paragraphe et un courriel complet.
```json
{
  "id": "traduire-paragraphe", "type": "translation", "direction": "fr-en", "length": "paragraph",
  "source": "Bonjour, j'ai une réservation au nom de Dupont pour trois nuits. …",
  "answers": ["Hello, I have a booking under the name Dupont for three nights. …"],
  "keyPoints": [
    { "label": "« J'ai une réservation »", "accept": ["have a [booking|reservation]"] },
    { "label": "« pour trois nuits »", "accept": ["for three nights", "for 3 nights"] }
  ]
}
```

**5. Remettre dans l'ordre (`word_order`)** : les mots sont écrits dans le bon ordre et le site les mélange. Le JSON peut ajouter des mots pièges et d'autres ordres acceptés.
```json
{
  "id": "ordre-mots", "type": "word_order",
  "words": ["The", "air", "conditioning", "in", "my", "room", "doesn't", "work"],
  "distractors": ["don't"],
  "alternatives": [["The", "air", "conditioning", "doesn't", "work", "in", "my", "room"]]
}
```

**6. Associer (`matching`)** : mode `translation` (mot ↔ traduction) ou `image` (mot ↔ image, texte alternatif obligatoire).
```json
{ "id": "associer-images", "type": "matching", "mode": "image",
  "pairs": [ { "en": "luggage", "image": { "src": "images/vocab/openmoji/1F9F3.svg", "alt": "une valise" } }, … ] }
```

**7. Dictée (`dictation`)** : le texte est lu à voix haute, l'apprenant l'écrit.
```json
{ "id": "dictee-etage", "type": "dictation", "text": "You're in room 512, on the fifth floor.",
  "answers": ["You're in room five twelve, on the fifth floor."], "accent": "en-GB" }
```

**8. Prononciation (`pronunciation`)** : score en %, mots mal reconnus surlignés, mode de secours automatique.
```json
{ "id": "prononcer-reservation", "type": "pronunciation",
  "text": "I have a booking under the name Martin.", "passScore": 75, "accent": "any",
  "tips": ["Le « h » de « have » se prononce."], "fallback": "self-assess" }
```

**9. Répétition (`shadowing`)** : écouter, s'enregistrer, réécouter les deux enregistrements, puis s'auto-évaluer.
```json
{ "id": "shadowing-politesse", "type": "shadowing",
  "lines": [ { "en": "Is breakfast included?", "fr": "Le petit-déjeuner est-il compris ?", "focus": "« breakfast » = « brek-fəst »." } ] }
```

**10. Jeu de rôle (`roleplay`)** : les répliques `npc` sont lues à voix haute. Pour chaque réplique `user`, l'apprenant parle ou écrit, et la réplique est acceptée si elle correspond à un modèle **ou** contient tous les `keywords`.
```json
{ "id": "jeu-de-role-probleme", "type": "roleplay",
  "scenario": "La climatisation ne marche pas. Vous appelez la réception.",
  "userRole": "Le client de la chambre 512", "npcRole": "Receptionist",
  "steps": [
    { "who": "npc", "en": "Reception, good evening. How can I help?", "fr": "Réception, bonsoir…" },
    { "who": "user", "goal": "Donnez votre numéro de chambre et signalez la panne.",
      "answers": ["Hello, this is room 512. The air conditioning doesn't work."],
      "keywords": ["[512|five one two|five twelve]", "[air conditioning|AC|air con]", "[doesn't|does not|isn't|is not]"] }
  ] }
```

**11. Compréhension (`comprehension`)** : mode `reading` (le texte est affiché) ou `listening` (le texte est lu, et la transcription reste accessible). Les questions sont de type `mcq`, `true_false` ou `short`.
```json
{ "id": "ecoute-annonce", "type": "comprehension", "mode": "listening",
  "text": "Good morning, Ms Martin. This is the reception. Your taxi … is booked for 9:30 …",
  "questions": [ { "kind": "true_false", "statement": "Léa peut laisser ses bagages jusqu'à 18 h.", "answer": true } ] }
```

**12. Flashcards (`flashcards`)** : une session ponctuelle au milieu d'une leçon. Rarement utile, car le vocabulaire alimente déjà la révision espacée.
```json
{ "id": "flashcards-mi-parcours", "type": "flashcards", "cards": ["booking", "check-in", "luggage"], "direction": "both" }
```

### 6.3 Module

```json
{
  "id": "voyage", "order": 2, "title": "Voyage", "titleEn": "Travel",
  "description": "Se débrouiller en voyage…", "levels": ["A1", "A2"],
  "icon": "icons/modules/voyage.svg", "color": "#1f6f8b",
  "puzzle": { "image": "puzzles/voyage.svg", "alt": "Une valise devant un avion au décollage." },
  "requires": ["bases"]
}
```
Le module **ne liste pas ses leçons** : ce sont elles qui déclarent leur module. Ajouter une leçon ne modifie donc jamais le fichier du module. Le champ `transversal: true` (pour la Grammaire) rend un module consultable à tout moment. `requires` est une recommandation affichée, jamais un blocage.

---

## 7. Questions à trancher avant la phase 2

1. **Dépôt.** Je recommande un **nouveau dépôt dédié**, par exemple `apprendre-anglais`, avec l'adresse `https://juniorsikely4-cell.github.io/apprendre-anglais/`. Je peux te proposer sa création : tu le crées en un clic, il est privé par défaut, et il faudra le passer en public pour GitHub Pages en offre gratuite. L'autre option est un sous-dossier de `tssr-formation`, publié sous `/anglais/`. Elle demande de fusionner les deux constructions dans un seul workflow, ce qui complique la maintenance.
2. **Nom du site** affiché dans l'interface et dans la PWA, par exemple « English Path », « Anglais pas à pas », ou une autre idée à toi.
3. **Accent par défaut** : britannique (`en-GB`), plus proche de l'enseignement scolaire en France, ou américain (`en-US`) ? L'utilisateur pourra de toute façon changer dans les réglages.
4. **Flashcards** : Leitner à 5 boîtes (ma recommandation, plus simple) ou SM-2 ?
5. **Validation du schéma** : la structure des leçons et des onze types d'exercices te convient-elle ? Il est beaucoup plus simple de la modifier maintenant qu'après avoir écrit 80 leçons.

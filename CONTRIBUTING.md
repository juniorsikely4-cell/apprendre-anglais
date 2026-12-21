# Contribuer

Merci de vouloir améliorer **Anglais pas à pas** ! Ce guide explique pas à pas comment ajouter ou corriger une leçon. Aucune connaissance en programmation n'est nécessaire : une leçon est un simple fichier texte au format JSON.

> Ce guide sera complété à la phase 8 (exemples de chaque exercice, relecture, bonnes pratiques pédagogiques). Le format complet est décrit dans [docs/PHASE-1-CAHIER-DES-CHARGES.md](docs/PHASE-1-CAHIER-DES-CHARGES.md), section 6.

## Signaler une erreur

Le plus simple : en bas de chaque leçon, le lien **« Signaler une erreur dans cette leçon »** ouvre un ticket GitHub déjà rempli avec le nom de la leçon.

## Ajouter une leçon

### 1. Préparer son poste (une seule fois)

1. Installez [Node.js](https://nodejs.org) (version 22 ou plus récente) et [Visual Studio Code](https://code.visualstudio.com).
2. Récupérez le projet : `git clone https://github.com/juniorsikely4-cell/apprendre-anglais.git`
3. Dans le dossier du projet : `npm install`

### 2. Créer le fichier

1. Copiez une leçon existante, par exemple `content/lessons/voyage-03-hotel.json`.
2. Renommez la copie selon la convention **`<module>-<numéro sur 2 chiffres>-<sujet>.json`**, par exemple `voyage-04-restaurant.json`.
3. Ouvrez-la dans VS Code et modifiez :
   - `id` : **exactement** le nom du fichier sans `.json` ;
   - `module` : l'identifiant du module (un fichier de `content/modules/`) ;
   - `order` : la position de la leçon dans son module ;
   - puis le titre, les objectifs, le vocabulaire, le dialogue, la grammaire et les exercices.

Grâce à la ligne `"$schema"` en haut du fichier, VS Code **propose les champs possibles** (Ctrl + Espace) et **souligne en rouge** les erreurs pendant que vous tapez.

### 3. Vérifier

```bash
npm run check:content
```

Le script affiche les erreurs en français, avec leur emplacement. Par exemple :

```
✖ content/lessons/voyage-04-restaurant.json : champ inconnu « answser » à l'emplacement /exercises/2 (faute de frappe ?)
```

Les **avertissements** (⚠) n'empêchent pas la publication. Les **erreurs** (✖) doivent être corrigées.

### 4. Voir le résultat

```bash
npm run dev
```

Ouvrez http://localhost:5173/apprendre-anglais/ : la nouvelle leçon apparaît dans son parcours, sans aucune modification du code.

### 5. Proposer la leçon

Créez une branche, faites un commit et ouvrez une pull request. Les vérifications automatiques (GitHub Actions) contrôlent de nouveau la leçon.

## Découper une leçon en petits groupes (recommandé)

Le champ facultatif `groups` rend la leçon plus active : avant l'exercice
`startsAt`, l'apprenant découvre les expressions du groupe (écouter, écouter
lentement, répéter), puis les pratique tout de suite.

```json
"groups": [
  { "title": "Saluer selon le moment", "intro": "Une phrase de présentation.", "vocabulary": ["hello", "hi"], "startsAt": "premier-exercice" }
]
```

- `vocabulary` : identifiants du vocabulaire, 6 au maximum ;
- `startsAt` : un exercice de la leçon (pas du mini-bilan), dans l'ordre ;
- progression conseillée par groupe : écouter → répondre → répéter → réutiliser
  dans une situation (jeu de rôle).

Le niveau de la leçon doit figurer dans les `levels` de son module, sinon
`npm run check:content` refuse la leçon.

## Écrire les réponses acceptées

Dans les exercices écrits, la liste `answers` contient les réponses acceptées. **La première est la réponse modèle** affichée après correction.

| Écrit dans le JSON | Accepte |
|---|---|
| `I'd like to [book\|reserve] a room` | « book » **ou** « reserve » |
| `Could I leave it here(, please)?` | avec **ou** sans « , please » |

Inutile de lister les variantes de majuscules, de ponctuation, d'apostrophes (’ ou ') et de contractions (« I'm » = « I am ») : elles sont acceptées automatiquement.

## Ajouter un badge, un avatar ou un thème

Tout se trouve dans `content/gamification/`, sans toucher au code :

- **`rules.json`** : les barèmes (XP par exercice, jetons par leçon, prix d'un indice, niveaux, série).
- **`badges.json`** : chaque badge a un `id`, un `name`, une `description`, une icône (`icon`, un nom de fichier de `public/icons/ui/` sans `.svg`) et une condition, par exemple `{ "type": "lessonsCompleted", "value": 5 }`. Les types possibles sont listés en tête du fichier.
- **`shop.json`** : les articles de la boutique, payés en jetons (jamais d'argent réel).
  - Avatar : `type: "avatar"`, une image dans `public/avatars/`, sous licence libre compatible CC BY-SA.
  - Thème : `type: "theme"`, avec des couleurs pour le mode clair et le mode sombre. `npm run check:content` refuse un thème dont les contrastes ne respectent pas WCAG AA (4,5:1).

## Règles du contenu

- Consignes et explications en **français**, contenu étudié en **anglais**.
- Images : uniquement libres de droits, avec leur licence dans le champ `credit` et une description dans `alt` (obligatoire, pour les personnes aveugles).
- En contribuant, vous acceptez que votre contenu soit publié sous licence **CC BY-SA 4.0** (et votre code sous licence MIT).
- Indiquez votre pseudo GitHub dans `authors`. Une personne qui relit une leçon ajoute le sien dans `reviewedBy`.

## Ajouter des questions au test de niveau

Les questions sont dans [`content/placement/questions.json`](content/placement/questions.json).
Chaque question a un `id` unique, un `level` (A1 à C1), un `prompt` et des
`choices` avec **une seule** bonne réponse (`"correct": true`). Pour une
question d'écoute, ajoutez `"listen": "phrase lue à voix haute"`.

Le test pose au plus 20 questions et s'arrête plus tôt s'il n'y a plus de
question disponible au niveau voulu : prévoir **au moins 6 questions par
niveau** (plus il y en a, plus l'estimation est fiable). `npm run check:content`
vérifie le fichier.

## Réponses acceptées : attention aux espaces

Dans une réponse, la partie facultative s'écrit avec l'espace **avant** la
parenthèse : `My daughter is twelve (years old).` Écrire `twelve( years old)`
collerait les mots ; `check:content` signale cette erreur.

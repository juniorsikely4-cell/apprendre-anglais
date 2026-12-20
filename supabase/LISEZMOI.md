# Activer les comptes et le classement (Supabase)

Les comptes sont **facultatifs** : sans cette configuration, le site fonctionne
entièrement (progression enregistrée sur l'appareil) et les pages Compte et
Classement indiquent simplement qu'ils ne sont pas activés.

Supabase fournit gratuitement une base de données PostgreSQL et la connexion
par e-mail. Le plan gratuit suffit largement pour ce projet.

> **Règles de sécurité**
> - Ne collez **jamais** la clé `service_role` (ou « secret key ») dans le code,
>   dans GitHub ou dans un message : elle donne tous les droits sur la base.
> - Seule la clé **publique** (`anon` ou « publishable key ») va dans le site.
>   Elle est faite pour être visible : la sécurité repose sur les règles RLS
>   créées par la migration.
> - Ne partagez jamais le mot de passe de la base.

## 1. Créer le projet

1. Créez un compte sur <https://supabase.com> (gratuit, sans carte bancaire).
2. **New project** : choisissez un nom (`anglais-pas-a-pas`), un mot de passe
   de base solide (gardez-le pour vous) et une **région en Europe**
   (Paris `eu-west-3` ou Frankfurt `eu-central-1`) pour le RGPD.

## 2. Créer les tables et les règles de sécurité

1. Dans le menu de gauche : **SQL Editor** > **New query**.
2. Copiez tout le contenu de [`migrations/001_comptes_classement.sql`](migrations/001_comptes_classement.sql),
   collez-le, puis cliquez sur **Run**.
3. Le message « Success. No rows returned » confirme que tout est en place.
   (Le script peut être relancé sans danger.)

Ce script crée :

| Élément | Rôle |
|---|---|
| `profiles` | pseudo, avatar, présence au classement (chacun ne voit que le sien) |
| `progress_snapshots` | copie de la progression, pour la synchronisation |
| `xp_events` | activités réussies ; **personne ne peut y écrire directement** |
| `record_activity()` | seul moyen d'ajouter des XP : le serveur vérifie les dates, les doublons, la vitesse, et applique le plafond de 500 XP par jour |
| `leaderboard()` | classement (pseudo, avatar, XP) sans jamais exposer d'e-mail |
| `pseudo_available()` | vérifie qu'un pseudo est libre |
| `delete_my_account()` | supprime le compte et, en cascade, toutes ses données |

## 3. Régler la connexion par e-mail

Menu **Authentication** :

1. **URL Configuration**
   - *Site URL* : `https://juniorsikely4-cell.github.io/apprendre-anglais/`
   - *Redirect URLs* : ajoutez les deux adresses
     - `https://juniorsikely4-cell.github.io/apprendre-anglais/`
     - `http://localhost:5173/apprendre-anglais/` (pour tester en local)
2. **Sign In / Providers** > **Email** : laissez *Email* activé. Le mot de passe
   n'est pas utilisé (le site envoie un lien magique).
3. **Emails** > **Magic Link** : vous pouvez traduire le modèle, par exemple :
   - Sujet : `Votre lien de connexion – Anglais pas à pas`
   - Message :
     ```html
     <h2>Connexion à Anglais pas à pas</h2>
     <p>Cliquez sur ce lien pour vous connecter (valable une heure) :</p>
     <p><a href="{{ .ConfirmationURL }}">Me connecter</a></p>
     <p>Ouvrez-le dans le navigateur où vous avez fait la demande.
     Si vous n'avez rien demandé, ignorez cet e-mail.</p>
     ```
   Faites de même pour **Confirm signup** (premier e-mail d'un nouveau compte).

### Limite d'envoi d'e-mails

Le service d'e-mails intégré à Supabase est limité à **quelques e-mails par
heure** : il convient pour tester, pas pour un vrai public. Pour aller plus
loin gratuitement, branchez un service SMTP gratuit (par exemple **Brevo** :
300 e-mails par jour) dans **Project Settings** > **Authentication** > **SMTP
Settings**. Les identifiants SMTP restent dans Supabase, jamais dans le code.

## 4. Donner l'adresse et la clé publique au site

1. Dans Supabase : **Project Settings** > **API** (ou **API Keys**). Notez :
   - *Project URL* (de la forme `https://abcdefgh.supabase.co`) ;
   - la clé **anon public** (ou **publishable**, qui commence par `sb_publishable_`).
2. Sur GitHub : dépôt > **Settings** > **Secrets and variables** > **Actions**
   > onglet **Variables** > **New repository variable**, deux fois :
   - `VITE_SUPABASE_URL` = l'adresse du projet ;
   - `VITE_SUPABASE_ANON_KEY` = la clé publique.

   (Ce sont des *Variables* et non des *Secrets*, car ces valeurs finissent de
   toute façon dans le site publié.)
3. Onglet **Actions** > « Déploiement » > **Run workflow** (ou poussez un
   commit sur `main`). Quelques minutes plus tard, la page Compte du site
   propose la connexion.

### En local

Copiez `.env.example` en `.env.local` (ce fichier n'est jamais publié), mettez
les deux valeurs, puis `npm run dev`.

## 5. Bon à savoir sur le plan gratuit

- **Pause après une semaine d'inactivité** : si personne n'utilise le site
  pendant 7 jours, Supabase met le projet en pause (un e-mail vous prévient).
  Il suffit de cliquer sur **Restore project** dans le tableau de bord. Pendant
  la pause, le site continue de fonctionner sans compte ; seuls la connexion et
  le classement sont indisponibles, et les activités attendent dans
  l'appareil.
- Limites : 500 Mo de base de données et 50 000 utilisateurs actifs par mois,
  bien au-delà des besoins du projet (une progression pèse quelques dizaines de
  Ko au plus ; le serveur refuse au-delà de 500 Ko).

## 6. Fonctionnement côté site (pour les curieux)

- `src/account/session.js` : connexion par lien magique (mode PKCE : le lien ne
  marche que dans le navigateur qui l'a demandé), profil, suppression.
  La bibliothèque Supabase n'est téléchargée **que** si l'on ouvre la page
  Compte ou Classement, ou si l'on est connecté.
- `src/account/sync.js` : file d'attente des activités (exercice réussi, leçon
  terminée, carte révisée, erreur corrigée), envoyée par lots à
  `record_activity()` dès que l'appareil est en ligne ; puis fusion de la
  progression avec celle du compte.
- `src/account/merge.js` : la fusion garde le meilleur des deux côtés (leçons
  terminées, meilleurs scores, cartes, XP, jetons, badges…) : rien n'est perdu.

Les XP du classement sont **recalculés par le serveur** : modifier sa
progression locale (ou importer un fichier) ne change pas le classement.

## 7. Tester la migration sans Supabase (facultatif)

Avec PostgreSQL installé sur votre ordinateur :

```bash
psql -f supabase/tests/00_imitation_supabase.sql   # crée la base « sbtest » et imite Supabase
psql -d sbtest -f supabase/migrations/001_comptes_classement.sql
psql -d sbtest -f supabase/tests/01_securite.sql   # chaque « attendu … » doit correspondre
```

-- =====================================================================
-- Anglais pas à pas : comptes, synchronisation et classement (Supabase)
--
-- À exécuter UNE fois dans Supabase : menu « SQL Editor » > « New query »,
-- coller tout ce fichier, puis « Run ». (Le relancer ne casse rien.)
--
-- Principes de sécurité :
--   1. Row Level Security (RLS) sur TOUTES les tables : chaque personne ne
--      voit et ne modifie que ses propres lignes.
--   2. Les XP du classement sont CALCULÉS PAR LE SERVEUR (fonction
--      record_activity) : le site envoie seulement « exercice X réussi »,
--      jamais un nombre de points. Plafonds et contrôles limitent la triche.
--   3. Le site n'utilise que la clé publique (anon / publishable). La clé
--      secrète (service_role) n'est jamais utilisée ni publiée.
--   4. RGPD : données minimales (pseudo, avatar, progression), suppression
--      complète du compte en un clic (fonction delete_my_account).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Profils publics : pseudo et avatar (rien d'autre n'est montré)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  pseudo text not null
    check (char_length(pseudo) between 3 and 20 and pseudo ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9_ .-]+$'),
  avatar text not null default 'default' check (avatar ~ '^[a-z0-9-]{1,40}$'),
  show_in_leaderboard boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Deux personnes ne peuvent pas avoir le même pseudo (majuscules ignorées).
create unique index if not exists profiles_pseudo_unique on public.profiles (lower(pseudo));

alter table public.profiles enable row level security;

drop policy if exists "profil : lire le sien" on public.profiles;
create policy "profil : lire le sien" on public.profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists "profil : créer le sien" on public.profiles;
create policy "profil : créer le sien" on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists "profil : modifier le sien" on public.profiles;
create policy "profil : modifier le sien" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------
-- 2. Sauvegarde de la progression (synchronisation entre appareils)
--    Un seul document JSON par personne, de taille limitée.
-- ---------------------------------------------------------------------
create table if not exists public.progress_snapshots (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (pg_column_size(data) < 500000),
  updated_at timestamptz not null default now()
);

alter table public.progress_snapshots enable row level security;

drop policy if exists "progression : la sienne" on public.progress_snapshots;
create policy "progression : la sienne" on public.progress_snapshots
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 3. Journal des XP du classement
--    Personne ne peut y écrire directement : seule la fonction
--    record_activity (plus bas) ajoute des lignes, après contrôle.
-- ---------------------------------------------------------------------
create table if not exists public.xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('exercise', 'lesson', 'card', 'mistake')),
  lesson_id text,
  exercise_id text,
  xp integer not null check (xp between 0 and 100),
  day date not null,            -- jour (heure de Paris) où l'activité compte
  done_at timestamptz not null, -- moment de l'activité (envoyé par le site, contrôlé)
  created_at timestamptz not null default now()
);

create index if not exists xp_events_user_day on public.xp_events (user_id, day);
create index if not exists xp_events_day on public.xp_events (day);
-- Un exercice et une leçon ne rapportent des XP au classement qu'UNE fois.
create unique index if not exists xp_events_once
  on public.xp_events (user_id, kind, lesson_id, exercise_id)
  where kind in ('exercise', 'lesson');
-- Une erreur corrigée ne compte qu'une fois par jour.
create unique index if not exists xp_events_mistake_daily
  on public.xp_events (user_id, lesson_id, exercise_id, day)
  where kind = 'mistake';

alter table public.xp_events enable row level security;

drop policy if exists "xp : lire les siens" on public.xp_events;
create policy "xp : lire les siens" on public.xp_events
  for select to authenticated using (user_id = auth.uid());
-- Aucune politique insert/update/delete : écriture impossible depuis le site.

-- ---------------------------------------------------------------------
-- 4. Enregistrement des activités : LE calcul des XP du classement
--
-- Le site envoie une liste d'activités, par exemple :
--   [{"kind":"exercise","lesson":"voyage-03-hotel","exercise":"qcm-politesse",
--     "firstTry":true,"at":"2026-12-20T10:00:00Z"}, …]
-- Le serveur applique SES barèmes (identiques à content/gamification/rules.json)
-- et ses contrôles :
--   - identifiants au bon format, au plus 100 activités par envoi ;
--   - date ni dans le futur ni plus vieille que 7 jours (mode hors ligne) ;
--   - exercice et leçon comptés une seule fois ;
--   - au plus 2 secondes d'écart minimum entre deux exercices ;
--   - plafond de 100 cartes par jour et de 500 XP par jour.
-- Renvoie le nombre d'XP acceptés.
-- ---------------------------------------------------------------------
create or replace function public.record_activity(activities jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  item jsonb;
  a_kind text;
  a_lesson text;
  a_exercise text;
  at_time timestamptz;
  activity_day date;
  today date := (now() at time zone 'Europe/Paris')::date;
  gain integer;
  day_total integer;
  cards_today integer;
  accepted integer := 0;
  inserted integer;
  daily_cap constant integer := 500;
  slug constant text := '^[a-z0-9]+(-[a-z0-9]+)*$';
begin
  if uid is null then
    raise exception 'Connexion requise';
  end if;
  if jsonb_typeof(activities) <> 'array' or jsonb_array_length(activities) > 100 then
    raise exception 'Liste d''activités invalide (100 au maximum par envoi)';
  end if;

  -- Une seule exécution à la fois par personne (évite de contourner les
  -- plafonds en envoyant plusieurs requêtes en même temps).
  perform pg_advisory_xact_lock(hashtext(uid::text));

  for item in select * from jsonb_array_elements(activities)
  loop
    a_kind := item ->> 'kind';
    a_lesson := item ->> 'lesson';
    a_exercise := item ->> 'exercise';
    begin
      at_time := coalesce((item ->> 'at')::timestamptz, now());
    exception when others then
      continue; -- date illisible : activité ignorée
    end;

    -- Date : pas dans le futur (1 minute de marge), pas plus de 7 jours.
    if at_time > now() + interval '1 minute' or at_time < now() - interval '7 days' then
      continue;
    end if;
    activity_day := (at_time at time zone 'Europe/Paris')::date;

    -- Format des identifiants.
    if a_kind in ('exercise', 'lesson', 'mistake') and (a_lesson is null or a_lesson !~ slug) then
      continue;
    end if;
    if a_kind in ('exercise', 'mistake') and (a_exercise is null or a_exercise !~ slug) then
      continue;
    end if;

    -- Barèmes (voir content/gamification/rules.json).
    gain := case a_kind
      when 'exercise' then case when (item ->> 'firstTry')::boolean then 10 else 5 end
      when 'lesson' then 30
      when 'card' then 2
      when 'mistake' then 5
      else null
    end;
    if gain is null then
      continue; -- type d'activité inconnu
    end if;

    -- Délai minimum entre deux exercices (une vraie réponse prend du temps).
    if a_kind = 'exercise' and exists (
      select 1 from xp_events e
      where e.user_id = uid and e.kind = 'exercise'
        and e.done_at > at_time - interval '2 seconds' and e.done_at < at_time + interval '2 seconds'
    ) then
      continue;
    end if;

    -- Cartes : 100 par jour au plus.
    if a_kind = 'card' then
      select count(*) into cards_today
        from xp_events e where e.user_id = uid and e.kind = 'card' and e.day = activity_day;
      if cards_today >= 100 then
        continue;
      end if;
    end if;

    -- Plafond quotidien d'XP.
    select coalesce(sum(xp), 0) into day_total
      from xp_events e where e.user_id = uid and e.day = activity_day;
    gain := least(gain, daily_cap - day_total);
    if gain <= 0 then
      continue;
    end if;

    insert into xp_events (user_id, kind, lesson_id, exercise_id, xp, day, done_at)
      values (uid, a_kind,
              case when a_kind = 'card' then null else a_lesson end,
              case when a_kind in ('exercise', 'mistake') then a_exercise else null end,
              gain, activity_day, at_time)
      on conflict do nothing; -- déjà compté : ignoré
    get diagnostics inserted = row_count;
    if inserted > 0 then
      accepted := accepted + gain;
    end if;
  end loop;

  return accepted;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Classement : pseudo, avatar et XP uniquement (jamais l'e-mail)
--    period = 'week' (depuis lundi, heure de Paris) ou 'all'.
-- ---------------------------------------------------------------------
create or replace function public.leaderboard(period text default 'week', max_rows integer default 50)
returns table (rank bigint, pseudo text, avatar text, xp bigint, is_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  with totals as (
    select e.user_id, sum(e.xp)::bigint as xp
    from xp_events e
    where period = 'all'
       or e.day >= date_trunc('week', (now() at time zone 'Europe/Paris'))::date
    group by e.user_id
  ),
  ranked as (
    select rank() over (order by t.xp desc) as rank, p.pseudo, p.avatar, t.xp, p.id = auth.uid() as is_me
    from totals t
    join profiles p on p.id = t.user_id
    where p.show_in_leaderboard
  )
  select * from ranked
  where rank <= least(greatest(max_rows, 1), 100) or is_me
  order by rank, pseudo;
$$;

-- ---------------------------------------------------------------------
-- 6. Pseudo disponible ? (sans révéler qui l'utilise)
-- ---------------------------------------------------------------------
create or replace function public.pseudo_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from profiles where lower(pseudo) = lower(trim(candidate)) and id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
  );
$$;

-- ---------------------------------------------------------------------
-- 7. Supprimer mon compte et toutes mes données (RGPD)
--    La suppression de l'utilisateur efface en cascade son profil, sa
--    progression et ses XP.
-- ---------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Connexion requise';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Droits : qui peut appeler quoi
-- ---------------------------------------------------------------------
revoke all on function public.record_activity(jsonb) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
revoke all on function public.leaderboard(text, integer) from public;
revoke all on function public.pseudo_available(text) from public;

grant execute on function public.record_activity(jsonb) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
-- Le classement est visible sans compte (pseudos seulement).
grant execute on function public.leaderboard(text, integer) to anon, authenticated;
grant execute on function public.pseudo_available(text) to authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.progress_snapshots to authenticated;
grant select on public.xp_events to authenticated;
revoke all on public.profiles, public.progress_snapshots, public.xp_events from anon;

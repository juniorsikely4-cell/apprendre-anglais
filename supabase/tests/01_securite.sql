-- Tests de sécurité de la migration (RLS, plafonds, suppression du compte).
-- Chaque ligne « attendu … » doit afficher la valeur annoncée ; les ERROR
-- affichées après « doit échouer » sont normales. Voir supabase/LISEZMOI.md.
\set ON_ERROR_STOP 0
\set A '11111111-1111-1111-1111-111111111111'
\set B '22222222-2222-2222-2222-222222222222'
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
insert into profiles (id, pseudo) values (:'A', 'Alice');
\echo '--- A crée un profil pour B (doit échouer : RLS)'
insert into profiles (id, pseudo) values (:'B', 'Bob');
\echo '--- A écrit dans xp_events directement (doit échouer)'
insert into xp_events (user_id, kind, xp, day, done_at) values (:'A', 'card', 100, current_date, now());
\echo '--- activités : 2 exercices (dont 1 en double), 1 trop rapproché, 1 leçon, 1 futur, 1 id invalide'
select record_activity(jsonb_build_array(
  jsonb_build_object('kind','exercise','lesson','voyage-03-hotel','exercise','qcm-1','firstTry',true,'at',now() - interval '60 seconds'),
  jsonb_build_object('kind','exercise','lesson','voyage-03-hotel','exercise','qcm-1','firstTry',true,'at',now() - interval '50 seconds'),
  jsonb_build_object('kind','exercise','lesson','voyage-03-hotel','exercise','qcm-2','firstTry',false,'at',now() - interval '40 seconds'),
  jsonb_build_object('kind','exercise','lesson','voyage-03-hotel','exercise','qcm-3','firstTry',true,'at',now() - interval '39 seconds'),
  jsonb_build_object('kind','lesson','lesson','voyage-03-hotel','at',now()),
  jsonb_build_object('kind','card','at',now() + interval '1 hour'),
  jsonb_build_object('kind','exercise','lesson','DROP TABLE','exercise','x','firstTry',true)
)) as "attendu 45 (10 + 5 + 30)";
\echo '--- plafond : 200 cartes → 100 cartes max = 200 XP'
select record_activity((select jsonb_agg(jsonb_build_object('kind','card','at',now() - (i || ' seconds')::interval)) from generate_series(1,100) i))
     + record_activity((select jsonb_agg(jsonb_build_object('kind','card','at',now() - (i || ' seconds')::interval)) from generate_series(1,100) i)) as "attendu 200";
\echo '--- plafond quotidien 500 : 40 nouveaux exercices (400 XP) → seulement 255 de plus'
select record_activity((select jsonb_agg(jsonb_build_object('kind','exercise','lesson','bases-01-x','exercise','e' || i,'firstTry',true,'at',now() - (i * 3 || ' seconds')::interval)) from generate_series(1,40) i)) as "attendu 255";
select sum(xp) as "total du jour (500)" from xp_events;
\echo '--- B : ne voit pas les XP de A, mais le classement montre A'
select set_config('request.jwt.claim.sub', :'B', false);
insert into profiles (id, pseudo) values (:'B', 'alice');
insert into profiles (id, pseudo) values (:'B', 'Bob');
select count(*) as "xp visibles par B (0)" from xp_events;
select count(*) as "profils visibles par B (1)" from profiles;
select pseudo_available('ALICE') as "ALICE dispo (f)", pseudo_available('Bob') as "Bob dispo pour B (t)";
select record_activity('[{"kind":"lesson","lesson":"bases-01-x"}]');
select * from leaderboard('week');
\echo '--- anon : classement oui, le reste non'
reset role; set role anon; select set_config('request.jwt.claim.sub', '', false);
select rank, pseudo, xp from leaderboard('all');
select * from profiles;
select record_activity('[]');
\echo '--- B supprime son compte'
reset role; set role authenticated; select set_config('request.jwt.claim.sub', :'B', false);
select delete_my_account();
reset role;
select (select count(*) from auth.users) as "users (1)", (select count(*) from profiles) as "profils (1)", (select count(*) from xp_events where user_id = :'B') as "xp de B (0)";
\echo '--- relancer la migration ne casse rien'

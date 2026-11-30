-- Takes the 20 made-up sample clients out of Luke's coach account again, with everything they
-- "logged", their own program copies and their logins. Luke's real clients are not touched
-- (only @sample.unfnshd.app addresses). Paste into the Supabase SQL Editor and Run.
begin;

create temp table sample_programs on commit drop as
  select p.id from public.programs p
  join public.clients c on c.id = p.client_id
  where c.pt_id = '4e069296-5e11-4be3-9dc9-1e046f734f89' and c.email like '%@sample.unfnshd.app';

-- Their sessions, check-ins, messages and the rest go with them (on delete cascade).
delete from public.clients
where pt_id = '4e069296-5e11-4be3-9dc9-1e046f734f89' and email like '%@sample.unfnshd.app';

-- Their program copies are unused now, so they can go too.
delete from public.programs where id in (select id from sample_programs);

delete from auth.users where email like '%@sample.unfnshd.app';

commit;

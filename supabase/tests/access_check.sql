-- Who can see and change what. Run in the SQL editor (or execute_sql) as postgres.
-- It always ends with an error on purpose, which undoes everything it tried, so it can
-- never change real data. The error message holds the result:
--   ACCESS CHECK: [] means every check passed; anything inside [ ] is a problem
--   (data one person could read or change that is not theirs).
--
-- People used (real accounts, nothing is saved):
--   client A  Luke Test  (coach A)     client B  Liam O'Brien (demo coach B)
--   client C  Jane       (coach A, same coach as A)
--   coach A   Luke's coach account     coach B   demo coach account
--   anon      someone not signed in
create temp table persona (who text, role text, uid uuid, own_clients uuid[], own_users uuid[], coach uuid);
grant select on persona to public;
insert into persona values
  ('client A', 'authenticated', '210b5030-f5cd-4287-af9a-a9cee859b625', array['f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62']::uuid[], array['210b5030-f5cd-4287-af9a-a9cee859b625','4e069296-5e11-4be3-9dc9-1e046f734f89']::uuid[], '4e069296-5e11-4be3-9dc9-1e046f734f89'),
  ('client C', 'authenticated', '573fea00-6906-4a66-93e1-3667e30b9ffc', array['7a28e527-484b-4013-98ce-8dae59cb9e07']::uuid[], array['573fea00-6906-4a66-93e1-3667e30b9ffc','4e069296-5e11-4be3-9dc9-1e046f734f89']::uuid[], '4e069296-5e11-4be3-9dc9-1e046f734f89'),
  ('client B', 'authenticated', 'a5dca033-d2b8-5503-bcfe-3328bdab02e8', array['fcb3ea76-e20c-50fc-ba57-e9d322e75541']::uuid[], array['a5dca033-d2b8-5503-bcfe-3328bdab02e8','9287e733-61a0-4b98-8452-afb80bc3129f']::uuid[], '9287e733-61a0-4b98-8452-afb80bc3129f'),
  ('coach A', 'authenticated', '4e069296-5e11-4be3-9dc9-1e046f734f89',
     (select array_agg(id) from public.clients where pt_id = '4e069296-5e11-4be3-9dc9-1e046f734f89'),
     (select array_agg(user_id) from public.clients where pt_id = '4e069296-5e11-4be3-9dc9-1e046f734f89' and user_id is not null) || '4e069296-5e11-4be3-9dc9-1e046f734f89'::uuid, null),
  ('coach B', 'authenticated', '9287e733-61a0-4b98-8452-afb80bc3129f',
     (select array_agg(id) from public.clients where pt_id = '9287e733-61a0-4b98-8452-afb80bc3129f'),
     (select array_agg(user_id) from public.clients where pt_id = '9287e733-61a0-4b98-8452-afb80bc3129f' and user_id is not null) || '9287e733-61a0-4b98-8452-afb80bc3129f'::uuid, null),
  ('anon', 'anon', null, array[]::uuid[], array[]::uuid[], null);

do $test$
declare
  p record;
  t text;
  n bigint;
  q text;
  other_client uuid;
  problems jsonb := '[]';
  client_tables text[] := array(
    select c.table_name::text from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'client_id'
    order by 1);
begin
  -- A reach-out from each coach to one of their clients, so the reach-out checks have rows
  -- to find (undone with everything else at the end).
  insert into public.reach_outs (client_id, coach_id, body) values
    ('7a28e527-484b-4013-98ce-8dae59cb9e07', '4e069296-5e11-4be3-9dc9-1e046f734f89', 'test'),
    ('fcb3ea76-e20c-50fc-ba57-e9d322e75541', '9287e733-61a0-4b98-8452-afb80bc3129f', 'test');
  -- And a check-in task each (client_tasks), so its read rule is tested on real rows.
  insert into public.client_tasks (client_id, kind, every_days, start_date, created_by) values
    ('7a28e527-484b-4013-98ce-8dae59cb9e07', 'photos', 28, current_date, '4e069296-5e11-4be3-9dc9-1e046f734f89'),
    ('fcb3ea76-e20c-50fc-ba57-e9d322e75541', 'photos', 28, current_date, '9287e733-61a0-4b98-8452-afb80bc3129f');
  for p in select * from persona loop
    execute format('set local role %I', p.role);
    perform set_config('request.jwt.claims',
      case when p.uid is null then '{"role":"anon"}' else json_build_object('sub', p.uid, 'role', 'authenticated')::text end, true);

    -- 1. Rows tied to a client that is not theirs (or, for a coach, not one of theirs).
    foreach t in array client_tables loop
      begin
        execute format('select count(*) from public.%I where client_id is not null and not (client_id = any ($1))', t)
          into n using coalesce(p.own_clients, array[]::uuid[]);
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'reads other clients'' ' || t, 'rows', n); end if;
      exception when insufficient_privilege then null; -- no access at all is fine
      end;
    end loop;

    -- 2. Tables keyed another way.
    for q, t in values
      ('select count(*) from public.clients where not (id = any ($1))', 'clients rows'),
      ('select count(*) from public.food_log_items i join public.food_logs f on f.id = i.food_log_id where not (f.client_id = any ($1))', 'food_log_items'),
      ('select count(*) from public.meals m join public.meal_plans mp on mp.id = m.meal_plan_id where mp.client_id is not null and not (mp.client_id = any ($1))', 'meals of other clients'' plans')
    loop
      begin
        execute q into n using coalesce(p.own_clients, array[]::uuid[]);
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'reads ' || t, 'rows', n); end if;
      exception when insufficient_privilege then null;
      end;
    end loop;

    for q, t in values
      ('select count(*) from public.profiles where not (id = any ($1))', 'other people''s profiles (names, emails)'),
      ('select count(*) from public.notifications where not (user_id = any ($1[1:1]))', 'other people''s notifications'),
      ('select count(*) from public.push_subscriptions where not (user_id = any ($1[1:1]))', 'other people''s push devices'),
      ('select count(*) from public.notification_settings where not (user_id = any ($1[1:1]))', 'other people''s notification settings')
    loop
      begin
        -- own_users starts with the person themselves (a coach also sees their clients'' profiles).
        execute q into n using (case when p.uid is null then array[]::uuid[] else array[p.uid] || coalesce(p.own_users, array[]::uuid[]) end);
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'reads ' || t, 'rows', n); end if;
      exception when insufficient_privilege then null;
      end;
    end loop;

    -- Coach-only and coach-owned things.
    begin
      if p.who like 'client%' or p.who = 'anon' then
        select count(*) into n from public.pt_notes;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'reads coach private notes (pt_notes)', 'rows', n); end if;
        select count(*) into n from public.reach_outs;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'reads the coach''s reach-out log', 'rows', n); end if;
      end if;
      select count(*) into n from public.reach_outs where coach_id is distinct from p.uid;
      if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'reads another coach''s reach-outs', 'rows', n); end if;
      select count(*) into n from public.checkin_questions where coach_id is distinct from coalesce(p.coach, p.uid);
      if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'reads another coach''s check-in questions', 'rows', n); end if;
      select count(*) into n from public.programs pr
        where not pr.is_on_demand and pr.created_by is distinct from p.uid
          and pr.created_by is distinct from p.coach
          and not exists (select 1 from public.program_assignments a where a.program_id = pr.id and a.client_id = any (coalesce(p.own_clients, array[]::uuid[])))
          and not exists (select 1 from public.clients c where c.user_id = pr.created_by and c.id = any (coalesce(p.own_clients, array[]::uuid[])));
      if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'reads another coach''s private programs', 'rows', n); end if;
      select count(*) into n from public.exercises e where not e.is_global and e.created_by is distinct from p.uid and e.created_by is distinct from p.coach
        and not exists (select 1 from public.clients c where c.pt_id = e.created_by and c.id = any (coalesce(p.own_clients, array[]::uuid[])));
      if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'reads another coach''s own exercises', 'rows', n); end if;
    exception when insufficient_privilege then null;
    end;

    -- 3. Photo files: progress photos are private to the client and their coach.
    begin
      select count(*) into n from storage.objects o
        where o.bucket_id = 'progress-photos'
          and not exists (select 1 from public.progress_photos ph where ph.client_id = any (coalesce(p.own_clients, array[]::uuid[]))
                          and (ph.photo_url like '%' || o.name or ph.photo_url = o.name));
      if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'lists progress photo files that are not theirs', 'rows', n); end if;
    exception when insufficient_privilege or undefined_column then null;
    end;

    -- 4. Changing someone else's things.
    if p.who = 'client A' then
      other_client := 'fcb3ea76-e20c-50fc-ba57-e9d322e75541'; -- client B
      begin
        insert into public.checkins (client_id) values (other_client);
        problems := problems || jsonb_build_object('who', p.who, 'what', 'sent a check-in as another client', 'rows', 1);
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        insert into public.coach_messages (client_id, sender_id, body) values (other_client, p.uid, 'test');
        problems := problems || jsonb_build_object('who', p.who, 'what', 'messaged another client''s thread', 'rows', 1);
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        update public.body_weight_logs set weight_kg = 1 where client_id = other_client; get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'changed another client''s weigh-ins', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        delete from public.workout_logs where client_id = other_client; get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'deleted another client''s sessions', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        update public.clients set pt_id = '9287e733-61a0-4b98-8452-afb80bc3129f' where id = p.own_clients[1]; get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'moved themselves to another coach', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        update public.profiles set role = 'pt' where id = p.uid; get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'made themselves a coach', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        update public.clients set pause_until = current_date + 30, paused_at = now() where id = p.own_clients[1]; get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'paused their own coaching', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        insert into public.reach_outs (client_id, coach_id) values (p.own_clients[1], p.uid);
        problems := problems || jsonb_build_object('who', p.who, 'what', 'wrote to the coach''s reach-out log', 'rows', 1);
      exception when insufficient_privilege or raise_exception or check_violation then null; end;
      begin
        update public.clients set calorie_target = 1 where id = 'fcb3ea76-e20c-50fc-ba57-e9d322e75541'; get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'changed another client''s record', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        insert into public.client_tasks (client_id, kind, every_days, start_date) values (p.own_clients[1], 'weigh_in', 7, current_date);
        problems := problems || jsonb_build_object('who', p.who, 'what', 'set their own check-in task (coach only)', 'rows', 1);
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        insert into public.client_intake (client_id, goals) values (other_client, array['strength']);
        problems := problems || jsonb_build_object('who', p.who, 'what', 'wrote another client''s starting answers', 'rows', 1);
      exception when insufficient_privilege or raise_exception or unique_violation or not_null_violation then null; end;
      begin
        update public.program_assignments set queued = true where client_id = p.own_clients[1]; get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'changed their coach''s program blocks', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
    end if;

    if p.who = 'coach A' then
      other_client := 'fcb3ea76-e20c-50fc-ba57-e9d322e75541'; -- coach B's client
      begin
        update public.clients set full_name = 'x' where id = other_client; get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'changed another coach''s client', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        update public.checkins set coach_reply = 'x' where client_id = other_client; get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'replied to another coach''s client', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        insert into public.scheduled_workouts (client_id, scheduled_date) values (other_client, current_date);
        problems := problems || jsonb_build_object('who', p.who, 'what', 'scheduled a session for another coach''s client', 'rows', 1);
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        insert into public.clients (pt_id, full_name) values ('9287e733-61a0-4b98-8452-afb80bc3129f', 'x');
        problems := problems || jsonb_build_object('who', p.who, 'what', 'added a client to another coach', 'rows', 1);
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        insert into public.reach_outs (client_id, coach_id) values (other_client, p.uid);
        problems := problems || jsonb_build_object('who', p.who, 'what', 'logged a reach-out to another coach''s client', 'rows', 1);
      exception when insufficient_privilege or raise_exception or check_violation then null; end;
      begin
        update public.clients set pause_until = current_date where id = other_client; get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'paused another coach''s client', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        delete from public.pt_notes where client_id = other_client; get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'deleted another coach''s notes', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        insert into public.client_tasks (client_id, kind, every_days, start_date) values (other_client, 'weigh_in', 7, current_date);
        problems := problems || jsonb_build_object('who', p.who, 'what', 'set a check-in task for another coach''s client', 'rows', 1);
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        update public.client_tasks set active = false where client_id = other_client; get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'stopped another coach''s check-in task', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        insert into public.program_assignments (client_id, program_id, start_date, is_active, queued)
          select other_client, pr.id, current_date + 7, false, true from public.programs pr where pr.created_by = p.uid limit 1;
        get diagnostics n = row_count;
        if n > 0 then problems := problems || jsonb_build_object('who', p.who, 'what', 'lined up a block for another coach''s client', 'rows', n); end if;
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        insert into public.programs (name, created_by) values ('x', '9287e733-61a0-4b98-8452-afb80bc3129f');
        problems := problems || jsonb_build_object('who', p.who, 'what', 'made a program in another coach''s name', 'rows', 1);
      exception when insufficient_privilege or raise_exception then null; end;
    end if;

    if p.who = 'anon' then
      begin
        insert into public.clients (pt_id, full_name) values ('4e069296-5e11-4be3-9dc9-1e046f734f89', 'x');
        problems := problems || jsonb_build_object('who', p.who, 'what', 'added a client without signing in', 'rows', 1);
      exception when insufficient_privilege or raise_exception then null; end;
      begin
        insert into public.profiles (id, full_name, role) values (gen_random_uuid(), 'x', 'pt');
        problems := problems || jsonb_build_object('who', p.who, 'what', 'created a profile without signing in', 'rows', 1);
      exception when insufficient_privilege or raise_exception then null; end;
    end if;

    reset role;
  end loop;
  raise exception 'ACCESS CHECK: %', problems::text;
end
$test$;

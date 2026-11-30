-- Programs built for one client, copying on assign, and the coach's workout library (1 Dec 2026). Additive.
--
-- programs.client_id: a program (block) that belongs to one client. Built in the client's
-- Training tab, or the copy made when a coach assigns a program. It never shows in the
-- coach's Programs page. If the client is deleted it falls back to the coach's programs.
alter table public.programs
  add column client_id uuid references public.clients(id) on delete set null;

create index programs_client_id_idx on public.programs (client_id) where client_id is not null;

-- Only a program's owner may tie it to a client, and only to one of their own clients.
create function private.guard_program_client()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.client_id is not null
     and not exists (select 1 from public.clients c where c.id = new.client_id and c.pt_id = new.created_by) then
    raise exception 'A program can only belong to one of its owner''s clients' using errcode = '42501';
  end if;
  return new;
end $function$;

revoke all on function private.guard_program_client() from public, anon, authenticated;

create trigger guard_program_client
  before insert or update of client_id, created_by on public.programs
  for each row when (new.client_id is not null)
  execute function private.guard_program_client();

-- Read rule: as before, plus a coach's library workouts (kind 'workout', not on demand,
-- not tied to a client) for that coach's own clients, so they can add one as an extra day.
create or replace function private.can_read_program(p_program_id uuid)
returns boolean
language sql
stable security definer
set search_path to ''
as $function$
  select exists (
    select 1
    from public.programs p
    where p.id = p_program_id
      and (select auth.uid()) is not null
      and (
        p.created_by = (select auth.uid())
        or p.is_on_demand
        or exists (
          select 1
          from public.program_assignments pa
          join public.clients c on c.id = pa.client_id
          where pa.program_id = p.id and c.user_id = (select auth.uid())
        )
        or exists (
          select 1
          from public.clients c
          where c.user_id = p.created_by and c.pt_id = (select auth.uid())
        )
        or (
          p.kind = 'workout' and p.client_id is null
          and exists (
            select 1 from public.clients c
            where c.user_id = (select auth.uid()) and c.pt_id = p.created_by and c.archived_at is null
          )
        )
      )
  );
$function$;

-- A coach assigning a program gives the client their own copy (copy_program), tied to
-- them, so changes for one client never touch the original or anyone else's.
create function public.copy_program_for_client(p_program uuid, p_client uuid)
returns uuid
language plpgsql
set search_path = ''
as $function$
declare new_prog uuid;
begin
  if not exists (select 1 from public.clients c where c.id = p_client and c.pt_id = (select auth.uid())) then
    raise exception 'not_your_client' using errcode = '42501';
  end if;
  new_prog := public.copy_program(p_program);
  update public.programs set client_id = p_client where id = new_prog;
  return new_prog;
end $function$;

revoke all on function public.copy_program_for_client(uuid, uuid) from public, anon;
grant execute on function public.copy_program_for_client(uuid, uuid) to authenticated;

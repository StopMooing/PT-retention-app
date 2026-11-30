-- Only a client's coach may line up a program block (program_assignments.queued).
-- Clients can insert and update assignments they started themselves (on-demand programs,
-- programs they made), and without this a crafted request could mark one as queued, so the
-- hourly private.start_queued_programs would put it in place of the coach's program.
-- The hourly job runs with no signed-in user (auth.uid() null) and is not affected.
create function private.guard_program_queue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (tg_op = 'INSERT' or not old.queued)
     and (select auth.uid()) is not null
     and not exists (select 1 from public.clients c where c.id = new.client_id and c.pt_id = (select auth.uid())) then
    raise exception 'Only the coach can line up a program block' using errcode = '42501';
  end if;
  return new;
end $function$;

revoke all on function private.guard_program_queue() from public, anon, authenticated;

create trigger guard_program_queue
  before insert or update of queued on public.program_assignments
  for each row when (new.queued)
  execute function private.guard_program_queue();

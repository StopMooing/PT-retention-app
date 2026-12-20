-- A client can take a session out of their week only if they added it themselves.
-- Coaches can still remove any session of their own clients. (Restrictive: applies on top
-- of the existing delete policies.)
create policy "Delete only sessions you added, or your clients' sessions" on public.scheduled_workouts
  as restrictive for delete to authenticated
  using (
    created_by = (select auth.uid())
    or exists (select 1 from public.clients c where c.id = client_id and c.pt_id = (select auth.uid()))
  );

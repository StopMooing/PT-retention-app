-- A coached client normally sees only the plan their coach set (plus the coach's library
-- workouts). The coach can let one client browse the on-demand programs too (Edit details).
-- Clients cannot change it themselves (private.guard_client_update allows them only their
-- nutrition targets and photo).
alter table public.clients add column can_browse_programs boolean not null default false;

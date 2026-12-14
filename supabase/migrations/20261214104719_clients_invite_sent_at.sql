-- When the coach last emailed this client their invite (send-invite function), so the app can
-- say "Invite sent 14 Dec" and offer to send it again.
alter table public.clients add column if not exists invite_sent_at timestamptz;

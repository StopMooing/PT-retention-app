-- Photos and videos in the coach chat (form checks), 30 Nov 2026. Additive only.
-- A message can carry one attachment: a file in the private chat-media bucket, in the
-- client's folder (<client id>/...). Only that client and their coach can upload to or
-- view the folder; the app shows files through short-lived signed links. The body stays
-- required (the app fills in "Form check" when there is no note).
alter table public.coach_messages
  add column attachment_path text,
  add column attachment_kind text check (attachment_kind in ('image', 'video')),
  add constraint coach_messages_attachment_in_thread check (
    attachment_path is null
    or (attachment_kind is not null and split_part(attachment_path, '/', 1) = client_id::text)
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do nothing;

create policy "Chat media: the client or their coach can view"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-media'
    and exists (
      select 1 from public.clients c
      where c.id::text = (storage.foldername(name))[1]
        and (c.user_id = (select auth.uid()) or c.pt_id = (select auth.uid()))
    )
  );

create policy "Chat media: the client or their coach can upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-media'
    and exists (
      select 1 from public.clients c
      where c.id::text = (storage.foldername(name))[1]
        and (c.user_id = (select auth.uid()) or c.pt_id = (select auth.uid()))
    )
  );

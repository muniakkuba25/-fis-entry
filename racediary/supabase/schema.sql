-- RaceDiary cloud database for Supabase.
-- Run this once in the Supabase SQL editor (or with the Management API) on a new project.
-- It is safe to run again: every statement checks whether its object already exists.
--
-- Data model: every diary record (training session, run, video entry, note, goal, ...) is one row in
-- public.records, owned by the signed-in user. Row-level security makes each diary private.
-- Video files and photos live in two private storage buckets, in a folder named after the user's id.

-- ---------------------------------------------------------------- records
create table if not exists public.records (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text not null check (tbl ~ '^[a-zA-Z]{2,32}$'),
  id         text not null check (length(id) between 1 and 200),
  data       jsonb,
  deleted    boolean not null default false,
  updated_at bigint not null,                 -- client time in ms; newer wins
  server_at  timestamptz not null default clock_timestamp(),
  device     text,
  primary key (user_id, tbl, id)
);
create index if not exists records_user_server on public.records (user_id, server_at);

-- Keep the newest version (last writer wins) and stamp the server time used by incremental sync.
create or replace function public.records_before_write() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id or new.tbl <> old.tbl or new.id <> old.id then
      raise exception 'records: key columns cannot change';
    end if;
    if new.updated_at < old.updated_at then
      return null; -- an older version arrived late: keep the newer one
    end if;
  end if;
  new.server_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists records_bw on public.records;
create trigger records_bw before insert or update on public.records
  for each row execute function public.records_before_write();

-- ---------------------------------------------------------------- coach sharing
create table if not exists public.shares (
  id           uuid primary key default gen_random_uuid(),
  athlete_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  athlete_name text,
  coach_email  text not null check (position('@' in coach_email) > 1),
  coach_id     uuid references auth.users (id) on delete cascade,
  coach_name   text,
  tables       text[] not null default array['sessions','runs','places','videos','annotations','coachNotes'],
  can_comment  boolean not null default true,
  status       text not null default 'pending' check (status in ('pending','active')),
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz
);
create unique index if not exists shares_athlete_email on public.shares (athlete_id, lower(coach_email));
create index if not exists shares_coach on public.shares (coach_id);

-- True when the signed-in user is an active coach of this athlete with access to this table.
create or replace function public.coach_can_read(p_athlete uuid, p_tbl text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shares s
    where s.athlete_id = p_athlete and s.coach_id = auth.uid() and s.status = 'active' and p_tbl = any (s.tables));
$$;
-- Same check for a storage folder name (the athlete's id as text), without failing on other names.
-- A coach may open an athlete's files only for what was shared: videos, thumbnails and saved frames need
-- "videos", voice notes need "sessions", photos need "equipment".  Paths: videos/<athlete>/<id>, media/<athlete>/<kind>/<id>.
create or replace function public.coach_can_read_file(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = public, storage as $$
  select exists (select 1 from public.shares s
    where s.athlete_id::text = (storage.foldername(p_name))[1] and s.coach_id = auth.uid() and s.status = 'active'
      and case
        when p_bucket = 'videos' then 'videos' = any (s.tables)
        when (storage.foldername(p_name))[2] in ('thumb', 'frame') then 'videos' = any (s.tables)
        when (storage.foldername(p_name))[2] = 'voice' then 'sessions' = any (s.tables)
        when (storage.foldername(p_name))[2] = 'photo' then 'equipment' = any (s.tables)
        else false
      end);
$$;
create or replace function public.coach_can_write(p_athlete uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shares s
    where s.athlete_id = p_athlete and s.coach_id = auth.uid() and s.status = 'active' and s.can_comment);
$$;

-- True when p_email is the signed-in user's own, confirmed email address.
create or replace function public.is_my_confirmed_email(p_email text) returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (select 1 from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null and lower(u.email) = lower(p_email));
$$;

-- The coach accepts an invitation that was sent to their (confirmed) email address.
create or replace function public.accept_share(p_id uuid, p_name text default null) returns void
language plpgsql security definer set search_path = public, auth as $$
declare v_email text; v_confirmed timestamptz;
begin
  select email, email_confirmed_at into v_email, v_confirmed from auth.users where id = auth.uid();
  if v_email is null or v_confirmed is null then
    raise exception 'Confirm your email address first';
  end if;
  update public.shares
     set coach_id = auth.uid(), coach_name = coalesce(nullif(trim(p_name), ''), coach_name),
         status = 'active', accepted_at = now()
   where id = p_id and lower(coach_email) = lower(v_email);
  if not found then raise exception 'No invitation for this email address'; end if;
end $$;

-- ---------------------------------------------------------------- devices (for "Manage devices")
create table if not exists public.devices (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         text not null,
  name       text,
  last_seen  timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- ---------------------------------------------------------------- two-step sign-in
-- True unless the user has turned on two-step sign-in and this session has not passed the second step.
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified');
$$;

-- ---------------------------------------------------------------- delete my account
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  delete from public.records where user_id = auth.uid();
  delete from public.shares where athlete_id = auth.uid() or coach_id = auth.uid();
  delete from public.devices where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.delete_my_account() from public, anon;
revoke all on function public.mfa_ok() from public, anon;
revoke all on function public.accept_share(uuid, text) from public, anon;
revoke all on function public.coach_can_read(uuid, text) from public, anon;
revoke all on function public.coach_can_write(uuid) from public, anon;
revoke all on function public.coach_can_read_file(text, text) from public, anon;
revoke all on function public.is_my_confirmed_email(text) from public, anon;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.mfa_ok() to authenticated;
grant execute on function public.accept_share(uuid, text) to authenticated;
grant execute on function public.coach_can_read(uuid, text) to authenticated;
grant execute on function public.coach_can_write(uuid) to authenticated;
grant execute on function public.coach_can_read_file(text, text) to authenticated;
grant execute on function public.is_my_confirmed_email(text) to authenticated;

-- ---------------------------------------------------------------- row-level security
-- Table rights for the Data API (newer projects no longer grant them by default). The row rules below decide which rows.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.records, public.shares, public.devices to authenticated;
revoke all on public.records, public.shares, public.devices from anon;

alter table public.records enable row level security;
alter table public.shares enable row level security;
alter table public.devices enable row level security;

drop policy if exists "own records" on public.records;
create policy "own records" on public.records for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "coach reads shared records" on public.records;
create policy "coach reads shared records" on public.records for select to authenticated
  using (public.coach_can_read(user_id, tbl));

-- Coaches may add comments, drawings, ratings and goals to an athlete's diary, and change only their own.
drop policy if exists "coach adds notes" on public.records;
create policy "coach adds notes" on public.records for insert to authenticated
  with check (tbl in ('annotations','coachNotes') and data ->> 'coachId' = auth.uid()::text and public.coach_can_write(user_id));
drop policy if exists "coach edits own notes" on public.records;
create policy "coach edits own notes" on public.records for update to authenticated
  using (tbl in ('annotations','coachNotes') and data ->> 'coachId' = auth.uid()::text and public.coach_can_write(user_id))
  with check (tbl in ('annotations','coachNotes') and data ->> 'coachId' = auth.uid()::text and public.coach_can_write(user_id));

drop policy if exists "athlete manages shares" on public.shares;
create policy "athlete manages shares" on public.shares for all to authenticated
  using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());
drop policy if exists "coach sees shares" on public.shares;
create policy "coach sees shares" on public.shares for select to authenticated
  using (coach_id = auth.uid() or public.is_my_confirmed_email(coach_email));
drop policy if exists "coach leaves" on public.shares;
create policy "coach leaves" on public.shares for delete to authenticated
  using (coach_id = auth.uid());

drop policy if exists "invitee declines" on public.shares;
create policy "invitee declines" on public.shares for delete to authenticated
  using (status = 'pending' and public.is_my_confirmed_email(coach_email));

drop policy if exists "own devices" on public.devices;
create policy "own devices" on public.devices for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Restrictive: applies on top of every policy above.
drop policy if exists "two-step when on" on public.records;
create policy "two-step when on" on public.records as restrictive for all to authenticated
  using (public.mfa_ok()) with check (public.mfa_ok());
drop policy if exists "two-step when on" on public.shares;
create policy "two-step when on" on public.shares as restrictive for all to authenticated
  using (public.mfa_ok()) with check (public.mfa_ok());
drop policy if exists "two-step when on" on public.devices;
create policy "two-step when on" on public.devices as restrictive for all to authenticated
  using (public.mfa_ok()) with check (public.mfa_ok());

-- ---------------------------------------------------------------- realtime
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'records') then
    alter publication supabase_realtime add table public.records;
  end if;
end $$;

-- ---------------------------------------------------------------- private storage
-- videos: the video files.  media: thumbnails, photos, voice notes and saved frames.
-- Raise file_size_limit if your plan allows bigger uploads (Free plan: 50 MB per file).
insert into storage.buckets (id, name, public, file_size_limit)
values ('videos', 'videos', false, 52428800), ('media', 'media', false, 20971520)
on conflict (id) do nothing;

drop policy if exists "own files" on storage.objects;
create policy "own files" on storage.objects for all to authenticated
  using (bucket_id in ('videos','media') and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id in ('videos','media') and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "two-step when on" on storage.objects;
create policy "two-step when on" on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('videos','media') or public.mfa_ok()) with check (bucket_id not in ('videos','media') or public.mfa_ok());

drop policy if exists "coach reads shared files" on storage.objects;
create policy "coach reads shared files" on storage.objects for select to authenticated
  using (bucket_id in ('videos','media') and public.coach_can_read_file(bucket_id, name));

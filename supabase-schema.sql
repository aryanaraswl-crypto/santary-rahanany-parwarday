-- Run this once in Supabase SQL Editor.
create table if not exists public.center_data (
  id text primary key check (id = 'main'),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.center_data enable row level security;
-- No public policies: only the server-side service role can access this table.


-- Private storage for child profile photos. Photos are accessed only through
-- the server API after the center PIN has been checked.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('child-photos', 'child-photos', false, 524288, array['image/jpeg'])
on conflict (id) do update
set public = false,
    file_size_limit = 524288,
    allowed_mime_types = array['image/jpeg'];

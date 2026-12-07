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


-- Device subscriptions for shared web push notifications. Each phone/browser
-- registers its own endpoint after the user grants notification permission.
create table if not exists public.center_push_subscriptions (
  endpoint text primary key,
  subscription jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.center_push_subscriptions enable row level security;
-- No public policies: only the server-side service role can access subscriptions.

-- Prevent the same child's 15th-birthday reminder from being sent more than once.
create table if not exists public.center_birthday_notices (
  child_id text not null,
  birthday_year integer not null,
  sent_at timestamptz not null default now(),
  primary key (child_id, birthday_year)
);
alter table public.center_birthday_notices enable row level security;
-- No public policies: only the server-side service role can access notice history.

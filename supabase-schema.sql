-- Run this once in Supabase SQL Editor.
create table if not exists public.center_data (
  id text primary key check (id = 'main'),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.center_data enable row level security;
-- No public policies: only the server-side service role can access this table.

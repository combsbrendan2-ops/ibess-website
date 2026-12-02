-- Schema for the bare-bones site (run once in the Supabase SQL editor).

create table if not exists team_members (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  email       text unique,
  role        text,
  year        text,
  major       text,
  bio         text,
  linkedin    text,
  github      text,
  image_url   text,
  featured    boolean not null default false,
  active      boolean not null default true,
  member_type text,
  project     text,
  sort_order  integer not null default 100,
  join_date   timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists users (
  id             uuid primary key default gen_random_uuid(),
  email          text not null unique,
  name           text not null default '',
  image          text,
  google_id      text,
  roles          text[] not null default array['USER'],
  profile        jsonb not null default '{}'::jsonb,
  team_member_id uuid references team_members(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists audit_log (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid,
  user_email  text,
  action      text not null,
  target_type text,
  target_id   text,
  meta        jsonb,
  ip          text,
  user_agent  text,
  created_at  timestamptz not null default now()
);

-- The app talks to Supabase with the service role key on the server only.
-- Enable RLS with no policies so the public anon key cannot read or write.
alter table users        enable row level security;
alter table team_members enable row level security;
alter table audit_log   enable row level security;

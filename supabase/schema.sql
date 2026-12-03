-- IBESS website schema. Run once in the Supabase SQL editor (safe to re-run).
--
-- The app only talks to Supabase from the server with the service role key.
-- Row level security is enabled with no policies, so the public anon key
-- cannot read or write any of these tables.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Users and roles
-- Stored roles: USER, EXEC (board), ADMIN. MEMBER is never stored: anyone
-- whose email is on the roster is a member.
-- ---------------------------------------------------------------------------
create table if not exists users (
  id          uuid primary key default gen_random_uuid(),
  email       text not null unique,
  name        text not null default '',
  image       text,
  google_id   text,
  roles       text[] not null default array['USER'],
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Cohort roster: the Google emails allowed to sign in as members.
-- Board members edit it in the hub (Cohort roster).
-- ---------------------------------------------------------------------------
create table if not exists roster (
  email       text primary key,
  name        text not null default '',
  added_by    text,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Requests to join the roster, from the public application form.
-- Approving one adds the email to the roster.
-- ---------------------------------------------------------------------------
create table if not exists join_requests (
  id          uuid primary key default gen_random_uuid(),
  email       text not null unique,
  first_name  text not null,
  last_name   text not null,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  reviewed_by text,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists join_requests_status_idx on join_requests (status);

-- ---------------------------------------------------------------------------
-- Executive board elections
-- ---------------------------------------------------------------------------
create table if not exists elections (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text not null default '',
  status      text not null default 'draft'
                check (status in ('draft', 'applications_open', 'voting_open', 'closed')),
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists election_positions (
  id          uuid primary key default gen_random_uuid(),
  election_id uuid not null references elections(id) on delete cascade,
  title       text not null,
  description text not null default '',
  sort_order  integer not null default 0
);

create index if not exists election_positions_election_idx on election_positions (election_id);

-- A member's candidacy for one position
create table if not exists exec_applications (
  id              uuid primary key default gen_random_uuid(),
  election_id     uuid not null references elections(id) on delete cascade,
  position_id     uuid not null references election_positions(id) on delete cascade,
  applicant_email text not null,
  applicant_name  text not null,
  statement       text not null,
  status          text not null default 'pending'
                    check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (position_id, applicant_email)
);

create index if not exists exec_applications_election_idx on exec_applications (election_id);

-- One vote per member per position (changeable while voting is open)
create table if not exists votes (
  id           uuid primary key default gen_random_uuid(),
  election_id  uuid not null references elections(id) on delete cascade,
  position_id  uuid not null references election_positions(id) on delete cascade,
  candidate_id uuid not null references exec_applications(id) on delete cascade,
  voter_email  text not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (position_id, voter_email)
);

create index if not exists votes_election_idx on votes (election_id);

-- ---------------------------------------------------------------------------
-- Audit log of admin actions
-- ---------------------------------------------------------------------------
create table if not exists audit_log (
  id          uuid primary key default gen_random_uuid(),
  actor_email text,
  action      text not null,
  target_type text,
  target_id   text,
  meta        jsonb,
  created_at  timestamptz not null default now()
);

alter table users               enable row level security;
alter table roster              enable row level security;
alter table join_requests       enable row level security;
alter table elections           enable row level security;
alter table election_positions  enable row level security;
alter table exec_applications   enable row level security;
alter table votes               enable row level security;
alter table audit_log           enable row level security;

-- IBESS website schema. Run once in the Supabase SQL editor (safe to re-run).
--
-- The app only talks to Supabase from the server with the service role key.
-- Row level security is enabled with no policies, so the public anon key
-- cannot read or write any of these tables.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Users: everyone who has signed in. Access comes from roles (below), not
-- from this table. The roles column is legacy and only read by the one-time
-- migration further down.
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

-- Grade level (class standing), set by board members on the roster page.
-- Added separately so databases created before it existed pick it up on re-run.
alter table roster add column if not exists grade_level text
  check (grade_level in ('Freshman', 'Sophomore', 'Junior', 'Senior', 'Graduate'));

-- Graduation year replaces grade level. alumni_override lets a board member
-- force someone to Alumni or Member regardless of the year.
alter table roster add column if not exists grad_year smallint
  check (grad_year between 2000 and 2100);
alter table roster add column if not exists alumni_override text
  check (alumni_override in ('alumni', 'member'));

-- One-time migration: turn grade level into a grad year, then clear it so
-- re-runs don't touch rows again. The end year is the spring the current
-- school year finishes in (June onward counts toward the next spring).
-- Graduate maps to the most recent June 1 that has passed, so they count as
-- alumni right away: this year from June onward, otherwise last year.
update roster set grad_year = (
  case grade_level
    when 'Graduate' then extract(year from now())::int
         - (case when extract(month from now()) >= 6 then 0 else 1 end)
    else extract(year from now())::int
         + (case when extract(month from now()) >= 6 then 1 else 0 end)
         + (case grade_level when 'Junior' then 1 when 'Sophomore' then 2 when 'Freshman' then 3 else 0 end)
  end
)::smallint
where grade_level is not null and grad_year is null;
update roster set grade_level = null where grade_level is not null and grad_year is not null;

-- Member profiles for the directory.
create table if not exists member_profiles (
  email           text primary key,
  photo_path      text,
  majors          text[] not null default '{}',
  major_other     text,
  clubs           text[] not null default '{}',
  field_interests text[] not null default '{}',
  field_other     text,
  linkedin_url    text,
  show_email      boolean not null default true,
  show_linkedin   boolean not null default true,
  hidden          boolean not null default false,
  completed_at    timestamptz,
  updated_at      timestamptz not null default now()
);

create table if not exists member_experiences (
  id         uuid primary key default gen_random_uuid(),
  email      text not null,
  kind       text not null,
  company    text not null,
  role       text not null default '',
  term       text not null default '',
  is_current boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- Added separately (and guarded) so databases created before it existed pick it up on re-run.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'member_experiences_kind_check'
      and conrelid = 'member_experiences'::regclass
  ) then
    alter table member_experiences
      add constraint member_experiences_kind_check check (kind in ('internship', 'job'));
  end if;
end $$;

create index if not exists member_experiences_email_idx on member_experiences (email);
create index if not exists member_experiences_company_idx on member_experiences (lower(company));

create table if not exists directory_settings (
  id              integer primary key check (id = 1),
  onboarding_mode text not null default 'nudge' check (onboarding_mode in ('nudge', 'required', 'optional')),
  required_fields text[] not null default array['photo', 'majors', 'grad_year']
);

insert into directory_settings (id) values (1) on conflict do nothing;

-- First-sign-in onboarding flow: the board's question list (empty means the
-- defaults in src/lib/onboarding-flow.ts) and which questions can be skipped.
alter table directory_settings add column if not exists onboarding_questions jsonb not null default '[]'::jsonb;
alter table directory_settings add column if not exists onboarding_skip_mode text not null default 'optional';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'directory_settings_skip_mode_check') then
    alter table directory_settings
      add constraint directory_settings_skip_mode_check check (onboarding_skip_mode in ('optional', 'any', 'none'));
  end if;
end $$;

-- When someone finished the flow, and the questions they answered or skipped in it.
-- Everyone with a profile when this column arrives counts as onboarded already.
-- Guarded so re-running this file never marks newer members as done.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_name = 'member_profiles' and column_name = 'onboarded_at'
  ) then
    alter table member_profiles add column onboarded_at timestamptz;
    update member_profiles set onboarded_at = now();
  end if;
end $$;
alter table member_profiles add column if not exists onboarding_seen text[] not null default '{}';

alter table member_profiles    enable row level security;
alter table member_experiences enable row level security;
alter table directory_settings enable row level security;

-- Public bucket for member headshots.
insert into storage.buckets (id, name, public) values ('headshots', 'headshots', true)
  on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Roles and who holds them
--
-- Permissions are defined in the app (src/lib/roles.ts). Each role lists the
-- permissions it grants; admins edit roles on the hub's Roles page.
--   member - built in: everyone on the roster holds it automatically
--   admin  - built in: always has every permission, can't be deleted
-- Assignments are keyed by email, so people on the roster can be given roles
-- before they ever sign in.
-- ---------------------------------------------------------------------------
create table if not exists roles (
  id          text primary key default gen_random_uuid()::text,
  name        text not null unique,
  description text not null default '',
  permissions text[] not null default '{}',
  is_system   boolean not null default false,
  sort_order  integer not null default 100,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists role_assignments (
  email       text not null,
  role_id     text not null references roles(id) on delete cascade,
  assigned_by text,
  created_at  timestamptz not null default now(),
  primary key (email, role_id)
);

create index if not exists role_assignments_role_idx on role_assignments (role_id);

-- Starting roles, matching how access worked before roles were editable.
-- "on conflict do nothing" keeps any changes made in the hub.
insert into roles (id, name, description, permissions, is_system, sort_order) values
  ('member', 'Cohort member', 'Everyone on the cohort roster.',
     array['hub.access', 'elections.participate'], true, 0),
  ('exec', 'Executive board', 'Board members. Manage the roster and review applications.',
     array['hub.access', 'elections.participate', 'roster.view', 'roster.edit', 'applications.review',
           'calendar.edit'], false, 10),
  ('admin', 'Admin', 'Full access. Always has every permission.',
     array['hub.access', 'elections.participate', 'roster.view', 'roster.edit', 'applications.review',
           'elections.manage', 'elections.results', 'roles.assign', 'roles.manage',
           'calendar.edit', 'calendar.manage', 'hub.tabs.edit'], true, 1000)
on conflict (id) do nothing;

-- Alumni: roster members past their graduation date hold this instead of Member.
insert into roles (id, name, description, permissions, is_system, sort_order) values
  ('alumni', 'Alumni', 'Graduated cohort members. See the directory and edit their own profile.',
     array['hub.access'], true, 5)
on conflict (id) do nothing;

-- Admin always has every permission in the app; keep the stored list in step.
update roles set permissions = array_append(permissions, 'hub.tabs.edit')
  where id = 'admin' and not ('hub.tabs.edit' = any(permissions));

-- One-time migration from the old users.roles column (EXEC / ADMIN).
-- Clearing the old values afterwards keeps re-runs from undoing changes
-- made in the hub.
insert into role_assignments (email, role_id, assigned_by)
  select email, 'admin', 'migration' from users where 'ADMIN' = any(roles)
  on conflict do nothing;
insert into role_assignments (email, role_id, assigned_by)
  select email, 'exec', 'migration' from users
  where 'EXEC' = any(roles) and exists (select 1 from roles where id = 'exec')
  on conflict do nothing;
update users set roles = array['USER'] where roles <> array['USER'];

-- ---------------------------------------------------------------------------
-- Teams. A team is a group of roster members (Finance Team, Consulting Team).
-- Team access reuses roles: each team owns one "base" role (holding it means
-- being on the team) plus any number of position roles (Lead, Analyst) with
-- their own permissions. Hub tabs are shown to roles, so ticking a team's role
-- on a tab makes that tab team-only. Deleting a team deletes its roles.
-- ---------------------------------------------------------------------------
create table if not exists teams (
  id          text primary key default gen_random_uuid()::text,
  name        text not null unique,
  description text not null default '',
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table roles add column if not exists team_id text references teams(id) on delete cascade;
alter table roles add column if not exists team_base boolean not null default false;
create index if not exists roles_team_idx on roles (team_id);

-- New permissions; admin always holds every one.
update roles set permissions = array_append(permissions, 'teams.manage')
  where id = 'admin' and not ('teams.manage' = any(permissions));
update roles set permissions = array_append(permissions, 'scheduling.manage')
  where id = 'admin' and not ('scheduling.manage' = any(permissions));

-- ---------------------------------------------------------------------------
-- Scheduling polls (like When2meet). A board member picks dates and hours and
-- assigns people; each person paints the 30-minute slots they can do. Slots are
-- stored as local wall-clock keys ("2026-12-08T15:30") in the poll's time zone.
-- member_availability_defaults remembers each person's weekly pattern
-- (key "weekday-HH:MM", Sunday = 0) so the next poll starts pre-filled.
-- ---------------------------------------------------------------------------
create table if not exists meeting_polls (
  id          text primary key default gen_random_uuid()::text,
  title       text not null,
  description text not null default '',
  dates       text[] not null,
  start_hour  smallint not null,
  end_hour    smallint not null,
  time_zone   text not null default 'America/Detroit',
  team_id     text references teams(id) on delete set null,
  closed      boolean not null default false,
  created_by  text,
  created_at  timestamptz not null default now()
);

create table if not exists meeting_poll_invitees (
  poll_id     text not null references meeting_polls(id) on delete cascade,
  email       text not null,
  created_at  timestamptz not null default now(),
  primary key (poll_id, email)
);
create index if not exists meeting_poll_invitees_email_idx on meeting_poll_invitees (email);

create table if not exists meeting_poll_responses (
  poll_id     text not null references meeting_polls(id) on delete cascade,
  email       text not null,
  slots       text[] not null default '{}',
  updated_at  timestamptz not null default now(),
  primary key (poll_id, email)
);

create table if not exists member_availability_defaults (
  email       text primary key,
  slots       text[] not null default '{}',
  updated_at  timestamptz not null default now()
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
-- Settings the app keeps for itself (calendar sync state and the like)
-- ---------------------------------------------------------------------------
create table if not exists app_settings (
  key         text primary key,
  value       jsonb,
  updated_at  timestamptz not null default now()
);

-- One-time: give the Executive board role "Edit the calendar" on databases
-- created before the calendar existed. The marker keeps re-runs from
-- re-adding it after an admin takes it away.
do $$
begin
  if not exists (select 1 from app_settings where key = 'seed.calendar_permission') then
    update roles set permissions = array_append(permissions, 'calendar.edit')
      where id = 'exec' and not ('calendar.edit' = any(permissions));
    insert into app_settings (key, value) values ('seed.calendar_permission', 'true'::jsonb);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Event calendar. Optionally kept in two-way sync with a Google Calendar
-- (see README). Times are stored as instants; all-day events as dates with
-- an exclusive end date, like Google Calendar. Repeating events store an
-- iCalendar RRULE and the occurrences that were removed (exdates).
-- ---------------------------------------------------------------------------
create table if not exists calendar_events (
  id              uuid primary key default gen_random_uuid(),
  title           text not null default '',
  description     text not null default '',
  location        text not null default '',
  all_day         boolean not null default false,
  start_at        timestamptz,
  end_at          timestamptz,
  start_date      date,
  end_date        date,
  timezone        text not null default 'America/Detroit',
  rrule           text,
  exdates         text[] not null default '{}',
  color           text,
  google_event_id text unique,
  -- Set when this row is one changed appearance of a repeating Google event
  google_recurring_event_id text,
  original_start  text,
  sync_state      text not null default 'pending' check (sync_state in ('pending', 'synced', 'error')),
  sync_error      text,
  deleted_at      timestamptz,
  created_by      text,
  updated_by      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (
    (all_day and start_date is not null and end_date is not null)
    or (not all_day and start_at is not null and end_at is not null)
  )
);

create index if not exists calendar_events_start_at_idx on calendar_events (start_at);
create index if not exists calendar_events_start_date_idx on calendar_events (start_date);
create index if not exists calendar_events_recurring_idx on calendar_events (google_recurring_event_id);
create index if not exists calendar_events_sync_idx on calendar_events (sync_state) where sync_state <> 'synced';

-- ---------------------------------------------------------------------------
-- Audit log of admin actions
-- One-time: every panel is now hideable per role through "view.*" permissions.
-- Give them to every role that can open the hub so nobody loses a page. The
-- marker keeps re-runs from re-adding one an admin has since removed.
do $$
begin
  if not exists (select 1 from app_settings where key = 'migration.view-permissions') then
    update roles r set permissions = (
      select array_agg(distinct p) from unnest(
        r.permissions || array['view.overview', 'view.calendar', 'view.members', 'view.teams', 'view.scheduling']
      ) as p
    )
    where 'hub.access' = any(r.permissions);
    insert into app_settings (key, value) values ('migration.view-permissions', 'true'::jsonb);
  end if;
end $$;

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

-- ---------------------------------------------------------------------------
-- Hub tabs: custom pages in the member hub, edited on the Hub tabs page.
-- visible_role_ids lists the roles that can see a tab (Admin always can and
-- is never stored). Blocks with tab_id null belong to Overview.
-- ---------------------------------------------------------------------------
create table if not exists hub_tabs (
  id               uuid primary key default gen_random_uuid(),
  title            text not null,
  visible_role_ids text[] not null default '{}',
  sort_order       integer not null default 0,
  created_by       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists hub_blocks (
  id          uuid primary key default gen_random_uuid(),
  tab_id      uuid references hub_tabs(id) on delete cascade,
  type        text not null check (type in ('announcement', 'link')),
  title       text not null default '',
  body        text not null default '',
  url         text,
  sort_order  integer not null default 0,
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists hub_blocks_tab_idx on hub_blocks (tab_id, sort_order);

alter table users               enable row level security;
alter table roster              enable row level security;
alter table join_requests       enable row level security;
alter table elections           enable row level security;
alter table election_positions  enable row level security;
alter table exec_applications   enable row level security;
alter table votes               enable row level security;
alter table audit_log           enable row level security;
alter table roles               enable row level security;
alter table role_assignments    enable row level security;
alter table hub_tabs            enable row level security;
alter table hub_blocks          enable row level security;
alter table app_settings        enable row level security;
alter table calendar_events     enable row level security;

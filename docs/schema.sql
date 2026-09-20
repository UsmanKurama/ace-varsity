-- ============================================================
-- ACEVARSITY -- FULL SUPABASE SETUP (RUN THIS FROM SCRATCH)
-- Run in: Supabase Dashboard -> SQL Editor -> New Query
-- Safe to re-run: every statement is idempotent (drop-if-exists first).
--
-- SECTIONS
--   1.  Extensions
--   1B. RLS helper functions (is_admin, is_moderator_or_admin, has_permission,
--       current_user_role) -- defined this early because CREATE POLICY
--       requires functions used in its expressions to already exist
--   2.  Profiles table (+ role column)
--   3.  Profiles RLS
--   4.  Auto-create profile row on signup
--   4A. Block self-role-elevation (trigger)
--   5.  Keep email_verified in sync
--   6.  Avatars storage bucket
--   7.  Roles & permissions (permissions, role_permissions)
--   8.  Academic hierarchy (faculties, departments, levels, semesters, courses)
--   9.  Course content (past_questions, lecture_notes, handouts, assignments)
--   10. CBT (cbt_questions, cbt_attempts)
--   11. Site content (announcements, blog_posts, news, resources)
--   12. Scheduling (timetables, academic_calendar_events)
--   13. Site settings
--   14. Student engagement (bookmarks, download_history, reading_progress, notifications)
--   15. RLS policies for every table added in sections 7-14
--   16. Indexes
--   17. Storage buckets for course content, blog images, announcements, general assets
--   18. Seed data (default roles/permissions/levels/semesters)
--
-- NOTE ON FUNCTION ORDERING: the helper functions in section 1B reference
-- tables (profiles, role_permissions, permissions) that do not exist until
-- later sections. That is fine for LANGUAGE SQL functions -- Postgres only
-- parses the function body for basic syntax at CREATE FUNCTION time and
-- does not resolve table/column references until the function actually
-- runs, by which point the whole script has finished. CREATE POLICY is
-- the opposite: it needs any function it calls to already exist, which is
-- why the functions come before the first policy that uses them.
-- ============================================================


-- ------------------------------------------------------------
-- 1. EXTENSIONS
-- ------------------------------------------------------------
create extension if not exists pgcrypto;


-- ------------------------------------------------------------
-- 1B. RLS HELPER FUNCTIONS
--     Defined immediately after extensions, before any table or
--     policy, because CREATE POLICY validates that functions used
--     in its USING/WITH CHECK expressions already exist at creation
--     time (unlike a normal function body, which is only checked
--     when it runs). Every policy below that needs a role check
--     calls one of these three functions.
-- ------------------------------------------------------------
create or replace function public.current_user_role()
returns text
language sql
security definer
stable
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select public.current_user_role() = 'admin';
$$;

create or replace function public.is_moderator_or_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select public.current_user_role() in ('admin', 'moderator');
$$;

create or replace function public.has_permission(perm_key text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    exists (
      select 1
      from public.role_permissions rp
      join public.permissions p on p.id = rp.permission_id
      where rp.role = public.current_user_role()
      and p.key = perm_key
    )
    or public.is_admin();  -- admin always bypasses fine-grained checks
$$;


-- ------------------------------------------------------------
-- 2. PROFILES TABLE
--    (role column added here vs. the original version of this
--    file — everything else in this table is unchanged)
-- ------------------------------------------------------------
drop table if exists public.profiles cascade;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  university text,
  faculty text,
  department text,
  level text,
  bio text,
  avatar_url text,
  role text not null default 'student' check (role in ('student', 'moderator', 'admin')),
  is_premium boolean default false,
  email_verified boolean default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

comment on column public.profiles.role is
  'Coarse-grained role used directly by RLS policies for speed. Fine-grained
   per-role permission toggles (used by the admin dashboard UI, not by RLS
   itself) live in role_permissions -- see section 7.';


-- ------------------------------------------------------------
-- 3. ENABLE ROW LEVEL SECURITY (profiles)
-- ------------------------------------------------------------
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

-- Admins/moderators need to see every profile to manage users from the
-- admin dashboard (list users, change roles, moderate content authorship).
drop policy if exists "profiles_select_staff" on public.profiles;
create policy "profiles_select_staff"
  on public.profiles for select
  using (public.is_moderator_or_admin());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);
  -- role-elevation is blocked separately by a trigger (see section 4A)
  -- rather than inside this policy: a subquery that re-reads profiles
  -- mid-UPDATE to compare against the "old" role has ambiguous MVCC
  -- semantics in Postgres, whereas a BEFORE UPDATE trigger reliably
  -- sees OLD and NEW and can just revert an unauthorized change

drop policy if exists "profiles_update_staff" on public.profiles;
create policy "profiles_update_staff"
  on public.profiles for update
  using (public.is_admin())
  with check (public.is_admin());
  -- only admins may change another user's role

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

-- No delete policy on purpose: profile rows are deleted automatically
-- via "on delete cascade" when the auth.users row is removed.


-- ------------------------------------------------------------
-- 4. AUTO-CREATE PROFILE ROW ON SIGNUP (fixes the RLS-timing bug)
--    This runs as SECURITY DEFINER at the database level, so it
--    always succeeds -- it does NOT depend on the client having an
--    active session yet (which is the case right after signUp(),
--    before email confirmation).
-- ------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, university, email_verified, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    new.email,
    coalesce(new.raw_user_meta_data->>'university', ''),
    new.email_confirmed_at is not null,
    'student'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();


-- ------------------------------------------------------------
-- 4A. BLOCK SELF-ROLE-ELEVATION
--     A BEFORE UPDATE trigger, not an RLS check, because triggers
--     unambiguously see OLD and NEW row values. If a non-admin tries
--     to change their own role (directly, or via a crafted request),
--     this silently reverts just the role field back to its old
--     value rather than rejecting the whole update -- so a user
--     editing their bio and (accidentally or not) sending role:
--     "admin" in the same payload still gets their bio saved.
-- ------------------------------------------------------------
create or replace function public.prevent_self_role_change()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    new.role := old.role;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_self_role_change on public.profiles;
create trigger trg_prevent_self_role_change
  before update on public.profiles
  for each row execute procedure public.prevent_self_role_change();


-- ------------------------------------------------------------
-- 5. KEEP email_verified IN SYNC WHEN THE USER CONFIRMS THEIR EMAIL
-- ------------------------------------------------------------
create or replace function public.handle_user_confirmed()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update public.profiles
  set email_verified = (new.email_confirmed_at is not null)
  where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update on auth.users
  for each row execute procedure public.handle_user_confirmed();


-- ------------------------------------------------------------
-- 6. AVATARS STORAGE BUCKET
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "avatars_upload_own" on storage.objects;
create policy "avatars_upload_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_update_own" on storage.objects;
create policy "avatars_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_delete_own" on storage.objects;
create policy "avatars_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );


-- ------------------------------------------------------------
-- 7. ROLES & PERMISSIONS
--    profiles.role (student/moderator/admin) is what RLS actually
--    checks -- it's fast and simple. This section adds a
--    *permissions* layer on top, purely for the admin dashboard UI:
--    e.g. showing/hiding a "Delete Faculty" button for moderators.
--    It is deliberately not wired into table RLS directly (that
--    would mean a join on every single row-level check); RLS uses
--    the coarse role, the dashboard UI uses fine-grained permissions.
-- ------------------------------------------------------------
drop table if exists public.role_permissions cascade;
drop table if exists public.permissions cascade;

create table public.permissions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,          -- e.g. 'courses.manage', 'blog.publish'
  label text not null,               -- human-readable, shown in the admin UI
  category text not null,            -- groups related permissions in the UI
  created_at timestamptz default now()
);

create table public.role_permissions (
  role text not null check (role in ('student', 'moderator', 'admin')),
  permission_id uuid not null references public.permissions(id) on delete cascade,
  primary key (role, permission_id)
);

alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;

drop policy if exists "permissions_read_all" on public.permissions;
create policy "permissions_read_all"
  on public.permissions for select
  using (true);
  -- readable by anyone signed in so the admin dashboard can render the
  -- permission matrix; only admins can change the rows (see below)

drop policy if exists "permissions_write_admin" on public.permissions;
create policy "permissions_write_admin"
  on public.permissions for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "role_permissions_read_all" on public.role_permissions;
create policy "role_permissions_read_all"
  on public.role_permissions for select
  using (true);

drop policy if exists "role_permissions_write_admin" on public.role_permissions;
create policy "role_permissions_write_admin"
  on public.role_permissions for all
  using (public.is_admin())
  with check (public.is_admin());


-- ------------------------------------------------------------
-- 8. ACADEMIC HIERARCHY
--    faculties -> departments -> courses, with levels and semesters
--    as shared lookup tables (a course belongs to one department and
--    is offered at one level; past questions/notes/etc. reference a
--    course + semester).
-- ------------------------------------------------------------
drop table if exists public.courses cascade;
drop table if exists public.departments cascade;
drop table if exists public.faculties cascade;
drop table if exists public.semesters cascade;
drop table if exists public.levels cascade;

create table public.faculties (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text,
  image_url text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  faculty_id uuid not null references public.faculties(id) on delete cascade,
  name text not null,
  slug text not null,
  description text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz,
  unique (faculty_id, slug)
);

create table public.levels (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,       -- e.g. '100', '200', '300', '400', '500'
  order_index int not null default 0,
  created_at timestamptz default now(),
  deleted_at timestamptz
);

create table public.semesters (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,       -- e.g. 'First Semester', 'Second Semester'
  order_index int not null default 0,
  created_at timestamptz default now(),
  deleted_at timestamptz
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete cascade,
  level_id uuid references public.levels(id) on delete set null,
  code text not null,               -- e.g. 'CSC201'
  title text not null,
  unit_load int,
  description text,
  image_url text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz,
  unique (department_id, code)
);


-- ------------------------------------------------------------
-- 9. COURSE CONTENT
--    Past questions, lecture notes, handouts, and assignments all
--    follow the same shape: attached to a course, a file in storage,
--    a draft/published workflow, and an uploader for accountability.
-- ------------------------------------------------------------
drop table if exists public.past_questions cascade;
drop table if exists public.lecture_notes cascade;
drop table if exists public.handouts cascade;
drop table if exists public.assignments cascade;

create table public.past_questions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  semester_id uuid references public.semesters(id) on delete set null,
  academic_year text,                -- e.g. '2023/2024'
  exam_type text,                    -- e.g. 'First Semester Exam', 'CA Test'
  title text not null,
  file_url text not null,
  uploaded_by uuid references public.profiles(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  download_count int not null default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz
);

create table public.lecture_notes (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text,
  file_url text not null,
  uploaded_by uuid references public.profiles(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  download_count int not null default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz
);

create table public.handouts (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text,
  file_url text not null,
  uploaded_by uuid references public.profiles(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  download_count int not null default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz
);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text,
  due_date timestamptz,
  file_url text,
  uploaded_by uuid references public.profiles(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz
);


-- ------------------------------------------------------------
-- 10. CBT (computer-based test practice)
--     cbt_questions holds the question bank (course_id is nullable
--     so GST/JAMB-style general questions aren't forced onto a
--     specific course); cbt_attempts logs each user's attempt so the
--     dashboard can show score history and progress over time.
-- ------------------------------------------------------------
drop table if exists public.cbt_attempts cascade;
drop table if exists public.cbt_questions cascade;

create table public.cbt_questions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses(id) on delete cascade,
  subject text not null,             -- e.g. 'GST 111', 'Mathematics' (JAMB), 'Biology'
  exam_type text not null default 'practice' check (exam_type in ('jamb', 'gst', 'practice', 'mock')),
  question_text text not null,
  options jsonb not null,            -- array of option strings, e.g. ["A", "B", "C", "D"]
  correct_index int not null check (correct_index >= 0),
  explanation text,
  difficulty text default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  created_by uuid references public.profiles(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz
);

create table public.cbt_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null,
  exam_type text not null default 'practice',
  score int not null,
  total_questions int not null,
  time_taken_seconds int,
  answers jsonb,                     -- [{question_id, selected_index, correct}]
  created_at timestamptz default now()
);


-- ------------------------------------------------------------
-- 11. SITE CONTENT
--     Announcements, blog posts, curated news, and general (non
--     course-specific) resources like e-books.
-- ------------------------------------------------------------
drop table if exists public.announcements cascade;
drop table if exists public.blog_posts cascade;
drop table if exists public.news cascade;
drop table if exists public.resources cascade;

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  audience text not null default 'all' check (audience in ('all', 'students', 'staff')),
  is_pinned boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz
);

create table public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  excerpt text,
  content text not null,
  cover_image_url text,
  author_id uuid references public.profiles(id) on delete set null,
  category text,
  tags text[] default '{}',
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  view_count int not null default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz
);

create table public.news (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  content text not null,
  cover_image_url text,
  source text,                       -- attribution if curated from elsewhere
  source_url text,
  created_by uuid references public.profiles(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz
);

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  category text not null,            -- e.g. 'e-book', 'self-improvement', 'external-link'
  file_url text,
  external_url text,
  thumbnail_url text,
  created_by uuid references public.profiles(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz,
  check (file_url is not null or external_url is not null)
);


-- ------------------------------------------------------------
-- 12. SCHEDULING
--     Timetables (per department/level/semester) and academic
--     calendar events (resumption, exams, breaks, etc.).
-- ------------------------------------------------------------
drop table if exists public.timetables cascade;
drop table if exists public.academic_calendar_events cascade;

create table public.timetables (
  id uuid primary key default gen_random_uuid(),
  department_id uuid references public.departments(id) on delete cascade,
  level_id uuid references public.levels(id) on delete set null,
  semester_id uuid references public.semesters(id) on delete set null,
  academic_year text not null,       -- e.g. '2024/2025'
  title text not null,
  file_url text,
  schedule jsonb,                    -- optional structured schedule if not just a file
  created_by uuid references public.profiles(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz
);

create table public.academic_calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  event_type text not null default 'other' check (
    event_type in ('resumption', 'exam', 'break', 'registration', 'holiday', 'other')
  ),
  start_date date not null,
  end_date date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz
);


-- ------------------------------------------------------------
-- 13. SITE SETTINGS
--     A simple key-value store for site-wide configuration (site
--     name, contact email, social links, maintenance mode, etc.),
--     editable from the admin dashboard without a deploy.
-- ------------------------------------------------------------
drop table if exists public.site_settings cascade;

create table public.site_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz default now(),
  updated_by uuid references public.profiles(id) on delete set null
);


-- ------------------------------------------------------------
-- 14. STUDENT ENGAGEMENT
--     Bookmarks, download history, reading progress, and
--     notifications. These reference content polymorphically
--     (resource_type + resource_id) since a bookmark can point at a
--     past question, a lecture note, a blog post, etc. -- a single
--     foreign key can't target multiple tables, so this is enforced
--     at the application layer rather than a DB-level FK constraint.
-- ------------------------------------------------------------
drop table if exists public.bookmarks cascade;
drop table if exists public.download_history cascade;
drop table if exists public.reading_progress cascade;
drop table if exists public.notifications cascade;

create table public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  resource_type text not null check (
    resource_type in ('past_question', 'lecture_note', 'handout', 'assignment', 'blog_post', 'news', 'resource')
  ),
  resource_id uuid not null,
  created_at timestamptz default now(),
  unique (user_id, resource_type, resource_id)
);

create table public.download_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  resource_type text not null check (
    resource_type in ('past_question', 'lecture_note', 'handout', 'assignment', 'resource')
  ),
  resource_id uuid not null,
  downloaded_at timestamptz default now()
);

create table public.reading_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  resource_type text not null check (
    resource_type in ('past_question', 'lecture_note', 'handout', 'blog_post', 'resource')
  ),
  resource_id uuid not null,
  progress_percent numeric(5,2) not null default 0 check (progress_percent between 0 and 100),
  last_position text,                -- e.g. page number or scroll offset, app-defined format
  updated_at timestamptz default now(),
  unique (user_id, resource_type, resource_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,  -- null = broadcast to everyone
  title text not null,
  body text,
  link_url text,
  is_read boolean not null default false,
  created_at timestamptz default now()
);


-- ------------------------------------------------------------
-- 15. RLS POLICIES FOR EVERY TABLE ADDED IN SECTIONS 8-14
--
--     Shared pattern used throughout this section:
--       - Public reference/content tables: anyone (including signed-out
--         visitors) can SELECT published rows; only staff can write.
--       - Draft/archived rows are only visible to staff, so unfinished
--         content never leaks to the public site.
--       - Soft-deleted rows (deleted_at is not null) are excluded from
--         every public-facing SELECT policy.
--       - User-owned engagement tables (bookmarks, download_history,
--         reading_progress, notifications, cbt_attempts): a user can only
--         see/write their own rows.
-- ------------------------------------------------------------

-- ===== Academic hierarchy: faculties, departments, levels, semesters, courses =====
-- These are reference data with no draft/published workflow -- once
-- published they're just "not soft-deleted".

alter table public.faculties enable row level security;
alter table public.departments enable row level security;
alter table public.levels enable row level security;
alter table public.semesters enable row level security;
alter table public.courses enable row level security;

drop policy if exists "faculties_read_public" on public.faculties;
create policy "faculties_read_public" on public.faculties
  for select using (deleted_at is null);
drop policy if exists "faculties_write_staff" on public.faculties;
create policy "faculties_write_staff" on public.faculties
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());

drop policy if exists "departments_read_public" on public.departments;
create policy "departments_read_public" on public.departments
  for select using (deleted_at is null);
drop policy if exists "departments_write_staff" on public.departments;
create policy "departments_write_staff" on public.departments
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());

drop policy if exists "levels_read_public" on public.levels;
create policy "levels_read_public" on public.levels
  for select using (deleted_at is null);
drop policy if exists "levels_write_staff" on public.levels;
create policy "levels_write_staff" on public.levels
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());

drop policy if exists "semesters_read_public" on public.semesters;
create policy "semesters_read_public" on public.semesters
  for select using (deleted_at is null);
drop policy if exists "semesters_write_staff" on public.semesters;
create policy "semesters_write_staff" on public.semesters
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());

drop policy if exists "courses_read_public" on public.courses;
create policy "courses_read_public" on public.courses
  for select using (deleted_at is null);
drop policy if exists "courses_write_staff" on public.courses;
create policy "courses_write_staff" on public.courses
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());


-- ===== Course content: past_questions, lecture_notes, handouts, assignments =====

alter table public.past_questions enable row level security;
alter table public.lecture_notes enable row level security;
alter table public.handouts enable row level security;
alter table public.assignments enable row level security;

drop policy if exists "past_questions_read_public" on public.past_questions;
create policy "past_questions_read_public" on public.past_questions
  for select using (status = 'published' and deleted_at is null);
drop policy if exists "past_questions_read_staff" on public.past_questions;
create policy "past_questions_read_staff" on public.past_questions
  for select using (public.is_moderator_or_admin());
drop policy if exists "past_questions_write_staff" on public.past_questions;
create policy "past_questions_write_staff" on public.past_questions
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());

drop policy if exists "lecture_notes_read_public" on public.lecture_notes;
create policy "lecture_notes_read_public" on public.lecture_notes
  for select using (status = 'published' and deleted_at is null);
drop policy if exists "lecture_notes_read_staff" on public.lecture_notes;
create policy "lecture_notes_read_staff" on public.lecture_notes
  for select using (public.is_moderator_or_admin());
drop policy if exists "lecture_notes_write_staff" on public.lecture_notes;
create policy "lecture_notes_write_staff" on public.lecture_notes
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());

drop policy if exists "handouts_read_public" on public.handouts;
create policy "handouts_read_public" on public.handouts
  for select using (status = 'published' and deleted_at is null);
drop policy if exists "handouts_read_staff" on public.handouts;
create policy "handouts_read_staff" on public.handouts
  for select using (public.is_moderator_or_admin());
drop policy if exists "handouts_write_staff" on public.handouts;
create policy "handouts_write_staff" on public.handouts
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());

drop policy if exists "assignments_read_public" on public.assignments;
create policy "assignments_read_public" on public.assignments
  for select using (status = 'published' and deleted_at is null);
drop policy if exists "assignments_read_staff" on public.assignments;
create policy "assignments_read_staff" on public.assignments
  for select using (public.is_moderator_or_admin());
drop policy if exists "assignments_write_staff" on public.assignments;
create policy "assignments_write_staff" on public.assignments
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());


-- ===== CBT: cbt_questions, cbt_attempts =====

alter table public.cbt_questions enable row level security;
alter table public.cbt_attempts enable row level security;

drop policy if exists "cbt_questions_read_public" on public.cbt_questions;
create policy "cbt_questions_read_public" on public.cbt_questions
  for select using (status = 'published' and deleted_at is null);
  -- anyone (including anonymous visitors practicing before signup) can
  -- read published questions; correct_index and explanation ARE exposed
  -- to the client here by design, matching how this site's CBT already
  -- works (grading happens client-side, not via a server function)
drop policy if exists "cbt_questions_read_staff" on public.cbt_questions;
create policy "cbt_questions_read_staff" on public.cbt_questions
  for select using (public.is_moderator_or_admin());
drop policy if exists "cbt_questions_write_staff" on public.cbt_questions;
create policy "cbt_questions_write_staff" on public.cbt_questions
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());

drop policy if exists "cbt_attempts_own" on public.cbt_attempts;
create policy "cbt_attempts_own" on public.cbt_attempts
  for select using (auth.uid() = user_id);
drop policy if exists "cbt_attempts_staff_read_all" on public.cbt_attempts;
create policy "cbt_attempts_staff_read_all" on public.cbt_attempts
  for select using (public.is_moderator_or_admin());
  -- lets the admin dashboard show aggregate CBT usage/performance
drop policy if exists "cbt_attempts_insert_own" on public.cbt_attempts;
create policy "cbt_attempts_insert_own" on public.cbt_attempts
  for insert with check (auth.uid() = user_id);
-- no update/delete policy: attempts are an immutable log


-- ===== Site content: announcements, blog_posts, news, resources =====

alter table public.announcements enable row level security;
alter table public.blog_posts enable row level security;
alter table public.news enable row level security;
alter table public.resources enable row level security;

drop policy if exists "announcements_read_public" on public.announcements;
create policy "announcements_read_public" on public.announcements
  for select using (status = 'published' and deleted_at is null);
drop policy if exists "announcements_read_staff" on public.announcements;
create policy "announcements_read_staff" on public.announcements
  for select using (public.is_moderator_or_admin());
drop policy if exists "announcements_write_staff" on public.announcements;
create policy "announcements_write_staff" on public.announcements
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());

drop policy if exists "blog_posts_read_public" on public.blog_posts;
create policy "blog_posts_read_public" on public.blog_posts
  for select using (status = 'published' and deleted_at is null);
drop policy if exists "blog_posts_read_staff" on public.blog_posts;
create policy "blog_posts_read_staff" on public.blog_posts
  for select using (public.is_moderator_or_admin());
drop policy if exists "blog_posts_write_staff" on public.blog_posts;
create policy "blog_posts_write_staff" on public.blog_posts
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());

drop policy if exists "news_read_public" on public.news;
create policy "news_read_public" on public.news
  for select using (status = 'published' and deleted_at is null);
drop policy if exists "news_read_staff" on public.news;
create policy "news_read_staff" on public.news
  for select using (public.is_moderator_or_admin());
drop policy if exists "news_write_staff" on public.news;
create policy "news_write_staff" on public.news
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());

drop policy if exists "resources_read_public" on public.resources;
create policy "resources_read_public" on public.resources
  for select using (status = 'published' and deleted_at is null);
drop policy if exists "resources_read_staff" on public.resources;
create policy "resources_read_staff" on public.resources
  for select using (public.is_moderator_or_admin());
drop policy if exists "resources_write_staff" on public.resources;
create policy "resources_write_staff" on public.resources
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());


-- ===== Scheduling: timetables, academic_calendar_events =====

alter table public.timetables enable row level security;
alter table public.academic_calendar_events enable row level security;

drop policy if exists "timetables_read_public" on public.timetables;
create policy "timetables_read_public" on public.timetables
  for select using (status = 'published' and deleted_at is null);
drop policy if exists "timetables_read_staff" on public.timetables;
create policy "timetables_read_staff" on public.timetables
  for select using (public.is_moderator_or_admin());
drop policy if exists "timetables_write_staff" on public.timetables;
create policy "timetables_write_staff" on public.timetables
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());

drop policy if exists "academic_calendar_read_public" on public.academic_calendar_events;
create policy "academic_calendar_read_public" on public.academic_calendar_events
  for select using (deleted_at is null);
  -- no draft/published workflow here -- a calendar event is either on
  -- the calendar or it isn't
drop policy if exists "academic_calendar_write_staff" on public.academic_calendar_events;
create policy "academic_calendar_write_staff" on public.academic_calendar_events
  for all using (public.is_moderator_or_admin()) with check (public.is_moderator_or_admin());


-- ===== Site settings =====

alter table public.site_settings enable row level security;

drop policy if exists "site_settings_read_all" on public.site_settings;
create policy "site_settings_read_all" on public.site_settings
  for select using (true);
  -- settings like site name / social links / contact email need to be
  -- readable client-side by every visitor, signed in or not
drop policy if exists "site_settings_write_admin" on public.site_settings;
create policy "site_settings_write_admin" on public.site_settings
  for all using (public.is_admin()) with check (public.is_admin());


-- ===== Student engagement: bookmarks, download_history, reading_progress, notifications =====

alter table public.bookmarks enable row level security;
alter table public.download_history enable row level security;
alter table public.reading_progress enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "bookmarks_own" on public.bookmarks;
create policy "bookmarks_own" on public.bookmarks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "download_history_own" on public.download_history;
create policy "download_history_own" on public.download_history
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "reading_progress_own" on public.reading_progress;
create policy "reading_progress_own" on public.reading_progress
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "notifications_own" on public.notifications;
create policy "notifications_own" on public.notifications
  for select using (auth.uid() = user_id or user_id is null);
  -- user_id is null for broadcast notifications sent to everyone
drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own" on public.notifications
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
  -- marking a notification as read -- users can't mark a broadcast
  -- (user_id is null) as read for everyone else, only inserts/updates
  -- targeted at their own row
drop policy if exists "notifications_write_staff" on public.notifications;
create policy "notifications_write_staff" on public.notifications
  for insert with check (public.is_moderator_or_admin() or auth.uid() = user_id);
  -- staff can create announcements/broadcasts; a user_id-targeted
  -- notification would normally be created by a trigger/edge function
  -- running as service_role, which bypasses RLS entirely anyway


-- ------------------------------------------------------------
-- 16. INDEXES
--     Every foreign key gets an index (Postgres does not create
--     these automatically), plus indexes on columns used heavily in
--     WHERE clauses (status, deleted_at, slugs) across the tables
--     added in this file.
-- ------------------------------------------------------------

-- Academic hierarchy
create index if not exists idx_departments_faculty_id on public.departments(faculty_id);
create index if not exists idx_courses_department_id on public.courses(department_id);
create index if not exists idx_courses_level_id on public.courses(level_id);
create index if not exists idx_courses_deleted_at on public.courses(deleted_at);

-- Course content
create index if not exists idx_past_questions_course_id on public.past_questions(course_id);
create index if not exists idx_past_questions_status on public.past_questions(status);
create index if not exists idx_lecture_notes_course_id on public.lecture_notes(course_id);
create index if not exists idx_lecture_notes_status on public.lecture_notes(status);
create index if not exists idx_handouts_course_id on public.handouts(course_id);
create index if not exists idx_handouts_status on public.handouts(status);
create index if not exists idx_assignments_course_id on public.assignments(course_id);
create index if not exists idx_assignments_status on public.assignments(status);

-- CBT
create index if not exists idx_cbt_questions_course_id on public.cbt_questions(course_id);
create index if not exists idx_cbt_questions_subject on public.cbt_questions(subject);
create index if not exists idx_cbt_questions_status on public.cbt_questions(status);
create index if not exists idx_cbt_attempts_user_id on public.cbt_attempts(user_id);

-- Site content
create index if not exists idx_blog_posts_slug on public.blog_posts(slug);
create index if not exists idx_blog_posts_status on public.blog_posts(status);
create index if not exists idx_blog_posts_published_at on public.blog_posts(published_at desc);
create index if not exists idx_news_slug on public.news(slug);
create index if not exists idx_news_status on public.news(status);
create index if not exists idx_resources_status on public.resources(status);
create index if not exists idx_resources_category on public.resources(category);
create index if not exists idx_announcements_status on public.announcements(status);

-- Scheduling
create index if not exists idx_timetables_department_id on public.timetables(department_id);
create index if not exists idx_academic_calendar_start_date on public.academic_calendar_events(start_date);

-- Roles & permissions
create index if not exists idx_role_permissions_role on public.role_permissions(role);

-- Student engagement
create index if not exists idx_bookmarks_user_id on public.bookmarks(user_id);
create index if not exists idx_bookmarks_resource on public.bookmarks(resource_type, resource_id);
create index if not exists idx_download_history_user_id on public.download_history(user_id);
create index if not exists idx_reading_progress_user_id on public.reading_progress(user_id);
create index if not exists idx_notifications_user_id on public.notifications(user_id);
create index if not exists idx_notifications_is_read on public.notifications(is_read);


-- ------------------------------------------------------------
-- 17. STORAGE BUCKETS
--     The "avatars" bucket already exists (section 6). This adds
--     the rest: course images, one bucket per course-content type,
--     blog images, announcement attachments, and a catch-all for
--     everything else. All are public-read (matching the "visitors
--     can browse public content without signing in" requirement);
--     only moderators/admins can upload, replace, or delete files.
--     Only the metadata row (e.g. past_questions.file_url) is what
--     RLS on the *table* gates by draft/published status -- once a
--     file's URL is public, the file itself is fetchable directly,
--     same as any public storage bucket. If a "private until
--     published" file model is needed later, switch the affected
--     bucket's public flag to false and read files through a signed
--     URL generated server-side instead.
-- ------------------------------------------------------------

insert into storage.buckets (id, name, public) values
  ('course-images', 'course-images', true),
  ('past-questions', 'past-questions', true),
  ('lecture-notes', 'lecture-notes', true),
  ('handouts', 'handouts', true),
  ('assignment-files', 'assignment-files', true),
  ('blog-images', 'blog-images', true),
  ('announcements', 'announcements', true),
  ('general-assets', 'general-assets', true)
on conflict (id) do nothing;

-- Public read + staff-only write, repeated identically per bucket.
drop policy if exists "course_images_public_read" on storage.objects;
create policy "course_images_public_read" on storage.objects for select
  using (bucket_id = 'course-images');
drop policy if exists "course_images_write_staff" on storage.objects;
create policy "course_images_write_staff" on storage.objects for all
  using (bucket_id = 'course-images' and public.is_moderator_or_admin())
  with check (bucket_id = 'course-images' and public.is_moderator_or_admin());

drop policy if exists "past_questions_files_public_read" on storage.objects;
create policy "past_questions_files_public_read" on storage.objects for select
  using (bucket_id = 'past-questions');
drop policy if exists "past_questions_files_write_staff" on storage.objects;
create policy "past_questions_files_write_staff" on storage.objects for all
  using (bucket_id = 'past-questions' and public.is_moderator_or_admin())
  with check (bucket_id = 'past-questions' and public.is_moderator_or_admin());

drop policy if exists "lecture_notes_files_public_read" on storage.objects;
create policy "lecture_notes_files_public_read" on storage.objects for select
  using (bucket_id = 'lecture-notes');
drop policy if exists "lecture_notes_files_write_staff" on storage.objects;
create policy "lecture_notes_files_write_staff" on storage.objects for all
  using (bucket_id = 'lecture-notes' and public.is_moderator_or_admin())
  with check (bucket_id = 'lecture-notes' and public.is_moderator_or_admin());

drop policy if exists "handouts_files_public_read" on storage.objects;
create policy "handouts_files_public_read" on storage.objects for select
  using (bucket_id = 'handouts');
drop policy if exists "handouts_files_write_staff" on storage.objects;
create policy "handouts_files_write_staff" on storage.objects for all
  using (bucket_id = 'handouts' and public.is_moderator_or_admin())
  with check (bucket_id = 'handouts' and public.is_moderator_or_admin());

drop policy if exists "assignment_files_public_read" on storage.objects;
create policy "assignment_files_public_read" on storage.objects for select
  using (bucket_id = 'assignment-files');
drop policy if exists "assignment_files_write_staff" on storage.objects;
create policy "assignment_files_write_staff" on storage.objects for all
  using (bucket_id = 'assignment-files' and public.is_moderator_or_admin())
  with check (bucket_id = 'assignment-files' and public.is_moderator_or_admin());

drop policy if exists "blog_images_public_read" on storage.objects;
create policy "blog_images_public_read" on storage.objects for select
  using (bucket_id = 'blog-images');
drop policy if exists "blog_images_write_staff" on storage.objects;
create policy "blog_images_write_staff" on storage.objects for all
  using (bucket_id = 'blog-images' and public.is_moderator_or_admin())
  with check (bucket_id = 'blog-images' and public.is_moderator_or_admin());

drop policy if exists "announcements_files_public_read" on storage.objects;
create policy "announcements_files_public_read" on storage.objects for select
  using (bucket_id = 'announcements');
drop policy if exists "announcements_files_write_staff" on storage.objects;
create policy "announcements_files_write_staff" on storage.objects for all
  using (bucket_id = 'announcements' and public.is_moderator_or_admin())
  with check (bucket_id = 'announcements' and public.is_moderator_or_admin());

drop policy if exists "general_assets_public_read" on storage.objects;
create policy "general_assets_public_read" on storage.objects for select
  using (bucket_id = 'general-assets');
drop policy if exists "general_assets_write_staff" on storage.objects;
create policy "general_assets_write_staff" on storage.objects for all
  using (bucket_id = 'general-assets' and public.is_moderator_or_admin())
  with check (bucket_id = 'general-assets' and public.is_moderator_or_admin());


-- ------------------------------------------------------------
-- 18. SEED DATA
--     Default levels, semesters, and a starter set of permissions
--     with sensible role assignments, so the admin dashboard has
--     something real to display and edit on first load rather than
--     an empty screen. All idempotent via ON CONFLICT DO NOTHING.
-- ------------------------------------------------------------

insert into public.levels (name, order_index) values
  ('100', 1), ('200', 2), ('300', 3), ('400', 4), ('500', 5), ('600', 6)
on conflict (name) do nothing;

insert into public.semesters (name, order_index) values
  ('First Semester', 1), ('Second Semester', 2)
on conflict (name) do nothing;

insert into public.permissions (key, label, category) values
  ('courses.manage',        'Create/edit/delete courses',            'Academic'),
  ('past_questions.manage', 'Upload/edit/delete past questions',      'Course Content'),
  ('lecture_notes.manage',  'Upload/edit/delete lecture notes',       'Course Content'),
  ('handouts.manage',       'Upload/edit/delete handouts',            'Course Content'),
  ('assignments.manage',    'Create/edit/delete assignments',         'Course Content'),
  ('cbt_questions.manage',  'Create/edit/delete CBT questions',       'CBT'),
  ('blog.manage',           'Create/edit/delete blog posts',          'Content'),
  ('blog.publish',          'Publish/unpublish blog posts',           'Content'),
  ('news.manage',           'Create/edit/delete news items',          'Content'),
  ('announcements.manage',  'Create/edit/delete announcements',       'Content'),
  ('resources.manage',      'Create/edit/delete general resources',   'Content'),
  ('timetables.manage',     'Upload/edit/delete timetables',          'Scheduling'),
  ('calendar.manage',       'Create/edit/delete calendar events',     'Scheduling'),
  ('users.manage',          'View and edit user profiles',            'Users'),
  ('roles.manage',          'Change user roles and permissions',      'Users'),
  ('site_settings.manage',  'Edit site-wide settings',                'Settings')
on conflict (key) do nothing;

-- Default matrix: moderators get everything except user/role/settings
-- management, which stays admin-only. Admins implicitly have every
-- permission via has_permission()'s "or public.is_admin()" clause, so
-- there is no need to insert admin rows here at all.
insert into public.role_permissions (role, permission_id)
select 'moderator', id from public.permissions
where key not in ('users.manage', 'roles.manage', 'site_settings.manage')
on conflict do nothing;

-- =============================================================================
-- Equipment Management — Classroom Equipment Request System
-- Initial Database Migration (0001_init.sql)
-- Run this entire script once in the Supabase SQL Editor on a fresh project.
-- =============================================================================

-- 1. EXTENSIONS
-- Enable btree_gist so the requests exclusion constraint can combine
-- equality on equipment_id (=) with range overlap on tstzrange (&&).
create extension if not exists btree_gist;

-- 2. TABLES

-- 2.1 profiles
-- Stores public profile details and the authoritative role for each auth user.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  department text,
  role text not null check (role in ('student', 'teacher')),
  created_at timestamptz not null default now()
);

-- 2.2 teacher_emails
-- Admin-managed allowlist of teacher email addresses (lowercase only).
-- Clients can never read or write this table.
create table public.teacher_emails (
  email text primary key,
  constraint teacher_emails_lowercase check (email = lower(email))
);

-- 2.3 equipment
-- Catalog of classroom equipment and rooms that can be requested.
create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  code text not null unique,
  type text not null check (type in ('projector', 'speaker', 'classroom', 'other')),
  location text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint equipment_code_uppercase check (code = upper(code) and length(trim(code)) > 0)
);

-- 2.4 requests
-- Booking requests submitted by students and teachers.
-- Includes a GiST exclusion constraint to prevent overlapping pending/approved bookings.
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  equipment_id uuid not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  purpose text not null,
  status text not null default 'pending',
  rejection_reason text,
  reviewed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint requests_user_id_fkey
    foreign key (user_id) references public.profiles(id) on delete cascade,
  constraint requests_equipment_id_fkey
    foreign key (equipment_id) references public.equipment(id),
  constraint requests_reviewed_by_fkey
    foreign key (reviewed_by) references public.profiles(id),
  constraint requests_purpose_length
    check (length(trim(purpose)) between 3 and 300),
  constraint requests_status_check
    check (status in ('pending', 'approved', 'rejected', 'cancelled', 'returned')),
  constraint requests_time_order
    check (end_at > start_at),
  constraint requests_rejection_reason_check
    check (status <> 'rejected' or length(trim(coalesce(rejection_reason, ''))) >= 5),
  constraint requests_no_double_booking
    exclude using gist (
      equipment_id with =,
      tstzrange(start_at, end_at) with &&
    ) where (status in ('pending', 'approved'))
);

-- Indexes for common query patterns on requests.
-- Note: "no past bookings" cannot be a CHECK constraint because now() is not immutable;
-- it is enforced inside public.create_request().
create index requests_user_id_idx on public.requests (user_id);
create index requests_equipment_start_idx on public.requests (equipment_id, start_at);
create index requests_status_idx on public.requests (status);
create index requests_reviewed_by_idx on public.requests (reviewed_by);

-- 3. SIGN-UP TRIGGER
-- Automatically creates a profile row whenever a new user signs up in auth.users.
-- Assigns 'teacher' only if lower(email) exists in public.teacher_emails; otherwise 'student'.
-- Intentionally ignores any 'role' field sent in raw_user_meta_data.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_full_name text;
  v_department text;
  v_role text;
begin
  v_email := pg_catalog.lower(pg_catalog.btrim(coalesce(new.email, '')));
  v_full_name := coalesce(
    nullif(pg_catalog.btrim(coalesce(new.raw_user_meta_data->>'full_name', '')), ''),
    pg_catalog.split_part(v_email, '@', 1)
  );
  v_department := nullif(pg_catalog.btrim(coalesce(new.raw_user_meta_data->>'department', '')), '');

  if exists (
    select 1
    from public.teacher_emails te
    where te.email = v_email
  ) then
    v_role := 'teacher';
  else
    v_role := 'student';
  end if;

  insert into public.profiles (id, full_name, email, department, role)
  values (new.id, v_full_name, v_email, v_department, v_role)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 4. HELPER FUNCTION
-- Returns true when the currently authenticated user has role = 'teacher'.
-- Used in RLS policies with SECURITY DEFINER to prevent recursive policy lookups.
create or replace function public.is_teacher()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'teacher'
  );
$$;

revoke execute on function public.is_teacher() from public, anon;
grant execute on function public.is_teacher() to authenticated;

-- 5. ROW LEVEL SECURITY (RLS) AND TABLE PRIVILEGES
-- Enable RLS on every table, including teacher_emails.
alter table public.profiles enable row level security;
alter table public.teacher_emails enable row level security;
alter table public.equipment enable row level security;
alter table public.requests enable row level security;

-- 5.1 teacher_emails: no policies, completely locked down from clients.
revoke all on table public.teacher_emails from public, anon, authenticated;

-- 5.2 profiles: users read their own profile (teachers read all).
-- Users can update ONLY full_name and department on their own row; role is immutable to clients.
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, department) on table public.profiles to authenticated;

create policy profiles_select_own_or_teacher
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()) or public.is_teacher());

create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- 5.3 equipment: students see only active items; teachers see, add, and edit all items.
-- No DELETE allowed from clients (use is_active toggle instead).
revoke all on table public.equipment from public, anon, authenticated;
grant select, insert, update on table public.equipment to authenticated;

create policy equipment_select_active_or_teacher
  on public.equipment
  for select
  to authenticated
  using (is_active = true or public.is_teacher());

create policy equipment_insert_teacher_only
  on public.equipment
  for insert
  to authenticated
  with check (public.is_teacher());

create policy equipment_update_teacher_only
  on public.equipment
  for update
  to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- 5.4 requests: clients can only SELECT (own rows, or all rows if teacher).
-- All INSERT, UPDATE, and DELETE privileges are revoked; mutations happen only via RPC functions.
revoke all on table public.requests from public, anon, authenticated;
grant select on table public.requests to authenticated;

create policy requests_select_own_or_teacher
  on public.requests
  for select
  to authenticated
  using (user_id = (select auth.uid()) or public.is_teacher());

-- 6. RPC FUNCTIONS (ALL WRITES AND ANONYMIZED SLOT LOOKUPS)
-- Every function is SECURITY DEFINER with search_path = public.
-- Execute is revoked from public/anon and granted only to authenticated.

-- 6.1 create_request
-- Creates a new booking request. Students start as 'pending'; teachers are auto-'approved'.
-- Enforces active equipment, time order, future start time, same IST day, purpose length,
-- and catches GiST exclusion violations with a clear friendly message.
create or replace function public.create_request(
  p_equipment_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_purpose text
)
returns public.requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_role text;
  v_is_active boolean;
  v_purpose text;
  v_status text;
  v_reviewed_by uuid;
  v_new_request public.requests;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to submit a request.';
  end if;

  select p.role into v_role
  from public.profiles p
  where p.id = v_caller_id;

  if v_role is null then
    raise exception 'Your user profile could not be found.';
  end if;

  if p_equipment_id is null then
    raise exception 'Please select an equipment item or classroom.';
  end if;

  select e.is_active into v_is_active
  from public.equipment e
  where e.id = p_equipment_id;

  if v_is_active is null then
    raise exception 'The selected item does not exist.';
  end if;

  if v_is_active is not true then
    raise exception 'This item is currently inactive and cannot be booked.';
  end if;

  if p_start_at is null or p_end_at is null then
    raise exception 'Please choose both a start time and an end time.';
  end if;

  if p_end_at <= p_start_at then
    raise exception 'End time must be after start time.';
  end if;

  if p_start_at <= now() then
    raise exception 'Start time must be in the future.';
  end if;

  if (p_start_at at time zone 'Asia/Kolkata')::date <> (p_end_at at time zone 'Asia/Kolkata')::date then
    raise exception 'Start time and end time must be on the same day.';
  end if;

  v_purpose := trim(coalesce(p_purpose, ''));
  if length(v_purpose) < 3 or length(v_purpose) > 300 then
    raise exception 'Purpose must be between 3 and 300 characters.';
  end if;

  if v_role = 'teacher' then
    v_status := 'approved';
    v_reviewed_by := v_caller_id;
  else
    v_status := 'pending';
    v_reviewed_by := null;
  end if;

  begin
    insert into public.requests (
      user_id,
      equipment_id,
      start_at,
      end_at,
      purpose,
      status,
      reviewed_by
    )
    values (
      v_caller_id,
      p_equipment_id,
      p_start_at,
      p_end_at,
      v_purpose,
      v_status,
      v_reviewed_by
    )
    returning * into v_new_request;
  exception
    when exclusion_violation then
      raise exception 'This item is already booked for that time.';
  end;

  return v_new_request;
end;
$$;

revoke execute on function public.create_request(uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.create_request(uuid, timestamptz, timestamptz, text) to authenticated;

-- 6.2 get_booked_slots
-- Returns only start_at and end_at of pending/approved bookings overlapping the given IST day.
-- Returns NO user information so students can check availability privately.
create or replace function public.get_booked_slots(
  p_equipment_id uuid,
  p_date date
)
returns table (
  start_at timestamptz,
  end_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_day_start timestamptz;
  v_day_end timestamptz;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to view booked slots.';
  end if;

  if p_equipment_id is null or p_date is null then
    raise exception 'Please select both an item and a date.';
  end if;

  -- Compute midnight-to-midnight boundaries in India Standard Time (Asia/Kolkata).
  v_day_start := (p_date::timestamp at time zone 'Asia/Kolkata');
  v_day_end := ((p_date + 1)::timestamp at time zone 'Asia/Kolkata');

  return query
  select r.start_at, r.end_at
  from public.requests r
  where r.equipment_id = p_equipment_id
    and r.status in ('pending', 'approved')
    and tstzrange(r.start_at, r.end_at) && tstzrange(v_day_start, v_day_end)
  order by r.start_at asc;
end;
$$;

revoke execute on function public.get_booked_slots(uuid, date) from public, anon;
grant execute on function public.get_booked_slots(uuid, date) to authenticated;

-- 6.3 approve_request
-- Teacher-only action to approve a pending request.
create or replace function public.approve_request(
  p_request_id uuid
)
returns public.requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_request public.requests;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to approve requests.';
  end if;

  if not public.is_teacher() then
    raise exception 'Only teachers can approve requests.';
  end if;

  select * into v_request
  from public.requests
  where id = p_request_id
  for update;

  if v_request.id is null then
    raise exception 'Request not found.';
  end if;

  if v_request.status <> 'pending' then
    raise exception 'Only pending requests can be approved.';
  end if;

  update public.requests
  set status = 'approved',
      reviewed_by = v_caller_id,
      updated_at = now()
  where id = p_request_id
  returning * into v_request;

  return v_request;
end;
$$;

revoke execute on function public.approve_request(uuid) from public, anon;
grant execute on function public.approve_request(uuid) to authenticated;

-- 6.4 reject_request
-- Teacher-only action to reject a pending request with a reason of at least 5 characters.
create or replace function public.reject_request(
  p_request_id uuid,
  p_reason text
)
returns public.requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_reason text;
  v_request public.requests;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to reject requests.';
  end if;

  if not public.is_teacher() then
    raise exception 'Only teachers can reject requests.';
  end if;

  v_reason := trim(coalesce(p_reason, ''));
  if length(v_reason) < 5 then
    raise exception 'Please provide a rejection reason of at least 5 characters.';
  end if;

  select * into v_request
  from public.requests
  where id = p_request_id
  for update;

  if v_request.id is null then
    raise exception 'Request not found.';
  end if;

  if v_request.status <> 'pending' then
    raise exception 'Only pending requests can be rejected.';
  end if;

  update public.requests
  set status = 'rejected',
      rejection_reason = v_reason,
      reviewed_by = v_caller_id,
      updated_at = now()
  where id = p_request_id
  returning * into v_request;

  return v_request;
end;
$$;

revoke execute on function public.reject_request(uuid, text) from public, anon;
grant execute on function public.reject_request(uuid, text) to authenticated;

-- 6.5 cancel_request
-- Owner-only action to cancel a pending or approved request that has not ended yet.
create or replace function public.cancel_request(
  p_request_id uuid
)
returns public.requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_request public.requests;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to cancel a request.';
  end if;

  select * into v_request
  from public.requests
  where id = p_request_id
  for update;

  if v_request.id is null then
    raise exception 'Request not found.';
  end if;

  if v_request.user_id <> v_caller_id then
    raise exception 'You can only cancel your own requests.';
  end if;

  if v_request.status not in ('pending', 'approved') then
    raise exception 'Only pending or approved requests can be cancelled.';
  end if;

  if v_request.end_at <= now() then
    raise exception 'Past requests cannot be cancelled.';
  end if;

  update public.requests
  set status = 'cancelled',
      updated_at = now()
  where id = p_request_id
  returning * into v_request;

  return v_request;
end;
$$;

revoke execute on function public.cancel_request(uuid) from public, anon;
grant execute on function public.cancel_request(uuid) to authenticated;

-- 6.6 mark_returned
-- Teacher-only action to mark an approved booking as returned.
create or replace function public.mark_returned(
  p_request_id uuid
)
returns public.requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_request public.requests;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to mark items as returned.';
  end if;

  if not public.is_teacher() then
    raise exception 'Only teachers can mark items as returned.';
  end if;

  select * into v_request
  from public.requests
  where id = p_request_id
  for update;

  if v_request.id is null then
    raise exception 'Request not found.';
  end if;

  if v_request.status <> 'approved' then
    raise exception 'Only approved requests can be marked as returned.';
  end if;

  update public.requests
  set status = 'returned',
      updated_at = now()
  where id = p_request_id
  returning * into v_request;

  return v_request;
end;
$$;

revoke execute on function public.mark_returned(uuid) from public, anon;
grant execute on function public.mark_returned(uuid) to authenticated;

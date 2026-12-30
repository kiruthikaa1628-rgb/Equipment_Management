-- =============================================================================
-- Equipment Management — Classroom Equipment Request System
-- Migration 0002: Department Ownership & Quantity-Based Booking Model
--
-- This migration removes the old student/teacher single-unit model and replaces
-- it with the user (student/staff) + department quantity-based model.
-- Run this entire script once in the Supabase SQL Editor.
-- =============================================================================

-- =============================================================================
-- 1. REMOVE OLD OBJECTS (student/teacher model)
-- =============================================================================
drop trigger if exists on_auth_user_created on auth.users;

-- Drop tables first so their dependent RLS policies (which reference is_teacher()) are removed cleanly.
drop table if exists public.requests cascade;
drop table if exists public.equipment cascade;
drop table if exists public.profiles cascade;
drop table if exists public.teacher_emails cascade;

drop function if exists public.create_request(uuid, timestamptz, timestamptz, text);
drop function if exists public.get_booked_slots(uuid, date);
drop function if exists public.approve_request(uuid);
drop function if exists public.reject_request(uuid, text);
drop function if exists public.cancel_request(uuid);
drop function if exists public.mark_returned(uuid);
drop function if exists public.is_teacher();
drop function if exists public.handle_new_user();

-- btree_gist is no longer needed because capacity is checked with quantity math
-- inside transactions locking the equipment row (SELECT ... FOR UPDATE).
drop extension if exists btree_gist;

-- Also drop any new-model objects if re-running cleanly in a scratch environment
drop function if exists public.get_equipment_reserved_counts(uuid[]);
drop function if exists public.get_equipment_ids_available_on_date(date);
drop function if exists public.set_equipment_active(uuid, boolean);
drop function if exists public.update_equipment(uuid, text, text, text, text, text, integer, boolean);
drop function if exists public.add_equipment(text, text, text, text, text, integer, boolean);
drop function if exists public.accept_request(uuid);
drop function if exists public.create_request(uuid, integer, timestamptz, timestamptz, text);
drop function if exists public.get_availability(uuid, date);
drop function if exists public.my_department_id();
drop function if exists public.current_role_name();
drop table if exists public.department_accounts cascade;
drop table if exists public.departments cascade;

-- =============================================================================
-- 2. TABLES
-- =============================================================================

-- 2.1 departments
-- Academic departments and offices that own equipment and review requests.
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  code text not null unique,
  is_active boolean not null default true,
  constraint departments_code_uppercase check (code = upper(code) and length(trim(code)) > 0)
);

-- 2.2 department_accounts
-- Admin-managed allowlist mapping department login emails to departments.
-- Completely locked down from client access.
create table public.department_accounts (
  email text primary key,
  department_id uuid not null references public.departments(id),
  constraint department_accounts_lowercase check (email = lower(email))
);

-- 2.3 profiles
-- Stores authoritative role and role-specific metadata for every auth user.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  role text not null check (role in ('user', 'department')),
  user_type text check (user_type in ('student', 'staff')),
  staff_category text check (staff_category in ('administrative', 'general')),
  department_id uuid,
  created_at timestamptz not null default now(),
  constraint profiles_department_id_fkey
    foreign key (department_id) references public.departments(id),
  constraint profiles_role_shape_check check (
    (
      role = 'user'
      and user_type = 'student'
      and department_id is not null
      and staff_category is null
    )
    or (
      role = 'user'
      and user_type = 'staff'
      and staff_category is not null
    )
    or (
      role = 'department'
      and department_id is not null
      and user_type is null
      and staff_category is null
    )
  )
);

create index profiles_department_id_idx on public.profiles (department_id);
create index profiles_role_idx on public.profiles (role);

-- 2.4 equipment
-- Equipment and rooms owned by a specific department, with total unit quantity.
create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null,
  name text not null check (length(trim(name)) > 0),
  code text not null unique,
  category text not null check (
    category in (
      'projector',
      'speaker',
      'microphone',
      'laptop',
      'camera',
      'printer',
      'whiteboard',
      'room',
      'other'
    )
  ),
  location text,
  description text,
  total_quantity integer not null check (total_quantity >= 1),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint equipment_department_id_fkey
    foreign key (department_id) references public.departments(id),
  constraint equipment_code_uppercase
    check (code = upper(code) and length(trim(code)) > 0)
);

create index equipment_department_id_idx on public.equipment (department_id);
create index equipment_category_idx on public.equipment (category);
create index equipment_active_idx on public.equipment (is_active);

-- 2.5 requests
-- Quantity-based booking requests sent to the department owning the equipment.
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  equipment_id uuid not null,
  quantity integer not null check (quantity >= 1),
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
    check (status <> 'rejected' or length(trim(coalesce(rejection_reason, ''))) >= 5)
);

create index requests_equipment_window_idx on public.requests (equipment_id, start_at, end_at);
create index requests_user_id_idx on public.requests (user_id);
create index requests_status_idx on public.requests (status);
create index requests_reviewed_by_idx on public.requests (reviewed_by);

-- =============================================================================
-- 3. SIGN-UP TRIGGER (handle_new_user)
-- =============================================================================
-- Assigns role 'department' if lower(email) exists in public.department_accounts.
-- Otherwise creates a 'user' profile validating student/staff metadata.
-- Always ignores any 'role' key sent in raw_user_meta_data.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_dept_account_dept_id uuid;
  v_dept_name text;
  v_full_name text;
  v_user_type text;
  v_staff_category text;
  v_dept_text text;
  v_department_id uuid;
begin
  v_email := pg_catalog.lower(pg_catalog.btrim(coalesce(new.email, '')));

  -- Department accounts are matched strictly by admin-managed allowlist
  select da.department_id, d.name
  into v_dept_account_dept_id, v_dept_name
  from public.department_accounts da
  join public.departments d on d.id = da.department_id
  where da.email = v_email;

  if v_dept_account_dept_id is not null then
    insert into public.profiles (
      id,
      full_name,
      email,
      role,
      user_type,
      staff_category,
      department_id
    )
    values (
      new.id,
      v_dept_name,
      v_email,
      'department',
      null,
      null,
      v_dept_account_dept_id
    )
    on conflict (id) do nothing;

    return new;
  end if;

  -- Regular user sign-up (student or staff)
  v_full_name := pg_catalog.btrim(coalesce(new.raw_user_meta_data->>'full_name', ''));
  if pg_catalog.length(v_full_name) < 2 then
    raise exception 'Please enter your full name.';
  end if;

  v_user_type := pg_catalog.lower(pg_catalog.btrim(coalesce(new.raw_user_meta_data->>'user_type', '')));
  if v_user_type not in ('student', 'staff') then
    raise exception 'Please choose whether you are a student or staff member.';
  end if;

  v_dept_text := nullif(pg_catalog.btrim(coalesce(new.raw_user_meta_data->>'department_id', '')), '');
  if v_dept_text is not null then
    begin
      v_department_id := v_dept_text::uuid;
    exception
      when invalid_text_representation then
        raise exception 'Please select a valid department.';
    end;

    if not exists (
      select 1 from public.departments d where d.id = v_department_id and d.is_active = true
    ) then
      raise exception 'The selected department does not exist or is inactive.';
    end if;
  end if;

  if v_user_type = 'student' then
    if v_department_id is null then
      raise exception 'Students must select a department.';
    end if;
    v_staff_category := null;
  else
    v_staff_category := pg_catalog.lower(pg_catalog.btrim(coalesce(new.raw_user_meta_data->>'staff_category', '')));
    if v_staff_category not in ('administrative', 'general') then
      raise exception 'Staff members must select a category: Administrative or General.';
    end if;
  end if;

  insert into public.profiles (
    id,
    full_name,
    email,
    role,
    user_type,
    staff_category,
    department_id
  )
  values (
    new.id,
    v_full_name,
    v_email,
    'user',
    v_user_type,
    v_staff_category,
    v_department_id
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- =============================================================================
-- 4. HELPER FUNCTIONS (SECURITY DEFINER, STABLE, search_path = '')
-- =============================================================================

-- Returns the authoritative role ('user' or 'department') for auth.uid(), or null.
create or replace function public.current_role_name()
returns text
language sql
security definer
stable
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid();
$$;

-- Returns department_id only if auth.uid() is a department account; otherwise null.
create or replace function public.my_department_id()
returns uuid
language sql
security definer
stable
set search_path = ''
as $$
  select p.department_id
  from public.profiles p
  where p.id = auth.uid()
    and p.role = 'department';
$$;

revoke execute on function public.current_role_name() from public, anon;
grant execute on function public.current_role_name() to authenticated;

revoke execute on function public.my_department_id() from public, anon;
grant execute on function public.my_department_id() to authenticated;

-- =============================================================================
-- 5. ROW LEVEL SECURITY (RLS) & TABLE PRIVILEGES
-- =============================================================================
alter table public.departments enable row level security;
alter table public.department_accounts enable row level security;
alter table public.profiles enable row level security;
alter table public.equipment enable row level security;
alter table public.requests enable row level security;

-- 5.1 departments: readable by anon (needed for the Sign-up dropdown) and authenticated.
-- No client writes allowed.
revoke all on table public.departments from public, anon, authenticated;
grant select on table public.departments to anon, authenticated;

create policy departments_select_active_for_anon
  on public.departments
  for select
  to anon
  using (is_active = true);

create policy departments_select_all_for_authenticated
  on public.departments
  for select
  to authenticated
  using (true);

-- 5.2 department_accounts: NO policies, ALL privileges revoked from clients.
revoke all on table public.department_accounts from public, anon, authenticated;

-- 5.3 profiles:
-- Users read own profile. Department accounts also read profiles of users who
-- have requested equipment owned by that department.
-- Users may update ONLY full_name on their own row.
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name) on table public.profiles to authenticated;

create policy profiles_select_own_or_requesting_dept
  on public.profiles
  for select
  to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.requests r
      join public.equipment e on e.id = r.equipment_id
      where r.user_id = profiles.id
        and e.department_id = public.my_department_id()
    )
  );

create policy profiles_update_own_name
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- 5.4 equipment:
-- SELECT: active items (for all authenticated users) OR items owned by caller's department.
-- NO direct client INSERT, UPDATE, or DELETE (all writes go through RPCs).
revoke all on table public.equipment from public, anon, authenticated;
grant select on table public.equipment to authenticated;

create policy equipment_select_active_or_owner_dept
  on public.equipment
  for select
  to authenticated
  using (is_active = true or department_id = public.my_department_id());

-- 5.5 requests:
-- SELECT: own requests OR requests for equipment owned by caller's department.
-- NO direct client INSERT, UPDATE, or DELETE.
revoke all on table public.requests from public, anon, authenticated;
grant select on table public.requests to authenticated;

create policy requests_select_own_or_owner_dept
  on public.requests
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1
      from public.equipment e
      where e.id = requests.equipment_id
        and e.department_id = public.my_department_id()
    )
  );

-- =============================================================================
-- 6. RPC FUNCTIONS (all SECURITY DEFINER, set search_path = public)
-- =============================================================================

-- 6.1 create_request
-- Locks the equipment row FOR UPDATE and checks peak concurrent unit usage across
-- every minute of [p_start_at, p_end_at). Both 'pending' and 'approved' reserve units.
create or replace function public.create_request(
  p_equipment_id uuid,
  p_quantity integer,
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
  v_eq public.equipment;
  v_purpose text;
  v_booked integer;
  v_available integer;
  v_new_request public.requests;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to submit a request.';
  end if;

  v_role := public.current_role_name();
  if v_role is distinct from 'user' then
    raise exception 'Only user accounts can submit equipment requests.';
  end if;

  if p_equipment_id is null then
    raise exception 'Please choose an equipment item.';
  end if;

  -- Lock the equipment row to serialize concurrent bookings for this item.
  select * into v_eq
  from public.equipment e
  where e.id = p_equipment_id
  for update;

  if v_eq.id is null then
    raise exception 'The selected item does not exist.';
  end if;

  if v_eq.is_active is not true then
    raise exception 'This item is currently inactive and cannot be requested.';
  end if;

  if p_quantity is null or p_quantity < 1 then
    raise exception 'Quantity must be at least 1.';
  end if;

  if p_quantity > v_eq.total_quantity then
    raise exception 'You cannot request more than the total units (% units) of this item.', v_eq.total_quantity;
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

  -- Peak concurrent reserved units across every minute of [p_start_at, p_end_at).
  -- Negative deltas (departures) sort before positive deltas (arrivals) at identical timestamps
  -- so back-to-back bookings like 10:00-11:00 and 11:00-12:00 do not double-count.
  select coalesce(max(running_qty), 0)::integer
  into v_booked
  from (
    select sum(delta) over (order by event_time asc, delta asc) as running_qty
    from (
      select greatest(r.start_at, p_start_at) as event_time, r.quantity as delta
      from public.requests r
      where r.equipment_id = p_equipment_id
        and r.status in ('pending', 'approved')
        and tstzrange(r.start_at, r.end_at) && tstzrange(p_start_at, p_end_at)
      union all
      select least(r.end_at, p_end_at) as event_time, -r.quantity as delta
      from public.requests r
      where r.equipment_id = p_equipment_id
        and r.status in ('pending', 'approved')
        and tstzrange(r.start_at, r.end_at) && tstzrange(p_start_at, p_end_at)
    ) events
  ) sweep;

  if v_booked + p_quantity > v_eq.total_quantity then
    v_available := greatest(v_eq.total_quantity - v_booked, 0);
    raise exception 'Only % unit(s) of this item are available for that time.', v_available;
  end if;

  insert into public.requests (
    user_id,
    equipment_id,
    quantity,
    start_at,
    end_at,
    purpose,
    status
  )
  values (
    v_caller_id,
    p_equipment_id,
    p_quantity,
    p_start_at,
    p_end_at,
    v_purpose,
    'pending'
  )
  returning * into v_new_request;

  return v_new_request;
end;
$$;

revoke execute on function public.create_request(uuid, integer, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.create_request(uuid, integer, timestamptz, timestamptz, text) to authenticated;

-- 6.2 get_availability
-- Returns anonymized time ranges and quantities reserved overlapping an IST day.
-- Contains NO requester identity.
create or replace function public.get_availability(
  p_equipment_id uuid,
  p_date date
)
returns table (
  start_at timestamptz,
  end_at timestamptz,
  quantity_reserved integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day_start timestamptz;
  v_day_end timestamptz;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to view availability.';
  end if;

  if p_equipment_id is null or p_date is null then
    raise exception 'Please select both an item and a date.';
  end if;

  v_day_start := (p_date::timestamp at time zone 'Asia/Kolkata');
  v_day_end := ((p_date + 1)::timestamp at time zone 'Asia/Kolkata');

  return query
  select r.start_at, r.end_at, r.quantity as quantity_reserved
  from public.requests r
  where r.equipment_id = p_equipment_id
    and r.status in ('pending', 'approved')
    and tstzrange(r.start_at, r.end_at) && tstzrange(v_day_start, v_day_end)
  order by r.start_at asc, r.end_at asc;
end;
$$;

revoke execute on function public.get_availability(uuid, date) from public, anon;
grant execute on function public.get_availability(uuid, date) to authenticated;

-- 6.3 get_equipment_reserved_counts
-- Returns aggregate reserved counts (no user identity) for catalog & inventory cards:
-- - reserved_now: units reserved in pending/approved requests active at now()
-- - reserved_upcoming: total units in pending/approved requests with end_at > now()
create or replace function public.get_equipment_reserved_counts(
  p_equipment_ids uuid[]
)
returns table (
  equipment_id uuid,
  reserved_now integer,
  reserved_upcoming integer
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to view availability counts.';
  end if;

  if p_equipment_ids is null or array_length(p_equipment_ids, 1) is null then
    return;
  end if;

  return query
  select
    e.id as equipment_id,
    coalesce(
      sum(r.quantity) filter (
        where r.status in ('pending', 'approved')
          and r.start_at <= now()
          and r.end_at > now()
      ),
      0
    )::integer as reserved_now,
    coalesce(
      sum(r.quantity) filter (
        where r.status in ('pending', 'approved')
          and r.end_at > now()
      ),
      0
    )::integer as reserved_upcoming
  from public.equipment e
  left join public.requests r on r.equipment_id = e.id
  where e.id = any(p_equipment_ids)
  group by e.id;
end;
$$;

revoke execute on function public.get_equipment_reserved_counts(uuid[]) from public, anon;
grant execute on function public.get_equipment_reserved_counts(uuid[]) to authenticated;

-- 6.4 get_equipment_ids_available_on_date
-- Returns IDs of active items that have at least 1 unit free during part of the given IST date.
create or replace function public.get_equipment_ids_available_on_date(
  p_date date
)
returns table (
  equipment_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window_start timestamptz;
  v_window_end timestamptz;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to filter availability.';
  end if;

  if p_date is null then
    raise exception 'Please select a valid date.';
  end if;

  v_window_start := greatest(p_date::timestamp at time zone 'Asia/Kolkata', now());
  v_window_end := ((p_date + 1)::timestamp at time zone 'Asia/Kolkata');

  if v_window_end <= v_window_start then
    return;
  end if;

  return query
  with eq_rows as (
    select e.id, e.total_quantity
    from public.equipment e
    where e.is_active = true
  ),
  segments as (
    select
      e.id as eq_id,
      e.total_quantity,
      ev.event_time,
      lead(ev.event_time) over (partition by e.id order by ev.event_time asc) as next_time,
      sum(ev.delta) over (partition by e.id order by ev.event_time asc) as running_qty
    from eq_rows e
    join (
      -- Boundary markers guarantee we test the start of the window too
      select id as eq_id, v_window_start as event_time, 0 as delta from eq_rows
      union all
      select id as eq_id, v_window_end as event_time, 0 as delta from eq_rows
      union all
      select r.equipment_id, greatest(r.start_at, v_window_start), r.quantity
      from public.requests r
      join eq_rows e2 on e2.id = r.equipment_id
      where r.status in ('pending', 'approved')
        and tstzrange(r.start_at, r.end_at) && tstzrange(v_window_start, v_window_end)
      union all
      select r.equipment_id, least(r.end_at, v_window_end), -r.quantity
      from public.requests r
      join eq_rows e2 on e2.id = r.equipment_id
      where r.status in ('pending', 'approved')
        and tstzrange(r.start_at, r.end_at) && tstzrange(v_window_start, v_window_end)
    ) ev on ev.eq_id = e.id
  )
  select distinct s.eq_id as equipment_id
  from segments s
  where s.next_time is not null
    and s.next_time > s.event_time
    and s.running_qty < s.total_quantity;
end;
$$;

revoke execute on function public.get_equipment_ids_available_on_date(date) from public, anon;
grant execute on function public.get_equipment_ids_available_on_date(date) to authenticated;

-- 6.5 accept_request
-- Department owner accepts a pending future request after re-checking capacity.
create or replace function public.accept_request(
  p_request_id uuid
)
returns public.requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_dept_id uuid;
  v_req public.requests;
  v_eq public.equipment;
  v_booked integer;
  v_available integer;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to accept requests.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department accounts can accept requests.';
  end if;

  select * into v_req
  from public.requests
  where id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Request not found.';
  end if;

  -- Lock the owning equipment row and verify ownership
  select * into v_eq
  from public.equipment
  where id = v_req.equipment_id
  for update;

  if v_eq.department_id <> v_dept_id then
    raise exception 'You can only manage requests for your own department''s equipment.';
  end if;

  if v_req.status <> 'pending' then
    raise exception 'Only pending requests can be accepted.';
  end if;

  if v_req.start_at <= now() then
    raise exception 'This request cannot be accepted because its start time has already passed.';
  end if;

  -- Re-check peak concurrent usage excluding this request
  select coalesce(max(running_qty), 0)::integer
  into v_booked
  from (
    select sum(delta) over (order by event_time asc, delta asc) as running_qty
    from (
      select greatest(r.start_at, v_req.start_at) as event_time, r.quantity as delta
      from public.requests r
      where r.equipment_id = v_req.equipment_id
        and r.id <> v_req.id
        and r.status in ('pending', 'approved')
        and tstzrange(r.start_at, r.end_at) && tstzrange(v_req.start_at, v_req.end_at)
      union all
      select least(r.end_at, v_req.end_at) as event_time, -r.quantity as delta
      from public.requests r
      where r.equipment_id = v_req.equipment_id
        and r.id <> v_req.id
        and r.status in ('pending', 'approved')
        and tstzrange(r.start_at, r.end_at) && tstzrange(v_req.start_at, v_req.end_at)
    ) events
  ) sweep;

  if v_booked + v_req.quantity > v_eq.total_quantity then
    v_available := greatest(v_eq.total_quantity - v_booked, 0);
    raise exception 'Only % unit(s) of this item are available for that time.', v_available;
  end if;

  update public.requests
  set status = 'approved',
      reviewed_by = v_caller_id,
      updated_at = now()
  where id = p_request_id
  returning * into v_req;

  return v_req;
end;
$$;

revoke execute on function public.accept_request(uuid) from public, anon;
grant execute on function public.accept_request(uuid) to authenticated;

-- 6.6 reject_request
-- Department owner rejects a pending request with a reason of at least 5 characters.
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
  v_dept_id uuid;
  v_reason text;
  v_req public.requests;
  v_eq_dept_id uuid;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to reject requests.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department accounts can reject requests.';
  end if;

  v_reason := trim(coalesce(p_reason, ''));
  if length(v_reason) < 5 then
    raise exception 'Please provide a rejection reason of at least 5 characters.';
  end if;

  select * into v_req
  from public.requests
  where id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Request not found.';
  end if;

  select department_id into v_eq_dept_id
  from public.equipment
  where id = v_req.equipment_id;

  if v_eq_dept_id <> v_dept_id then
    raise exception 'You can only manage requests for your own department''s equipment.';
  end if;

  if v_req.status <> 'pending' then
    raise exception 'Only pending requests can be rejected.';
  end if;

  update public.requests
  set status = 'rejected',
      rejection_reason = v_reason,
      reviewed_by = v_caller_id,
      updated_at = now()
  where id = p_request_id
  returning * into v_req;

  return v_req;
end;
$$;

revoke execute on function public.reject_request(uuid, text) from public, anon;
grant execute on function public.reject_request(uuid, text) to authenticated;

-- 6.7 cancel_request
-- Owner cancels their own pending or approved request that has not ended yet.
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
  v_req public.requests;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to cancel a request.';
  end if;

  select * into v_req
  from public.requests
  where id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Request not found.';
  end if;

  if v_req.user_id <> v_caller_id then
    raise exception 'You can only cancel your own requests.';
  end if;

  if v_req.status not in ('pending', 'approved') then
    raise exception 'Only pending or approved requests can be cancelled.';
  end if;

  if v_req.end_at <= now() then
    raise exception 'Past requests cannot be cancelled.';
  end if;

  update public.requests
  set status = 'cancelled',
      updated_at = now()
  where id = p_request_id
  returning * into v_req;

  return v_req;
end;
$$;

revoke execute on function public.cancel_request(uuid) from public, anon;
grant execute on function public.cancel_request(uuid) to authenticated;

-- 6.8 mark_returned
-- Department owner marks an approved booking as returned.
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
  v_dept_id uuid;
  v_req public.requests;
  v_eq_dept_id uuid;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to mark items as returned.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department accounts can mark items as returned.';
  end if;

  select * into v_req
  from public.requests
  where id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Request not found.';
  end if;

  select department_id into v_eq_dept_id
  from public.equipment
  where id = v_req.equipment_id;

  if v_eq_dept_id <> v_dept_id then
    raise exception 'You can only manage requests for your own department''s equipment.';
  end if;

  if v_req.status <> 'approved' then
    raise exception 'Only approved requests can be marked as returned.';
  end if;

  update public.requests
  set status = 'returned',
      updated_at = now()
  where id = p_request_id
  returning * into v_req;

  return v_req;
end;
$$;

revoke execute on function public.mark_returned(uuid) from public, anon;
grant execute on function public.mark_returned(uuid) to authenticated;

-- 6.9 add_equipment
-- Department account adds a new item owned by its department.
create or replace function public.add_equipment(
  p_name text,
  p_code text,
  p_category text,
  p_location text,
  p_description text,
  p_total_quantity integer,
  p_is_active boolean
)
returns public.equipment
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dept_id uuid;
  v_name text;
  v_code text;
  v_category text;
  v_new_eq public.equipment;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to add equipment.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department accounts can add equipment.';
  end if;

  v_name := trim(coalesce(p_name, ''));
  if length(v_name) < 2 then
    raise exception 'Please enter an equipment name of at least 2 characters.';
  end if;

  v_code := upper(trim(coalesce(p_code, '')));
  if length(v_code) = 0 then
    raise exception 'Please enter an equipment code.';
  end if;

  v_category := lower(trim(coalesce(p_category, '')));
  if v_category not in ('projector', 'speaker', 'microphone', 'laptop', 'camera', 'printer', 'whiteboard', 'room', 'other') then
    raise exception 'Please select a valid category.';
  end if;

  if p_total_quantity is null or p_total_quantity < 1 then
    raise exception 'Total units must be at least 1.';
  end if;

  begin
    insert into public.equipment (
      department_id,
      name,
      code,
      category,
      location,
      description,
      total_quantity,
      is_active
    )
    values (
      v_dept_id,
      v_name,
      v_code,
      v_category,
      nullif(trim(coalesce(p_location, '')), ''),
      nullif(trim(coalesce(p_description, '')), ''),
      p_total_quantity,
      coalesce(p_is_active, true)
    )
    returning * into v_new_eq;
  exception
    when unique_violation then
      raise exception 'This equipment code is already in use.';
  end;

  return v_new_eq;
end;
$$;

revoke execute on function public.add_equipment(text, text, text, text, text, integer, boolean) from public, anon;
grant execute on function public.add_equipment(text, text, text, text, text, integer, boolean) to authenticated;

-- 6.10 update_equipment
-- Department owner updates an item. Blocks reducing total_quantity below committed upcoming units.
create or replace function public.update_equipment(
  p_equipment_id uuid,
  p_name text,
  p_code text,
  p_category text,
  p_location text,
  p_description text,
  p_total_quantity integer,
  p_is_active boolean
)
returns public.equipment
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dept_id uuid;
  v_eq public.equipment;
  v_name text;
  v_code text;
  v_category text;
  v_committed integer;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to update equipment.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department accounts can update equipment.';
  end if;

  select * into v_eq
  from public.equipment
  where id = p_equipment_id
  for update;

  if v_eq.id is null then
    raise exception 'Equipment item not found.';
  end if;

  if v_eq.department_id <> v_dept_id then
    raise exception 'You can only edit equipment owned by your department.';
  end if;

  v_name := trim(coalesce(p_name, ''));
  if length(v_name) < 2 then
    raise exception 'Please enter an equipment name of at least 2 characters.';
  end if;

  v_code := upper(trim(coalesce(p_code, '')));
  if length(v_code) = 0 then
    raise exception 'Please enter an equipment code.';
  end if;

  v_category := lower(trim(coalesce(p_category, '')));
  if v_category not in ('projector', 'speaker', 'microphone', 'laptop', 'camera', 'printer', 'whiteboard', 'room', 'other') then
    raise exception 'Please select a valid category.';
  end if;

  if p_total_quantity is null or p_total_quantity < 1 then
    raise exception 'Total units must be at least 1.';
  end if;

  select coalesce(sum(r.quantity), 0)::integer
  into v_committed
  from public.requests r
  where r.equipment_id = p_equipment_id
    and r.status in ('pending', 'approved')
    and r.end_at > now();

  if p_total_quantity < v_committed then
    raise exception 'Cannot reduce to %: % unit(s) are already reserved for upcoming bookings.', p_total_quantity, v_committed;
  end if;

  begin
    update public.equipment
    set name = v_name,
        code = v_code,
        category = v_category,
        location = nullif(trim(coalesce(p_location, '')), ''),
        description = nullif(trim(coalesce(p_description, '')), ''),
        total_quantity = p_total_quantity,
        is_active = coalesce(p_is_active, true)
    where id = p_equipment_id
    returning * into v_eq;
  exception
    when unique_violation then
      raise exception 'This equipment code is already in use.';
  end;

  return v_eq;
end;
$$;

revoke execute on function public.update_equipment(uuid, text, text, text, text, text, integer, boolean) from public, anon;
grant execute on function public.update_equipment(uuid, text, text, text, text, text, integer, boolean) to authenticated;

-- 6.11 set_equipment_active
-- Department owner activates or deactivates an item without cancelling existing requests.
create or replace function public.set_equipment_active(
  p_equipment_id uuid,
  p_is_active boolean
)
returns public.equipment
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dept_id uuid;
  v_eq public.equipment;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to update equipment status.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department accounts can update equipment status.';
  end if;

  select * into v_eq
  from public.equipment
  where id = p_equipment_id
  for update;

  if v_eq.id is null then
    raise exception 'Equipment item not found.';
  end if;

  if v_eq.department_id <> v_dept_id then
    raise exception 'You can only update equipment owned by your department.';
  end if;

  update public.equipment
  set is_active = coalesce(p_is_active, false)
  where id = p_equipment_id
  returning * into v_eq;

  return v_eq;
end;
$$;

revoke execute on function public.set_equipment_active(uuid, boolean) from public, anon;
grant execute on function public.set_equipment_active(uuid, boolean) to authenticated;

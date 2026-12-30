-- =============================================================================
-- Equipment Management — Classroom Equipment Request System (KSRCE)
-- Migration 0003: Day-Based Bookings, 29 KSRCE Departments, Fines & Returns
--
-- Run this entire script once in the Supabase SQL Editor.
-- First removes old objects from 0001/0002, then creates the new schema.
-- =============================================================================

-- =============================================================================
-- 1. REMOVE OLD OBJECTS
-- =============================================================================
drop trigger if exists on_auth_user_created on auth.users;

drop table if exists public.requests cascade;
drop table if exists public.equipment cascade;
drop table if exists public.profiles cascade;
drop table if exists public.department_accounts cascade;
drop table if exists public.departments cascade;
drop table if exists public.teacher_emails cascade;

drop function if exists public.get_catalog_status(uuid[], date);
drop function if exists public.set_equipment_active(uuid, boolean);
drop function if exists public.update_equipment(uuid, text, text, text, text, text, integer, numeric, numeric, boolean);
drop function if exists public.update_equipment(uuid, text, text, text, text, text, integer, boolean);
drop function if exists public.add_equipment(text, text, text, text, text, integer, numeric, numeric, boolean);
drop function if exists public.add_equipment(text, text, text, text, text, integer, boolean);
drop function if exists public.waive_fine(uuid, text);
drop function if exists public.mark_fine_paid(uuid, text);
drop function if exists public.return_request(uuid, text, numeric, text);
drop function if exists public.issue_request(uuid);
drop function if exists public.mark_returned(uuid);
drop function if exists public.cancel_request(uuid);
drop function if exists public.reject_request(uuid, text);
drop function if exists public.approve_request(uuid);
drop function if exists public.accept_request(uuid);
drop function if exists public.find_next_available(uuid, integer, integer, date);
drop function if exists public.get_availability(uuid, date, date);
drop function if exists public.get_availability(uuid, date);
drop function if exists public.get_equipment_reserved_counts(uuid[]);
drop function if exists public.get_equipment_ids_available_on_date(date);
drop function if exists public.get_booked_slots(uuid, date);
drop function if exists public.create_request(uuid, integer, date, integer, text);
drop function if exists public.create_request(uuid, integer, timestamptz, timestamptz, text);
drop function if exists public.create_request(uuid, timestamptz, timestamptz, text);
drop function if exists public.check_capacity(uuid, integer, date, date, uuid);
drop function if exists public.has_unpaid_fines(uuid);
drop function if exists public.today_ist();
drop function if exists public.is_department_visible_to_me(uuid);
drop function if exists public.my_department_id();
drop function if exists public.current_user_type();
drop function if exists public.current_role_name();
drop function if exists public.is_teacher();
drop function if exists public.handle_new_user();

drop extension if exists btree_gist;

-- =============================================================================
-- 2. TABLES
-- =============================================================================

-- 2.1 departments
-- Academic (UG), Postgraduate, Science & Humanities, and Administrative departments.
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  code text not null unique,
  kind text not null check (kind in ('academic_ug', 'postgraduate', 'science_humanities', 'administrative')),
  student_selectable boolean not null default true,
  visible_to_students boolean not null default true,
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
-- Stores authoritative role, user_type, and department_id for each auth user.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  role text not null check (role in ('user', 'department')),
  user_type text check (user_type in ('student', 'staff')),
  department_id uuid not null references public.departments(id),
  created_at timestamptz not null default now(),
  constraint profiles_role_shape_check check (
    (role = 'user' and user_type is not null and department_id is not null)
    or (role = 'department' and user_type is null and department_id is not null)
  )
);

create index profiles_department_id_idx on public.profiles (department_id);
create index profiles_role_idx on public.profiles (role);

-- 2.4 equipment
-- Items owned by a department, with total_quantity and default fine rates (INR).
create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id),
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
      'instrument',
      'other'
    )
  ),
  location text,
  description text,
  total_quantity integer not null check (total_quantity >= 1),
  default_damage_fine numeric(10,2) not null default 0 check (default_damage_fine >= 0),
  late_fee_per_day numeric(10,2) not null default 0 check (late_fee_per_day >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint equipment_code_uppercase check (code = upper(code) and length(trim(code)) > 0)
);

create index equipment_department_id_idx on public.equipment (department_id);
create index equipment_category_idx on public.equipment (category);
create index equipment_active_idx on public.equipment (is_active);

-- 2.5 requests (day-based bookings & fines)
-- Window is [from_date, due_date) where due_date = from_date + days.
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  requester_department_id uuid references public.departments(id),
  equipment_id uuid not null references public.equipment(id),
  quantity integer not null check (quantity >= 1),
  from_date date not null,
  days integer not null check (days between 1 and 30),
  due_date date not null,
  purpose text not null check (length(trim(purpose)) between 3 and 300),
  status text not null default 'pending' check (
    status in ('pending', 'approved', 'rejected', 'cancelled', 'issued', 'returned')
  ),
  rejection_reason text,
  reviewed_by uuid references public.profiles(id),
  issued_at timestamptz,
  returned_at timestamptz,
  return_condition text check (return_condition in ('good', 'damaged', 'lost')),
  damage_fine numeric(10,2) not null default 0 check (damage_fine >= 0),
  late_days integer not null default 0 check (late_days >= 0),
  late_fee numeric(10,2) not null default 0 check (late_fee >= 0),
  fine_total numeric(10,2) not null default 0 check (fine_total >= 0),
  fine_status text not null default 'none' check (fine_status in ('none', 'unpaid', 'paid', 'waived')),
  fine_reference text,
  fine_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint requests_due_date_check check (due_date = from_date + days),
  constraint requests_rejection_reason_check check (
    status <> 'rejected' or length(trim(coalesce(rejection_reason, ''))) >= 5
  )
);

create index requests_equipment_dates_idx on public.requests (equipment_id, from_date, due_date);
create index requests_requester_id_idx on public.requests (requester_id);
create index requests_status_idx on public.requests (status);
create index requests_requester_dept_idx on public.requests (requester_department_id);

-- =============================================================================
-- 3. SIGN-UP TRIGGER (handle_new_user)
-- =============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_dept_id uuid;
  v_dept_account_id uuid;
  v_dept_name text;
  v_account_type text;
  v_full_name text;
  v_user_type text;
  v_dept_text text;
  v_student_selectable boolean;
begin
  v_email := pg_catalog.lower(pg_catalog.btrim(coalesce(new.email, '')));

  -- 1. Check admin-managed department_accounts allowlist first
  select da.department_id, d.name
  into v_dept_account_id, v_dept_name
  from public.department_accounts da
  join public.departments d on d.id = da.department_id
  where da.email = v_email;

  if v_dept_account_id is not null then
    insert into public.profiles (id, full_name, email, role, user_type, department_id)
    values (new.id, v_dept_name, v_email, 'department', null, v_dept_account_id)
    on conflict (id) do nothing;
    return new;
  end if;

  -- 2. Department self-signup from /login/department
  v_account_type := pg_catalog.lower(pg_catalog.btrim(coalesce(new.raw_user_meta_data->>'account_type', '')));
  if v_account_type = 'department' then
    v_dept_text := nullif(pg_catalog.btrim(coalesce(new.raw_user_meta_data->>'department_id', '')), '');
    if v_dept_text is null then
      raise exception 'Please select a department.';
    end if;

    begin
      v_dept_id := v_dept_text::uuid;
    exception
      when invalid_text_representation then
        raise exception 'Please select a valid department.';
    end;

    select d.name
    into v_dept_name
    from public.departments d
    where d.id = v_dept_id
      and d.is_active = true;

    if v_dept_name is null then
      raise exception 'The selected department does not exist or is inactive.';
    end if;

    insert into public.profiles (id, full_name, email, role, user_type, department_id)
    values (new.id, v_dept_name, v_email, 'department', null, v_dept_id)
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
  if v_dept_text is null then
    raise exception 'Please select your department.';
  end if;

  begin
    v_dept_id := v_dept_text::uuid;
  exception
    when invalid_text_representation then
      raise exception 'Please select a valid department.';
  end;

  select d.student_selectable
  into v_student_selectable
  from public.departments d
  where d.id = v_dept_id
    and d.is_active = true;

  if v_student_selectable is null then
    raise exception 'The selected department does not exist or is inactive.';
  end if;

  if v_user_type = 'student' and v_student_selectable is not true then
    raise exception 'Students must choose an academic department.';
  end if;

  insert into public.profiles (id, full_name, email, role, user_type, department_id)
  values (new.id, v_full_name, v_email, 'user', v_user_type, v_dept_id)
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
-- 4. HELPER FUNCTIONS (SECURITY DEFINER, STABLE, set search_path = '')
-- =============================================================================

create or replace function public.current_role_name()
returns text
language sql
security definer
stable
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.current_user_type()
returns text
language sql
security definer
stable
set search_path = ''
as $$
  select p.user_type from public.profiles p where p.id = auth.uid();
$$;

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

create or replace function public.is_department_visible_to_me(dept_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.departments d
    where d.id = dept_id
      and (
        d.visible_to_students = true
        or coalesce(public.current_user_type(), '') <> 'student'
      )
  );
$$;

create or replace function public.today_ist()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

create or replace function public.has_unpaid_fines(p_user uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.requests r
    where r.requester_id = p_user
      and r.fine_status = 'unpaid'
  );
$$;

revoke execute on function public.current_role_name() from public, anon;
grant execute on function public.current_role_name() to authenticated;

revoke execute on function public.current_user_type() from public, anon;
grant execute on function public.current_user_type() to authenticated;

revoke execute on function public.my_department_id() from public, anon;
grant execute on function public.my_department_id() to authenticated;

revoke execute on function public.is_department_visible_to_me(uuid) from public, anon;
grant execute on function public.is_department_visible_to_me(uuid) to authenticated;

revoke execute on function public.today_ist() from public, anon;
grant execute on function public.today_ist() to authenticated;

revoke execute on function public.has_unpaid_fines(uuid) from public, anon;
grant execute on function public.has_unpaid_fines(uuid) to authenticated;

-- =============================================================================
-- 5. ROW LEVEL SECURITY (RLS) & TABLE PRIVILEGES
-- =============================================================================
alter table public.departments enable row level security;
alter table public.department_accounts enable row level security;
alter table public.profiles enable row level security;
alter table public.equipment enable row level security;
alter table public.requests enable row level security;

-- 5.1 departments: readable by anon (sign-up dropdown) and authenticated.
revoke all on table public.departments from public, anon, authenticated;
grant select on table public.departments to anon, authenticated;

create policy departments_select_active_for_anon
  on public.departments for select to anon using (is_active = true);

create policy departments_select_all_for_authenticated
  on public.departments for select to authenticated using (true);

-- 5.2 department_accounts: completely locked down from clients.
revoke all on table public.department_accounts from public, anon, authenticated;

-- 5.3 profiles: own row, OR department admin reading requesters for their equipment or own department.
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name) on table public.profiles to authenticated;

create policy profiles_select_own_or_dept
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.requests r
      join public.equipment e on e.id = r.equipment_id
      where r.requester_id = profiles.id
        and (
          e.department_id = public.my_department_id()
          or r.requester_department_id = public.my_department_id()
        )
    )
  );

create policy profiles_update_own_name
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- 5.4 equipment: active & visible to caller, OR owned by caller's department.
revoke all on table public.equipment from public, anon, authenticated;
grant select on table public.equipment to authenticated;

create policy equipment_select_visible_or_owner_dept
  on public.equipment for select to authenticated
  using (
    (is_active = true and public.is_department_visible_to_me(department_id))
    or department_id = public.my_department_id()
  );

-- 5.5 requests: requester, owning department, or requesting department.
revoke all on table public.requests from public, anon, authenticated;
grant select on table public.requests to authenticated;

create policy requests_select_involved
  on public.requests for select to authenticated
  using (
    requester_id = (select auth.uid())
    or requester_department_id = public.my_department_id()
    or exists (
      select 1
      from public.equipment e
      where e.id = requests.equipment_id
        and e.department_id = public.my_department_id()
    )
  );

-- =============================================================================
-- 6. CAPACITY HELPER & RPC FUNCTIONS
-- =============================================================================

-- Internal helper: returns true if adding p_quantity units for [p_from, p_due)
-- fits within equipment.total_quantity on every single day of the window.
-- Overdue 'issued' bookings stay reserved through today_ist() + 1.
create or replace function public.check_capacity(
  p_equipment_id uuid,
  p_quantity integer,
  p_from date,
  p_due date,
  p_exclude uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total integer;
  v_today date := public.today_ist();
  v_max_reserved integer;
begin
  select e.total_quantity into v_total
  from public.equipment e
  where e.id = p_equipment_id;

  if v_total is null or p_quantity < 1 or p_due <= p_from then
    return false;
  end if;

  select coalesce(max(day_reserved), 0)::integer
  into v_max_reserved
  from (
    select coalesce(sum(r.quantity), 0)::integer as day_reserved
    from generate_series(p_from, p_due - 1, interval '1 day') as d(day)
    left join public.requests r
      on r.equipment_id = p_equipment_id
      and (p_exclude is null or r.id <> p_exclude)
      and r.status in ('pending', 'approved', 'issued')
      and d.day::date >= r.from_date
      and d.day::date < (
        case
          when r.status = 'issued' then greatest(r.due_date, v_today + 1)
          else r.due_date
        end
      )
    group by d.day
  ) per_day;

  return (v_max_reserved + p_quantity) <= v_total;
end;
$$;

revoke execute on function public.check_capacity(uuid, integer, date, date, uuid) from public, anon, authenticated;

-- 6.1 create_request
create or replace function public.create_request(
  p_equipment_id uuid,
  p_quantity integer,
  p_from_date date,
  p_days integer,
  p_purpose text
)
returns public.requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_profile public.profiles;
  v_eq public.equipment;
  v_today date := public.today_ist();
  v_due_date date;
  v_purpose text;
  v_max_reserved integer;
  v_free integer;
  v_new_request public.requests;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to submit a request.';
  end if;

  select * into v_profile
  from public.profiles p
  where p.id = v_caller_id;

  if v_profile.id is null then
    raise exception 'Your user profile could not be found.';
  end if;

  if public.has_unpaid_fines(v_caller_id) then
    raise exception 'You have unpaid fines. Please clear them before sending a new request.';
  end if;

  if p_equipment_id is null then
    raise exception 'Please select an equipment item.';
  end if;

  -- Lock equipment row to prevent concurrent overbooking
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

  if v_profile.role = 'department' and v_eq.department_id = v_profile.department_id then
    raise exception 'Departments cannot request their own equipment. Issue it directly from your dashboard.';
  end if;

  if not public.is_department_visible_to_me(v_eq.department_id) then
    raise exception 'You do not have access to request this item.';
  end if;

  if p_quantity is null or p_quantity < 1 then
    raise exception 'Quantity must be at least 1.';
  end if;

  if p_quantity > v_eq.total_quantity then
    raise exception 'Quantity cannot exceed % total unit(s).', v_eq.total_quantity;
  end if;

  if p_from_date is null then
    raise exception 'Please select a start date.';
  end if;

  if p_from_date < v_today then
    raise exception 'Start date cannot be in the past.';
  end if;

  if p_days is null or p_days < 1 or p_days > 30 then
    raise exception 'Number of days must be between 1 and 30.';
  end if;

  v_due_date := p_from_date + p_days;

  v_purpose := trim(coalesce(p_purpose, ''));
  if length(v_purpose) < 3 or length(v_purpose) > 300 then
    raise exception 'Purpose must be between 3 and 300 characters.';
  end if;

  if not public.check_capacity(p_equipment_id, p_quantity, p_from_date, v_due_date, null) then
    select coalesce(max(day_reserved), 0)::integer
    into v_max_reserved
    from (
      select coalesce(sum(r.quantity), 0)::integer as day_reserved
      from generate_series(p_from_date, v_due_date - 1, interval '1 day') as d(day)
      left join public.requests r
        on r.equipment_id = p_equipment_id
        and r.status in ('pending', 'approved', 'issued')
        and d.day::date >= r.from_date
        and d.day::date < (
          case
            when r.status = 'issued' then greatest(r.due_date, v_today + 1)
            else r.due_date
          end
        )
      group by d.day
    ) per_day;

    v_free := greatest(v_eq.total_quantity - v_max_reserved, 0);
    raise exception 'Only % unit(s) are free from % to %.',
      v_free,
      to_char(p_from_date, 'DD Mon YYYY'),
      to_char(v_due_date, 'DD Mon YYYY');
  end if;

  insert into public.requests (
    requester_id,
    requester_department_id,
    equipment_id,
    quantity,
    from_date,
    days,
    due_date,
    purpose,
    status
  )
  values (
    v_caller_id,
    v_profile.department_id,
    p_equipment_id,
    p_quantity,
    p_from_date,
    p_days,
    v_due_date,
    v_purpose,
    'pending'
  )
  returning * into v_new_request;

  return v_new_request;
end;
$$;

revoke execute on function public.create_request(uuid, integer, date, integer, text) from public, anon;
grant execute on function public.create_request(uuid, integer, date, integer, text) to authenticated;

-- 6.2 get_availability
create or replace function public.get_availability(
  p_equipment_id uuid,
  p_from date,
  p_to date
)
returns table (
  day date,
  total integer,
  reserved integer,
  free integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total integer;
  v_today date := public.today_ist();
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to view availability.';
  end if;

  if p_equipment_id is null or p_from is null or p_to is null or p_to < p_from then
    raise exception 'Please provide a valid item and date range.';
  end if;

  select e.total_quantity into v_total
  from public.equipment e
  where e.id = p_equipment_id;

  if v_total is null then
    raise exception 'Equipment item not found.';
  end if;

  return query
  select
    gs.d::date as day,
    v_total as total,
    coalesce(sum(r.quantity), 0)::integer as reserved,
    greatest(v_total - coalesce(sum(r.quantity), 0)::integer, 0) as free
  from generate_series(p_from, p_to, interval '1 day') as gs(d)
  left join public.requests r
    on r.equipment_id = p_equipment_id
    and r.status in ('pending', 'approved', 'issued')
    and gs.d::date >= r.from_date
    and gs.d::date < (
      case
        when r.status = 'issued' then greatest(r.due_date, v_today + 1)
        else r.due_date
      end
    )
  group by gs.d
  order by gs.d asc;
end;
$$;

revoke execute on function public.get_availability(uuid, date, date) from public, anon;
grant execute on function public.get_availability(uuid, date, date) to authenticated;

-- 6.3 find_next_available
create or replace function public.find_next_available(
  p_equipment_id uuid,
  p_quantity integer,
  p_days integer,
  p_earliest date
)
returns date
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start date := greatest(coalesce(p_earliest, public.today_ist()), public.today_ist());
  v_days integer := least(greatest(coalesce(p_days, 1), 1), 30);
  v_qty integer := greatest(coalesce(p_quantity, 1), 1);
  v_offset integer;
  v_candidate date;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to check availability.';
  end if;

  for v_offset in 0..364 loop
    v_candidate := v_start + v_offset;
    if public.check_capacity(p_equipment_id, v_qty, v_candidate, v_candidate + v_days, null) then
      return v_candidate;
    end if;
  end loop;

  return null;
end;
$$;

revoke execute on function public.find_next_available(uuid, integer, integer, date) from public, anon;
grant execute on function public.find_next_available(uuid, integer, integer, date) to authenticated;

-- 6.4 get_catalog_status (batch helper for catalog cards: reserved_today, free_today, next_available_date)
create or replace function public.get_catalog_status(
  p_equipment_ids uuid[],
  p_day date default null
)
returns table (
  equipment_id uuid,
  reserved_today integer,
  free_today integer,
  next_available_date date
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public.today_ist();
  v_target_day date := greatest(coalesce(p_day, public.today_ist()), public.today_ist());
  v_eq record;
  v_res integer;
  v_free integer;
  v_next date;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to view catalog status.';
  end if;

  if p_equipment_ids is null or array_length(p_equipment_ids, 1) is null then
    return;
  end if;

  for v_eq in
    select e.id, e.total_quantity
    from public.equipment e
    where e.id = any(p_equipment_ids)
  loop
    select coalesce(sum(r.quantity), 0)::integer
    into v_res
    from public.requests r
    where r.equipment_id = v_eq.id
      and r.status in ('pending', 'approved', 'issued')
      and v_target_day >= r.from_date
      and v_target_day < (
        case
          when r.status = 'issued' then greatest(r.due_date, v_today + 1)
          else r.due_date
        end
      );

    v_free := greatest(v_eq.total_quantity - v_res, 0);

    if v_free > 0 then
      v_next := v_target_day;
    else
      v_next := public.find_next_available(v_eq.id, 1, 1, v_target_day + 1);
    end if;

    equipment_id := v_eq.id;
    reserved_today := v_res;
    free_today := v_free;
    next_available_date := v_next;
    return next;
  end loop;
end;
$$;

revoke execute on function public.get_catalog_status(uuid[], date) from public, anon;
grant execute on function public.get_catalog_status(uuid[], date) to authenticated;

-- 6.5 approve_request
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
  v_dept_id uuid;
  v_req public.requests;
  v_eq public.equipment;
begin
  if v_caller_id is null then
    raise exception 'You must be logged in to approve requests.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department admins can approve requests.';
  end if;

  select * into v_req
  from public.requests
  where id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Request not found.';
  end if;

  select * into v_eq
  from public.equipment
  where id = v_req.equipment_id
  for update;

  if v_eq.department_id <> v_dept_id then
    raise exception 'You can only manage requests for your own department''s equipment.';
  end if;

  if v_req.status <> 'pending' then
    raise exception 'Only pending requests can be approved.';
  end if;

  if not public.check_capacity(v_req.equipment_id, v_req.quantity, v_req.from_date, v_req.due_date, v_req.id) then
    raise exception 'Not enough units remain free for this window.';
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

revoke execute on function public.approve_request(uuid) from public, anon;
grant execute on function public.approve_request(uuid) to authenticated;

-- 6.6 reject_request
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
    raise exception 'Only department admins can reject requests.';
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
    raise exception 'You must be logged in to cancel a booking.';
  end if;

  select * into v_req
  from public.requests
  where id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Booking not found.';
  end if;

  if v_req.requester_id <> v_caller_id then
    raise exception 'You can only cancel your own bookings.';
  end if;

  if v_req.status not in ('pending', 'approved') then
    raise exception 'Only pending or approved bookings can be cancelled.';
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

-- 6.8 issue_request
create or replace function public.issue_request(
  p_request_id uuid
)
returns public.requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dept_id uuid;
  v_req public.requests;
  v_eq_dept_id uuid;
  v_today date := public.today_ist();
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to issue equipment.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department admins can issue equipment.';
  end if;

  select * into v_req
  from public.requests
  where id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Booking not found.';
  end if;

  select department_id into v_eq_dept_id
  from public.equipment
  where id = v_req.equipment_id;

  if v_eq_dept_id <> v_dept_id then
    raise exception 'You can only issue equipment owned by your department.';
  end if;

  if v_req.status <> 'approved' then
    raise exception 'Only approved bookings can be issued.';
  end if;

  if v_req.from_date > v_today then
    raise exception 'This booking cannot be issued before its start date (%).', to_char(v_req.from_date, 'DD Mon YYYY');
  end if;

  update public.requests
  set status = 'issued',
      issued_at = now(),
      updated_at = now()
  where id = p_request_id
  returning * into v_req;

  return v_req;
end;
$$;

revoke execute on function public.issue_request(uuid) from public, anon;
grant execute on function public.issue_request(uuid) to authenticated;

-- 6.9 return_request
create or replace function public.return_request(
  p_request_id uuid,
  p_condition text,
  p_damage_fine numeric,
  p_note text
)
returns public.requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dept_id uuid;
  v_req public.requests;
  v_eq public.equipment;
  v_condition text := lower(trim(coalesce(p_condition, '')));
  v_today date := public.today_ist();
  v_late_days integer;
  v_late_fee numeric(10,2);
  v_damage_fine numeric(10,2);
  v_fine_total numeric(10,2);
  v_fine_status text;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to record a return.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department admins can record returns.';
  end if;

  if v_condition not in ('good', 'damaged', 'lost') then
    raise exception 'Please select a valid return condition: Good, Damaged, or Lost.';
  end if;

  select * into v_req
  from public.requests
  where id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Booking not found.';
  end if;

  select * into v_eq
  from public.equipment
  where id = v_req.equipment_id;

  if v_eq.department_id <> v_dept_id then
    raise exception 'You can only manage returns for your own department''s equipment.';
  end if;

  if v_req.status <> 'issued' then
    raise exception 'Only issued bookings can be marked as returned.';
  end if;

  v_late_days := greatest(0, v_today - v_req.due_date);
  v_late_fee := round(v_late_days * v_eq.late_fee_per_day, 2);

  if v_condition in ('damaged', 'lost') then
    v_damage_fine := round(greatest(0, coalesce(p_damage_fine, 0)), 2);
  else
    v_damage_fine := 0;
  end if;

  v_fine_total := v_damage_fine + v_late_fee;
  if v_fine_total > 0 then
    v_fine_status := 'unpaid';
  else
    v_fine_status := 'none';
  end if;

  update public.requests
  set status = 'returned',
      returned_at = now(),
      return_condition = v_condition,
      damage_fine = v_damage_fine,
      late_days = v_late_days,
      late_fee = v_late_fee,
      fine_total = v_fine_total,
      fine_status = v_fine_status,
      fine_note = nullif(trim(coalesce(p_note, '')), ''),
      updated_at = now()
  where id = p_request_id
  returning * into v_req;

  return v_req;
end;
$$;

revoke execute on function public.return_request(uuid, text, numeric, text) from public, anon;
grant execute on function public.return_request(uuid, text, numeric, text) to authenticated;

-- 6.10 mark_fine_paid
create or replace function public.mark_fine_paid(
  p_request_id uuid,
  p_reference text
)
returns public.requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dept_id uuid;
  v_req public.requests;
  v_eq_dept_id uuid;
  v_ref text := trim(coalesce(p_reference, ''));
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to update fines.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department admins can mark fines as paid.';
  end if;

  if length(v_ref) < 3 then
    raise exception 'Please enter a receipt or reference number (at least 3 characters).';
  end if;

  select * into v_req
  from public.requests
  where id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Record not found.';
  end if;

  select department_id into v_eq_dept_id
  from public.equipment
  where id = v_req.equipment_id;

  if v_eq_dept_id <> v_dept_id then
    raise exception 'You can only manage fines for your own department''s equipment.';
  end if;

  if v_req.fine_status <> 'unpaid' then
    raise exception 'Only unpaid fines can be marked as paid.';
  end if;

  update public.requests
  set fine_status = 'paid',
      fine_reference = v_ref,
      updated_at = now()
  where id = p_request_id
  returning * into v_req;

  return v_req;
end;
$$;

revoke execute on function public.mark_fine_paid(uuid, text) from public, anon;
grant execute on function public.mark_fine_paid(uuid, text) to authenticated;

-- 6.11 waive_fine
create or replace function public.waive_fine(
  p_request_id uuid,
  p_reason text
)
returns public.requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dept_id uuid;
  v_req public.requests;
  v_eq_dept_id uuid;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to waive fines.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department admins can waive fines.';
  end if;

  if length(v_reason) < 5 then
    raise exception 'Please enter a waive reason of at least 5 characters.';
  end if;

  select * into v_req
  from public.requests
  where id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Record not found.';
  end if;

  select department_id into v_eq_dept_id
  from public.equipment
  where id = v_req.equipment_id;

  if v_eq_dept_id <> v_dept_id then
    raise exception 'You can only manage fines for your own department''s equipment.';
  end if;

  if v_req.fine_status <> 'unpaid' then
    raise exception 'Only unpaid fines can be waived.';
  end if;

  update public.requests
  set fine_status = 'waived',
      fine_note = case
        when v_req.fine_note is not null then v_req.fine_note || ' | Waived: ' || v_reason
        else 'Waived: ' || v_reason
      end,
      updated_at = now()
  where id = p_request_id
  returning * into v_req;

  return v_req;
end;
$$;

revoke execute on function public.waive_fine(uuid, text) from public, anon;
grant execute on function public.waive_fine(uuid, text) to authenticated;

-- 6.12 add_equipment
create or replace function public.add_equipment(
  p_name text,
  p_code text,
  p_category text,
  p_location text,
  p_description text,
  p_total integer,
  p_default_fine numeric,
  p_late_fee numeric,
  p_is_active boolean
)
returns public.equipment
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dept_id uuid;
  v_name text := trim(coalesce(p_name, ''));
  v_code text := upper(trim(coalesce(p_code, '')));
  v_category text := lower(trim(coalesce(p_category, '')));
  v_new_eq public.equipment;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to add equipment.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department admins can add equipment.';
  end if;

  if length(v_name) < 2 then
    raise exception 'Please enter an equipment name of at least 2 characters.';
  end if;

  if length(v_code) = 0 then
    raise exception 'Please enter an equipment code.';
  end if;

  if v_category not in ('projector', 'speaker', 'microphone', 'laptop', 'camera', 'printer', 'whiteboard', 'room', 'instrument', 'other') then
    raise exception 'Please select a valid category.';
  end if;

  if p_total is null or p_total < 1 then
    raise exception 'Total quantity must be at least 1.';
  end if;

  if coalesce(p_default_fine, 0) < 0 or coalesce(p_late_fee, 0) < 0 then
    raise exception 'Fine amounts cannot be negative.';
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
      default_damage_fine,
      late_fee_per_day,
      is_active
    )
    values (
      v_dept_id,
      v_name,
      v_code,
      v_category,
      nullif(trim(coalesce(p_location, '')), ''),
      nullif(trim(coalesce(p_description, '')), ''),
      p_total,
      round(coalesce(p_default_fine, 0), 2),
      round(coalesce(p_late_fee, 0), 2),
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

revoke execute on function public.add_equipment(text, text, text, text, text, integer, numeric, numeric, boolean) from public, anon;
grant execute on function public.add_equipment(text, text, text, text, text, integer, numeric, numeric, boolean) to authenticated;

-- 6.13 update_equipment
create or replace function public.update_equipment(
  p_equipment_id uuid,
  p_name text,
  p_code text,
  p_category text,
  p_location text,
  p_description text,
  p_total integer,
  p_default_fine numeric,
  p_late_fee numeric,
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
  v_name text := trim(coalesce(p_name, ''));
  v_code text := upper(trim(coalesce(p_code, '')));
  v_category text := lower(trim(coalesce(p_category, '')));
  v_committed integer;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in to update equipment.';
  end if;

  v_dept_id := public.my_department_id();
  if v_dept_id is null then
    raise exception 'Only department admins can update equipment.';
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

  if length(v_name) < 2 then
    raise exception 'Please enter an equipment name of at least 2 characters.';
  end if;

  if length(v_code) = 0 then
    raise exception 'Please enter an equipment code.';
  end if;

  if v_category not in ('projector', 'speaker', 'microphone', 'laptop', 'camera', 'printer', 'whiteboard', 'room', 'instrument', 'other') then
    raise exception 'Please select a valid category.';
  end if;

  if p_total is null or p_total < 1 then
    raise exception 'Total quantity must be at least 1.';
  end if;

  if coalesce(p_default_fine, 0) < 0 or coalesce(p_late_fee, 0) < 0 then
    raise exception 'Fine amounts cannot be negative.';
  end if;

  select coalesce(sum(r.quantity), 0)::integer
  into v_committed
  from public.requests r
  where r.equipment_id = p_equipment_id
    and r.status in ('pending', 'approved', 'issued');

  if p_total < v_committed then
    raise exception 'Cannot reduce to %: % units are already committed to pending, approved, or issued bookings.',
      p_total, v_committed;
  end if;

  begin
    update public.equipment
    set name = v_name,
        code = v_code,
        category = v_category,
        location = nullif(trim(coalesce(p_location, '')), ''),
        description = nullif(trim(coalesce(p_description, '')), ''),
        total_quantity = p_total,
        default_damage_fine = round(coalesce(p_default_fine, 0), 2),
        late_fee_per_day = round(coalesce(p_late_fee, 0), 2),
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

revoke execute on function public.update_equipment(uuid, text, text, text, text, text, integer, numeric, numeric, boolean) from public, anon;
grant execute on function public.update_equipment(uuid, text, text, text, text, text, integer, numeric, numeric, boolean) to authenticated;

-- 6.14 set_equipment_active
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
    raise exception 'Only department admins can update equipment status.';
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

-- =============================================================================
-- Equipment Management — K.S.R. College of Engineering (KSRCE)
-- Migration 0007: Enforce Maximum 7-Day Borrowing Limit
--
-- Updates public.requests CHECK constraint and public.create_request RPC so
-- bookings cannot exceed 7 days (1 to 7 days).
-- =============================================================================

alter table public.requests
  drop constraint if exists requests_days_check;

alter table public.requests
  add constraint requests_days_check check (days between 1 and 7);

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

  if p_days is null or p_days < 1 or p_days > 7 then
    raise exception 'Number of days must be between 1 and 7 (maximum 7 days per booking).';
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

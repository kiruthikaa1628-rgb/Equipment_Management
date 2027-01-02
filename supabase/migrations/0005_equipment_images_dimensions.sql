-- =============================================================================
-- Equipment Management — K.S.R. College of Engineering (KSRCE)
-- Migration 0005: Equipment Images, Dimensions & Remove Laptops/Small Items
--
-- Safe, non-destructive migration:
-- 1. Adds image_url and dimensions columns to public.equipment.
-- 2. Updates add_equipment and update_equipment RPCs to support image_url and dimensions.
-- 3. Deactivates laptops and small everyday personal items.
-- 4. Assigns landscape product images (/equipment/*.png) and realistic dimensions
--    to all active equipment items.
-- =============================================================================

-- 1. Add columns
alter table public.equipment
  add column if not exists image_url text,
  add column if not exists dimensions text;

-- 2. Update add_equipment RPC
drop function if exists public.add_equipment(text, text, text, text, text, integer, numeric, numeric, boolean);

create or replace function public.add_equipment(
  p_name text,
  p_code text,
  p_category text,
  p_location text,
  p_description text,
  p_total integer,
  p_default_fine numeric,
  p_late_fee numeric,
  p_is_active boolean,
  p_image_url text default null,
  p_dimensions text default null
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
      is_active,
      image_url,
      dimensions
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
      coalesce(p_is_active, true),
      nullif(trim(coalesce(p_image_url, '')), ''),
      nullif(trim(coalesce(p_dimensions, '')), '')
    )
    returning * into v_new_eq;
  exception
    when unique_violation then
      raise exception 'This equipment code is already in use.';
  end;

  return v_new_eq;
end;
$$;

revoke execute on function public.add_equipment(text, text, text, text, text, integer, numeric, numeric, boolean, text, text) from public, anon;
grant execute on function public.add_equipment(text, text, text, text, text, integer, numeric, numeric, boolean, text, text) to authenticated;

-- 3. Update update_equipment RPC
drop function if exists public.update_equipment(uuid, text, text, text, text, text, integer, numeric, numeric, boolean);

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
  p_is_active boolean,
  p_image_url text default null,
  p_dimensions text default null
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
        is_active = coalesce(p_is_active, true),
        image_url = nullif(trim(coalesce(p_image_url, '')), ''),
        dimensions = nullif(trim(coalesce(p_dimensions, '')), '')
    where id = p_equipment_id
    returning * into v_eq;
  exception
    when unique_violation then
      raise exception 'This equipment code is already in use.';
  end;

  return v_eq;
end;
$$;

revoke execute on function public.update_equipment(uuid, text, text, text, text, text, integer, numeric, numeric, boolean, text, text) from public, anon;
grant execute on function public.update_equipment(uuid, text, text, text, text, text, integer, numeric, numeric, boolean, text, text) to authenticated;

-- 4. Deactivate laptops and small personal everyday items
update public.equipment
set is_active = false
where category = 'laptop'
   or code in (
     'AIDS-LAP-01',
     'AIML-LAP-01',
     'IT-LAP-01',
     'ADM-EXT-01',
     'ENG-HDS-01',
     'AIML-CAM-01',
     'EEE-MMT-01',
     'EEE-CLM-01',
     'MECH-VRN-01',
     'ECE-MIC-01'
   );

-- 5. Assign image_url and realistic dimensions to all active equipment
update public.equipment as e
set
  image_url = v.image_url,
  dimensions = v.dimensions
from (
  values
    -- Projectors
    ('ADM-PRJ-01', '/equipment/projector.jpg', '302 × 234 × 82 mm · 2.5 kg'),
    ('AERO-PRJ-01', '/equipment/projector.jpg', '302 × 234 × 82 mm · 2.5 kg'),
    ('AIDS-PRJ-01', '/equipment/projector.jpg', '302 × 234 × 82 mm · 2.5 kg'),
    ('CIVIL-PRJ-01', '/equipment/projector.jpg', '302 × 234 × 82 mm · 2.5 kg'),
    ('CSE-PRJ-01', '/equipment/projector.jpg', '302 × 234 × 82 mm · 2.5 kg'),
    ('CSE-PRO-1', '/equipment/projector.jpg', '302 × 234 × 82 mm · 2.5 kg'),
    ('CYS-PRJ-01', '/equipment/projector.jpg', '302 × 234 × 82 mm · 2.5 kg'),
    ('ECE-PRJ-01', '/equipment/projector.jpg', '296 × 221 × 120 mm · 2.3 kg'),
    ('EEE-PRJ-01', '/equipment/projector.jpg', '302 × 234 × 82 mm · 2.5 kg'),
    ('IT-PRJ-01', '/equipment/projector.jpg', '296 × 221 × 120 mm · 2.3 kg'),
    ('MBA-PRJ-01', '/equipment/projector.jpg', '302 × 234 × 82 mm · 2.5 kg'),
    ('MCA-PRJ-01', '/equipment/projector.jpg', '302 × 234 × 82 mm · 2.5 kg'),
    ('MECH-PRJ-01', '/equipment/projector.jpg', '302 × 234 × 82 mm · 2.5 kg'),

    -- Speakers & PA Systems
    ('CSE-SPK-01', '/equipment/speaker.jpg', '280 × 180 × 210 mm · 3.2 kg'),
    ('EIE-SPK-01', '/equipment/speaker.jpg', '280 × 180 × 210 mm · 3.2 kg'),
    ('ENG-SPK-01', '/equipment/speaker.jpg', '240 × 190 × 310 mm · 4.8 kg'),
    ('TAM-SPK-01', '/equipment/speaker.jpg', '280 × 180 × 210 mm · 3.2 kg'),
    ('GEN-PA-01', '/equipment/pa-system.jpg', '580 × 450 × 1120 mm · 18.5 kg'),
    ('PED-MEG-01', '/equipment/pa-system.jpg', '350 × 230 × 230 mm · 1.6 kg'),

    -- Wireless Microphones
    ('CSE-MIC-01', '/equipment/microphone.svg', '250 × 52 × 52 mm (Receiver: 210 × 160 × 44 mm) · 1.2 kg'),
    ('MCA-MIC-01', '/equipment/microphone.svg', '250 × 52 × 52 mm (Receiver: 210 × 160 × 44 mm) · 1.2 kg'),

    -- Cameras (Institutional)
    ('ADM-VC-01', '/equipment/camera.jpg', '130 × 130 × 150 mm · 0.6 kg'),
    ('ECE-CAM-01', '/equipment/camera.jpg', '310 × 195 × 430 mm (unfolded) · 2.1 kg'),

    -- Printer
    ('ADM-PRN-01', '/equipment/printer.jpg', '550 × 580 × 410 mm · 28.0 kg'),

    -- Whiteboards
    ('MATHS-WB-01', '/equipment/whiteboard.svg', '1200 × 900 × 1800 mm (with stand) · 16.5 kg'),
    ('MECH-WB-01', '/equipment/whiteboard.svg', '1800 × 1200 × 1950 mm (with stand) · 24.0 kg'),

    -- Rooms / Labs / Seminar Halls
    ('CSE-LAB2', '/equipment/room.svg', '14.0 × 9.0 × 3.2 m · 30 seats'),
    ('IT-SEM-01', '/equipment/room.svg', '16.0 × 10.5 × 3.5 m · 60 seats'),
    ('MBA-CONF-01', '/equipment/room.svg', '9.5 × 6.5 × 3.2 m · 25 seats'),

    -- Survey Instruments
    ('CIVIL-TST-01', '/equipment/survey-instrument.svg', '190 × 180 × 350 mm (Tripod: 1650 mm max) · 5.4 kg'),
    ('CIVIL-LVL-01', '/equipment/survey-instrument.svg', '200 × 135 × 140 mm (Staff: 5 m telescopic) · 2.8 kg'),

    -- Electronics, Computing & Signal Instruments
    ('CYS-NET-01', '/equipment/lab-electronics.jpg', '440 × 310 × 120 mm (rack kit) · 4.6 kg'),
    ('ECE-FG-01', '/equipment/lab-electronics.jpg', '265 × 110 × 295 mm · 3.1 kg'),
    ('IOT-LA-01', '/equipment/lab-electronics.jpg', '120 × 85 × 28 mm (with probe case) · 0.5 kg'),
    ('IOT-SEN-01', '/equipment/lab-electronics.jpg', '320 × 230 × 70 mm (module case) · 1.1 kg'),
    ('MECT-OSC-01', '/equipment/lab-electronics.jpg', '250 × 165 × 60 mm · 1.4 kg'),
    ('PHY-OSC-01', '/equipment/lab-electronics.jpg', '313 × 161 × 122 mm · 2.6 kg'),
    ('VLSI-FPGA-01', '/equipment/lab-electronics.jpg', '220 × 160 × 55 mm (boxed kit) · 0.8 kg'),
    ('EIE-PCT-01', '/equipment/lab-electronics.jpg', '480 × 360 × 220 mm · 6.5 kg'),

    -- Mechanical, Robotics, Civil Testing & Workshop Equipment
    ('AERO-PIT-01', '/equipment/lab-mechanical.svg', '520 × 260 × 150 mm (case) · 3.8 kg'),
    ('AUTO-CMP-01', '/equipment/lab-mechanical.svg', '310 × 160 × 240 mm · 4.2 kg'),
    ('AUTO-OBD-01', '/equipment/lab-mechanical.svg', '210 × 115 × 40 mm (case) · 0.9 kg'),
    ('CEM-RBD-01', '/equipment/lab-mechanical.svg', '280 × 55 × 55 mm (carrying case) · 1.8 kg'),
    ('MECT-PNU-01', '/equipment/lab-mechanical.svg', '650 × 480 × 320 mm · 12.5 kg'),
    ('RA-ARM-01', '/equipment/lab-mechanical.svg', '420 × 320 × 510 mm · 8.4 kg'),
    ('RA-LID-01', '/equipment/lab-mechanical.svg', '110 × 110 × 75 mm (mount kit) · 0.7 kg'),
    ('STRU-STR-01', '/equipment/lab-mechanical.svg', '320 × 240 × 140 mm · 3.6 kg'),

    -- Biomedical, Chemistry & Optics Instruments
    ('BME-ECG-01', '/equipment/lab-science-medical.svg', '235 × 175 × 80 mm · 1.5 kg'),
    ('BME-OXI-01', '/equipment/lab-science-medical.svg', '210 × 160 × 90 mm · 1.1 kg'),
    ('CHEM-PH-01', '/equipment/lab-science-medical.svg', '220 × 190 × 95 mm · 1.3 kg'),
    ('CHEM-SPC-01', '/equipment/lab-science-medical.svg', '460 × 360 × 225 mm · 9.8 kg'),
    ('PHY-LAS-01', '/equipment/lab-science-medical.svg', '1000 × 180 × 240 mm (bench rail) · 6.2 kg')
) as v(code, image_url, dimensions)
where e.code = v.code;

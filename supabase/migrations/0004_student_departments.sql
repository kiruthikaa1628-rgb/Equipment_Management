-- =============================================================================
-- Equipment Management — K.S.R. College of Engineering (KSRCE)
-- Migration 0004: Restrict Student Departments to the 15 Approved Departments
--
-- Safe, non-destructive migration (preserves all existing users, equipment,
-- and bookings). Run AFTER 0003_booking_and_fines.sql.
--
-- Allowed departments for students (student_selectable & visible_to_students):
--   AUTO, BME, CSE, CIVIL, CSD, IOT, CYS, ECE, EEE, MECH, IT, SFE, MCA, MBA, AIDS
-- =============================================================================

-- 1. Ensure Computer Science and Design (CSD) and Safety and Fire Engineering (SFE) exist
--    and update display names for CS (IoT) and CS (Cyber Security).
insert into public.departments (name, code, kind, student_selectable, visible_to_students, is_active)
values
  ('Computer Science and Design', 'CSD', 'academic_ug', true, true, true),
  ('Safety and Fire Engineering', 'SFE', 'academic_ug', true, true, true)
on conflict (code) do update
set
  name = excluded.name,
  kind = excluded.kind,
  student_selectable = true,
  visible_to_students = true,
  is_active = true;

update public.departments
set name = 'Computer Science and Engineering (IoT)'
where code = 'IOT';

update public.departments
set name = 'Computer Science and Engineering (Cyber Security)'
where code = 'CYS';

-- 2. Enable ONLY the 15 approved student departments; hide all others from students.
update public.departments
set
  student_selectable = (code in (
    'AUTO',
    'BME',
    'CSE',
    'CIVIL',
    'CSD',
    'IOT',
    'CYS',
    'ECE',
    'EEE',
    'MECH',
    'IT',
    'SFE',
    'MCA',
    'MBA',
    'AIDS'
  )),
  visible_to_students = (code in (
    'AUTO',
    'BME',
    'CSE',
    'CIVIL',
    'CSD',
    'IOT',
    'CYS',
    'ECE',
    'EEE',
    'MECH',
    'IT',
    'SFE',
    'MCA',
    'MBA',
    'AIDS'
  ));

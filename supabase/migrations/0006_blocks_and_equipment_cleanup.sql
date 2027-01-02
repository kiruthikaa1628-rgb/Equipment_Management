-- =============================================================================
-- Equipment Management — K.S.R. College of Engineering (KSRCE)
-- Migration 0006: Remove Impractical/Unwanted Equipment & Set Campus Blocks
--
-- Safe, non-destructive migration:
-- 1. Deactivates printer, robotic arm trainer, RA/AERO items, and heavy/fixed
--    setup-intensive lab bench rigs.
-- 2. Updates equipment locations to match KSRCE Blocks A–I.
-- =============================================================================

-- 1. Deactivate impractical, fixed-setup, or unwanted equipment
update public.equipment
set is_active = false
where code in (
  'ADM-PRN-01',   -- A3 colour printer (requires heavy setup)
  'RA-ARM-01',    -- 6-DOF robotic arm trainer
  'RA-LID-01',    -- LiDAR sensor module (Robotics & Automation)
  'AERO-PIT-01',  -- Pitot-static tube kit (Aeronautical)
  'AERO-PRJ-01',  -- Projector (Aeronautical)
  'EIE-PCT-01',   -- Process control trainer kit (heavy benchtop rig)
  'MECT-PNU-01',  -- Pneumatic trainer kit (12.5 kg fixed rig)
  'CHEM-SPC-01',  -- Spectrophotometer (calibrated benchtop unit)
  'PHY-LAS-01',   -- Laser optics bench kit (1 m alignment rail)
  'CEM-RBD-01',   -- Concrete rebound hammer
  'STRU-STR-01',  -- Strain gauge indicator
  'AUTO-CMP-01'   -- Portable air compressor (workshop utility)
);

-- 2. Update locations to match KSRCE Campus Blocks (A–I)
update public.equipment as e
set location = v.location
from (
  values
    -- A Block: IoT, CSD, English
    ('IOT-LA-01',   'A Block · IoT Lab'),
    ('IOT-SEN-01',  'A Block · IoT Lab'),
    ('ENG-SPK-01',  'A Block · English Language Lab'),

    -- B Block: Civil Engineering
    ('CIVIL-LVL-01', 'B Block · Survey Lab'),
    ('CIVIL-TST-01', 'B Block · Survey Lab'),
    ('CIVIL-PRJ-01', 'B Block · Civil Dept'),

    -- C Block: MCA, MBA, Automobile
    ('MCA-MIC-01',  'C Block · MCA Office'),
    ('MCA-PRJ-01',  'C Block · MCA Dept'),
    ('MBA-CONF-01', 'C Block · MBA 1st Floor'),
    ('MBA-PRJ-01',  'C Block · MBA Dept'),

    -- D Block: IT
    ('IT-PRJ-01',   'D Block · IT Room 201'),
    ('IT-SEM-01',   'D Block · IT 2nd Floor'),

    -- E Block: Automobile Engineering Lab
    ('AUTO-OBD-01', 'E Block · Automobile Engineering Lab'),

    -- F Block: CSE (CS Staff), AIDS, Cyber Security
    ('CSE-LAB2',    'F Block · Computer Lab 2'),
    ('CSE-MIC-01',  'F Block · CSE Store'),
    ('CSE-PRJ-01',  'F Block · CSE Room 101'),
    ('CSE-PRO-1',   'F Block · CSE Dept'),
    ('CSE-SPK-01',  'F Block · CSE Main Store'),
    ('AIDS-PRJ-01', 'F Block · AIDS Dept'),
    ('CYS-NET-01',  'F Block · Cyber Security Lab'),
    ('CYS-PRJ-01',  'F Block · Cyber Security Dept'),

    -- G Block: EEE, Office Room, Tamil
    ('EEE-PRJ-01',  'G Block · EEE Dept'),
    ('ADM-PRJ-01',  'G Block · Office Room (Admin)'),
    ('ADM-VC-01',   'G Block · Office Room (Admin)'),
    ('GEN-PA-01',   'G Block · Office Room (General Admin)'),
    ('TAM-SPK-01',  'G Block · Tamil Dept'),

    -- H Block: ECE, Physics Staff, Electrical Staff
    ('ECE-CAM-01',  'H Block · ECE Store'),
    ('ECE-FG-01',   'H Block · ECE Analog Lab'),
    ('ECE-PRJ-01',  'H Block · ECE Room 204'),
    ('PHY-OSC-01',  'H Block · Physics Lab'),

    -- I Block: Mechanical Engineering
    ('MECH-PRJ-01', 'I Block · Mechanical Dept'),
    ('MECH-WB-01',  'I Block · Mechanical Workshop Office')
) as v(code, location)
where e.code = v.code;

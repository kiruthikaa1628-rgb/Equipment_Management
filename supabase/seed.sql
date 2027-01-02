-- =============================================================================
-- Equipment Management — K.S.R. College of Engineering (KSRCE), Tiruchengode
-- Seed Data (supabase/seed.sql)
-- Run AFTER supabase/migrations/0003_booking_and_fines.sql.
-- Safe to re-run (uses ON CONFLICT DO NOTHING).
-- =============================================================================

-- 1. KSRCE Departments (31 total; 15 enabled for students)
-- Student-selectable & student-visible departments:
--   AUTO, BME, CSE, CIVIL, CSD, IOT, CYS, ECE, EEE, MECH, IT, SFE, MCA, MBA, AIDS
insert into public.departments (name, code, kind, student_selectable, visible_to_students, is_active)
values
  -- Academic (UG) — Student-selectable (13)
  ('Automobile Engineering', 'AUTO', 'academic_ug', true, true, true),
  ('Biomedical Engineering', 'BME', 'academic_ug', true, true, true),
  ('Computer Science and Engineering', 'CSE', 'academic_ug', true, true, true),
  ('Civil Engineering', 'CIVIL', 'academic_ug', true, true, true),
  ('Computer Science and Design', 'CSD', 'academic_ug', true, true, true),
  ('Computer Science and Engineering (IoT)', 'IOT', 'academic_ug', true, true, true),
  ('Computer Science and Engineering (Cyber Security)', 'CYS', 'academic_ug', true, true, true),
  ('Electronics and Communication Engineering', 'ECE', 'academic_ug', true, true, true),
  ('Electrical and Electronics Engineering', 'EEE', 'academic_ug', true, true, true),
  ('Mechanical Engineering', 'MECH', 'academic_ug', true, true, true),
  ('Information Technology', 'IT', 'academic_ug', true, true, true),
  ('Safety and Fire Engineering', 'SFE', 'academic_ug', true, true, true),
  ('Artificial Intelligence and Data Science', 'AIDS', 'academic_ug', true, true, true),

  -- Postgraduate — Student-selectable (2)
  ('Master of Computer Applications', 'MCA', 'postgraduate', true, true, true),
  ('Master of Business Administration', 'MBA', 'postgraduate', true, true, true),

  -- Other Academic (UG) — hidden from students
  ('Artificial Intelligence and Machine Learning', 'AIML', 'academic_ug', false, false, true),
  ('Electronics and Instrumentation Engineering', 'EIE', 'academic_ug', false, false, true),
  ('Mechatronics Engineering', 'MECT', 'academic_ug', false, false, true),
  ('Robotics and Automation', 'RA', 'academic_ug', false, false, true),
  ('Aeronautical Engineering', 'AERO', 'academic_ug', false, false, true),

  -- Other Postgraduate — hidden from students
  ('Construction Engineering and Management (M.E.)', 'CEM', 'postgraduate', false, false, true),
  ('Structural Engineering (M.E.)', 'STRU', 'postgraduate', false, false, true),
  ('VLSI Design (M.E.)', 'VLSI', 'postgraduate', false, false, true),

  -- Science and Humanities — hidden from students
  ('English', 'ENG', 'science_humanities', false, false, true),
  ('Mathematics', 'MATHS', 'science_humanities', false, false, true),
  ('Physics', 'PHY', 'science_humanities', false, false, true),
  ('Chemistry', 'CHEM', 'science_humanities', false, false, true),
  ('Tamil', 'TAM', 'science_humanities', false, false, true),
  ('Physical Education', 'PED', 'science_humanities', false, false, true),

  -- Administrative (staff only — hidden from student sign-up and student catalog)
  ('Administrative Office', 'ADMIN', 'administrative', false, false, true),
  ('General Administration', 'GEN', 'administrative', false, false, true)
on conflict (code) do update
set
  name = excluded.name,
  kind = excluded.kind,
  student_selectable = excluded.student_selectable,
  visible_to_students = excluded.visible_to_students,
  is_active = excluded.is_active;

-- 2. Department Admin Accounts Allowlist
-- IMPORTANT: Create these users in Supabase Dashboard > Authentication > Users > Add user
-- (with "Auto Confirm User" ON) AFTER running 0003_booking_and_fines.sql.
-- Replace with real college department emails in production (lowercase only).
insert into public.department_accounts (email, department_id)
select v.email, d.id
from (
  values
    ('cse.dept@college.edu', 'CSE'),
    ('iot.dept@college.edu', 'IOT'),
    ('aiml.dept@college.edu', 'AIML'),
    ('ece.dept@college.edu', 'ECE'),
    ('civil.dept@college.edu', 'CIVIL'),
    ('admin.dept@college.edu', 'ADMIN')
) as v(email, dept_code)
join public.departments d on d.code = v.dept_code
on conflict (email) do nothing;

-- 3. Sample Equipment Across KSRCE Departments (60 items for search & pagination)
-- Quantities and fine amounts (INR) are placeholders — update with real college counts.
insert into public.equipment (
  department_id, name, code, category, location, description,
  total_quantity, default_damage_fine, late_fee_per_day, is_active
)
select d.id, v.name, v.code, v.category, v.location, v.description,
       v.total_quantity, v.default_damage_fine, v.late_fee_per_day, true
from (
  values
    -- CSE (4)
    ('CSE', 'Projector (Epson EB-X41)', 'CSE-PRJ-01', 'projector', 'Block A Room 101', 'XGA classroom projector with HDMI/VGA cables.', 6, 8000, 100),
    ('CSE', 'Portable speaker', 'CSE-SPK-01', 'speaker', 'Main Store', 'Rechargeable Bluetooth/AUX portable speaker.', 4, 1500, 50),
    ('CSE', 'Computer Lab 2', 'CSE-LAB2', 'room', 'Block C', 'Air-conditioned computer lab with 30 systems.', 1, 0, 0),
    ('CSE', 'Wireless microphone', 'CSE-MIC-01', 'microphone', 'CSE Store', 'Handheld UHF wireless microphone with receiver.', 3, 2000, 40),

    -- IT (3)
    ('IT', 'Projector (BenQ MX560)', 'IT-PRJ-01', 'projector', 'IT Block Room 201', 'Classroom projector with remote and case.', 4, 8000, 100),
    ('IT', 'Developer laptop', 'IT-LAP-01', 'laptop', 'IT Lab 1', '16GB RAM laptop for coding workshops.', 6, 45000, 300),
    ('IT', 'IT Seminar Hall', 'IT-SEM-01', 'room', 'IT Block 2nd Floor', '60-seat seminar hall with audio-visual setup.', 1, 0, 0),

    -- AIDS (2)
    ('AIDS', 'Data Science workstation laptop', 'AIDS-LAP-01', 'laptop', 'AIDS Lab', 'Laptop configured for Python & data analytics.', 5, 55000, 400),
    ('AIDS', 'Projector (Epson)', 'AIDS-PRJ-01', 'projector', 'AIDS Block', 'Portable classroom projector.', 3, 8000, 100),

    -- AIML (2)
    ('AIML', 'AI workstation laptop', 'AIML-LAP-01', 'laptop', 'AI Lab', 'GPU-enabled workstation laptop for ML labs.', 5, 60000, 500),
    ('AIML', 'Conference webcam', 'AIML-CAM-01', 'camera', 'AI Lab', 'Full-HD wide-angle USB camera.', 2, 4000, 50),

    -- CYS (2)
    ('CYS', 'Network security lab kit', 'CYS-NET-01', 'instrument', 'Cyber Lab', 'Managed switch, firewall appliance, and cables.', 2, 5000, 100),
    ('CYS', 'Projector', 'CYS-PRJ-01', 'projector', 'Cyber Block', 'Classroom projector with HDMI kit.', 2, 8000, 100),

    -- IOT (2)
    ('IOT', 'IoT sensor kit', 'IOT-SEN-01', 'instrument', 'IoT Lab', 'ESP32/Arduino kit with temperature, motion & gas sensors.', 10, 500, 20),
    ('IOT', 'Logic analyzer', 'IOT-LA-01', 'instrument', 'IoT Lab', '8-channel USB digital logic analyzer.', 4, 1200, 30),

    -- ECE (4)
    ('ECE', 'Lapel microphone', 'ECE-MIC-01', 'microphone', 'ECE Store', 'Clip-on wireless lavalier microphone.', 6, 2000, 30),
    ('ECE', 'Document camera', 'ECE-CAM-01', 'camera', 'ECE Store', 'Overhead USB/HDMI document visualizer.', 3, 6000, 100),
    ('ECE', 'Projector (BenQ MS535)', 'ECE-PRJ-01', 'projector', 'Block B Room 204', 'Classroom projector with carrying bag.', 4, 8000, 100),
    ('ECE', 'Function generator', 'ECE-FG-01', 'instrument', 'ECE Analog Lab', 'Dual-channel digital function generator.', 5, 7000, 100),

    -- EEE (3)
    ('EEE', 'Digital multimeter kit', 'EEE-MMT-01', 'instrument', 'EEE Lab', 'True-RMS handheld digital multimeter.', 8, 800, 20),
    ('EEE', 'Clamp meter', 'EEE-CLM-01', 'instrument', 'EEE Lab', 'AC/DC digital clamp meter for lab testing.', 4, 1500, 30),
    ('EEE', 'Projector', 'EEE-PRJ-01', 'projector', 'EEE Block', 'Lecture hall projector.', 3, 8000, 100),

    -- EIE (2)
    ('EIE', 'Process control trainer kit', 'EIE-PCT-01', 'instrument', 'EIE Lab', 'Portable PID controller & sensor kit.', 2, 12000, 150),
    ('EIE', 'Portable speaker', 'EIE-SPK-01', 'speaker', 'EIE Office', 'Compact classroom speaker.', 2, 1500, 50),

    -- MECH (3)
    ('MECH', 'Portable whiteboard', 'MECH-WB-01', 'whiteboard', 'Workshop office', 'Rolling double-sided magnetic whiteboard.', 5, 0, 0),
    ('MECH', 'Digital vernier caliper set', 'MECH-VRN-01', 'instrument', 'Metrology Lab', 'Precision stainless steel digital caliper.', 10, 1000, 20),
    ('MECH', 'Projector', 'MECH-PRJ-01', 'projector', 'Block D Room 110', 'Standard lecture hall projector.', 3, 8000, 100),

    -- MECT (2)
    ('MECT', 'Pneumatic trainer kit', 'MECT-PNU-01', 'instrument', 'Mechatronics Lab', 'Portable pneumatic actuator demo kit.', 2, 9000, 100),
    ('MECT', 'Oscilloscope (portable)', 'MECT-OSC-01', 'instrument', 'Mechatronics Lab', 'Handheld 2-channel digital oscilloscope.', 3, 18000, 200),

    -- CIVIL (3)
    ('CIVIL', 'Total station', 'CIVIL-TST-01', 'instrument', 'Survey Lab', 'Electronic total station with tripod and prism.', 2, 40000, 500),
    ('CIVIL', 'Auto level with staff', 'CIVIL-LVL-01', 'instrument', 'Survey Lab', 'Optical surveying auto level and levelling staff.', 4, 8000, 100),
    ('CIVIL', 'Projector', 'CIVIL-PRJ-01', 'projector', 'Civil Block', 'Classroom projector.', 2, 8000, 100),

    -- BME (2)
    ('BME', 'ECG simulator kit', 'BME-ECG-01', 'instrument', 'Biomedical Lab', 'Patient ECG waveform simulator for lab demos.', 3, 12000, 150),
    ('BME', 'Digital pulse oximeter trainer', 'BME-OXI-01', 'instrument', 'Biomedical Lab', 'SpO2 & pulse rate demonstration unit.', 4, 2500, 50),

    -- RA (2)
    ('RA', '6-DOF robotic arm trainer', 'RA-ARM-01', 'instrument', 'Robotics Lab', 'Desktop educational robotic arm with controller.', 2, 25000, 300),
    ('RA', 'LiDAR sensor module', 'RA-LID-01', 'instrument', 'Robotics Lab', '360-degree 2D laser scanner for navigation.', 3, 7000, 100),

    -- AERO (2)
    ('AERO', 'Pitot-static tube kit', 'AERO-PIT-01', 'instrument', 'Aerodynamics Lab', 'Portable airflow velocity measurement kit.', 2, 6000, 100),
    ('AERO', 'Projector', 'AERO-PRJ-01', 'projector', 'Aero Block', 'Lecture hall projector.', 2, 8000, 100),

    -- AUTO (2)
    ('AUTO', 'OBD-II diagnostic scanner', 'AUTO-OBD-01', 'instrument', 'Automobile Lab', 'Handheld vehicle ECU fault code scanner.', 3, 4500, 75),
    ('AUTO', 'Portable air compressor', 'AUTO-CMP-01', 'other', 'Automobile Workshop', '12V/230V portable workshop inflator.', 2, 3000, 50),

    -- MBA (2)
    ('MBA', 'Projector', 'MBA-PRJ-01', 'projector', 'MBA Block', 'Presentation projector for case studies.', 3, 8000, 100),
    ('MBA', 'MBA Conference Room', 'MBA-CONF-01', 'room', 'MBA Block 1st Floor', '25-seat executive conference room.', 1, 0, 0),

    -- MCA (2)
    ('MCA', 'Projector', 'MCA-PRJ-01', 'projector', 'MCA Block', 'Classroom projector with HDMI.', 3, 8000, 100),
    ('MCA', 'Wireless microphone', 'MCA-MIC-01', 'microphone', 'MCA Office', 'Wireless handheld mic for seminars.', 2, 2000, 30),

    -- CEM (1)
    ('CEM', 'Concrete rebound hammer', 'CEM-RBD-01', 'instrument', 'CEM Lab', 'Non-destructive concrete strength test hammer.', 2, 10000, 150),

    -- STRU (1)
    ('STRU', 'Strain gauge indicator', 'STRU-STR-01', 'instrument', 'Structures Lab', 'Digital multi-channel strain indicator.', 2, 15000, 200),

    -- VLSI (1)
    ('VLSI', 'FPGA development board', 'VLSI-FPGA-01', 'instrument', 'VLSI Lab', 'Xilinx Artix-7 FPGA trainer board.', 6, 9000, 100),

    -- ENG (2)
    ('ENG', 'Speaker (English Language Lab)', 'ENG-SPK-01', 'speaker', 'ENG Block', 'Active stereo speaker set for language lab.', 2, 1500, 50),
    ('ENG', 'Headset with microphone', 'ENG-HDS-01', 'microphone', 'ENG Language Lab', 'Noise-cancelling USB language lab headset.', 15, 700, 20),

    -- MATHS (1)
    ('MATHS', 'Portable whiteboard', 'MATHS-WB-01', 'whiteboard', 'Maths Dept', 'Mobile magnetic whiteboard with markers.', 3, 0, 0),

    -- PHY (2)
    ('PHY', 'Digital oscilloscope', 'PHY-OSC-01', 'instrument', 'Physics Lab', '100 MHz dual-trace digital storage oscilloscope.', 3, 25000, 200),
    ('PHY', 'Laser optics bench kit', 'PHY-LAS-01', 'instrument', 'Optics Lab', 'He-Ne/diode laser & diffraction optics kit.', 3, 4000, 75),

    -- CHEM (2)
    ('CHEM', 'Digital pH meter', 'CHEM-PH-01', 'instrument', 'Chemistry Lab', 'Benchtop/portable digital pH & mV meter.', 5, 3000, 50),
    ('CHEM', 'Spectrophotometer', 'CHEM-SPC-01', 'instrument', 'Chemistry Lab', 'Visible-range UV-Vis spectrophotometer.', 2, 20000, 250),

    -- TAM (1)
    ('TAM', 'Portable speaker', 'TAM-SPK-01', 'speaker', 'Tamil Dept', 'Compact PA speaker for literary events.', 2, 1500, 50),

    -- PED (1)
    ('PED', 'Megaphone PA horn', 'PED-MEG-01', 'speaker', 'Sports Room', 'Battery-powered outdoor megaphone with siren.', 4, 1800, 40),

    -- ADMIN (4 — hidden from students, available to staff & departments)
    ('ADMIN', 'A3 colour printer', 'ADM-PRN-01', 'printer', 'Admin block', 'High-speed A3/A4 colour laser printer.', 2, 20000, 200),
    ('ADMIN', 'Projector', 'ADM-PRJ-01', 'projector', 'Admin block', 'Portable meeting room projector.', 2, 8000, 100),
    ('ADMIN', 'Video conference camera', 'ADM-VC-01', 'camera', 'Admin block', 'Wide-angle USB conference camera with mic.', 1, 15000, 200),
    ('ADMIN', 'Extension board', 'ADM-EXT-01', 'other', 'Admin block', '6-socket heavy-duty surge-protected power strip.', 20, 300, 0),

    -- GEN (1 — hidden from students, available to staff & departments)
    ('GEN', 'Portable podium PA system', 'GEN-PA-01', 'speaker', 'General Admin Store', 'All-in-one podium amplifier with 2 wireless mics.', 2, 12000, 150)
) as v(dept_code, name, code, category, location, description, total_quantity, default_damage_fine, late_fee_per_day)
join public.departments d on d.code = v.dept_code
on conflict (code) do nothing;

-- Simulates a production database created with the ORIGINAL schema.sql, with real-looking data.
create table if not exists public.services_seen (x int);
drop table public.services_seen;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000a0a0', 'oldstaff@example.com');
insert into public.profiles (id, role) values ('00000000-0000-0000-0000-00000000a0a0', 'staff');
insert into public.requests (ref, name, phone, email, county, category, service, subject, message, contact, status, comment, needs, created_at) values
  ('EHD-2026-1234', 'Wanjiku Kamau', '254712345678', 'wanjiku@example.com', 'Nairobi', 'KRA & Tax', 'Nil tax returns', 'Returns', 'Please file my nil returns for 2025.', 'WhatsApp', 'In Progress', 'Working on it', null, now() - interval '20 days'),
  ('EHD-2026-5678', 'Otieno Ochieng', '254701112233', null, 'Kisumu', 'General enquiry', 'Not sure', 'Help', 'I need help with something urgent.', 'Phone call', 'Received', null, null, now() - interval '3 days'),
  ('EHD-2026-9999', 'Bad Phone', '12', null, null, null, null, null, 'legacy row with invalid phone', null, 'Received', null, null, now());
insert into public.services (category_id, name, description) values ('kra', 'KRA PIN registration', 'duplicate of a built-in name'), ('kra', 'Custom eTIMS onboarding', 'Added by admin');

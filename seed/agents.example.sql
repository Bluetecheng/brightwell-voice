-- Example agent roster. Copy, edit, then run:
--   npx wrangler d1 execute insuranceagentdb --remote --file seed/agents.sql
-- (Kept out of the migrations folder's numbered files on purpose.)
INSERT INTO agents (id, name, email, direct_phone, languages, lines_of_business) VALUES
  ('maria', 'María López', 'maria@agency.example', '+17145550101', '["en","es"]', '["all"]'),
  ('tom',   'Tom Reed',    'tom@agency.example',   '+17145550102', '["en"]',      '["auto","home","renters","condo","umbrella","motorcycle"]'),
  ('kim',   'Kim Park',    'kim@agency.example',   '+17145550103', '["en"]',      '["commercial","workers_comp","commercial_auto"]');

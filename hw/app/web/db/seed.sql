-- Test-only credentials for the mock environment; application auth verifies bcrypt hashes.
INSERT INTO accounts (username, password_hash, role, unit) VALUES
  ('staff1', crypt('Hw-test-pass', gen_salt('bf')), 'staff', 'U1'),
  ('staff2', crypt('Hw-test-pass', gen_salt('bf')), 'staff', 'U2'),
  ('reviewer1', crypt('Hw-test-pass', gen_salt('bf')), 'reviewer', NULL),
  ('admin1', crypt('Hw-test-pass', gen_salt('bf')), 'admin', NULL)
ON CONFLICT (username) DO NOTHING;

INSERT INTO telemetry (upstream) VALUES ('mock-ai-0:8080'), ('mock-ai-1:8080')
ON CONFLICT (upstream) DO NOTHING;

INSERT INTO system_state (key, value) VALUES
  ('dispatcher_paused', 'false'),
  ('urgent_streak', '0'),
  ('last_dispatch_seq', '0')
ON CONFLICT (key) DO NOTHING;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('staff', 'reviewer', 'admin')),
  unit text CHECK (unit IN ('U1', 'U2')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'staff' AND unit IS NOT NULL) OR (role <> 'staff'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submitted_by uuid NOT NULL REFERENCES accounts(id),
  unit text NOT NULL CHECK (unit IN ('U1', 'U2')),
  urgent boolean NOT NULL DEFAULT false,
  item_count integer NOT NULL CHECK (item_count BETWEEN 1 AND 30),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS items_enqueue_order_seq AS bigint;
CREATE SEQUENCE IF NOT EXISTS items_dispatch_seq AS bigint;

CREATE TABLE IF NOT EXISTS items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  unit text NOT NULL CHECK (unit IN ('U1', 'U2')),
  urgent boolean NOT NULL DEFAULT false,
  enqueue_order bigint NOT NULL UNIQUE DEFAULT nextval('items_enqueue_order_seq'),
  file_name text NOT NULL,
  file_path text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes >= 0),
  status text NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','PROCESSING','OK','WARN','ALERT','INVALID','ERROR')),
  original_status text CHECK (original_status IN ('OK','WARN','ALERT','INVALID','ERROR')),
  dispatch_seq bigint,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  invoice_no text,
  invoice_date text,
  seller text,
  client text,
  net_c bigint,
  vat_c bigint,
  gross_c bigint,
  conf_pct integer CHECK (conf_pct BETWEEN 0 AND 100),
  m_missing integer CHECK (m_missing BETWEEN 0 AND 4),
  d_diff bigint,
  raw_text text,
  raw_logprobs jsonb,
  x_upstream text,
  request_id text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS items_queue_idx ON items(status, urgent, enqueue_order);
CREATE INDEX IF NOT EXISTS items_batch_id_idx ON items(batch_id);
CREATE INDEX IF NOT EXISTS items_unit_created_idx ON items(unit, created_at DESC);
CREATE INDEX IF NOT EXISTS items_dispatch_retry_idx ON items(dispatch_seq) WHERE status = 'QUEUED' AND dispatch_seq IS NOT NULL;

CREATE TABLE IF NOT EXISTS overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  prev_status text NOT NULL CHECK (prev_status IN ('OK','WARN','ALERT','INVALID','ERROR')),
  new_status text NOT NULL CHECK (new_status IN ('OK','WARN','ALERT','INVALID')),
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 10 AND 500),
  overridden_by uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS overrides_item_created_idx ON overrides(item_id, created_at DESC);

CREATE TABLE IF NOT EXISTS telemetry (
  upstream text PRIMARY KEY,
  response_count integer NOT NULL DEFAULT 0 CHECK (response_count >= 0),
  last_ok boolean,
  last_response_at timestamptz
);

CREATE TABLE IF NOT EXISTS system_state (
  key text PRIMARY KEY,
  value text NOT NULL
);

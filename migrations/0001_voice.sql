-- Brightwell phone assistant tables.
-- `leads` is shared with the website. If the site already created it, this
-- statement is skipped: check that the site's table has the columns below
-- (see README "Sharing the leads table") before going live.
CREATE TABLE IF NOT EXISTS leads (
  id                 TEXT PRIMARY KEY,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  name               TEXT NOT NULL,
  phone              TEXT NOT NULL,
  email              TEXT,
  zip                TEXT,
  insurance_type     TEXT NOT NULL,
  notes              TEXT,
  source             TEXT NOT NULL DEFAULT 'web',
  status             TEXT NOT NULL DEFAULT 'new',
  language           TEXT NOT NULL DEFAULT 'en',
  preferred_callback TEXT,
  call_id            TEXT,
  assigned_agent_id  TEXT
);
CREATE INDEX IF NOT EXISTS idx_leads_phone ON leads(phone, created_at);

CREATE TABLE IF NOT EXISTS agents (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  email             TEXT NOT NULL UNIQUE,
  direct_phone      TEXT,
  languages         TEXT NOT NULL DEFAULT '["en"]',      -- JSON array: "en","es"
  lines_of_business TEXT NOT NULL DEFAULT '["all"]',     -- JSON array or ["all"]
  active            INTEGER NOT NULL DEFAULT 1,
  last_assigned_at  TEXT
);

CREATE TABLE IF NOT EXISTS calls (
  id            TEXT PRIMARY KEY,
  vapi_call_id  TEXT NOT NULL UNIQUE,
  from_number   TEXT,
  language      TEXT,
  started_at    TEXT,
  ended_at      TEXT,
  ended_reason  TEXT,
  outcome       TEXT NOT NULL,   -- lead | appointment | message | transfer | abandoned
  summary       TEXT,
  transcript    TEXT,
  lead_id       TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS appointments (
  id             TEXT PRIMARY KEY,
  lead_id        TEXT NOT NULL,
  agent_id       TEXT NOT NULL,
  start_at       TEXT NOT NULL,
  end_at         TEXT NOT NULL,
  kind           TEXT NOT NULL,  -- phone | office
  graph_event_id TEXT,
  status         TEXT NOT NULL DEFAULT 'booked',
  vapi_call_id   TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- One booking per agent per start time: the last line of defence against double booking.
CREATE UNIQUE INDEX IF NOT EXISTS idx_appt_agent_start ON appointments(agent_id, start_at) WHERE status = 'booked';

CREATE TABLE IF NOT EXISTS messages (
  id              TEXT PRIMARY KEY,
  vapi_call_id    TEXT,
  name            TEXT NOT NULL,
  phone           TEXT NOT NULL,
  topic           TEXT NOT NULL,  -- claim | billing | change | other
  body            TEXT NOT NULL,
  is_policyholder INTEGER NOT NULL DEFAULT 0,
  language        TEXT NOT NULL DEFAULT 'en',
  status          TEXT NOT NULL DEFAULT 'new',
  handled_by      TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

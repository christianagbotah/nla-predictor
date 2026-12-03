PRAGMA foreign_keys = ON;

CREATE TABLE source_connectors (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL UNIQUE REFERENCES sources(id),
  adapter_key TEXT NOT NULL,
  adapter_version TEXT NOT NULL,
  endpoint_ref TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE source_permission_events (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  dimension TEXT NOT NULL CHECK (dimension IN ('retrieval', 'persistence', 'redistribution', 'training')),
  status TEXT NOT NULL CHECK (status IN ('unknown', 'requested', 'granted', 'denied')),
  evidence_ref TEXT,
  reviewer TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_source_permission_events_latest
  ON source_permission_events(source_id, dimension, created_at DESC, id DESC);

CREATE TRIGGER source_permission_events_no_update
BEFORE UPDATE ON source_permission_events
BEGIN
  SELECT RAISE(ABORT, 'source_permission_events are append-only');
END;

CREATE TRIGGER source_permission_events_no_delete
BEFORE DELETE ON source_permission_events
BEGIN
  SELECT RAISE(ABORT, 'source_permission_events are append-only');
END;

CREATE TABLE source_sync_runs (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  connector_id TEXT REFERENCES source_connectors(id),
  mode TEXT NOT NULL CHECK (mode IN ('probe', 'acquire')),
  outcome TEXT NOT NULL DEFAULT 'running' CHECK (outcome IN ('running', 'success', 'partial', 'failure', 'blocked')),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  http_status INTEGER,
  observed_rows INTEGER NOT NULL DEFAULT 0 CHECK (observed_rows >= 0),
  resolved_rows INTEGER NOT NULL DEFAULT 0 CHECK (resolved_rows >= 0),
  excluded_rows INTEGER NOT NULL DEFAULT 0 CHECK (excluded_rows >= 0),
  unresolved_rows INTEGER NOT NULL DEFAULT 0 CHECK (unresolved_rows >= 0),
  invalid_rows INTEGER NOT NULL DEFAULT 0 CHECK (invalid_rows >= 0),
  schema_fingerprint TEXT,
  error_summary TEXT
);

CREATE INDEX idx_source_sync_runs_source_started
  ON source_sync_runs(source_id, started_at DESC);

CREATE TABLE source_snapshots (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  sync_run_id TEXT NOT NULL REFERENCES source_sync_runs(id),
  content_hash TEXT NOT NULL,
  media_type TEXT,
  acquired_at TEXT NOT NULL,
  source_ref TEXT,
  evidence_ref TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (source_id, content_hash)
);

CREATE TABLE source_game_mappings (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  raw_game_name TEXT NOT NULL,
  mapping_kind TEXT NOT NULL CHECK (mapping_kind IN ('mapped', 'excluded')),
  canonical_game_id TEXT REFERENCES games(id),
  reason TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (source_id, raw_game_name)
);

CREATE INDEX idx_source_game_mappings_active
  ON source_game_mappings(source_id, active, raw_game_name);

CREATE TABLE source_observations (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  sync_run_id TEXT NOT NULL REFERENCES source_sync_runs(id),
  snapshot_id TEXT REFERENCES source_snapshots(id),
  source_event_id TEXT,
  raw_game_name TEXT NOT NULL,
  mapped_game_id TEXT REFERENCES games(id),
  raw_timestamp TEXT,
  observed_date TEXT,
  winning_numbers_json TEXT NOT NULL,
  machine_numbers_json TEXT,
  normalization_state TEXT NOT NULL CHECK (normalization_state IN ('resolved', 'excluded', 'unresolved', 'invalid')),
  content_hash TEXT NOT NULL,
  schema_fingerprint TEXT,
  diagnostics_json TEXT,
  previous_observation_id TEXT REFERENCES source_observations(id),
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX ux_source_observations_event_content
  ON source_observations(source_id, source_event_id, content_hash)
  WHERE source_event_id IS NOT NULL;

CREATE UNIQUE INDEX ux_source_observations_content_without_event
  ON source_observations(source_id, content_hash)
  WHERE source_event_id IS NULL;

CREATE INDEX idx_source_observations_source_state_date
  ON source_observations(source_id, normalization_state, observed_date DESC);

CREATE INDEX idx_source_observations_corrections
  ON source_observations(source_id, source_event_id, previous_observation_id)
  WHERE previous_observation_id IS NOT NULL;

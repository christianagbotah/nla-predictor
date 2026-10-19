PRAGMA foreign_keys = ON;

CREATE TABLE source_admin_events (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  action TEXT NOT NULL CHECK (action IN ('acquisition', 'mapping_change', 'promotion')),
  actor TEXT NOT NULL,
  target_ref TEXT,
  details_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_source_admin_events_source_created
  ON source_admin_events(source_id, created_at DESC, id DESC);

CREATE TRIGGER source_admin_events_no_update
BEFORE UPDATE ON source_admin_events
BEGIN
  SELECT RAISE(ABORT, 'source_admin_events are append-only');
END;

CREATE TRIGGER source_admin_events_no_delete
BEFORE DELETE ON source_admin_events
BEGIN
  SELECT RAISE(ABORT, 'source_admin_events are append-only');
END;

PRAGMA foreign_keys = ON;

CREATE TABLE operators (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE games (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL REFERENCES operators(id),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  weekday INTEGER CHECK (weekday BETWEEN 0 AND 6),
  number_count INTEGER NOT NULL DEFAULT 5 CHECK (number_count = 5),
  max_number INTEGER NOT NULL DEFAULT 90 CHECK (max_number = 90),
  effective_from TEXT,
  effective_to TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE sources (
  id TEXT PRIMARY KEY,
  operator_id TEXT REFERENCES operators(id),
  name TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('operator', 'licensed_provider', 'paper', 'user', 'synthetic')),
  base_url TEXT,
  trust_status TEXT NOT NULL DEFAULT 'pending' CHECK (trust_status IN ('pending', 'approved', 'blocked')),
  machine_definition TEXT,
  overlap_rule TEXT NOT NULL DEFAULT 'unknown' CHECK (overlap_rule IN ('unknown', 'allowed', 'disallowed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE draws (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL REFERENCES games(id),
  draw_date TEXT NOT NULL,
  event_key TEXT NOT NULL DEFAULT 'main',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (game_id, draw_date, event_key)
);

CREATE TABLE draw_revisions (
  id TEXT PRIMARY KEY,
  draw_id TEXT NOT NULL REFERENCES draws(id),
  source_id TEXT NOT NULL REFERENCES sources(id),
  source_event_id TEXT,
  revision_number INTEGER NOT NULL CHECK (revision_number >= 1),
  data_status TEXT NOT NULL CHECK (data_status IN ('trusted', 'synthetic')),
  verification_state TEXT NOT NULL DEFAULT 'pending' CHECK (verification_state IN ('pending', 'published', 'rejected', 'superseded')),
  order_status TEXT NOT NULL CHECK (order_status IN ('confirmed', 'unknown')),
  draw_time TEXT,
  source_published_at TEXT,
  acquired_at TEXT NOT NULL,
  evidence_ref TEXT,
  supersedes_revision_id TEXT REFERENCES draw_revisions(id),
  reviewed_by TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE draw_numbers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  revision_id TEXT NOT NULL REFERENCES draw_revisions(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('winning', 'machine')),
  position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 5),
  value INTEGER NOT NULL CHECK (value BETWEEN 1 AND 90),
  UNIQUE (revision_id, kind, position),
  UNIQUE (revision_id, kind, value)
);

CREATE TABLE import_batches (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  data_status TEXT NOT NULL CHECK (data_status IN ('trusted', 'synthetic')),
  status TEXT NOT NULL DEFAULT 'preview' CHECK (status IN ('preview', 'staged', 'committed', 'rejected')),
  file_name TEXT,
  total_rows INTEGER NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  valid_rows INTEGER NOT NULL DEFAULT 0 CHECK (valid_rows >= 0),
  invalid_rows INTEGER NOT NULL DEFAULT 0 CHECK (invalid_rows >= 0),
  conflict_rows INTEGER NOT NULL DEFAULT 0 CHECK (conflict_rows >= 0),
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  committed_at TEXT
);

CREATE TABLE review_items (
  id TEXT PRIMARY KEY,
  draw_id TEXT NOT NULL REFERENCES draws(id),
  incoming_revision_id TEXT NOT NULL REFERENCES draw_revisions(id),
  published_revision_id TEXT REFERENCES draw_revisions(id),
  kind TEXT NOT NULL CHECK (kind IN ('conflict', 'duplicate', 'validation', 'correction')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TEXT,
  resolved_by TEXT
);

CREATE TABLE revision_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  revision_id TEXT NOT NULL REFERENCES draw_revisions(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('created', 'published', 'rejected', 'superseded')),
  actor TEXT,
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX ux_draw_revisions_source_event
  ON draw_revisions(source_id, source_event_id)
  WHERE source_event_id IS NOT NULL;

CREATE UNIQUE INDEX ux_draw_revisions_one_published
  ON draw_revisions(draw_id)
  WHERE verification_state = 'published';

CREATE INDEX idx_draw_revisions_published
  ON draw_revisions(verification_state, draw_id, published_at DESC);

CREATE INDEX idx_draw_numbers_kind_value
  ON draw_numbers(kind, value, revision_id);

CREATE INDEX idx_draws_game_date
  ON draws(game_id, draw_date DESC);

CREATE INDEX idx_review_items_open
  ON review_items(status, created_at DESC);

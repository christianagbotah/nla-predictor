PRAGMA foreign_keys = ON;

ALTER TABLE source_observations ADD COLUMN promoted_revision_id TEXT REFERENCES draw_revisions(id);
ALTER TABLE source_observations ADD COLUMN promoted_at TEXT;

CREATE UNIQUE INDEX ux_source_observations_promoted_revision
  ON source_observations(promoted_revision_id)
  WHERE promoted_revision_id IS NOT NULL;

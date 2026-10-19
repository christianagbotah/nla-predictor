ALTER TABLE import_batches ADD COLUMN preview_payload TEXT;

ALTER TABLE draw_revisions ADD COLUMN import_batch_id TEXT REFERENCES import_batches(id);

CREATE UNIQUE INDEX ux_draw_revisions_number
  ON draw_revisions(draw_id, revision_number);

CREATE INDEX idx_draw_revisions_import_batch
  ON draw_revisions(import_batch_id);

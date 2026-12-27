-- An import sent over the API: uploaded in chunks, previewed against the live board, applied once approved.
CREATE TABLE import_batch (
  id TEXT PRIMARY KEY,
  client TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('sheet')),
  placements TEXT NOT NULL DEFAULT '[]',
  readbacks TEXT NOT NULL DEFAULT '{}',
  report TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL,
  previewed TEXT,
  digest TEXT,
  summary TEXT,
  question_id INTEGER REFERENCES question(id),
  applied TEXT,
  applied_count INTEGER
);

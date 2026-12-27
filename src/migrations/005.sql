-- A batch may carry records exported from another tracker (a local one moving onto a shared server).
CREATE TABLE import_batch_new (
  id TEXT PRIMARY KEY,
  client TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('sheet', 'records')),
  placements TEXT NOT NULL DEFAULT '[]',
  readbacks TEXT NOT NULL DEFAULT '{}',
  report TEXT NOT NULL DEFAULT '',
  records TEXT NOT NULL DEFAULT '[]',
  created TEXT NOT NULL,
  previewed TEXT,
  digest TEXT,
  summary TEXT,
  result_hash TEXT,
  question_id INTEGER REFERENCES question(id),
  applied TEXT,
  applied_count INTEGER
);
INSERT INTO import_batch_new(id,client,kind,placements,readbacks,report,created,previewed,digest,summary,question_id,applied,applied_count)
  SELECT id,client,kind,placements,readbacks,report,created,previewed,digest,summary,question_id,applied,applied_count FROM import_batch;
DROP TABLE import_batch;
ALTER TABLE import_batch_new RENAME TO import_batch;

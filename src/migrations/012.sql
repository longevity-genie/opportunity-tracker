-- A scheduling pass groups new read jobs. A retry or Chrome handoff keeps the original job.
CREATE TABLE search_batch (
  id INTEGER PRIMARY KEY,
  started TEXT,
  kind TEXT NOT NULL CHECK(kind IN ('scheduled','manual','single','earlier','reported')),
  receipt TEXT UNIQUE,
  report TEXT
);
ALTER TABLE job ADD COLUMN search_id INTEGER REFERENCES search_batch(id);
CREATE INDEX job_search ON job(search_id);
-- Keep the result after observation compaction, without messages, diagnostics, accounts or cursors.
CREATE TABLE search_visit (
  id INTEGER PRIMARY KEY,
  job_id INTEGER NOT NULL REFERENCES job(id),
  side TEXT NOT NULL,
  method TEXT NOT NULL,
  outcome TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX visit_job ON search_visit(job_id);
-- Old job ids identify retries. Their original batch boundaries are unknown.
INSERT INTO search_batch(id,kind) SELECT 0,'earlier' WHERE EXISTS(SELECT 1 FROM job WHERE kind='read_source');
UPDATE job SET search_id=0 WHERE kind='read_source';
INSERT INTO search_visit(job_id,side,method,outcome,at)
SELECT o.job_id,CASE o.method WHEN 'browser' THEN 'browser' ELSE 'service' END,
       o.method,o.outcome,o.at
FROM observation o JOIN job j ON j.id=o.job_id WHERE j.kind='read_source' ORDER BY o.id;

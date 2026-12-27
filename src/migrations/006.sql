-- An entry an import set aside, asked on the dashboard: which batch and record, the rounds it collided with, and
-- what the person decided.
CREATE TABLE import_review (
  question_id INTEGER PRIMARY KEY REFERENCES question(id),
  batch TEXT NOT NULL REFERENCES import_batch(id),
  record_id TEXT NOT NULL,
  title TEXT NOT NULL,
  reason TEXT NOT NULL,
  candidates TEXT NOT NULL DEFAULT '[]',
  outcome TEXT
);

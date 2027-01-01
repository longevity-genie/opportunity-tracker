-- General messages have no opportunity. Preserve all existing Q&A ids and read receipts.
ALTER TABLE lead_request RENAME TO old_request;
DROP INDEX request_round;
CREATE TABLE lead_request (
  id INTEGER PRIMARY KEY,
  opportunity_id TEXT REFERENCES opportunity(id),
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  created TEXT NOT NULL,
  answer TEXT,
  answered_by TEXT,
  answered TEXT,
  changed TEXT NOT NULL DEFAULT '[]',
  reference TEXT,
  read_at TEXT,
  nonce TEXT,
  CHECK ((opportunity_id IS NULL) = (nonce IS NOT NULL)),
  UNIQUE(author,nonce)
);
CREATE INDEX request_round ON lead_request(opportunity_id);
INSERT INTO lead_request (id,opportunity_id,author,body,created,answer,answered_by,answered,changed,reference,read_at)
SELECT id,opportunity_id,author,body,created,answer,answered_by,answered,changed,reference,read_at FROM old_request;
DROP TABLE old_request;

-- Requests from people to the lead stay separate from decisions reserved for people.
CREATE TABLE lead_request (
  id INTEGER PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  created TEXT NOT NULL,
  answer TEXT,
  answered_by TEXT,
  answered TEXT,
  changed TEXT NOT NULL DEFAULT '[]',
  reference TEXT,
  read_at TEXT
);
CREATE INDEX request_round ON lead_request(opportunity_id);

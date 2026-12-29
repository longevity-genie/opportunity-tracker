-- Only a digest of a pending invitation is stored. Accepted grants use the numeric GitHub ID.
CREATE TABLE collaborator (
  id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE, github_id TEXT UNIQUE,
  role TEXT NOT NULL CHECK(role IN ('viewer','commenter','editor')),
  digest TEXT UNIQUE, expires TEXT, accepted TEXT, invited_by TEXT,
  legacy INTEGER NOT NULL DEFAULT 0
);

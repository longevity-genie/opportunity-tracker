-- What the team works on (directions) and what it has done (past projects), linked to the people, calls, proposals
-- and other topics they concern, so search and matching can read them.
CREATE TABLE topic (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('direction', 'project')),
  title TEXT NOT NULL,
  summary TEXT,
  period TEXT,
  url TEXT,
  rubrics TEXT NOT NULL DEFAULT '[]',
  revision INTEGER NOT NULL,
  updated_by TEXT NOT NULL,
  updated TEXT NOT NULL
);
CREATE TABLE topic_link (
  topic_id TEXT NOT NULL REFERENCES topic(id),
  target_kind TEXT NOT NULL CHECK (target_kind IN ('person', 'opportunity', 'proposal', 'topic')),
  target_id TEXT NOT NULL,
  PRIMARY KEY (topic_id, target_kind, target_id)
);
CREATE INDEX topic_link_target ON topic_link(target_kind, target_id);

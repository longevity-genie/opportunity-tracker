-- Keep old versions intact. Missing information is unknown.
DROP VIEW urgent;
DROP VIEW audience_board;
ALTER TABLE opportunity_version ADD COLUMN expected_project TEXT;
ALTER TABLE opportunity_version ADD COLUMN ai_policy TEXT;
ALTER TABLE opportunity_version ADD COLUMN ai_policy_status TEXT;
ALTER TABLE opportunity_version ADD COLUMN previous_winners TEXT;
ALTER TABLE opportunity_version ADD COLUMN event_decision TEXT;
ALTER TABLE opportunity_version ADD COLUMN source TEXT;
ALTER TABLE tracking ADD COLUMN applicants TEXT NOT NULL DEFAULT '[]';
CREATE TABLE directory (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL,
  affiliation TEXT, expertise TEXT, notes TEXT, rubrics TEXT NOT NULL,
  revision INTEGER NOT NULL, updated_by TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE TABLE membership (
  member_id TEXT NOT NULL REFERENCES directory(id),
  group_id TEXT NOT NULL REFERENCES directory(id),
  PRIMARY KEY(member_id,group_id)
);
CREATE VIEW audience_board AS      -- one row per audience, rubric and confirmed call round
  SELECT ar.audience_id, r.ord, r.title AS rubric, o.id AS opportunity_id, o.title, o.link,
         c.deadline_date, c.deadline_utc, c.deadline_local, c.deadline_note,
         c.decision_from, c.decision_to, c.decision_precision, c.decision_basis,
         c.mechanism, c.scope, c.benefit, c.eligibility, c.location, c.focus,
         c.expected_project, c.ai_policy, c.ai_policy_status, c.previous_winners, c.event_decision, c.source,
         coalesce(f.eligibility, 'unknown') AS fit_eligibility, f.score AS fit_score, f.reason AS fit_reason,
         coalesce(t.status, 'new') AS status, t.priority, coalesce(t.applicants,'[]') AS applicants, t.condition, t.next_action, t.next_check
  FROM audience_rubric ar
  JOIN rubric r ON r.id = ar.rubric_id
  JOIN opportunity_rubric orb ON orb.rubric_id = ar.rubric_id
  JOIN opportunity o ON o.id = orb.opportunity_id AND o.state = 'confirmed'
  JOIN current_version c ON c.opportunity_id = o.id
  LEFT JOIN current_fit f ON f.audience_id = ar.audience_id AND f.opportunity_id = o.id
  LEFT JOIN tracking t ON t.audience_id = ar.audience_id AND t.opportunity_id = o.id;

CREATE VIEW urgent AS              -- due within 21 days and still actionable; sort by deadline_utc when reading
  SELECT b.* FROM audience_board b JOIN audience a ON a.id=b.audience_id
  WHERE b.deadline_date BETWEEN a.today AND date(a.today, '+20 days')
    AND (b.deadline_utc IS NULL OR b.deadline_utc >= a.now_utc)
    AND status NOT IN ('submitted', 'accepted', 'rejected', 'withdrawn', 'passed', 'excluded');

CREATE TABLE update_receipt (
 fingerprint TEXT PRIMARY KEY, opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
 reference TEXT NOT NULL, received TEXT NOT NULL
);
CREATE TABLE source_settings (
  source_id TEXT PRIMARY KEY REFERENCES source(id), definition TEXT NOT NULL,
  managed_by TEXT NOT NULL, revision INTEGER NOT NULL, updated_by TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE TABLE proposal (
  id TEXT PRIMARY KEY, opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  title TEXT NOT NULL, status TEXT NOT NULL, applicants TEXT NOT NULL,
  channel TEXT, submitted TEXT, receipt TEXT, decision_from TEXT, decision_to TEXT,
  next_check TEXT, notes TEXT, revision INTEGER NOT NULL, updated_by TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE INDEX proposal_round ON proposal(opportunity_id);
CREATE TABLE draft (
  proposal_id TEXT NOT NULL REFERENCES proposal(id), position INTEGER NOT NULL,
  label TEXT NOT NULL, url TEXT NOT NULL, PRIMARY KEY(proposal_id,position)
);

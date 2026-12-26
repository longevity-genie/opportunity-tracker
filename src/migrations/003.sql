-- Per-proposal follow-up: a calendar event or a question may belong to one proposal of a round.
ALTER TABLE calendar_event ADD COLUMN proposal_id TEXT REFERENCES proposal(id);
ALTER TABLE question ADD COLUMN proposal_id TEXT REFERENCES proposal(id);
DROP VIEW open_question;
CREATE VIEW open_question AS
  SELECT q.* FROM question q
  WHERE NOT EXISTS (SELECT 1 FROM answer a WHERE a.question_id = q.id);

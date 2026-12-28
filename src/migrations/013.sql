-- Archive the coordinator's old source notices without deleting questions or
-- recording an answer. Snapshot only notices with a matching failed read job.
CREATE TABLE retired_source_notice (
  question_id INTEGER PRIMARY KEY REFERENCES question(id)
);
INSERT INTO retired_source_notice(question_id)
SELECT q.id FROM open_question q
WHERE q.raised_by='coordinator' AND q.kind='other'
  AND q.opportunity_id IS NULL AND q.proposal_id IS NULL
  AND EXISTS (
    SELECT 1 FROM job j
    WHERE j.kind='read_source' AND j.status='gave_up'
      AND q.body='Review ' || j.source_id || ' access or coverage'
      AND q.reason=j.gave_up_reason
  );
DROP VIEW open_question;
CREATE VIEW open_question AS
  SELECT q.* FROM question q
  WHERE NOT EXISTS (SELECT 1 FROM answer a WHERE a.question_id=q.id)
    AND NOT EXISTS (SELECT 1 FROM retired_source_notice n WHERE n.question_id=q.id);

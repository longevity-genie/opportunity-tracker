-- A shared change clock, plus private receipts for exactly the revision opened.
CREATE TABLE dashboard_clock (revision INTEGER NOT NULL);
INSERT INTO dashboard_clock VALUES(0);
CREATE TABLE opportunity_activity (
  opportunity_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, actor TEXT, fresh INTEGER NOT NULL
);
INSERT INTO opportunity_activity SELECT id,0,NULL,0 FROM opportunity WHERE state='confirmed';
CREATE TABLE opportunity_read (
  author TEXT NOT NULL, opportunity_id TEXT NOT NULL, revision INTEGER NOT NULL,
  PRIMARY KEY(author,opportunity_id)
);

CREATE TRIGGER activity_opportunity_version_I AFTER INSERT ON opportunity_version
BEGIN
  UPDATE dashboard_clock SET revision=revision+1;
  INSERT INTO opportunity_activity VALUES(NEW.opportunity_id,(SELECT revision FROM dashboard_clock),(SELECT actor FROM run WHERE id=NEW.run_id),1)
    ON CONFLICT(opportunity_id) DO UPDATE SET revision=excluded.revision,actor=excluded.actor;
END;

CREATE TRIGGER activity_note_I AFTER INSERT ON note
BEGIN
  UPDATE dashboard_clock SET revision=revision+1;
  INSERT INTO opportunity_activity VALUES(NEW.opportunity_id,(SELECT revision FROM dashboard_clock),NEW.author,1)
    ON CONFLICT(opportunity_id) DO UPDATE SET revision=excluded.revision,actor=excluded.actor;
END;

CREATE TRIGGER activity_tracking_I AFTER INSERT ON tracking
BEGIN
  UPDATE dashboard_clock SET revision=revision+1;
  INSERT INTO opportunity_activity VALUES(NEW.opportunity_id,(SELECT revision FROM dashboard_clock),NEW.updated_by,1)
    ON CONFLICT(opportunity_id) DO UPDATE SET revision=excluded.revision,actor=excluded.actor;
END;

CREATE TRIGGER activity_tracking_U AFTER UPDATE ON tracking
BEGIN
  UPDATE dashboard_clock SET revision=revision+1;
  INSERT INTO opportunity_activity VALUES(NEW.opportunity_id,(SELECT revision FROM dashboard_clock),NEW.updated_by,1)
    ON CONFLICT(opportunity_id) DO UPDATE SET revision=excluded.revision,actor=excluded.actor;
END;

CREATE TRIGGER activity_proposal_I AFTER INSERT ON proposal
BEGIN
  UPDATE dashboard_clock SET revision=revision+1;
  INSERT INTO opportunity_activity VALUES(NEW.opportunity_id,(SELECT revision FROM dashboard_clock),NEW.updated_by,1)
    ON CONFLICT(opportunity_id) DO UPDATE SET revision=excluded.revision,actor=excluded.actor;
END;

CREATE TRIGGER activity_proposal_U AFTER UPDATE ON proposal
BEGIN
  UPDATE dashboard_clock SET revision=revision+1;
  INSERT INTO opportunity_activity VALUES(NEW.opportunity_id,(SELECT revision FROM dashboard_clock),NEW.updated_by,1)
    ON CONFLICT(opportunity_id) DO UPDATE SET revision=excluded.revision,actor=excluded.actor;
END;

CREATE TRIGGER activity_fit_I AFTER INSERT ON fit WHEN NOT EXISTS (SELECT 1 FROM fit f WHERE f.id=(SELECT max(id) FROM fit WHERE opportunity_id=NEW.opportunity_id AND id<NEW.id) AND f.eligibility IS NEW.eligibility AND f.score IS NEW.score AND f.reason IS NEW.reason AND f.missing IS NEW.missing AND f.project_id IS NEW.project_id)
BEGIN
  UPDATE dashboard_clock SET revision=revision+1;
  INSERT INTO opportunity_activity VALUES(NEW.opportunity_id,(SELECT revision FROM dashboard_clock),(SELECT actor FROM run WHERE id=NEW.run_id),1)
    ON CONFLICT(opportunity_id) DO UPDATE SET revision=excluded.revision,actor=excluded.actor;
END;

CREATE TRIGGER activity_opportunity_U AFTER UPDATE ON opportunity WHEN OLD.title IS NOT NEW.title OR OLD.link IS NOT NEW.link OR OLD.state IS NOT NEW.state
BEGIN
  UPDATE dashboard_clock SET revision=revision+1;
  INSERT INTO opportunity_activity VALUES(NEW.id,(SELECT revision FROM dashboard_clock),NULL,1)
    ON CONFLICT(opportunity_id) DO UPDATE SET revision=excluded.revision,actor=excluded.actor;
END;

CREATE TRIGGER activity_opportunity_rubric_I AFTER INSERT ON opportunity_rubric
BEGIN
  UPDATE dashboard_clock SET revision=revision+1;
  INSERT INTO opportunity_activity VALUES(NEW.opportunity_id,(SELECT revision FROM dashboard_clock),NULL,1)
    ON CONFLICT(opportunity_id) DO UPDATE SET revision=excluded.revision,actor=excluded.actor;
END;

CREATE TRIGGER activity_opportunity_rubric_D AFTER DELETE ON opportunity_rubric
BEGIN
  UPDATE dashboard_clock SET revision=revision+1;
  INSERT INTO opportunity_activity VALUES(OLD.opportunity_id,(SELECT revision FROM dashboard_clock),NULL,1)
    ON CONFLICT(opportunity_id) DO UPDATE SET revision=excluded.revision,actor=excluded.actor;
END;
CREATE TRIGGER signal_directory_I AFTER INSERT ON directory
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_directory_U AFTER UPDATE ON directory
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_topic_I AFTER INSERT ON topic
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_topic_U AFTER UPDATE ON topic
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_topic_link_I AFTER INSERT ON topic_link
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_topic_link_D AFTER DELETE ON topic_link
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_membership_I AFTER INSERT ON membership
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_membership_D AFTER DELETE ON membership
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_source_settings_I AFTER INSERT ON source_settings
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_source_settings_U AFTER UPDATE ON source_settings
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_question_I AFTER INSERT ON question
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_question_U AFTER UPDATE ON question
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_answer_I AFTER INSERT ON answer
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_alert_I AFTER INSERT ON alert
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_search_visit_I AFTER INSERT ON search_visit
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_search_batch_I AFTER INSERT ON search_batch
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_search_batch_U AFTER UPDATE ON search_batch
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_directory_D AFTER DELETE ON directory
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_topic_D AFTER DELETE ON topic
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_source_settings_D AFTER DELETE ON source_settings
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;
CREATE TRIGGER signal_question_D AFTER DELETE ON question
BEGIN UPDATE dashboard_clock SET revision=revision+1; END;

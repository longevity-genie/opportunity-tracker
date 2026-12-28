-- An imported assessment may come from a different report than the winners.
-- Existing versions have no known report reference.
ALTER TABLE opportunity_version ADD COLUMN expected_project_source TEXT;
ALTER TABLE opportunity_version ADD COLUMN previous_winners_source TEXT;

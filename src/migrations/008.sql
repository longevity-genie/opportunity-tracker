-- How a proposal's submission and result are known, and what a win brings: the amount, its conditions, tasks due.
ALTER TABLE proposal ADD COLUMN submitted_basis TEXT;
ALTER TABLE proposal ADD COLUMN outcome_basis TEXT;
ALTER TABLE proposal ADD COLUMN award TEXT;
ALTER TABLE proposal ADD COLUMN conditions TEXT;
ALTER TABLE proposal ADD COLUMN tasks TEXT NOT NULL DEFAULT '[]';

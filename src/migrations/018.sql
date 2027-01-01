-- When the lead opened a request, and its latest short progress note.
ALTER TABLE lead_request ADD COLUMN seen TEXT;
ALTER TABLE lead_request ADD COLUMN note TEXT;

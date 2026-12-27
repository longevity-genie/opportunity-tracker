-- A person's or group's links (site, LinkedIn, GitHub, Scholar, ORCID, other) as fields, not buried in notes.
ALTER TABLE directory ADD COLUMN links TEXT NOT NULL DEFAULT '[]';

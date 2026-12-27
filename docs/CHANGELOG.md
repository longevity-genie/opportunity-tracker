# Changelog

Newest first.

## Unreleased

- Import over the API while the core runs (schema 4). A client's role is set per client in the clients file
  (`{ "sha256": ..., "role": "import" }`; a bare hash keeps the old rule), and `bun run pair --add ORIGIN
  importer:import --clients FILE` adds one without re-keying the rest. An import client gets `import_upload`,
  `import_preview`, `import_apply`, `list_opportunities` and `tracker_connection` only, and never works the queue.
  A preview raises a question the team approves or declines on the dashboard; apply runs only an approved, unchanged
  preview, adds only rounds not imported before, and keeps dashboard edits.
- `list_opportunities` takes `changed_since` and returns a `cursor`, to read back only rounds changed since.

- Per-proposal follow-up (schema 3): each submitted or waitlisted proposal keeps its own decision and follow-up
  calendar events, and its result questions carry the proposal. Resolving one proposal removes only its own events and
  closes its open questions with the recorded outcome; its siblings' stay.

- `import-register`: proposals, submission dates, receipts, draft links and outcomes from an application register in the
  tracker's own JSON format. The preview matches rounds by id or exact link and lists title-only matches (another
  edition, perhaps), missing ids and invalid entries for review; apply creates new proposals under stable ids, so a
  replay adds nothing and keeps dashboard edits.

- `queue_status`, a read-only MCP tool for every client: how many jobs `claim_job` would find now, and how many wait
  for a later time; it claims, leases and schedules nothing.
- `scripts/watch-queue.ts`, a line-printing watcher for a worker: one line when jobs it may claim appear, one when
  the queue empties, one when the core cannot be reached.

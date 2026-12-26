# Changelog

Newest first.

## Unreleased

- `import-register`: proposals, submission dates, receipts, draft links and outcomes from an application register in the
  tracker's own JSON format. The preview matches rounds by id or exact link and lists title-only matches (another
  edition, perhaps), missing ids and invalid entries for review; apply creates new proposals under stable ids, so a
  replay adds nothing and keeps dashboard edits.

- `queue_status`, a read-only MCP tool for every client: how many jobs `claim_job` would find now, and how many wait
  for a later time; it claims, leases and schedules nothing.
- `scripts/watch-queue.ts`, a line-printing watcher for a worker: one line when jobs it may claim appear, one when
  the queue empties, one when the core cannot be reached.

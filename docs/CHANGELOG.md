# Changelog

Newest first.

## Unreleased

- `queue_status`, a read-only MCP tool for every client: how many jobs `claim_job` would find now, and how many wait
  for a later time; it claims, leases and schedules nothing.
- `scripts/watch-queue.ts`, a line-printing watcher for a worker: one line when jobs it may claim appear, one when
  the queue empties, one when the core cannot be reached.

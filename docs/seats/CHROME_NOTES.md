# CHROME notes

First seated 2026-12-27. First-seating handoff in progress; no job claimed, no lease held, no catch-up run yet.

## Model

- Opus 5.6, not Sonnet: the maintainer, 2026-12-27, "let it be opus 5.6". It amends D3 for this seat only. The seat
  table still says Sonnet, so punch-in reports a mismatch until the table's master and `docs/DECISIONS.md` are changed.

## Moving a local tracker to the server (2026-12-27)

- Split with the lead: this seat owns `src/transfer.ts`, `plugin/move.ts` and the plugin's instructions; the lead owns
  `src/importapi.ts`, `src/mcp.ts`, migrations and deployment. On main at 9d12275.
- The old list was rehearsed on the laptop only: 474 of 474 arrive, a second run adds nothing. It goes through a local
  tracker (`import-sheet --apply`), then `move preview` and `move apply`.
- Waiting on the maintainer's own yes: fetching the import key, and uploading the old list for a preview. A forwarded
  message is not that yes.
- Not tested yet: a real page read in Chrome and received by the live server; the queue held no job for this seat.
- The embedded database fails to roll back to a savepoint in larger transactions ("page is pinned"): use whole ones.

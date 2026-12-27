# CHROME notes

First seated 2026-12-27. First-seating handoff in progress; no job claimed, no lease held, no catch-up run yet.

## Model

- Opus 5.6, not Sonnet: the maintainer, 2026-12-27, "let it be opus 5.6". It amends D3 for this seat only. The seat
  table still says Sonnet, so punch-in reports a mismatch until the table's master on the desk is changed.

## Moving a local tracker to the server (2026-12-27)

- Split with the lead: this seat owns `src/transfer.ts`, `plugin/move.ts` and the plugin's instructions; the lead owns
  `src/importapi.ts`, `src/mcp.ts`, migrations and deployment. Live on the server since 9d12275.
- The old list was rehearsed on the laptop only: 474 of 474 arrive, a second run adds nothing. It goes through a local
  tracker (`import-sheet --apply`), then `move preview` and `move apply`.
- Waiting on the maintainer's own yes: fetching the import key, and uploading the old list for a preview. A forwarded
  message is not that yes. Asked on the desk, longevity-genie/desk#274; the default is that nothing is uploaded.
- Chrome to the live server works: job 3 (example.org) claimed, read and recorded on 2026-12-27, 0 items. Not proven
  live yet: a page that lists a call, so a new opportunity reaching the board from Chrome.
- The embedded database fails to roll back to a savepoint in larger transactions ("page is pinned"): use whole ones.
- The team, its projects and its past applications are on the live board since 2026-12-27, sent with `move --file`; the
  prepared records stay in the private `.data/old-list/`. Next: search and matching that read the directions and the
  turned-down reasons, once the lead's fields exist; then a page (Team, Applications or Directions), claimed with the lead first.

# Roadmap and handoff

The current baseline is **0.7.0**, with database schema **11**. The team already runs a shared server.
Prioritize the [client–server workflow](docs/DECISIONS.md#d7--prioritize-the-deployed-clientserver-workflow-2026-12-28).
For example, verify that a paired worker can complete an assigned check and the team can see the result
on the shared dashboard. Standalone support continues in parallel, with colleagues testing it as time permits.

## Resume on another machine

Use Git and Bun 1.4 or newer. The test suite also needs OpenSSL. The browser test requires Chrome or Chromium on PATH, or an absolute executable path in `CHROME`.

```sh
git clone https://github.com/longevity-genie/opportunity-tracker.git
cd opportunity-tracker
bun install --frozen-lockfile
bun run check
bun test tests
bun run test:ui
```

For an optional local demo, run `bun run demo`, open [the local dashboard](http://127.0.0.1:4317/) and check the two proposals under **Open Science Infrastructure Fund**. In a second terminal in the checkout, run `bun run connect status`. On a fresh machine it should report a local demo. Change a priority in its cell, filter by it using the funnel beside the sort arrows, then reload. The edit should persist. Demo data lives in `.data/demo`.

### Choose how to continue

| Goal | Next step |
| --- | --- |
| Develop against sample data | Keep the demo running, or restart it with `bun run demo`. |
| Start a personal board | Stop the demo, then run `bun run start --dashboard`. The default data directory is `.data/tracker`. |
| Use an existing shared board | Open the team's HTTPS dashboard and sign in with GitHub. For a paired browser worker, run `bun run connect server https://tracker.example.org /private/laptop.json` with the actual origin and that laptop's file. |
| Move a local board onto a shared server | Keep the local core running and follow [the move](README.md#move-a-local-tracker-to-a-shared-server). The server keeps what it already has. |
| Move a local board to a different machine, still local | Stop the old core, privately transfer the full data directory including evidence, and bring the matching catalog and optional profiles. Set `TRACKER_DATA`, `TRACKER_CATALOG` and, if used, `TRACKER_PROFILE` on the destination. Start one core and verify records and evidence before retiring the old copy. |

**Git transfers the code and samples.** A clone does not include your database, private exports, credentials, team catalog or connector sessions. For two computers sharing live data, use a single server. Running two local databases creates independent boards.

[Install the plugin](README.md#install-the-plugin) on the new machine. Both Claude Code and Codex use the same target by default. Choose a running local core with `bun run connect local`. After changing targets, reconnect MCP and ask the plugin to run `tracker_connection`. Confirm the URL, demo flag and role before writing. A dedicated worker can use `OPPORTUNITY_CLIENT` to pin its client file.

## What already works

- The Tabulator board supports inline priority, status and applicant changes, column filters, comparison, comments, personal stars and exports. Call records include eligibility, expected projects, AI rules and earlier winners.
- An optional directory records expertise, affiliations and memberships. A round can have several proposals with different applicants, stages, draft links, receipts and follow-up dates.
- The local or server worker can preview and apply versioned fact updates. Source definitions control where, how and when to look. A paired Chrome worker handles assigned browser jobs. The core queues work. An authenticated worker must run to read a channel.
- Import tools can preview a Sheet snapshot, enrich exact matches from a Markdown report and prepare a paused source catalog. [Migration instructions](README.md#bring-over-an-existing-tracker) cover the inputs and the separate apply step.

## Where to change things

| Area | Entry points |
| --- | --- |
| Fields, validation and storage | [opportunity.ts](src/opportunity.ts), [model.ts](src/model.ts), [store.ts](src/store.ts), [schema migration](src/migrations/002.sql) |
| Table, filters and forms | [app.ts](web/app.ts), [board.ts](web/board.ts), [table-controls.ts](web/table-controls.ts), [forms.ts](web/forms.ts) |
| Jobs, evidence and decision checks | [coordinator.ts](src/coordinator.ts), [updates.ts](src/updates.ts), [report.ts](src/report.ts) |
| Dashboard and plugin access | [server.ts](src/server.ts), [auth.ts](src/auth.ts), [mcp.ts](src/mcp.ts), [plugin](plugin/) |
| Verification | [tests](tests/), [desktop and mobile checks](scripts/ui-test.ts) |

When changing storage, add a new migration and test the upgrade from an existing database. Keep test inputs synthetic. Run the checks above and update this roadmap when a milestone is complete.

## Next milestones

The open milestones, each with its state and owner, are in [docs/ROADMAP.md](docs/ROADMAP.md): the shared dashboard in service (RM3), a real worker verified on channel updates (RM2) and existing applications brought over (RM1).

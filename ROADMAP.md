# Roadmap and handoff

The current baseline is **0.2.1**, with database schema **2**. The first task for a new contributor is to run the demo and check the two proposals under **Open Science Infrastructure Fund**. The next suggested development task is [importing existing applications](#1-bring-existing-applications-over-safely).

## Resume on another machine

Use Git and Bun 1.4 or newer. The test suite also needs OpenSSL. The browser test requires Chrome or Chromium on PATH, or an absolute executable path in `CHROME`.

```sh
git clone https://github.com/longevity-genie/opportunity-tracker.git
cd opportunity-tracker
bun install --frozen-lockfile
bun run check
bun test tests
bun run test:ui
bun run demo
```

Open [the local dashboard](http://127.0.0.1:4317/). In a second terminal in the checkout, run `bun run connect status`. On a fresh machine it should report a local demo. Change a priority in its cell, filter by it using the funnel beside the sort arrows, then reload. The edit should persist. Demo data lives in `.data/demo`.

### Choose how to continue

| Goal | Next step |
| --- | --- |
| Develop against sample data | Keep the demo running, or restart it with `bun run demo`. |
| Start a personal board | Stop the demo, then run `bun run start --dashboard`. The default data directory is `.data/tracker`. |
| Use an existing shared board | Open the team's HTTPS dashboard and sign in with GitHub. For a paired browser worker, run `bun run connect server https://tracker.example.org /private/laptop.json` with the actual origin and that laptop's file. |
| Move a local board to a different machine | Stop the old core, privately transfer the full data directory including evidence, and bring the matching catalog and optional profiles. Set `TRACKER_DATA`, `TRACKER_CATALOG` and, if used, `TRACKER_PROFILE` on the destination. Start one core and verify records and evidence before retiring the old copy. |

**Git transfers the code and samples.** A clone does not include your database, private exports, credentials, team catalog or connector sessions. For two computers sharing live data, use a single server. Running two local databases creates independent boards.

[Install the plugin](README.md#install-the-plugin) on the new machine. Both Claude Code and Codex use the same target by default. Choose a running local core with `bun run connect local`. After changing targets, reconnect MCP and ask the plugin to run `tracker_connection`. Confirm the URL, demo flag and role before writing. A dedicated worker can use `OPPORTUNITY_CLIENT` to pin its client file.

## What already works

- The Tabulator board supports inline priority, status and applicant changes, column filters, comparison, comments, personal stars and exports. Call records include eligibility, expected projects, AI rules and earlier winners.
- An optional directory records expertise, affiliations and memberships. A round can have several proposals with different applicants, stages, draft links, receipts and follow-up dates.
- The local or server worker can preview and apply versioned fact updates. Source definitions control where, how and when to look. A paired Chrome worker handles assigned browser jobs. The core queues work. An authenticated worker must run to read a channel.
- Import tools can preview a Sheet snapshot, enrich exact matches from a Markdown report and prepare a paused source catalog. [Migration instructions](README.md#bring-over-an-existing-tracker) cover the inputs and the separate apply step.

## Proposed next milestones

### 1. Bring existing applications over safely

Start in [src/import.ts](src/import.ts), [src/legacy.ts](src/legacy.ts) and [tests/import.test.ts](tests/import.test.ts). The current importer creates opportunities from numbered Sheet tabs. Separate submission records, draft links and outcomes still need reconciliation.

- [ ] Add a preview for an existing application register such as `state/decision-monitoring.json`. Use a synthetic fixture with two proposals for the same funding round, an ambiguous match and a missing submission date.
- [ ] Match by stable round and proposal identifiers where available. Show unresolved editions for review. Keep unknown dates and outcomes unset.
- [ ] Add explicit apply and replay tests. Re-importing the fixture should leave two distinct proposals on one round, preserve manual edits, and create no duplicate receipts or draft links.

### 2. Verify channel updates with a real worker

Use [source setup](README.md#adding-and-scanning-a-source), [the worker skill](plugin/skills/tracker-run/SKILL.md) and [the update logic](src/updates.ts). Run a small pilot before enabling the [timer](README.md#scheduling).

- [ ] Review the paused catalog and resolve shared URLs, account labels, group access and initial checkpoints. Enable one approved public source and one authorized email or messaging channel.
- [ ] Run a targeted check, inspect the evidence and repeat it. The second pass should produce no duplicate update. An interrupted scan must leave the last complete checkpoint intact.
- [ ] Confirm an update preserves priorities, applicants, comments and drafts. Record connector-specific recovery steps for expired access.

### 3. Put the shared dashboard into service

- [ ] Follow the [shared server guide](README.md#shared-server-with-github-sign-in) on a staging host. Test an allowed and a denied GitHub account, then check concurrent edits from two browsers.
- [ ] Pair a Chrome worker on a second machine. Verify its role, queue an assigned login source and confirm that the result appears after refreshing the shared board.
- [ ] Restore a private backup into an isolated directory and check proposals, evidence and source checkpoints before relying on scheduled runs.

### 4. Improve proposal follow-up

- [ ] Add per-proposal calendar reminders. The current calendar follows the round. Test that resolving one submission leaves its sibling's reminder intact.
- [ ] Link follow-up questions to the relevant proposal and close obsolete reminders when an outcome is confirmed. Keep the decision history visible.

## Where to change things

| Area | Entry points |
| --- | --- |
| Fields, validation and storage | [opportunity.ts](src/opportunity.ts), [model.ts](src/model.ts), [store.ts](src/store.ts), [schema migration](src/migrations/002.sql) |
| Table, filters and forms | [app.ts](web/app.ts), [board.ts](web/board.ts), [table-controls.ts](web/table-controls.ts), [forms.ts](web/forms.ts) |
| Jobs, evidence and decision checks | [coordinator.ts](src/coordinator.ts), [updates.ts](src/updates.ts), [report.ts](src/report.ts) |
| Dashboard and plugin access | [server.ts](src/server.ts), [auth.ts](src/auth.ts), [mcp.ts](src/mcp.ts), [plugin](plugin/) |
| Verification | [tests](tests/), [desktop and mobile checks](scripts/ui-test.ts) |

When changing storage, add a new migration and test the upgrade from an existing database. Keep test inputs synthetic. Run the checks above and update this roadmap when a milestone is complete.

# Roadmap

Open work only, in order; the handoff and setup are in [the root ROADMAP.md](../ROADMAP.md). Each item is `## RMn — title` with its state and owner (the seats kit's plan watcher reads them). A done item leaves this file; [the changelog](CHANGELOG.md) says what landed.

## RM3 — Put the shared dashboard into service

**State:** building: the core runs headless on the server; the HTTPS proxy, the OAuth app and the sign-in allowlist wait on the maintainer, asked in the chat 2026-12-26
**Owner:** lead

- [ ] Follow the [shared server guide](../README.md#shared-server-with-github-sign-in) on a staging host. Test an allowed and a denied GitHub account, then check concurrent edits from two browsers.
- [ ] Pair a Chrome worker on a second machine. Verify its role, queue an assigned login source and confirm that the result appears after refreshing the shared board.
- [ ] Restore a private backup into an isolated directory and check proposals, evidence and source checkpoints before relying on scheduled runs.

## RM2 — Verify channel updates with a real worker

**State:** after RM3
**Owner:** runner, with the lead

Use [source setup](../README.md#adding-and-scanning-a-source), [the worker skill](../plugin/skills/tracker-run/SKILL.md) and [the update logic](../src/updates.ts). Run a small pilot before enabling the [timer](../README.md#scheduling).

- [ ] Review the paused catalog and resolve shared URLs, account labels, group access and initial checkpoints. Enable one approved public source and one authorized email or messaging channel.
- [ ] Run a targeted check, inspect the evidence and repeat it. The second pass should produce no duplicate update. An interrupted scan must leave the last complete checkpoint intact.
- [ ] Confirm an update preserves priorities, applicants, comments and drafts. Record connector-specific recovery steps for expired access.

## RM1 — Bring existing applications over safely

**State:** unattended, after the shared core is in service (RM3)
**Owner:** lead

Start in [src/import.ts](../src/import.ts), [src/legacy.ts](../src/legacy.ts) and [tests/import.test.ts](../tests/import.test.ts). The current importer creates opportunities from numbered Sheet tabs. Separate submission records, draft links and outcomes still need reconciliation.

- [ ] Add a preview for an existing application register such as `state/decision-monitoring.json`. Use a synthetic fixture with two proposals for the same funding round, an ambiguous match and a missing submission date.
- [ ] Match by stable round and proposal identifiers where available. Show unresolved editions for review. Keep unknown dates and outcomes unset.
- [ ] Add explicit apply and replay tests. Re-importing the fixture should leave two distinct proposals on one round, preserve manual edits, and create no duplicate receipts or draft links.

## RM4 — Improve proposal follow-up

**State:** unattended
**Owner:** lead

- [ ] Add per-proposal calendar reminders. The current calendar follows the round. Test that resolving one submission leaves its sibling's reminder intact.
- [ ] Link follow-up questions to the relevant proposal and close obsolete reminders when an outcome is confirmed. Keep the decision history visible.

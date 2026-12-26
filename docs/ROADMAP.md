# Roadmap

Open work only, in order; the handoff and setup are in [the root ROADMAP.md](../ROADMAP.md). Each item is `## RMn — title` with its state and owner (the seats kit's plan watcher reads them). A done item leaves this file; [the changelog](CHANGELOG.md) says what landed.

## RM3 — Put the shared dashboard into service

**State:** blocked: desk #268 (the HTTPS proxy is root's; the core runs headless on the server meanwhile)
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

**State:** blocked: desk #269 (the real register's shape, for an adapter)
**Owner:** lead

The tracker's own register format, its preview (match by round id or exact link, editions and missing ids listed for
review, unknown dates unset), apply and replay tests landed (`src/register.ts`, `tests/register.test.ts`). Left: an
adapter from the team's existing register (such as `state/decision-monitoring.json`) into that format, once its shape
is known, tested on a synthetic copy of it.

## RM4 — Improve proposal follow-up

**State:** unattended
**Owner:** lead

- [ ] Add per-proposal calendar reminders. The current calendar follows the round. Test that resolving one submission leaves its sibling's reminder intact.
- [ ] Link follow-up questions to the relevant proposal and close obsolete reminders when an outcome is confirmed. Keep the decision history visible.

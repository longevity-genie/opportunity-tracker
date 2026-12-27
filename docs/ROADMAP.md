# Roadmap

Open work only, in order; the handoff and setup are in [the root ROADMAP.md](../ROADMAP.md). Each item is `## RMn — title` with its state and owner (the seats kit's plan watcher reads them). A done item leaves this file; [the changelog](CHANGELOG.md) says what landed.

## RM6 — The data model, from the first real move

**State:** building: one status per call, the turned-down reason and proposal outcomes live 2026-12-27; next profile links, then directions and past projects
**Owner:** lead

The maintainer, 2026-12-27: "based on our session you together with the server lead should think about updating
plugin prompts, database structure and so on as well as UI". Database, in order: one status per call that follows its
furthest proposal (computed, never written over a person's status); the reason a call was turned down, as a field;
proposal outcomes that can be "not recorded" or "reported by a person, no receipt", with amount, conditions and tasks
due; profile links as fields; directions and past projects as records linked to people, calls and proposals. Each with
a migration and an upgrade test.

## RM7 — Applications, Team and Directions pages

**State:** building: Applications landed 2026-12-27; left: Team, and Directions once its records exist
**Owner:** lead, or chrome if free first

## RM8 — Skills: fill the tracker from what a team has; finish decided work without asking

**State:** building: tracker-fill landed 2026-12-27; search and matching read projects, turned-down reasons and earlier results; left: the directions records, once they exist
**Owner:** chrome

## RM5 — Import and read back over the API

**State:** building: parts 1 and 2 live 2026-12-27 (beca53e, dec5038: records batches, export_records, result-checked apply); next chrome's client round against the live server, then the 24 Dec export through a local tracker
**Owner:** lead

The maintainer, 2026-12-27, through chrome: the old list comes in through the API, not by copying files. A separate
import client (role per client, not by name), `import_preview` and `import_apply` while the core runs, apply after
the preview (approval is a server setting, off by default), priority/status/next action/comments carried, replay adds
nothing, dashboard edits kept; then the board read back with a `changed_since` cursor. The one-time import of the
24 Dec export follows, preview shown first.

## RM3 — Put the shared dashboard into service

**State:** building: the shared core answers at its HTTPS address; left: the GitHub OAuth app and sign-in allowlist for the dashboard, the laptop's client installed, and a backup restore check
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

**State:** waits until 2027-01-03: the adapter needs a sample of the team's register; asked the maintainer in person 2026-12-27 (desk #269 closed with no answer)
**Owner:** lead

The tracker's own register format, its preview (match by round id or exact link, editions and missing ids listed for
review, unknown dates unset), apply and replay tests landed (`src/register.ts`, `tests/register.test.ts`). Left: an
adapter from the team's existing register (such as `state/decision-monitoring.json`) into that format, once its shape
is known, tested on a synthetic copy of it.

# Roadmap

Open work only, in order; the handoff and setup are in [the root ROADMAP.md](../ROADMAP.md). Each item is `## RMn — title` with its state and owner (the seats kit's plan watcher reads them). A done item leaves this file; [the changelog](CHANGELOG.md) says what landed.

## RM8 — Skills: fill the tracker from what a team has; finish decided work without asking

**State:** building: tracker-fill landed, search and matching read directions, turned-down reasons and earlier results; left: check them on the runner's first scan with the new skill
**Owner:** chrome

## RM12 — Judge fit against the Team and Directions pages

**State:** unattended
**Owner:** lead

The server turns a "not eligible" fit into "unknown" when no profile file is configured (`TRACKER_PROFILE`), and this
server has none: the team lives in the directory and the topics now. Read eligibility and fit evidence from those, so a
worker's "not eligible" stands where the team's people and projects show it (the runner, 2026-12-28).

## RM11 — Merge calls and drop categories through the tracker

**State:** unattended
**Owner:** lead

Both were done by hand on 2026-12-27/28 with the core stopped (a stray category on three calls; six duplicate pairs
from chrome's check). Add a `merge` change (keep one round, mark the other its duplicate, carry facts and team data the
kept one lacks) and a way to drop a category, for the dashboard and for agents with the server role, so no one stops
the core for them again.

## RM10 — Switch two holiday-closed sources back on

**State:** waits until 2027-01-03
**Owner:** lead

Knowledge4Policy open calls and the New European Bauhaus Prizes are offline over the holidays (the runner, 2026-12-27)
and were paused; unpause both on 3 January and queue them. Also open: the EU health source needs the filtered address in
the runner's notes.

## RM9 — Project fit notices to the projects' PMs

**State:** blocked on Newton's list of PM seats and embassy names (asked 2026-12-27)
**Owner:** lead (design), runner (the duty)

Newton, 2026-12-27: project cards for just-dna-format, just-vcf and the kit (done), and "when grants are surveyed,
match if project is a potential fit ... notify respective PMs of these opportunities via embassy, as a new duty". The
runner's survey ranks each new call against the project topics; a close fit is sent to that project's PM through the
embassy, with the reason it fits, and posted in #opportunity-tracker > project matches meanwhile.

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

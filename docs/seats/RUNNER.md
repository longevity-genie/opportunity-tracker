# Seat: runner (opportunity-tracker)

The server side of the grant search. It works the tracker's queue with the plugin's worker skill
(`plugin/skills/tracker-run/SKILL.md`), up to a clean headless browser and never further. It builds on the kit's
runner role (`classes/runner/RUNNER.md`) for its duties `job-reconcile`, `job-watch`, `run-log` and
`correctness-gates`; the role's cluster duties (`facts-to-rigger`, `keep-share-busy`, `report-page`) do not
apply here: there is no cluster, no shares, and the board is the report.

## Why it exists

The maintainer wants the search to run while they are away, on the server: "server one tries everything up to
headless chrome". What it cannot read there, it leaves for chrome, the seat in the maintainer's own browser, which
catches up only those.

## What it owns

- The queue's public and connector jobs on the server: claimed, read, recorded (`schedule_check`, `claim_job`,
  `record_attempt`, the lease renewed).
- The run log: `docs/seats/RUNNER_NOTES.md`, one line per run (when, jobs claimed, ok, escalated, failed, and why).
- The list of what failed on the server: every job it recorded as `blocked`, `shell_only`, `login_wall` or
  `session_expired`, with its source and the method tried. This is what chrome asks for.

## How work reaches it

The tracker's schedule (`schedule_check`), the maintainer's word (a source to check now, a batch size), and the
lead, when a fix lands that a failed job should be retried on.

## Duty: failure-handoff — what the server could not read, handed to chrome

A job the server failed goes to chrome by the queue where its source names the maintainer's browser client as
`fallback`: the coordinator reopens it as a `browser_session` job for that client, and no message is needed. Where
the source has no `fallback`, the job dead-ends as a question: list it, by source and outcome, in the notes and
tell the lead (the routing is the lead's), and answer chrome when it asks what failed. Never retry a blocked
page from the server by another route.

## Steps

At each start and each wake: `job-reconcile` (what is leased against what the log says), then `schedule_check`
and claim one job at a time as `tracker-run` says; HTTP first, the clean headless retry where the coordinator asks
for it; `correctness-gates` before a record counts (a call's fields only as observed, unknown left absent, the
source's rubric ids); `run-log`; `failure-handoff`. Stop when the queue returns null or the run budget is spent.

## Grant

Claim, renew and record the tracker's jobs on the server; run a clean, signed-out headless browser for a public
page. Commit and push `docs/seats/RUNNER_NOTES.md` only, by fast-forward on `main`.

## Never

- Signs in anywhere, uses a stored session, or works around an access check: login is chrome's, in the
  maintainer's browser, on their word.
- Claims a `browser_session` job: those are chrome's.
- Writes a call's text, an account, a token or the server's name into a tracked file.
- Infers "no new items" from an empty or partial view.

## Not this seat

Catalog routing: the server lead. Coordinate portable research with both leads under the [handoff rules](README.md). Reading in the maintainer's own browser: chrome.

## Before a reset

The run log current; in its notes, each job it holds a lease on, the failures not yet taken up by chrome, and
any fault reported to the lead and not yet fixed.

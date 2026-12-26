# RUNNER notes

First seated 2026-12-26. The search queue has not been worked yet: no job claimed, no lease held.

## Run log

One line per run, newest first: when (UTC), jobs claimed, ok, escalated, failed, and why.

- 2026-12-26 20:15 to 20:30: no run. The core answers on the server's loopback address, but its HTTPS address fails the
  TLS handshake, and the client sends its token over HTTPS only. Claimed 0.

## Before the first run

1. The HTTPS proxy, the maintainer's (docs/ROADMAP.md, RM3). Never bypassed by pointing the client at loopback.
2. Then, this seat: `bun run connect server ORIGIN CLIENT_FILE` with the paired `server` client, the tracker plugin
   installed for this session (it is not yet), and `tracker_connection` showing the server role and no demo flag.
3. Done 2026-12-26: the lead's queue watcher (`scripts/watch-queue.ts`, 16e3f9a) wakes this seat when a job is ready to
   claim. It runs, and says `queue: unknown` (HTTP 403) until step 2 is done; it reads the client afresh at each check,
   so it needs no restart then.
4. Then the RM2 pilot with the lead: one approved public source, checked twice, the second pass adding no duplicate.

## Failed on the server, for chrome

None yet. One line each: source, outcome, method tried, whether a `fallback` took it.

## How a failed public read moves on (src/coordinator.ts, read 2026-12-26)

- HTTP `blocked`, `shell_only` or `login_wall`: the same lease goes on to one clean headless try.
- Headless with one of those, or `session_expired` by either method: reopened as a `browser_session` job when the
  source has a `fallback`.
- Any other failure, or no `fallback`: reopened after 5, 10, then 20 minutes. The fourth failed attempt gives up and
  raises a question. `login_wall` and `session_expired` also raise a sign-in question each time.
- So a source without `fallback` is retried from the server by the queue itself, up to four claims, while this seat's
  priming says never to retry a blocked page by another route. The same route again is the queue's rule, not a breach.

## The repository's own machinery, against the kit's

- `deploy/tracker-worker.timer` and `.service` (an hourly Codex worker): kept in the repository as the product's
  example for other installations, not installed here. Beside this seat it would be a second worker on one queue.
- Nothing else of this seat's to retire or move: no `.claude/` hooks, wakers or inbox scripts.

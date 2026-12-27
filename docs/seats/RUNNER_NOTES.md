# RUNNER notes

First seated 2026-12-26. First jobs worked 2026-12-27. No lease held.

## Run log

One line per run, newest first: when (UTC), jobs claimed, ok, escalated, failed, and why.

- 2026-12-27 21:20 to 21:22: no job; 28 of the 29 near text-only deadlines made real dates, from the board's own text, and
  read back with nothing else changed. The first three to close were checked on their own pages and agree.
- 2026-12-27 21:18 to 21:20: no job; three pages chrome asked about, read over HTTP. One call was on the board already; one
  had its deadline as text only, now a real deadline, as had a second call of the same funder; two calls added.
- 2026-12-27 03:39: claimed 1, ok 1, escalated 0, failed 0. `nlnet`, the pilot's second pass: ten pages re-read,
  byte-identical. No duplicate round or alert, and every fact of the 3 calls unchanged. The lead `nlnet-geocommons-2027`
  became a confirmed call with its deadline (3 March 2027), from its own page, which the first pass had not opened.
- 2026-12-27 03:37 to 03:38: claimed 2, ok 2, escalated 0, failed 0. `nlnet`: 3 calls and 1 lead. `eit`: 1 call. Both
  read over HTTP with no barrier, so the `fallback` to the laptop was not exercised.
- 2026-12-26 20:15 to 20:30: no run. The core answers on the server's loopback address, but its HTTPS address fails the
  TLS handshake, and the client sends its token over HTTPS only. Claimed 0.

## Setup and what is open

- The `server` client is connected (`bun run connect status`). The tracker plugin 0.5.0 is installed for this clone only
  (local scope, from the clone's own marketplace, so a pull updates its files; a reload loads them). Its own tools
  answer in this session, checked 2026-12-27 21:18: server role, no demo.
- The queue watcher (`scripts/watch-queue.ts`) is armed. The two jobs of 2026-12-27 did not wake this seat: the client was
  not connected yet, the lead's notice that the address answered opened with `info:`, which does not wake, and from 85 %
  of the quota window the kit holds watcher lines. While held, look at `queue_status` at each prompt.
- Fixed by the lead in c8cd49a, checked here 2026-12-27: an identical re-read adds no version, and the board's `changed`
  time is right. Its cause is in the database engine (Turso 0.8.4, not SQLite): a subquery on `run` beside
  `LEFT JOIN tracking` gave every row the latest run's time. A test that fails on the old code went to the lead.
- With the lead, open 2026-12-27: 273 imported calls still keep the deadline in `deadline_local` only, so the board
  neither sorts them by date nor marks them urgent; 28 of them name a date already past. Left undated on purpose: the
  Nebius grants, open all year with monthly reviews, since a date would show the call as closed.
- The board lists at most 100 rows a page: page to `total` before saying a call is missing.
- To repeat a check now: `schedule_check` with the `source_id`, which the server client has.
- Open, with the lead: the `fallback` still needs a source that really blocks the server.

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

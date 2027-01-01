# RUNNER notes

First seated 2026-12-26. First jobs worked 2026-12-27. No lease held.

## Run log

One line per run, newest first: when (UTC), jobs claimed, ok, escalated, failed, and why.

- 2027-01-01, 22:05: claimed 35 (34 daily checks, 1 weekly), ok 34 (5 by headless), escalated 1 (`eit`, a Cloudflare check,
  which had opened on 27 December), failed 0. One new call, a solo show in New York; the listing gave an earlier closing
  hour than the gallery's own form, so the form's hour is on the board.
- 2027-01-01, attendance dates (the lead's request): 25 calls looked up, 22 rows updated and read back, 3 pages refused
  the server's browser and went to chrome. Text folded behind a heading is missing from `innerText`: read `textContent`
  or the page source before saying a page does not print something (the Hortus Medicus call was there all along).
- 2027-01-01, 11:40: claimed 34 daily checks, ok 34 (5 by headless), escalated 0, failed 0. No new call. The Romanian
  medical research call now has two more portal entries that print another closing hour; noted on its row.
- 2026-12-31, 00:30: claimed 34 daily checks, ok 34 (5 by headless), escalated 0, failed 0. One new call, from the
  Romanian EU funds portal; its applicant guide is a ZIP on mfe.gov.ro, which refuses plain requests, so it is chrome's to open.
- 2026-12-31, deadline audit of the 48 urgent calls that had only a date (the lead's request): 8 have an official time and zone; 5 a partial or ambiguous time (four without a zone, one "midnight"); 24 still date only; 8 have a form the server could not read (three Airtable forms load blank, three Google forms need a sign-in, one form needs a login, one call text was not found); 3 official pages refuse the server. The time is often on the form or in the call PDF when the main page gives only a date, so read those first.
- 2026-12-29, 23:45: claimed 35 daily checks, ok 34, escalated 1 (a CAPTCHA), failed 0. Two new calls. Two pages the
  lead had sent to chrome opened in the clean browser and were answered from here.
- 2026-12-28, 23:30: claimed 48 (43 daily checks, 5 new sources), ok 39, escalated 9, failed 0. Three leads, no new
  confirmed call. 22 pages had not changed since the night before.
- 2026-12-28, night: claimed 3, ok 2, escalated 1, failed 0 (three moved sources). Four corrections from chrome's check, 21
  fit assessments, one of my leads closed as a duplicate. One of my calls had wrong applicant rules, taken from a listing.
- 2026-12-27, evening into the night: 493 of 500 sources done, ok 434, escalated 59, failed 0; four of them read again to
  correct my own records. Details in "The run over the 500 public sources".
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
- Read the whole board with `list_opportunities {"limit":"all"}` (tracker 0.6.0) and compare the rows with `total`; the
  default is 20.
- To repeat a check now: `schedule_check` with the `source_id`, which the server client has.
- The `fallback` works on real sources: a page refused over HTTP and in the clean browser went to the laptop by itself.

## Failed on the server, for chrome

60 public sources, 2026-12-27: all are open `browser_session` jobs in the queue, which is the list. Most are
refusals or security checks (48); six only gave a shell, three broke the connection for an unknown reason, three need
an account.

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

## The run over the 500 public sources, 2026-12-27

- 493 done: 434 read, 59 to the laptop, none failed. With the moved sources below: 36 new calls on the board and
  7 leads; no older call changed.
- The last seven had addresses that were gone or offline. The lead gave four of them and cascade funding new sources
  (ids ending `:moved`): four read, one new call; the cascade list shows an empty page and went to the laptop. Paused:
  Anthropic Fellows (no address found), Knowledge4Policy and New European Bauhaus Prizes (until 3 January, RM10).
- The queue was empty at the end: nothing open, nothing waiting.
- The EU portal's bare list is over 10,000 rows and shows nothing useful. Filter it in the address: `keywords`,
  `status=31094501,31094502` (open and coming), `sortBy=deadlineDate`, `pageSize=50`, in the clean browser. Its
  `competitive-calls` list is an archive that ends in 2024.
- Many list pages were read on their first page only; the job's detail says so each time. That is not "nothing new".
- Two calls were noted as added and never sent; found only by comparing the prepared calls with the recorded ones. Do
  that comparison before calling a run done.
- Before adding a lead, search the board by title as well as by link: three of mine were calls already there under
  another link. A lead can be closed with `state: duplicate` and `duplicate_of`, by a job of a non-discovery source.
- A listing's one-line summary is not the applicant rules. Open the call's own page, or the EU portal entry
  (`competitive-calls-cs/NUMBER`), before writing `eligibility` or `scope`.
- `not_eligible` stands since a6b15b0. Check it against every person and organisation on the Team page, not only the
  two usual countries: one of four such verdicts was too strict.
- A date one day off between two rows is often the same moment in another time zone: read `deadline_local` first.
- For the daily checks, compare the page text with the last copy and read only what is new. The copies are in the
  session's scratch folder, not in the repository, so a new session starts without them.
- Two addresses never give the server a list: the EU portal's `topic-search` and the PNRR calls page (menus only).
- `--dump-dom` can hang on a page that never goes idle. Drive the clean browser over its debugging port instead: open
  the page, wait 12 to 20 seconds, read `document.body.innerText` and the links. EU portal detail pages open this way,
  with the full address taken from the cascade list.
- An amended guideline can be a call the board lacks: open the guideline it amends.

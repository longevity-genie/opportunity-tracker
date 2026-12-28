# CHROME notes

Last catch-up 2026-12-28 02:55 UTC in Codex. No lease held. No sign-in needed.

## Run log

- 2026-12-28 02:53–02:55 UTC. Claimed 5, completed 2, no calls added. Observations 670–674.
  The weekly feed had no calls and the unfiltered residency list displayed no results.
  Three reached the retry limit. Job 71 required a CAPTCHA and a follow-up returned 403.
  Job 126 covered only the first 12 of 15,766 results and needs a narrower query.
  Job 225 returned 522 from the origin. Browser queue after recording all five had 0 ready and 0 waiting.

## Model

- Opus 5.6, not Sonnet: the maintainer, "let it be opus 5.6". The seat table still says Sonnet, so punch-in reports a
  mismatch until the table's master on the desk is changed.

## Split with the lead

- Lead: database, migrations, deployment. This seat: the skills, the import path (`src/transfer.ts`, `src/importapi.ts`,
  `plugin/move.ts`) and the dashboard pages. Name a page to the lead before starting it.
- After a push, ask the lead to deploy, then check the live site from outside before telling the maintainer.

## On the live board

- The old list with its sources (paused), the team, its projects and the past applications. Imports need no approval.
- The prepared records are private, in `.data/old-list/` (`team.ts` and `topics.ts` write `team.json` and `topics.json`; `shot.ts` photographs the pages
  with them on a throwaway copy). An import never changes what the board has; corrections go through the lead.

## Open

- The idea box on the Directions page compares words, not meaning. If that proves too weak in use, let an agent answer it.
- A small older fault: when the window crosses to phone width, the table library logs "verticalFillMode" of null while
  the table is rebuilt. Nothing visible breaks. The browser check meets it only when it takes phone pictures (`SHOTS`).
- Asked of the lead, not yet confirmed: the runner's plugin updated on the server; award, conditions and the task due
  2027-01-18 set on the ATTD startup grant; links moved out of the notes on ten entries.
- Not proven live: a page that lists a call, read through Chrome and reaching the board.
- Sources arrived paused, to be enabled in batches. Of the 101 registry entries held back, 30 were added on 2026-12-27 (`fixed.ts` in the private folder holds them); the rest are duplicates, private channels, company homepages without calls, or addresses nobody could confirm.
- Unidentified in the team's Drive: the folder "Azuga 20 Nov ai eval" (the maintainer does not know it either).

## Learned

- The embedded database fails to roll back to a savepoint in larger transactions ("page is pinned"): use whole ones.
- The installed kit's auto-mode allow rules are the maintainer's to apply, never this seat's.

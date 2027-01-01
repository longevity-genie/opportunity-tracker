# Changelog

Newest first.

## Unreleased

- Schema 17 (0.13.0) adds a bottom-right chat for editors and admins to message the lead without selecting a call. Replies arrive through the existing live connection. Direct conversations stay separate from shared Q&A. The chat button stays in the corner on every tab, not only on the board.

- Schema 18 (0.14.0) shows whether the lead has read a message. Chat and Q&A say “👁 Seen by the lead” once it has opened one, with a short note on what it is doing. The watcher now looks for new messages every 10 seconds instead of 30.

- “Record a submission” now works once per application, so several people can apply to one call separately. The icon stays after the first submission, asks who submitted and when, and lists what is already recorded. It can also save a draft for someone who still plans to apply, which keeps the call in Open.

- The board works on a phone again. The list was clipped to its first call and could not be scrolled; now the page itself scrolls and the column header stays in view. Each call shows its deadline, benefit, and location and dates in short form, with “Full details” one tap away. Opening a call or receiving a live update keeps your place. On every larger screen, a phone’s “Desktop site” mode included, the list fills the height that is left instead of stopping at a fixed size, and the top bar no longer runs past the edge.

- Location is now “Location & dates”. It starts with the event, residency or delivery dates, so the team can see whether attending is possible. The dates also show under the title on the board. Sheets and reports with the old “Location” header still import.

- The paper plane records a single submission immediately. Board titles and application cards show status icons. Calls awaiting a decision with no unfinished drafts leave Open and stop showing deadline countdowns and priority labels.

- Editors can record a submission from a board row or the selection bar, choosing one application at a time. The selection bar now gives the priority label enough height.

- Deadline cells, details and comparisons now show local time, zone, UTC offset, remaining hours and the original timing information. Date-only calls show a separate day-end estimate. Search instructions keep partial times and zones.

- Board search offers to show matching calls past their deadline. Open keeps unfinished applications visible after closing.

- A new application is started from a searchable field instead of a long unsorted list. Closed calls are offered too, after the open ones and marked "Deadline passed", so a submission reported after the deadline can still be recorded.

- Search, Chrome, update and import instructions now check accessible application forms for deadlines and submission requirements. The dashboard’s research prompt and Expected project hint request a separate Application materials line.

- Q&A checks for a saved question after a dropped response, preserves unconfirmed drafts for retry and reconnects live updates. Empty responses no longer show JSON parser errors.

- 0.12.0 adds board checkboxes, range selection, selected comparisons and atomic bulk actions. Category, status and priority filters now support multiple choices.

- Schema 16 (0.11.0) adds account-bound invitations for viewers, commenters and editors. Configured GitHub IDs can revoke access. Existing linked members retain editor access on upgrade. Adding a contact no longer grants access.

- Active rows have a remove button below the star. Removed rows have a labeled Restore button in the same position, including on mobile.

- Schema 15 (0.10.0) adds per-account read markers and live dashboard updates. Opening an opportunity acknowledges the displayed revision. Existing calls start read. The dashboard preserves active drafts, warns about parallel edits and offers desktop alert settings.

- The board and details highlight explicitly marked official quotations separately from the team’s assessment. Search instructions ask for direct evidence of decisive rules.

- Search, import, update and the dashboard research prompt now ask what a credit offer pays for, how to use it and which charges remain.

- Selecting and copying board text leaves the drawer closed. Titles, arrows and comment buttons still open it.

- Schema 14 (0.9.0) adds team Q&A with live reply alerts, an unread inbox and a watcher for
  the lead. Server and local agents can list open requests and answer with a version-checked
  factual correction. Questions that require a human decision remain separate.

- Workers preserve an existing project or winners attribution when instructed to append only a
  reference. Replacing the underlying claims still requires checking the source again.

- Research cells highlight key phrases and end with clickable links to the relevant FAQ or guide
  sections when recorded. Workers now collect those links field by field.

- Benefit comes before Eligibility on the board and highlights figures in bold. Research instructions
  ask for approximate euro amounts alongside the original figures and a dated exchange rate source.

- **Likely not a match** appears beneath the title with the team eligibility blocker on desktop and
  mobile. Search includes the reason. The warning leaves the team's status and priority unchanged.

- A worker's "not eligible" now stands once the Team or Directions page has an entry, without a profile file
  (RM12). Before, a server with no `TRACKER_PROFILE` turned every such verdict into unknown.
- Duplicate calls are merged and categories changed through the tracker, with the core running (RM11). A
  call's panel has **Categories and duplicates**; server agents use the MCP tool `organise_calls`. A merge moves
  comments, team status, proposals, bookmarks and topic links to the kept call and copies facts it lacks.
- The desktop board shows every research field and Next action by default. **Columns** remembers
  visibility in this browser across reloads. The compact phone layout stays unchanged.

- **Copy research prompt** in a call's panel: copies a self-contained prompt for Claude or ChatGPT with what the
  tracker records about the call (page, deadline, eligibility, expected project, benefit, past winners, AI rules, the
  team's status, doubt, next action and latest comments) and the questions to research, sources cited (asked by a team
  member).

- Dashboard sessions survive a restart: they are kept in `sessions.json` in the data folder (hashes of the session
  keys only, mode 0600) and reloaded at start; a logout or an expiry is kept too. Every deploy used to sign everyone
  out, which a team member met as being asked to sign in again on a click.

- Conditional calls (the status for a call the team has doubts about, with its reason in Condition) get a pale
  yellow row, so a doubtful call stands out on the board at a glance (asked by a team member).

- The sign-in page says that GitHub's next screen names the app's registrant on its button, and that people still
  sign in as themselves with only their public profile read (a team member found "Authorize <owner>" confusing).

- Desktop Comments now opens at 25% of the board width (at least 320 pixels) and supports dragging
  the header edge to resize it. Pinned headers cover the labels scrolling behind them.

- The dashboard editor and plugin now ask for the work, evidence and deliverables in Expected
  project. Funding amounts and payment terms belong in Benefit.

- Schema 13 (0.8.1) keeps failed source checks in Sources. The upgrade retires matching
  automatic notices from Questions without deleting records or recording replies. Sign-in
  requests and team decisions stay visible. Source failures use plain-language descriptions.

- Saved opens with every bookmark, then restores the previous board filters when you leave it.
  The active tab shows the matching count and total when filters hide rows.

- Schema 12 (0.8.0) adds search history to Sources. Expand a batch for attempts by reader,
  failed and recovered sources and public links. Filter the catalog to current failures and
  partial results. The upgrade keeps available observations together where batch boundaries
  are unknown. Import clients can report per-connector totals from a separate search without
  advancing checkpoints. The restore notice now waits for the details panel to reopen.

- The README maps the four optional seats to the laptop and server and links their handoff rules.

- The full organiser URL opens in a new tab from the board, phone layout and comparison view. Desktop
  research columns use more of the available width and can be resized by dragging a header edge.

- The board wraps long entries and shows eligibility, expected project, benefit and previous winners
  on desktop and phones. Report labels follow each recovered field into the board, details and comparison.
  Desktop users can choose columns while keeping titles in view. Status filters follow the visible badge.
  The table now switches layouts without destroying a table that may still have a resize pending.

- Added the laptop lead alongside Chrome. Both leads share the plan and assign investigations by access and quota. Server operations stay with the server lead.

- Schema 11 (0.7.0) preserves separate sources for expected projects and previous winners. A `report`
  record can restore these fields through the import API when an existing round matches uniquely and
  the field has never been filled. Edits clear only the attribution for the text that changed.

- Recorded the maintainer’s preference for comparing eligibility, funder expectations and previous winners before deciding what to pursue.

- `list_opportunities` (0.6.0) accepts any positive integer page size or `"all"` for all matching rows
  after the offset. The default stays at 20. This removes the 100-row read limit for all views.

- The contributor handoff prioritizes the deployed client–server workflow and leaves standalone trials to colleagues as time permits.

- The README illustrates local and shared setups, lists Chrome control options and groups technical instructions in expandable sections.

- `record_attempt` from a Chrome client saves the calls it may write and returns the others as `skipped`, each with
  its id and reason (a round another source holds), instead of refusing the whole batch without naming the id.

- A call marked submitted moves to its proposals' outcome once every proposal is decided: rejected (into Completed),
  accepted, or withdrawn. While any is pending it stays submitted. The maintainer: "why if a submitted project got
  rejected it won't move in the completed tab?"

- Calls due the same day are ordered by priority (urgent first, unset last), then by fit. New **Completed** view (won,
  rejected or withdrawn); the Excluded view is now **Removed**. The maintainer: "default sort them by date and then
  importance" and "two more tabs- removed and completed".

- Exclude a call with a reason, from its panel (**Exclude…**, for calls not yet applied for): it moves to a new
  **Excluded** view, the reason shown on it, and **Restore** brings it back. Rejected, withdrawn, passed and excluded
  calls are struck through and muted in every view, with their own colours; won calls carry a green edge. The
  maintainer: "i need to be able to just exclude stuff and give reasons ... with colours and strike through or with
  removed like a spam or recycle bin".

- The dashboard opens on **Open**: calls not expired and not closed out (passed, excluded, rejected, withdrawn,
  accepted). Every view lists calls by deadline, soonest first, then undated ones, expired calls last; a status edit
  does not move a row. The maintainer: "why elapsed stuff are displayed by default? We have to see what is urgent
  first".

- Everyone on the team page may sign in and edit: a person with a GitHub link (github.com/<login>) passes the GitHub
  sign-in beside `GITHUB_USER_IDS`, and removing the link ends it. People are added on the Team page with their GitHub
  link. The maintainer: "everybody in the team must be allowed to edit tracker ... there should be ways to add people
  to the team".

- The board's Comments column shows the latest comment's text, readable in the cell, with the count only when there
  are more; clicking opens the discussion. The maintainer: "if there is only one comment it should display in a cell
  and not as (1)".

- A Directions page: each direction with its people, projects and applications, and each project with its directions.
  An idea typed at the top shows the directions, projects, people, earlier applications and open calls it shares words
  with, and which words. Directions and projects are added and edited there, or sent with `move --file`. tracker-fill
  writes them, and tracker-run names the direction and project a call fits.

- Directions and past projects (RM6, schema 10): `topic` records (kind direction or project; title, summary, period,
  address, categories) linked to people, calls, proposals and other topics. Set by the `topic` and `remove_topic`
  changes; read in `tracker_context` and the dashboard's data; carried in tracker exports, where a link to something
  the receiving tracker lacks is dropped and said. Migrations from 010 on load by a padded file name.

- Team cards show the profile links as labelled links, and tracker-fill writes them as fields.

- Profile links as fields (RM6, schema 9): a person's or group's `links`, each `{kind, url}` with kind website,
  linkedin, github, scholar, orcid or other. In the directory form (one address per line, its kind read from the
  host), `tracker_context`'s directory and tracker exports; an edit that omits them keeps them.

- The Teams page groups people, projects and directions, and partners. Each card shows skills, notes with working links,
  who works in what, and a count of applications by result that opens them. Application cards show the award, its
  conditions, open tasks by date, and say when a submission or result is reported without a receipt.

- The Proposals page is now **Applications**: grouped into waiting for a result, in preparation, won, not selected,
  withdrawn, and turned down by the team with the reason. Applications awaiting a result come nearest date first and
  say when it is overdue. Buttons show one group, a search covers titles, people and notes, and notes are on the card.

- Searches learn from earlier calls: `tracker_context` returns the calls the team turned down with the reason or
  comments, and the proposals that were accepted or rejected. The tracker-run skill matches a call to the team's
  projects, names the obstacle it shares with a refused call, and never drops one silently.

- Proposal outcomes (RM6, schema 8): how the submission and the result are known (receipt, reported by a person
  without one, or not recorded), the award, its conditions and the tasks due, each with an optional date and done
  mark. In the proposal form, the `proposal` change and tracker exports; an edit that omits tasks keeps them.

- Why a call was turned down (RM6, schema 7): tracking's `declined_reason`, set in the dashboard's tracking form or
  by `track`, shown on board rows and carried in exports, so searches can learn which calls the team passes on.

- An import no longer repeats a comment whose text and author the board already has when only its time differs, as when
  a prepared list is written again.

- A new skill, tracker-fill (0.4.0), fills a tracker from what a team already has: its folders, old lists, GitHub
  organisations and public profiles give the people, projects and applications, with the rejected and turned-down ones.
  `move preview --file` and `move apply --file` send a prepared JSON list of records straight to the server, fill in
  what the list leaves empty, and add nothing twice when it is sent again.

- Imports need no approval by default: a client previews, then applies. `TRACKER_IMPORT_APPROVAL=1` on the server turns
  approval on, and its question then names what would be added, completed, left alone or set aside instead of giving
  counts only. A question still waiting closes when its import is applied, and an import a person declined stays
  declined. The maintainer, 2026-12-27: "why the fuck should I approve everything, can we put no-approval mode by
  default with possibility to change it? Also, approval question was useless anyways as it gave very little info".

- One status per call (RM6): board rows carry `call_status` and `status_source`. While the team's own status is new,
  conditional or applying, a call with proposals shows its furthest proposal's (accepted, submitted, applying, or
  rejected/withdrawn once every proposal ended so); a status the team set beyond those stands. The dashboard's Status
  column shows it, marked "·" with the team's own status in its tooltip when it comes from proposals. Never written
  over the team's status.

- An entry an import sets aside is asked on the dashboard (schema 6): the Questions page names it, the reason in
  words and the rounds it collided with, with buttons **Same call as …** (its notes, status and comments are added to
  that round where it has none), **Different call: add it** (a round of its own) and **Skip**. The answer is carried
  out at once. The maintainer, 2026-12-27: "why the fuck I know such refuses only in session and not in dashboard and
  you do not explain the reasons and ways to override them".

- A read that confirms a round's current facts adds no version, so a weekly source no longer grows the history or
  refuses an editor holding the current version. A board row's `changed` time joins its version's run directly.

- `bun run move preview` and `move apply` (0.3.0) move a local tracker onto a shared server with the installed plugin
  alone: they read the local tracker, upload it in parts, show what would change, wait for approval on the dashboard,
  apply, and read the shared board back. A demo board, a worker's client file and an import client chosen as the default
  target are refused. tracker-setup and the README explain the move and what stays behind.
- Opportunities that share one link in the sender's own list, such as two tracks of a page, are all moved. Only a link
  the server already uses under another title is left for review.
- A refused entry no longer breaks a larger move. The embedded database fails to roll back to a savepoint once a
  transaction grows, so the merge undoes the whole pass and repeats it without the refused entry. Calling it inside
  another transaction is now an error, since a preview would then have been saved.
- Moving a local tracker onto a shared server (schema 5): a local tracker's `export_records` tool pages out its whole
  data; an import client uploads it as an import batch of kind `records`; the preview is a dry run of the add-only
  merge (src/transfer.ts) returning the counts and the records that are not simply new or unchanged; apply runs only an
  approved preview, and refuses when the board has changed that result since.

- Moving a tracker's data into another one, the core of it (`src/transfer.ts`).
  `exportRecords` reads people and groups, dashboard sources with the checkpoint they reached, and each opportunity
  whole: current facts, tracking, submissions, comments, feedback, fit, proposals with drafts, questions with answers.
  `importRecords` adds what the receiver lacks and never changes what it has; it reports each record as created, merged,
  unchanged, kept or for review. A preview is the same import rolled back, a replay adds nothing, mailbox and sign-in
  sources arrive paused, and comment authors are marked with the client that sent them. What stays behind is counted:
  personal saved marks, calendar events, earlier versions of facts, questions about no opportunity, catalog sources.
- Import over the API while the core runs (schema 4). A client's role is set per client in the clients file
  (`{ "sha256": ..., "role": "import" }`; a bare hash keeps the old rule), and `bun run pair --add ORIGIN
  importer:import --clients FILE` adds one without re-keying the rest. An import client gets `import_upload`,
  `import_preview`, `import_apply`, `list_opportunities` and `tracker_connection` only, and never works the queue.
  A preview raises a question the team approves or declines on the dashboard; apply runs only an approved, unchanged
  preview, adds only rounds not imported before, and keeps dashboard edits.
- `list_opportunities` takes `changed_since` and returns a `cursor`, to read back only rounds changed since.

- Per-proposal follow-up (schema 3): each submitted or waitlisted proposal keeps its own decision and follow-up
  calendar events, and its result questions carry the proposal. Resolving one proposal removes only its own events and
  closes its open questions with the recorded outcome; its siblings' stay.

- `import-register`: proposals, submission dates, receipts, draft links and outcomes from an application register in the
  tracker's own JSON format. The preview matches rounds by id or exact link and lists title-only matches (another
  edition, perhaps), missing ids and invalid entries for review; apply creates new proposals under stable ids, so a
  replay adds nothing and keeps dashboard edits.

- `queue_status`, a read-only MCP tool for every client: how many jobs `claim_job` would find now, and how many wait
  for a later time; it claims, leases and schedules nothing.
- `scripts/watch-queue.ts`, a line-printing watcher for a worker: one line when jobs it may claim appear, one when
  the queue empties, one when the core cannot be reached.

---
name: tracker-fill
description: Fill an opportunity tracker from what a team already has. Read its Drive folder, old spreadsheet, earlier tracker, GitHub organisations and public profiles, then import the team, its projects and its submitted, won, rejected and turned-down applications.
---

Use this when a team starts with the tracker or says its people, projects or past applications are missing. For changing a few known rows use tracker-update. For moving a whole local tracker use tracker-setup.

The user's request covers the whole job. Read, prepare, preview, import and read back without stopping for permission. Keep the questions for the end, in one short list, and only for facts nothing you can read settles.

1. Check tracker_connection. An import needs an import client file, by default ~/.config/opportunity-tracker/importer.json. Never display it. If it is missing, name the command in tracker-setup that makes one.
2. Collect. Read everything the user pointed to before asking about any of it.
   - Folders of applications: list every folder, then open the documents. A folder name such as "submitted" or "won" is evidence of status, weaker than a receipt or an organiser's message.
   - An old sheet or tracker: read archive and hidden tabs too. Rejected and turned-down calls live there, with the reasons people wrote.
   - The team: applications name the applicants. Members and recent contributors of the team's GitHub organisations show who is active. LinkedIn and Google Scholar add roles and publications, read through the user's own browser session if they offered it. Someone with a similar name is not a match until a second fact agrees.
3. Decide what each record says.
   - When researching application requirements, inspect the current track’s official blank application form, templates and submission portal where accessible within scope. Read only. Never start, fill or submit an application for this check. Verify the cutoff time and time zone, preserving any missing component as unknown. Record the published date, clock time and original zone in deadline_local, including any partial time or zone. Supply deadline_utc only for a verified instant, accounting for daylight saving on the closing date. Otherwise use deadline_date and state which details are missing or conflicting in deadline_note, with the source link. Never enter an estimated hour as the cutoff. The dashboard calculates hours to local day-end separately. In expected_project, after the work and deliverables, add a separate “Application materials” line. Give the submission route (online form, email or portal), required answers and attachments, formats and limits (words, PDF pages, file sizes, video duration), portfolio links, signatures and references as applicable. Separate optional and later-stage items from what is due now. Link the public form or instructions without session tokens. If access is blocked or later steps are hidden, identify what remains unverified. Preserve verified details on partial updates.
   - When an official FAQ or guide supports a field, end that field with a separate line in the form “FAQ — question topic URL” or “Guide — section title URL”. Use the verified absolute section link. If no stable anchor exists, name the question and link the page. Never invent anchors or attach unrelated links. Keep existing evidence and avoid duplicates. When only appending a link to expected_project or previous_winners, carry its existing expected_project_source or previous_winners_source in the same update. A changed field clears its attribution by default. If you cannot read the current version and label, pass the link to the server for reconciliation. Never reuse an old attribution for rewritten claims.
   - When a decisive restriction is explicit, quote the shortest complete passage from the current official terms on its own line as Official wording — “…” using the exact original text. Include any qualifying exception. Put interpretation on a separate line beginning Our assessment — and finish the field with the relevant Guide or FAQ link. Never label a paraphrase, translation or inference as official wording. If the original is unavailable, state what remains unverified.
   - For credits, start Benefit with the product name, what it does in plain language and which services the credits cover. Describe one concrete use. Distinguish product credits from general cloud spend. Verify limits, expiry, excluded costs, overages and automatic paid renewal against provider terms. Mark unknowns explicitly. A brand and plan name alone are insufficient.
   - Start location with the dates when a person or the work must be somewhere (event, residency, delivery, mandatory sessions), then the place, mode and required attendance. If attendance or delivery is required and no dates are published, say so. Selection and announcement dates stay in event_decision. Keep recorded dates when rewriting location.
   - Keep the original amount, currency, limits, payment period and cost sharing in benefit. For each non-euro monetary amount, add a rounded approximate EUR equivalent beside it using a verified exchange rate. Convert both ends of a range. Cite the rate source and date in source. If the currency is ambiguous or a rate is unavailable, state that the estimate is unavailable. Never assign a cash value to unpriced benefits. Use plain text. The dashboard bolds numbers.
   - One opportunity per call and edition, with the organiser's link. Search for a missing link. If none is found, list the call at the end and leave it out.
   - One proposal per project submitted to it, with its own status, applicants, draft links, submission date and next check.
   - Leave an unknown date empty. Say how a submission and a result are known with `submitted_basis` and `outcome_basis`: `receipt` (with the `receipt` text), `reported` when a person says so without one, or `not_recorded`. Give `outcome_basis` only once there is a result. Silence from an organiser is not a rejection.
   - For a win, put the amount in `award`, what it requires in `conditions`, and what is still to do in `tasks`, each `{"task":"Upload the logo","due":"2027-01-18"}`.
   - A call the team turned down is an opportunity with status `excluded` (cannot apply) or `passed` (chose not to), its reason in `declined_reason` and the team's own comment as a note. Later searches read both.
   - Lines of work, scientific and artistic, are topics of kind `direction`; what was built, studied, shown or published is a topic of kind `project`. Write `summary` in the plain words someone with an idea would use: methods, materials, questions. Link each project to its directions, people and applications. A working group that applies under its own name is also a profile of kind `team`, with its people linked through `groups`.
   - Put web addresses of people, projects and partners in `links`, each `{"kind":"github","url":"https://…"}` with kind website, linkedin, github, scholar, orcid or other, never in the notes.
   - Leave out phone numbers, addresses, health details, mailbox ids and anything private about a person.
4. Write the records to one JSON file outside version control and preview it:

   ```sh
   bun --no-env-file /absolute/path/to/plugin/move.ts preview --file /absolute/path/records.json
   ```

   Check that calls already on the board show as completed rather than new. Fix what is left for review: usually the same link under another title, so take the board's own title and id from list_opportunities.
5. Run it again with `apply`. The import only adds, and the same file sent twice adds nothing. If the server is set to ask for approval, a person gives it on the dashboard. Never approve for them.
6. Report in a few lines: people, directions and projects, submitted, won, rejected, turned down, and what you left out. Then the questions that are left.

## Records

A JSON list with profiles first, groups before the people in them, then opportunities, then topics, directions before projects. Give an `id` to anything a topic links to. A link kind is person (any profile), opportunity, proposal or topic. Leave out whatever is empty. Rubric ids come from tracker_context or the server's catalog. Ids are made from names, links and titles, so keep those the same between runs, or give an `id` yourself.

Proposal statuses are draft, in_review, ready, submitted, waitlisted, accepted, rejected and withdrawn. Dates are YYYY-MM-DD. This example is fictional.

```json
[
  {"type":"profile","id":"team-tides","kind":"team","name":"Tide Lab","expertise":"Low-cost water sensors","notes":"Connects to: citizen science, coastal art","rubrics":["research"]},
  {"type":"profile","kind":"member","name":"Mara Example","affiliation":"Example University","groups":[{"id":"team-tides","kind":"team","name":"Tide Lab"}]},
  {"type":"opportunity","id":"coast-2027","title":"Coast Fund 2027","link":"https://example.org/coast-2027","rubrics":["research"],
   "tracking":{"status":"submitted"},
   "proposals":[{"id":"coast-sensors","title":"Sensors for small harbours","status":"submitted","submitted":"2026-11-03","decision_to":"2027-02-28","next_check":"2027-02-14",
     "applicants":[{"kind":"member","name":"Mara Example"}],"drafts":[{"label":"Drive folder","url":"https://example.org/drafts"}],"notes":"Receipt of 3 November 2026."}]},
  {"type":"topic","id":"direction-water","kind":"direction","title":"Reading the sea with simple tools","summary":"Cheap sensors, tide data and sound pieces made from it","rubrics":["research"],"links":[{"kind":"person","id":"team-tides"}]},
  {"type":"topic","kind":"project","title":"Harbour pilot","period":"2026","links":[{"kind":"topic","id":"direction-water"},{"kind":"proposal","id":"coast-sensors"}]}
]
```

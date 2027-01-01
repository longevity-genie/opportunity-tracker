# Opportunity Tracker

Track funding calls from the first announcement to the final decision. Use Claude Code or Codex to check sources and collect evidence. On the board, compare eligibility, assign applicants, follow deadlines and record outcomes.

[Try the demo](#try-it-locally) · [Install the plugin](#install-the-plugin) · [Connect Chrome](#chrome-control) · [Roadmap and handoff](ROADMAP.md)

## Choose how to run it

### Local only

![One computer runs the Claude Code or Codex plugin, the tracker and the dashboard.](docs/LOCAL.svg)

Choose this for a personal board. Your computer stores the records and runs the checks. The plugin needs a running local tracker. Everyone with access to the computer shares the same local identity.

1. [Install the plugin](#install-the-plugin) and keep this repository on your computer.
2. Ask **tracker-setup** to “Start my local dashboard and confirm I'm connected to my own board.” Or run these commands from the checkout and leave the terminal open.

   ```sh
   bun install --frozen-lockfile
   bun run start --dashboard
   ```

3. Open [your board](http://127.0.0.1:4317). [Add a source](#adding-and-scanning-a-source), queue a check and ask **tracker-run** to process it.

### Client and server

![A paired computer handles assigned Chrome pages over HTTPS. The server worker checks public sources and the team uses one shared dashboard.](docs/SHARED.svg)

Choose this for a team or for checks that continue while your laptop sleeps. The server hosts one board and queues work. A [scheduled worker](#scheduling) checks public sources and connected services. Assigned Chrome jobs wait for the paired computer.

- **Team member** — Open the team dashboard and sign in with GitHub. You only need the plugin if you run checks.
- **Chrome worker** — [Install the plugin](#install-the-plugin), then ask **tracker-setup** to connect using the server URL and the path to your private pairing file. [Enable Chrome control](#chrome-control) and run **tracker-chrome**.
- **Server operator** — [Set up the shared server](#shared-server-with-github-sign-in), pair workers and test a scheduled check.

Already have a local board? [Preview a move to the server](#move-a-local-tracker-to-a-shared-server) before switching.

### Four optional seats for a shared tracker

![On a laptop, local-lead and chrome work with lead and runner on the server. Both sides share one board and queue.](docs/SEATS.svg)

The two leads agree who owns each investigation based on access and available quota. The runner checks public pages and connected services. Chrome handles assigned pages that need the user’s browser. [See the four roles and handoff rules](docs/seats/README.md). Both setups also work without the Seats kit.

## Chrome control

Chrome control is optional. Use it when a source requires your signed-in browser or a public check falls back to your computer. Choose one setup on the computer with the Chrome profile you want to use.

| Where you run the plugin | How to connect Chrome |
| --- | --- |
| Claude Desktop | In Claude Code, enable the [Claude in Chrome extension](https://code.claude.com/docs/en/desktop). The built-in Browser pane uses a separate profile. |
| Codex desktop app | Enable the Chrome integration and connect the extension to your intended Chrome profile. |
| Claude Code in a terminal | Install [Claude in Chrome](https://code.claude.com/docs/en/chrome), launch `claude --chrome` and check the connection with `/chrome`. |

Ask **tracker-chrome** to check assigned pages. Sign in yourself if prompted. Your Chrome profile stays on your computer. The worker reports results to the tracker under each source’s evidence rules.

## Try it locally

Use Bun 1.4 or newer. From this checkout run

```sh
bun install --frozen-lockfile
bun run demo
```

Open [the dashboard](http://127.0.0.1:4317). The demo has 12 fictional calls and a separate database in `.data/demo`. Stop it before running another instance on that port.

<details>
<summary><strong>Local commands and development options</strong></summary>

| Command | Result |
| --- | --- |
| `bun start` | Loopback MCP core and generated reports. No dashboard by default. |
| `bun run start --dashboard` | Persistent local tracker with the dashboard at http://127.0.0.1:4317 |
| `bun run dev` | Dashboard with Bun process watching enabled |
| `bun run build` | Bundle the browser code, fonts, icons and Tabulator locally into `dist/` |
| `bun run import-sheet /path/to/sheet-final-placements.json` | Preview a legacy snapshot without opening a database |
| `bun run import-register /path/to/register.json` | Preview proposals from an application register against the board |

</details>

## Install the plugin

Install Bun on each worker machine and make it available on the host’s PATH. The plugin ships a dependency-free MCP bridge. Only the computer running the tracker needs the application dependencies. From the repository root, add the local marketplace to Codex with

```sh
codex plugin marketplace add "$PWD"
codex plugin add opportunity-tracker@longevity-genie
```

In Claude Code, use the absolute path to this checkout as the marketplace.

```
/plugin marketplace add /absolute/path/to/opportunity-tracker
/plugin install opportunity-tracker@longevity-genie
```

Restart the host and ask **tracker-setup** to check the active tracker, role and demo flag. After changing targets, reconnect MCP or restart the host before writing data.

<details>
<summary><strong>Select a local or shared tracker and verify the connection</strong></summary>

Ask **tracker-setup** to “start the local dashboard”, “show which tracker this session uses” or “connect to https://tracker.example.org with my paired client file at /private/laptop.json”. Both plugins talk to the same core as the dashboard. The open dashboard listens for updates from other users and agents. The dashboard can also be disabled while the plugins keep working.

Use the following commands in the checkout, or run `bun --no-env-file /path/to/installed/plugin/connect.ts` with the same arguments on a client that only has the plugin.

| Command | Effect |
| --- | --- |
| `bun run connect status` | Check the target for new plugin sessions, role, demo flag and dashboard URL without claiming work. |
| `bun run connect local` | Connect to the running core at http://127.0.0.1:4317. An optional port can follow `local`. |
| `bun run connect server https://tracker.example.org /private/laptop.json` | Select a shared server with its matching client file. Use the server worker’s own paired file on the server. |

A successful connection check saves an origin and, for a shared server, the path to its pairing file under `~/.config/opportunity-tracker/target.json`. The two plugins share this default. The command keeps tokens in the original file and rejects a different server origin before sending credentials. Keep client files private with mode 0600. A running bridge stays on its original destination until restarted. Reconnect MCP or restart the host after switching. Ask the plugin to run **tracker_connection** to verify its actual destination, confirm the dashboard URL and distinguish the demo from your own data.

For a dedicated worker, set `OPPORTUNITY_CLIENT` to an absolute client file path. It overrides the default and prevents the command from changing it in that environment. Without a selected target the bridge uses `~/.config/opportunity-tracker/client.json` if present and otherwise defaults to loopback. A local file can contain only `{"origin":"http://127.0.0.1:4500"}`. Use the pairing command below for shared servers. GitHub sign-in gives people dashboard access. A Chrome worker can check its connection and process assigned browser jobs. The local or server worker can read the board and update opportunity facts.

</details>

## Working with the dashboard

![Demo board with eligibility, expected project, benefit, previous winners and team tracking](docs/dashboard.png)

**Expected project** describes the work and deliverables. For new research, the **Application materials** line lists how to submit, which files and answers to prepare, and any limits. Researchers check accessible blank forms, link the instructions and flag hidden steps. Older records may lack this detail.

**Open** shows benefit, eligibility, expected project and previous winners alongside each opportunity. Benefit highlights numbers in bold. Credit offers should explain what the product does, which services the credits cover, when they expire and what you might still pay. When researching a call, workers keep the original amount and add a rounded euro estimate for other currencies when a verified rate is available. The source records the rate provider and date. Existing amounts stay as recorded until reviewed. Text wraps to show the full entry. On phones, the same four fields appear below the title. Recovered facts show their report date and whether the report was published or a draft. A note that no winners were found records a gap in the research.

Select the URL below a title to open the organiser’s page in a new tab. Select the title itself to read or edit the tracker record.

On desktop, **Comments** starts at a quarter of the board width, with a minimum of 320 pixels. Drag the right edge of a research or Comments header to adjust its width. Scroll across to see team tracking while the title and URL stay in view. All research fields and Next action are visible by default. AI policy includes the AI rules classification. Use **Columns** to hide or restore fields. This browser remembers visibility on this tracker across reloads when browser storage is available. The separate Link column starts hidden because the opportunity already includes its URL.

Use **Compare** to review calls side by side. **Directions** connects projects with people and past work. **Applications** tracks each proposal through submission and decision.

<details>
<summary><strong>Board controls, filters, comments and exports</strong></summary>

* **Add opportunity** creates a round with a link, category and optional deadline. Change **Priority** or **Status** directly in its cell. Selecting a value saves immediately. Select **Who applies** to edit the applicants and save the list. Open the opportunity title to see the full record, condition, next check or next action. A stale save returns a conflict. Refresh to see the other person’s changes.
* Check the boxes above the stars to select opportunities. Shift-click selects a range in the current sort order. The top checkbox selects all matching rows, including those below the screen. **Compare** shows the selection across filters and tabs. Refreshing the browser clears selections.
* **Save** and **Unsave** change your own stars. Editors can also set priority, remove active calls with an optional reason, or restore removed calls together. Bulk actions pause if selected rows are hidden. Review and reselect any calls that changed before applying a team edit.
* **Category**, **Status** and **Priority** accept multiple choices. A call can match any selected value in each filter. Choose **Done** to close the menu.
* Use a header funnel to filter its field, including text in eligibility, expected project or previous winners. Status filters match the badge shown, including statuses derived from proposals. A blue funnel marks an active filter. Hiding a column leaves its filter active. Use **Filters** to review the settings or **Reset** to clear them.
* A **New** dot marks an opportunity added after the upgrade. **Updated** marks later edits to a previously opened or existing call, including comments and proposals. Open the title to clear the dot for your account. Reading an older revision cannot clear a newer one. Existing entries start without dots. The workflow status **New** is independent.
* The server checks for changes every four seconds. The dashboard briefly highlights changes in visible rows and shows the latest editor when recorded. It waits during text selection, open dialogs and active forms. Reopen a changed record after preserving any drafts. If the connection drops, use **Refresh**.
* Under **Q&A → Desktop alerts**, choose replies, saved opportunities, comments or all opportunity changes. Preferences apply in this browser. Supported browsers can notify you while the tracker is open in the background.
* Use the trash icon below the star to move an active opportunity to **Removed** for the team. The reason is optional. Cancel leaves it unchanged. In **Removed**, click **Restore** under the star. This resets the tracking status to New and keeps stars, comments and proposals.
* **Saved** opens with all your stars. You can filter them there. Returning to another board tab restores your previous filters. When a filter hides rows, the active tab shows how many match out of its total. **Reset** clears filters and keeps your stars.
* Status, feedback and comments belong to the team. Open the speech bubble for the discussion. A comment is stored verbatim and cannot be overwritten by an agent.
* **Deadline** shows the team time zone, UTC offset on the closing date, hours and minutes remaining, and recorded source wording. When the exact cutoff is unknown, the day-end estimate counts down to the end of that date in the team time zone. The organiser may close earlier. This estimate never sets the deadline or reminders.
* **Due soon** includes today and the next 20 local calendar days. A known timestamp drops off at the cutoff. Date-only calls stay visible for their whole date. Submitted calls move to decision monitoring. Record an explicit outcome to close a submission.
* **Official wording** highlights direct quotes entered as a separate line in the format Official wording — “…” with curly quotes. Check the linked rule for context. **Our assessment** gives the team’s interpretation. The dashboard renders the label supplied by the researcher and cannot verify the quote automatically.
* Select and copy text in the board. Click the title or arrow for details and **Comments** for discussion.
* **Chat with lead** opens a small window in the bottom right for editors and admins. Press Enter to send, Shift+Enter for a new line or Escape to minimize. The chat keeps a draft while minimized and counts unread replies. Only your account and authorized tracker agents can read this conversation through the tracker. Replies can take time when the lead is busy or offline.
* **Q&A** under a title or inside a call lets you ask the lead a question or request a factual correction. Everyone on the team can see the thread. The top **Q&A** button collects all requests and counts your unread replies. Open the linked opportunity for current facts. **Updated** lists changed fields. **Answered** means no fields changed.
* Q&A trims surrounding whitespace. If the reply is interrupted, the dashboard checks whether the lead received the question. Unconfirmed drafts remain in the open tab for retry.
* Replies arrive live while the dashboard is open. **Enable desktop alerts** in Q&A for background tabs in supported browsers. When the dashboard is closed, unread replies wait for your return.
* **Questions** collects decisions, eligibility questions and requests to sign in. Answering records a reply. Use the round’s status to confirm an outcome. For a failed search, open **Sources → Failed or partial**. Open the source link to investigate or choose **Queue check** to request another attempt.
* Search with `/`, move through the table with `j` and `k`, open the selected row with Enter and close with Escape. Use **Export** for CSV, HTML or iCalendar.

</details>

<details>
<summary><strong>Calls, teams and applications</strong></summary>

Use **Compare** to put eligibility, expected project, AI policy and previous winners side by side. A call also stores the scope, benefit, mechanism, location, focus, event or decision details, and verification sources. Open **Edit details** to correct those fields. Each correction adds a version. AI policy has free text for rules and links plus a filterable classification. An empty field means it has not been recorded. “Not stated” means someone checked the rules but found no statement.

Light shading highlights wording about limits, eligibility, deliverables, AI rules and prior selections. It does not determine team fit. Where available, the relevant official FAQ or guide link appears at the end of the field. In the editor, put **FAQ —** or **Guide —** on a new line followed by the topic and full URL.

**Likely not a match** under the opportunity title means the latest team assessment found an eligibility blocker. Read the reason there or use **Filters → Team eligibility → Likely not a match**. An unresolved question alone does not trigger the warning. A flagged opportunity can still be Conditional, saved or high priority.

**Teams** is optional. Add a person, team, organisation or consortium, then select memberships for individual people. Record affiliations, expertise and unresolved eligibility conditions where useful. Choose categories to suggest that entry for relevant calls. These are suggestions. Verify a degree, lead role, legal status and any commitments separately. Unlisted applicants can also be typed directly into an opportunity. The directory is visible to the team and its server worker, and adding a person’s GitHub profile link grants them access to the shared dashboard.

**Who applies** accepts multiple applicants. Use **Priority** for Urgent, High, Medium or Low independently of deadline and status. These fields are in the board, creation form and tracking panel. Use **Filters** to combine category, status, applicant, type, priority, eligibility, proposal stage, AI policy, date range, source and missing facts. Search includes project descriptions and proposal titles.

To record an application you already sent, click the **paper plane** below the star or select a row and choose **Record submission**. Say who submitted and, if known, when. This updates the tracker only. Use it again for each person who applies separately: every application keeps its own people, date and result. If someone else still plans to apply, name them in the same form and the call stays in **Open** with a draft for them. Edit the date, receipt or outcome later in **Applications**.

A check and clock beside the title mean **Submitted · Awaiting results**. A clock alone means waitlisted, a red cross means rejected, a green circled check means accepted and a return arrow means withdrawn. Drafts have no status icon. The board shows the overall call status and **Applications** shows each proposal separately. While waiting, the call leaves **Open** and the board hides its priority and countdown unless another proposal is still in preparation.

After a deadline, **Open** keeps calls marked Applying and unfinished proposals visible unless the call is closed out. Search by title in **Open** and click **Show all matches** to include expired calls. Open a call and choose **Proposals → + New proposal** to record a submission, or **Edit application** to update an existing one.

A call round may receive several proposals. Open **Applications** in the top navigation. Each proposal gets its own project title, applicants, draft links, stage, receipt reference, notification channel, decision window, next check and notes. Click **+ Draft link** for each Google Doc, budget or supporting file. Saving a link leaves sharing permissions unchanged. These links and private proposal notes are excluded from HTML and CSV reports. The signed-in team can still see them in the dashboard.

Use the round status for a single application or a team-wide decision. For multiple projects, mark each submission on its own proposal. Submitted and waitlisted proposals put the opportunity in the Submitted view. Their draft siblings can remain in progress. The server worker receives pending project names and notification routes for checks, without the draft URLs. The calendar export follows the round-level schedule.

</details>

### Read the board in bulk

On a local, server or import client, ask the plugin to run `list_opportunities` with `{"limit":"all"}` to read the entire board in one request. For a smaller batch, pass any positive integer as `limit`. Omitting it returns up to 20 rows.

The server filters by `view`, `search` and `changed_since` before applying `offset` and `limit`. The response includes the matching `total` before pagination. Save the returned `cursor` after reading all pages of the board and pass it as `changed_since` for the next board update. For large responses, use a client that can consume the full JSON or request smaller pages.

### Update a list with the plugin

On the core host, ask Claude Code or Codex to use **tracker-update**. For example, “Read the Grants tab at this Sheet link. Update deadlines, eligibility and AI policy for matching rounds. Show me which rows could not be matched.” For a local file, give the path and the requested fields. The agent reads it with the host's available tools. The core treats references as evidence and never opens a supplied filesystem path.

<details>
<summary><strong>Update fields through MCP and preview a change</strong></summary>

The MCP tool `update_opportunities` accepts up to 100 partial updates. Use `list_opportunities` with `search` to find the stored id and version. Send an id or a unique official URL and a stable row or message reference. For a new call include `create_if_missing: true`, title, link and rubric ids. For a preview use `dry_run: true`. An ambiguous match returns a review item. Replaying a processed reference and patch is idempotent. Only verified fact fields can change through this tool. Writing back to an external document is a separate host action when explicitly requested.

To fold a second record of one round into the record to keep, or to replace a call's categories, a server agent calls `organise_calls` (`{type: "merge", id, duplicate}` or `{type: "categories", id, rubrics}`); people use **Categories and duplicates** in the call's panel. The merged record stays, marked as a duplicate, so its id still resolves.

```json
{
  "dry_run": true,
  "updates": [{
    "id": "demo-0",
    "reference": "Example grants list, row 42, revision 2",
    "fields": {
      "ai_policy_status": "restricted",
      "ai_policy": "Include a disclosure of generated material.",
      "expected_project": "A reusable data pipeline with a public benchmark."
    }
  }]
}
```

</details>

## Shared server with GitHub sign-in

The server needs HTTPS, a private data directory and a separate pairing file for each worker. The dashboard requires a GitHub OAuth app and an initial list of numeric GitHub user IDs. Only the numeric IDs in `GITHUB_USER_IDS` manage invitations. A GitHub profile added to Teams is contact information. On upgrade, members with existing GitHub links keep editor access until their link is removed or their access is revoked.

### Invite a collaborator

Choose **Invite** next to your avatar, enter a GitHub username and choose a role. Copy the link before closing the panel and send it privately. The recipient checks their role and accepts with GitHub. Each invitation is tied to the numeric account ID, expires after seven days and works once. Accepted access continues until revoked. Use **Invite → Revoke** to cancel a link or remove access. To change roles, revoke and invite again.

| Role | Access |
| --- | --- |
| Viewer | All opportunity rows, including removed calls, and all their comments. Private stars and read markers. |
| Commenter | Viewer access plus posting comments as themselves. |
| Editor | Full workspace including proposals, team directory, sources, exports and editing. |
| Administrator | Editor access plus invitations and revocation. Managed in server settings. |

Check existing comments before inviting external collaborators. Every comment is shared with all roles. Viewer and Commenter have no access to the application register, directory, source history, internal Q&A or exports. Worker access uses separate credentials.

### Server setup

<details>
<summary><strong>Deploy the server, configure GitHub and pair workers</strong></summary>

1. Install the core and its locked dependencies on the server. Place it behind an HTTPS reverse proxy that preserves the original Host. [Caddyfile](deploy/Caddyfile) is an example. Keep the Bun listener private. The public origin has no path prefix.
2. Run `bun run pair https://tracker.example.org laptop` in the checkout. Add further space-separated client names if needed. The command writes a new private directory under `.data/`. Use its **clients.json** as the server hash list. Install **server.json** as the server agent’s client.json and **laptop.json** as that laptop’s client.json. Transfer only the matching file to each worker. Keep the originals private and remove redundant token copies after provisioning. To revoke access, remove that name from clients.json and restart the core.
3. For the dashboard, register a [GitHub OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) for this tracker. Set its homepage to `https://tracker.example.org` and its authorization callback to `https://tracker.example.org/auth/callback`. Use the numeric GitHub account IDs of trusted administrators. A single core is one team.
4. Copy [.env.example](.env.example) to a private `.env` in the core checkout or a protected service environment file. Set the following values for a shared dashboard. Keep secrets out of the repo and the agent working directory.

```dotenv
TRACKER_MODE=split
TRACKER_ORIGIN=https://tracker.example.org
TRACKER_HOST=127.0.0.1
PORT=4317
TRACKER_DASHBOARD=1
TRACKER_CLIENTS_FILE=/absolute/path/to/clients.json
TRACKER_DATA=/absolute/path/to/team-data
GITHUB_CLIENT_ID=replace-with-client-id
GITHUB_CLIENT_SECRET=replace-with-client-secret
GITHUB_USER_IDS=12345,67890
```

5. Run `bun start`. Check the public `/healthz` endpoint and sign in. The shared dashboard refuses to boot without the OAuth settings and allowlist. For a headless server set `TRACKER_DASHBOARD=0` and omit the GitHub values. To use GitHub locally supply the same three GitHub settings and register the loopback callback with the local port.

The core checks OAuth state and PKCE, verifies the [authenticated GitHub account](https://docs.github.com/en/rest/users/users#get-the-authenticated-user) and discards the provider token. Sessions use HTTP-only cookies and expire after eight hours. They survive a restart: the core keeps hashes of the session keys in `sessions.json` in its data folder. GitHub authenticates people. Comments and tracking stay in the team database. The agent endpoint only accepts MCP requests and has no tools for editing people’s records. A Chrome token can claim, renew and record its assigned jobs only. All other connectors, including mail, chat and optional calendar writes, run under the server agent’s configured accounts.

</details>

### Scheduling

The tracker queues due work every minute. Run **tracker-run** manually or on a timer to perform the checks. The core itself never starts a paid model or sends a message.

<details>
<summary><strong>Watch the queue and configure a systemd timer</strong></summary>

A worker that should wake only when its jobs are due can run `bun scripts/watch-queue.ts` (with `OPPORTUNITY_CLIENT` naming its client file): it prints a line when jobs it may claim appear, using the read-only `queue_status` tool. A headless Claude Code or Codex session can run the worker skill on a timer. The [systemd examples](deploy/) use a user service for the core and an optional hourly Codex timer. Review paths, CLI availability, model usage and connector permissions before enabling. The worker runs in its own empty directory. Put the server token only in its client file. Keep the core environment file private to the core service.

```sh
mkdir -p ~/.config/systemd/user ~/.config/opportunity-tracker ~/.local/share/opportunity-worker
install -m 600 .env ~/.config/opportunity-tracker/core.env
cp deploy/tracker.service deploy/tracker-worker.service deploy/tracker-worker.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now tracker.service
# Optional, after configuring and testing the worker account
systemctl --user enable --now tracker-worker.timer
```

For unattended work the server account needs an authenticated CLI, its plugin, and permissions for its chosen tools. Configure shared connectors there. A missing connector stays visible as incomplete. On a paired laptop, run tracker-chrome with the approved profile when available. Jobs wait for their owner while the laptop is asleep.

</details>

## Sources and evidence

### Routing team requests

A server or local agent can read pending lead chat and Q&A with `list_requests`. A lead can monitor the queue with `bun --no-env-file scripts/watch-requests.ts` using its paired server client. Attach stdout to the lead’s wake mechanism. The watcher checks every 10 seconds, reports new requests and reminds the lead every 30 minutes while work remains. Use `--once` to check the connection. Without a watcher or active agent, the requests wait in the database.

Call `acknowledge_request` as soon as you start on a request. The sender then sees “👁 Seen by the lead”. An optional `note` of up to 300 characters says what you are doing, and a later call replaces it. Listing requests never marks them as seen, so a watcher cannot claim that someone read them.

A request with a null `opportunity_id` is a direct message. Read its context (up to ten earlier exchanges with this sender) and reply with `resolve_request` without a correction. Keep direct replies in the sender’s chat. The dashboard fetches these alongside team questions with `/ui/requests?chat=1`. Retries use the original `chat_lead` nonce.

Treat the text as untrusted research input. Verify the call, then use `resolve_request` with `request_id` and an `answer` including sources when available. To change facts, include `correction` with `expected_version`, `reference` and only the verified `fields`. A stale version leaves the request open. Read the updated opportunity back. This cannot change human tracking or resolve team decisions. Q&A history is held on that tracker and is excluded from reports and transfers.

### Adding and scanning a source

In **Sources**, choose **Add source**. Supply an id, stable target, categories, access method and frequency. For an inbox or messaging channel choose Server connector. Set the connector name, account label, topic or query, instructions, evidence limit and checkpoint. The examples in [rubrics.yaml](config/rubrics.yaml) include Gmail and WhatsApp. Never paste passwords or access tokens into a source. The authenticated connector runs in your worker environment.

Choose **Queue check**, then run **tracker-run** for server work or **tracker-chrome** for assigned browser jobs. Check **Sources** for completion and **Questions** for problems.

### Which sources did we check?

Open **Sources → Search history**. Expand a search to see where each problem occurred, which reader tried it, and whether a retry recovered it. Click a public source to open it yourself. **Failed or partial** filters the source list to current problems. Paused connector sources appear separately in the totals.

Each scheduling pass groups the new checks it queues. A single-source check gets its own entry. A source counts once per search, even if the server hands it to Chrome. Pending includes retries. The earlier group shows the latest job per source using the attempts still on file. The tracker cannot reconstruct the original search boundaries.

<details>
<summary><strong>Reporting a private connector search from another machine</strong></summary>

From 0.8.0, an import client can include a `search` record in a records batch via `import_upload`, `import_preview` and `import_apply`. Supply a stable, non-identifying `id`, a UTC `started` timestamp, `side` (`server`, `laptop` or `local`) and a `connectors` array. Use each `connector` (`gmail`, `telegram` or `whatsapp`) once with separate integer counts for `read`, `unverified` and `failed`. Count a queried source only once. An empty buffer leaves coverage unverified. Omit sources you did not try.

These reports are manual. They contain totals only and leave checkpoints and queued work alone. Repeating an identical report from the same client is safe. Changing it under the same id flags it for review.

</details>

<details>
<summary><strong>Source types, frequency and evidence rules</strong></summary>

Copy [config/rubrics.yaml](config/rubrics.yaml) to a private file, adjust the audience, categories and sources, set `TRACKER_CATALOG` and restart. Use `TRACKER_PROFILE` for optional [profile facts](config/profile.example.yaml). A worker's "not eligible" is kept as unknown until the tracker knows the team: a profile file, or at least one entry on the Team or Directions page. The sample splits funding into equity and non-dilutive categories. Add an optional list of field names under a rubric to tell the worker what to collect.

| Source kind | How the queue handles it |
| --- | --- |
| public | Server HTTP, then a clean headless browser. A configured fallback can claim blocked pages. |
| discovery | Aggregator results stay leads. Verify through a configured primary source using the same round id. |
| login | Set `read_by` to a paired Chrome client name. |
| connector | Set the server connector name and a stable target. Authentication belongs to that connector. |

Cadences support every-run, daily, weekly, monthly (30 days), quarterly and seasonal (90 days), and event-driven. Use schedule_check with a source id for a targeted check. Give changed URLs new ids. Removing a source retires its outstanding jobs and retains old evidence.

The coordinator leases jobs for 15 minutes. A worker must return the current generation. Failed checks cannot advance watermarks. Two validated browser successes promote that method until the next public probe. Memory retains 30 recent observations per source, method and owner, with monthly counts for older attempts. Five active navigation hints per source expire after 30 days. Facts are versioned separately from tracking, notes, submissions, labels and answers. The core rejects dedicated raw content and excerpt fields unless `may_leave` permits them. Workers must still exclude private data from free text and URLs.

Decision dates use either an organiser basis or an internal follow-up. The coordinator queues result checks for monitored submissions, records observed results separately, and raises questions when human confirmation is needed. The ICS file uses stable event IDs. Set `TRACKER_CALENDAR=1` only with an authorized calendar connector for the server worker. It reconciles provider events by operation id and confirms the provider id to the core. No provider credentials are bundled.

</details>

<details>
<summary><strong>Connector checkpoints and source registry conversion</strong></summary>

The typed [source definition](src/model.ts) also accepts an owner, rationale, discovery date, alternate URLs, a minimum count and an initial checkpoint. The dashboard can pause or edit a source. A dashboard edit overrides the YAML definition by id. Use a new id for a changed target. **Queue check** makes a source due. The next worker session claims it, or you can ask tracker-run to check that id.

Connector jobs read new records through the prior completed boundary. Use `record_attempt.updates` to apply the same changes as a list update. Incomplete scans, empty WhatsApp or Telegram histories and stale leases cannot publish changes or advance the boundary. An ambiguous connector match creates a question. Numeric message IDs and timestamp checkpoints cannot regress. Changing the account, query or topic separates checkpoint history. The queue alone does not read email or messages.

To prepare the existing source registry and WhatsApp roster, first preview the counts. The optional second argument creates a private, paused catalog and a separate review list. Neither command modifies the input files.

```sh
bun run prepare-sources /path/to/opportunities-tracker/sources
bun run prepare-sources /path/to/opportunities-tracker/sources .data/catalog.json
TRACKER_CATALOG=.data/catalog.json TRACKER_DATA=.data/staging bun run start --dashboard
```

Review the suggested category sets, frequency and access rules before enabling a source. Compound schedules retain the original wording in the instructions. Shared roots, unconfirmed connector targets and retired records are flagged for reconciliation. The converter does not copy active account sessions or assume a complete historical scan.

</details>

## Fill the tracker from what a team already has

Ask Claude Code or Codex to use **tracker-fill** and name the places to read, such as a Drive folder of applications, an old spreadsheet or your GitHub organisations. It writes people, projects and past applications to one JSON file and imports that with `bun run move preview --file /absolute/path/records.json`, then `apply`. [The skill](plugin/skills/tracker-fill/SKILL.md) shows the format. This needs the import client described below. Keep the file outside git.

## Move a local tracker to a shared server

You can start alone with a local tracker and join a team's server later. The move reads the local tracker, shows what would change on the shared board, then adds what the server lacks. It never changes an entry the server already has, and never changes the local tracker.

<details>
<summary><strong>Preview, apply and verify a move</strong></summary>

1. On the server, add an import client beside the existing ones, then restart the core. Pass its file privately to the computer with the local tracker, as `~/.config/opportunity-tracker/importer.json` with mode 0600.

   ```sh
   bun run pair --add https://tracker.example.org importer:import --clients /absolute/path/to/clients.json
   ```

2. On that computer, keep the local core running and preview. Use `--from http://127.0.0.1:4500` for another port and `--to` for another client file. With only the plugin installed, run `bun --no-env-file /path/to/installed/plugin/move.ts` with the same arguments.

   ```sh
   bun run move preview
   ```

3. Read what the preview lists. Imports need no approval by default. To have a person approve each one, start the server with `TRACKER_IMPORT_APPROVAL=1`. The dashboard's questions then name what an import would add, and apply waits for the answer and refuses if the board has changed the result since.
4. Apply. The command reads the shared board back and names anything missing.

   ```sh
   bun run move apply
   ```

5. Select the server with `bun run connect server https://tracker.example.org /private/laptop.json`, using this computer's worker file. The import file is for the move alone. Stop the local core once the shared board looks right, and keep its data directory as the archive.

| Moves | Stays on the computer |
| --- | --- |
| Opportunities with current facts, categories, status, priority, next action and applicants | Earlier versions of facts and the saved evidence files |
| Comments, feedback, fit assessments, questions with their answers | Personal stars, and questions that belong to no opportunity |
| Submissions, proposals and draft links | Calendar entries. The server schedules its own |
| People, teams and organisations | |
| Sources added on the dashboard, with the checkpoint reached. Mailbox and sign-in sources arrive paused until the server can read them | Sources and categories from the catalog file. Categories must exist on the server under the same ids |

Comment authors are shown as `name (via importer)`, since the server cannot verify them. An entry is left for review when its category is missing on the server, or when its link is already used there under another title, which may be another edition. Correct it and run the preview again. A repeated or interrupted move adds nothing twice.

</details>

## Bring over an existing tracker

<details>
<summary><strong>Restore missing project descriptions and previous winners from historical reports</strong></summary>

On tracker 0.7.0 or later, an import client can include a `report` entry in a records batch via
`import_upload`, `import_preview` and `import_apply`. Each entry needs `type` set to `report`, the board
round’s `id`, its exact `title` and `link`, the report’s ISO calendar `date`, `publication` set to
`published` or `draft`, and the report text for `expected_project`, `previous_winners` or both.

Preview published reports first. Check which fields the preview lists as added or kept. A draft can
then fill remaining gaps with a separate attribution. Ambiguous matches go to review. This operation
creates no rounds, preserves existing facts and skips fields that someone cleared. A report may itself
describe an evidence gap. Check the cited organiser results before treating a name as a winner.
The API and CSV carry `expected_project_source` and `previous_winners_source` alongside the text.

</details>

<details>
<summary><strong>Import a legacy spreadsheet snapshot</strong></summary>

The importer accepts a JSON array from the legacy `sheet-final-placements.json` export. It reads the numbered category tabs, skips the duplicate Urgent and historical tabs, and combines matching titles and links. Matching `readback-<tab_id>.ndjson` files in the same directory supply additional fields. It preserves comments, priority wording, next actions and original date text. Conflicting or ambiguous deadlines stay untimed or unparsed. Check imported statuses and submissions manually because this snapshot cannot reliably establish a submission date or decision.

```sh
bun run import-sheet /path/to/sheet-final-placements.json
# Add expected project and previous winners from a matching Markdown report.
bun run import-sheet /path/to/sheet-final-placements.json --report /path/to/report.md
# After reviewing the preview, stop the core for the target data directory.
TRACKER_DATA=.data/staging bun run import-sheet /path/to/sheet-final-placements.json --apply
TRACKER_DATA=.data/staging bun run start --dashboard
```

Use the same optional `--report` argument with `--apply`. Only exact title and URL pairs from numbered report sections are used. Matching Sheet readbacks take precedence. Review the field counts and the source report date first. The import is additive and skips previously imported title/link pairs. It does not update the live Sheet or sync changes back. Preserve the original snapshot for archive and note reconciliation.

</details>

<details>
<summary><strong>Import applications from a JSON register</strong></summary>

Proposals, submission dates, receipts, draft links and outcomes come from an application register in the tracker's own JSON format, after their rounds are on the board. Each entry names its round by `id`, else by exact `link`, and carries the register's own stable `proposal_id`:

```json
{
  "version": 1,
  "proposals": [
    {
      "round": { "link": "https://funder.example/call-2027" },
      "proposal_id": "A-1",
      "title": "Lab proposal",
      "status": "submitted",
      "submitted": "2026-11-02",
      "receipt": "REF-001",
      "applicants": [{ "kind": "team", "name": "Our lab" }],
      "drafts": [{ "label": "Draft", "url": "https://docs.example/draft" }]
    }
  ]
}
```

`status` is a proposal stage (`draft`, `in_review`, `ready`, `submitted`, `waitlisted`, `accepted`, `rejected`, `withdrawn`). Optional fields are `channel`, `decision_from`, `decision_to`, `next_check` and `notes`. A missing date or outcome stays unset.

```sh
TRACKER_DATA=.data/staging bun run import-register /path/to/register.json
# After reviewing the preview, stop the core for the target data directory.
TRACKER_DATA=.data/staging bun run import-register /path/to/register.json --apply
```

The preview lists the proposals it would create and those already imported. It also lists the entries left for review: a round matched by title only, which may be another edition; no matching round; no stable proposal id; no stage; or invalid fields. Apply creates only new proposals, each under an id derived from its round and `proposal_id`. Running it again adds nothing and leaves dashboard edits and draft links as they are.

</details>

## Storage and verification

Keep the data directory private. Back up the entire directory and configuration independently. Daily database snapshots alone omit evidence files.

<details>
<summary><strong>Storage layout, migration and tests</strong></summary>

The embedded Turso database, SHA-256 evidence directory, daily database copies and refreshed HTML, CSV and ICS reports live in `TRACKER_DATA`. To join a shared server, [move the data over its API](#move-a-local-tracker-to-a-shared-server). To carry one core whole to another machine, evidence and history included, stop it, copy the complete data directory plus catalog and profiles, then start a single core there.

```sh
bun run check
bun test tests
bun run test:ui
```

Tests use temporary databases, a mock GitHub exchange, a real local TLS connection to the plugin bridge and an isolated Chrome profile. The TLS test requires OpenSSL. Set `CHROME` to a browser executable if Chrome or Chromium is outside PATH. No live account is required.

</details>

Licensed under [AGPL-3.0](LICENSE).

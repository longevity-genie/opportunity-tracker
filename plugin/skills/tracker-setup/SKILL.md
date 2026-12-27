---
name: tracker-setup
description: Start the local opportunity dashboard, show the connected tracker, select a local port, switch Claude Code and Codex to a specified shared tracker server, or move a local tracker's data to that server.
---

Use tracker_connection to inspect the current MCP session. Report its local or split mode, demo flag, client role and dashboard link if enabled. No job claim is needed. If the user only wants to know where this session points, leave settings unchanged.

For explicit setup requests, use the bundled connect.ts two levels above this skill directory. Run it with `bun --no-env-file /absolute/path/to/plugin/connect.ts`. If a checkout is available, the equivalent is `bun run connect` from its root. The following arguments work with either command.

* `status` checks the destination for a new session. This works even if the host has not loaded the MCP tools.
* `local [port]` selects a running local tracker. Default is http://127.0.0.1:4317. If asked to start the dashboard, find the checkout with package.json and src/main.ts. Install dependencies with `bun install --frozen-lockfile` and start `bun run start --dashboard` there. Set PORT before starting for a custom port. Reuse an existing instance for the requested data. Keep a demo separate from the user's real tracker. For a headless core use `bun start`.
* `server https://tracker.example.org /absolute/path/to/paired.json` selects an HTTPS server. Use the user-specified origin and its matching private client file. The file defaults to ~/.config/opportunity-tracker/client.json. Never paste, display or solicit credentials in chat. The command checks the origin and live role before saving the target. A client with the installed plugin and Bun needs no checkout for this operation.
* For a new server, follow the split setup in README.md. Bind behind HTTPS. Configure the GitHub OAuth callback and numeric team allowlist for a shared dashboard. Use distinct paired files for the server worker and each Chrome worker. Keep the server worker and connector access on the server.

## Move a local tracker to a shared server

When the user has been working locally and joins a shared server, move the data before switching the target. If tracker_connection or `status` shows local data that is not a demo, offer this. Do not copy database files.

1. The move needs an import client file from whoever runs the server, by default at ~/.config/opportunity-tracker/importer.json. A worker's file is refused. If it is missing, tell the user which file to ask for. On the server it is minted with `bun run pair --add ORIGIN importer:import --clients FILE`. Never ask for its contents in chat.
2. Keep the local core running. Run `bun --no-env-file /absolute/path/to/plugin/move.ts preview`, with `--from http://127.0.0.1:PORT` and `--to FILE` if they differ from the defaults. This uploads a copy of the local data to that server for the preview, so confirm the destination with the user first. The board itself does not change.
3. Show the user the counts, everything left for review and what stays on the computer. An unknown category must be added to the server's catalog. A link used there under another title may be another edition, so ask instead of guessing. Fix these and preview again.
4. Do what the preview's last line says. Most servers ask for no approval, so go straight to `apply`. If the server is set to ask, a person approves the import on its dashboard. Never approve it for them.
5. Run the same command with `apply`. If it says the board changed since the approval, preview again. Report the read-back count and every entry it names as missing.
6. Then select the server with `server` and this computer's own worker file. Leave the local data directory in place as the archive. Sources that arrived paused need an account on the server, or this computer's Chrome worker as their reader, before they are resumed.

The move only adds. Run it again after an interruption, or for data added locally since.

## After switching

Both plugins use the saved default unless OPPORTUNITY_CLIENT pins that host to a client file. Leave a pinned worker on its own configuration. Restart the opportunities MCP connection after changing the default and check tracker_connection before writing. A running session stays pinned until reconnected. If reconnection needs a host restart, tell the user which target was verified and which session is still active.

The local and server roles can use tracker_context, list_opportunities and tracker-update. The browser role has connection info and assigned Chrome jobs only. The import role serves the move and imports, and cannot work the queue. Enable the host's Chrome integration there. Users open the dashboard in their browser and sign in with GitHub when required. An agent token does not sign in a human.

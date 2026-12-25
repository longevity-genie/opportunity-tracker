---
name: tracker-setup
description: Start the local opportunity dashboard, show the connected tracker, select a local port or switch Claude Code and Codex to a specified shared tracker server.
---

Use tracker_connection to inspect the current MCP session. Report its local or split mode, demo flag, client role and dashboard link if enabled. No job claim is needed. If the user only wants to know where this session points, leave settings unchanged.

For explicit setup requests, use the bundled connect.ts two levels above this skill directory. Run it with `bun --no-env-file /absolute/path/to/plugin/connect.ts`. If a checkout is available, the equivalent is `bun run connect` from its root. The following arguments work with either command.

* `status` checks the destination for a new session. This works even if the host has not loaded the MCP tools.
* `local [port]` selects a running local tracker. Default is http://127.0.0.1:4317. If asked to start the dashboard, find the checkout with package.json and src/main.ts. Install dependencies with `bun install --frozen-lockfile` and start `bun run start --dashboard` there. Set PORT before starting for a custom port. Reuse an existing instance for the requested data. Keep a demo separate from the user's real tracker. For a headless core use `bun start`.
* `server https://tracker.example.org /absolute/path/to/paired.json` selects an HTTPS server. Use the user-specified origin and its matching private client file. The file defaults to ~/.config/opportunity-tracker/client.json. Never paste, display or solicit credentials in chat. The command checks the origin and live role before saving the target. A client with the installed plugin and Bun needs no checkout for this operation.
* For a new server, follow the split setup in README.md. Bind behind HTTPS. Configure the GitHub OAuth callback and numeric team allowlist for a shared dashboard. Use distinct paired files for the server worker and each Chrome worker. Keep the server worker and connector access on the server.

Both plugins use the saved default unless OPPORTUNITY_CLIENT pins that host to a client file. Leave a pinned worker on its own configuration. Restart the opportunities MCP connection after changing the default and check tracker_connection before writing. A running session stays pinned until reconnected. If reconnection needs a host restart, tell the user which target was verified and which session is still active.

The local and server roles can use tracker_context, list_opportunities and tracker-update. The browser role has connection info and assigned Chrome jobs only. Enable the host's Chrome integration there. Users open the dashboard in their browser and sign in with GitHub when required. An agent token does not sign in a human.

# LEAD notes

Seated 2026-12-26. First-seating handoff in progress.

## The shared core on the server

- Running as a user service (unit in the account's systemd user config, copied from `deploy/tracker.service` with
  this clone's path), split mode, dashboard off, data and client files outside the clone, mode 0600.
- Origin: the server's sslip.io name, the default while the maintainer has not named a domain. Changing it means
  re-pairing (`bun run pair`) and a new OAuth callback.
- Paired clients: `server`, `laptop` (the name chrome uses; its client file reaches the laptop privately, never by
  git or the chat).
- Open, the maintainer's: the Caddy site block (root), a GitHub OAuth app and the sign-in allowlist before the
  dashboard is turned on; whether an existing board moves over. Default meanwhile: an empty board, headless.
- Not yet: a backup of the data directory before the first upgrade.

## Next

Handoff item 3 (the catalog's `fallback` routing to `laptop`) once a catalog exists; then ROADMAP milestone 1.

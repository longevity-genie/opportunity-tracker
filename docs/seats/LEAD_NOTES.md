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

## Plan and duties

- The plan is `docs/ROADMAP.md` (RM1–RM4 with states); the root `ROADMAP.md` is the handoff. The plan watcher reads it clean.
- Acting duties (no pm, no liaison): `milestones` (the `state` post, source `LEAD_STATE.md`), `upstream-index`
  (no npm driver in the kit: nothing to run; filed below once filing works).

## To file on the kit (unattended)

- `report-to-kit.py` finds no kit repository from this clone (no marketplace in its local or user settings; the
  plugin is enabled at user scope), and `--to` refuses the kit: both reports wait in the session scratchpad.
  1. The adoption retro (behavior, `adoption:`).
  2. upstream-index: no npm registry driver; the duty is assigned with nothing to run.

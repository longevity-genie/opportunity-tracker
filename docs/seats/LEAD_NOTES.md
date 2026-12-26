# LEAD notes

Seated 2026-12-26. First-seating handoff in progress.

## The shared core on the server

- Running as a user service (unit in the account's systemd user config, copied from `deploy/tracker.service` with
  this clone's path), split mode, dashboard off, data and client files outside the clone, mode 0600.
- Origin: the server's sslip.io name, the default while the maintainer has not named a domain. Changing it means
  re-pairing (`bun run pair`) and a new OAuth callback.
- Paired clients: `server`, `laptop` (the name chrome uses; its client file reaches the laptop privately, never by
  git or the chat).
- Open, the maintainer's: desk #268 (the Caddy site block, root; then the OAuth app and allowlist; whether an old
  board moves over). Default meanwhile: an empty board, headless.
- The runner's queue watcher (`scripts/watch-queue.ts`, read-only `queue_status`) is in its table and alive; it says
  unknown until the address answers.

## Next

RM1's own format, preview, apply and replay landed (e397e75); its adapter waits on desk #269. RM4 landed
(34d57e8, schema 3); the live database was backed up (schema 2) into the data folder's `backups/` before the upgrade.
Nothing unblocked is left in the plan: RM3 waits on desk #268, RM2 after it, RM1's adapter on desk #269.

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

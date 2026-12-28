# Decisions

The calls settled with the maintainer, one section each, `## Dn — the call (date)`, newest last: what
was decided, why, and the alternative it rejected. A call is never edited after the fact; a later one
that changes it says which it amends.

## D1 — Seats: lead and runner on the server, chrome in the maintainer's browser (2026-12-26)

Three seats. The lead builds and owns the plan; the runner works the search queue on the server, up to a clean
headless browser; chrome works on the maintainer's laptop, in their own Chrome, and catches up only what the server
failed. The maintainer: "server one tries everything up to headless chrome while mine can also do chrome control
and it can ask on which cases server one failed and catch up only failed cases unless i say explicitly something
else". Rejected: the lead running the server searches itself, and a pm or correspondence seat for now.

## D2 — The kit as an overlay (2026-12-26)

The seat table and team file are kept on the maintainer's desk and placed untracked; only the primings, the agent
rules and this record are committed. Rejected: tracked, which would load the kit in every clone and every
collaborator's sessions of a public repository.

## D3 — The lead pushes main directly (2026-12-26)

The lead commits and fast-forwards `main` with no pull requests; a branch only for an experimental alternative.
Models: the lead on Opus, the runner and chrome on Sonnet. Rejected: a branch and pull request per change.

## D4 — A local tracker joins a server through the API, add-only and approved (2026-12-27)

The maintainer: "people might use local version of the plugin, make some data and when moving it to client-server it
must be smooth", and "we need to be able to fill database and have exchange via api". A local tracker is exported as
records and merged into the server while it runs. The server's own entries win, a person approves the preview on the
dashboard, and a repeated move adds nothing twice. Rejected: copying the data directory, which needs shell access and
a stopped server and replaces the team's board instead of joining it.

## D5 — The chrome seat runs on Opus 5.6 (2026-12-27)

The maintainer, seating it: "let it be opus 5.6". Amends D3 for the chrome seat only; the lead and the runner keep
their models. Rejected: Sonnet, as D3 had it for this seat.

## D6 — Imports need no approval by default (2026-12-27)

The maintainer: "why the fuck should I approve everything, can we put no-approval mode by default with possibility to
change it? Also, approval question was useless anyways as it gave very little info". Amends D4, whose approval step
the seats had added and the maintainer had not asked for. An import only adds, and only an import client can send one.
`TRACKER_IMPORT_APPROVAL=1` turns approval on. Rejected: approval always on, which stops decided work until someone is there.

## D7 — Prioritize the deployed client–server workflow (2026-12-28)

The team already uses a shared server. Focus development and hands-on verification on the path from
the plugin and workers to the shared board. Maintain standalone support in parallel, keep automated
checks for both modes and rely on colleagues for lower-priority standalone trials as they are available.
The maintainer has time to test one workflow. We rejected putting standalone onboarding first or
requiring a second manual pass before client–server work can proceed.

## D8 — Two leads and two workers on one tracker (2026-12-28)

Amends D1. The server lead and runner keep the shared core and scheduled checks. The laptop has a
local lead for user requests, research and development, beside Chrome for the existing browser.
The maintainer: "I likve your idea to have 4 seats" and "YOu have more credtis so you do more work here".
The leads coordinate portable work by quota and access, with one owner at a time. The server lead keeps
deployment, backups and the kit pin. We rejected concentrating development on the server when quota
varies and expecting the browser worker to act as a second lead. The kit remains optional.

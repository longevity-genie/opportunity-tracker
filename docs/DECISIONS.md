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

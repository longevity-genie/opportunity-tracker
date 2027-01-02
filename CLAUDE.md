# Agent Guidelines — opportunity-tracker

A Bun service and Claude Code/Codex plugin that tracks a team's funding opportunities, evidence and applications; not a grant-writing tool.

`AGENTS.md` is a symlink to this file. If the two ever differ, that is a bug —
`ln -sf CLAUDE.md AGENTS.md`.

---

## Read these first, in this order

Obligatory. Read them yourself. **Do not delegate a document you are about to judge a design
against**: a subagent returns a summary, and a summary of a rule drops the qualifier the decision
turned on. Delegation is for finding things, never for deciding them.

1. **docs/ROADMAP.md** — the open milestones, in order; the root **ROADMAP.md** is the handoff and setup.
2. **docs/CHANGELOG.md** — what actually landed, newest first.
3. **docs/DECISIONS.md** — the calls settled with the maintainer, each with the alternative it
   rejected.

A charter, when the repository keeps one (a format or a schema, whose invariants outrank any plan),
goes first in this list and wins any conflict with a plan. A per-area reference is listed in §8, read
when the task touches its area.

Everything below is self-contained: no rule here requires following a link to know what you must
not do. Links carry positive detail only.

**The `.claude/` layer is part of this repository's contract.** Its skills, agents, commands and
hooks are named here, each with a line saying what it is for, or they are found by accident. Where
a skill is the canonical copy of a procedure, this file says so in one line and does not restate it.
None existed when this file was written.

Sessions that take a standing role (a seat) all load this file; each seat's own priming lives under
`docs/seats/`, and the seats kit runs them.

---

## 1. When rules conflict: ask, never infer

When two rules conflict (this file against a sibling repository's, against the person's global
preferences, a rule against what the code does), stop and ask. Do not pick the one that looks
better, do not synthesise a compromise, do not silently follow the more specific file. A conflict
between two live rules is almost always a real difference in what the repositories are, and
inferring which applies here is the guess that produces a rule nobody agreed to.

1. **Survey first, ask second.** Read both rules whole and find out why each side holds its
   version. A question that does not carry the reason cannot be answered.
2. **One question per conflict, batched**, never dripped. Each gets two to four concrete options.
3. **Each option states its cost**: what breaks, what it forces elsewhere, which rule it
   contradicts.
4. **Recommend one, and say so.**
5. **Record the answer where it will be read again**: the rule into its section below, the reason
   into §9 in the maintainer's own words, the call into `docs/DECISIONS.md` with the alternative it
   rejected. An answer not written down gets asked again.

A conflict with the charter is not a question: the charter wins.

**Adopting this file is such a moment.** It was laid by the seats kit's `bin/init.py`, and the
sections marked "Not yet written" have more than one right answer. The questions to ask before the
first change: the build, run and test commands; the layout beyond `docs/`; the dependency tier the
code may carry; whether consumers report to this repository (then it keeps a consumer inbox,
which the kit's triage role runs) and which repositories it consumes; whether a `git pull` into it
can break a user's install (then a STOP banner goes at the very top of this file, with the
sentence to hand the person); the sibling repositories, read-only unless the task targets them.

---

## 2. Non-negotiables

Read the whole list before the first edit. The reason follows each rule, because a rule without its
reason gets argued away at 2 a.m.

- **Never claim a test would have caught a bug without running it against the buggy code** and
  watching it fail. A new test is checked by breaking the code it guards.
- **Never silently fall back when the primary input is missing.** Refuse, or say loudly what was
  substituted: the person cannot see that the source differs.
- **Never fill a value from the same source that checks it.** The check then compares a source with
  itself and agrees perfectly, and the value moves from honestly unverified to apparently verified.
  A lookup reports, the person decides, the check checks; a refusal a tool prints is kept verbatim.
- **Never collapse unknown into yes or no.** A check that could not run is not a check that passed;
  a timeout is not a negative answer. Unknown is said as unknown.
- **Never read a reproducible result as a correct one.** A digest match, a strict mode, a
  reproducible build say the bytes came out the same, not that they mean what was intended.
- **Never commit a placeholder path or a made-up example value.** It proves nothing and outlives
  the session that invented it.
- **Never commit large data.** Anything over about 5 MB that must travel goes through Git LFS; a
  large blob in history is very hard to remove afterwards.
- **Never track `.leak_words` or `.leak_allow`.** They name everything the leak gate protects
  (copy `.leak_words.template` to `.leak_words` and fill it; the kit's `bin/leak-gate.sh install`
  turns the gate on). Never commit with `--no-verify`.
- **Git: commit as you go**, one coherent block per commit: a behaviour with its test, doc and
  changelog line. No conventional-commit prefixes. Stage explicit paths, never `git add -A` or
  `git add .`: they sweep in secrets, editor swap files and junk. Local branches are free to create
  and switch. No push, tags, releases, branch deletion or history rewriting: those are the
  maintainer's, unless a seat's priming grants one in writing, by name. Never `git stash drop` or
  `git stash clear`, even on request.

---

## 3. Layout

```
src/         the core: model, store, migrations, coordinator (jobs, evidence), MCP and HTTP server, auth
web/         the dashboard (Tabulator board, forms, table controls)
plugin/      the Claude Code and Codex plugin: MCP bridge, connect.ts, skills tracker-run, tracker-chrome,
             tracker-setup, tracker-update, tracker-fill
config/      shared rubrics and the example profile; a team's real catalog and profile stay outside git
scripts/     build, UI test, pairing, source preparation
tests/       bun tests on synthetic fixtures
deploy/      the shared-server deployment
docs/        markdown (seats' primings under docs/seats/), except the root files named in §6
.data/       local databases (demo and tracker); never committed
```

---

## 4. Build, run, test

Bun 1.4 or newer; the tests need OpenSSL; the UI test needs Chrome or Chromium on PATH (or `CHROME`).

| Command | What it does |
|---|---|
| `bun install --frozen-lockfile` | dependencies, exactly as locked |
| `bun run check` | type check (`tsc --noEmit`) |
| `bun test tests` | the test suite |
| `bun run test:ui` | desktop and mobile browser checks |
| `bun run build` | bundle the dashboard into `dist/` |
| `bun run demo` | the demo board on 127.0.0.1:4317, data in `.data/demo` |
| `bun run start --dashboard` | a persistent local board, data in `.data/tracker` |
| `bun run connect status` | which tracker the plugin talks to (local, demo or a server) |
| `bun run format` | prettier over the sources |

Run `check` and `test` before every commit that touches code. Storage changes get a new migration and an
upgrade test from an existing database. Test inputs stay synthetic: never a real call, applicant or message.

**Run the commands yourself** rather than telling the person to run them, except where a command
needs an interactive terminal: then hand over the exact line.

Prioritize the deployed client–server workflow for hands-on checks. Keep standalone support and its
automated coverage in parallel. Colleagues can test standalone use as time permits. The maintainer
does not need to repeat the same checks in both modes.

---

## 5. Code and tests

- **A result that can be unknown says so.** Yes, no and unknown are three answers; when "no" has
  kinds (a refusal, a timeout, a crash, a malformed input), the answer carries which.
- **Ordering is load-bearing** wherever bytes are hashed, compared or shipped: never emit in the
  order of a set or a map without a stable sort.
- **Aggregate a warning raised in a loop**: by reason, once, with a count.
- **Timestamps are stored as ISO-8601 UTC** and shown in local time.
- **A deprecation warning in code you touched is a blocker**: the API moved; fix it, and the rule
  here, so the pattern does not return.
- **Internals are free to change; the contract is not.** The public API, the shape of what is
  written or sent and the command line change only on purpose, and with a version.
- **Tests run the real code path on real data** and compute the expected values from the fixture
  at run time. Never mock the transformation under test. Assert relationships (set equality, sums,
  round trips) over existence or counts, and cover the edges: empty, null, a boundary, malformed
  input.

---

## 6. Docs and their lifecycle

- **All markdown goes in `docs/`**, except this file, `README.md`, `ROADMAP.md` (kept at the root, where the README links it) and the plugin's own `plugin/README.md` and `plugin/skills/*/SKILL.md`. Every file under `docs/` is
  named in UPPER_SNAKE; directories stay lowercase.
- **`docs/` is the ground truth.** This file repeats from it only what orients a reader, and every
  prohibition lives here in full: a "don't" behind a link does not get read.
- **`docs/ROADMAP.md` holds open work only**, the root `ROADMAP.md` the handoff. Done items leave it; the changelog says what landed.
- **`docs/CHANGELOG.md`** records what landed, newest first, in the same commit as the change,
  including a change made here to follow a repository this one consumes.
- **Update the affected docs in the same commit as the change**, never after.
- **Something that belongs to a repository this one consumes but does not own** is reported to
  that repository's inbox (its issues, or its consumer inbox), restated in its terms, never filed
  into its roadmap, and its repository is never edited or committed to. Our side of it goes into our
  changelog.
- **Before a pull request**, show `git diff <upstream>/main --stat HEAD` and
  `git log <upstream>/main..HEAD --oneline` and wait for approval. Files of one installation (local
  settings, local configs) stay out.
- **Prose is plain and honest.** Never describe a capability the repository does not have.

---

## 7. Self-correction

When outdated knowledge of an API causes a real failure, fix the code and the rule here (and the
affected `docs/`), so the next session does not repeat it. When the maintainer corrects a
preference, it goes into §9 in their words, with the reason.

## 8. References

What to read when the work needs it. Keep the rules a session must not break in the sections above, not only here.
One line each: the path, relative to this file, what it is for, and after `tags:` the roles or duties of the seats
kit's duty catalogue, `every` (every seat) or `subagent` (every subagent of a seat's session). The seats kit shows a
seat's session each reference tagged for it whole, at its start, and a subagent each tagged `subagent`; an untagged
one is only listed here. Keep the heading as it is: the kit finds the list by it.

- `docs/ROADMAP.md`: the open milestones, in order. tags: every
- `ROADMAP.md`: the handoff and setup on a new machine.
- `docs/CHANGELOG.md`: what landed, newest first.
- `docs/DECISIONS.md`: the calls settled with the maintainer, each with the alternative it rejected.

## 9. Learned

Append-only, one line each: the maintainer's preferences in their own words, and the facts of this
machine and this project that reading the code does not reveal.

- 2026-12-26, at the seats' adoption: the search is split between the server and the maintainer's own browser.
  "server one tries everything up to headless chrome while mine can also do chrome control and it can ask on which
  cases server one failed and catch up only failed cases unless i say explicitly something else"; the real browser is
  there "to avoid antibot" checks.
- 2026-12-27: decided work is finished without waiting for a yes, and no approval step is added that the maintainer
  did not ask for: "why the fuck should I approve everything", and "I told you to work autonomously as I would be
  sleeping, why the fuck you gate stuff on me".
- 2026-12-28: "I do not have time to test both" and "I would rather make client-server work smoothly in paralell having standalone support but its testabiity will be of lower priority and depend on other collegues".
- 2026-12-28: "We have to see previos winners, what their expects, eligibility and so on to make decision and not to tunnel-vision on actions which order is imposed by you and not reality".
- 2026-12-28: "we have to get rid of the words cutting in dashboard and allow wordwrap" so the decision columns remain readable.
- 2026-12-28: "YOu have more credtis so you do more work here" because quota varies across the two machines. "do not forget to regulary git pull and rebase as server makes its own changes as well".
- 2026-12-28, on automatic source failures in Questions, "HUMAN CAN NEVER GET THEM AND MAKE DECISIONS". Keep these in Sources. Ask for a decision only when a person can answer it.
- 2026-12-28, on Expected project, "what is filled gives no info about what they expect other than money-size". Describe the work, evidence and deliverables. Put the amount in Benefit.
- 2026-12-29, on credit offers, "if you described which services you get credits for (like credits for Kiro AI IDE) it would save my time". Explain the product and covered services in Benefit.
- 2026-12-29, on decisive rules, "if you made a highlighted direct quote I would 100% understand that it is what they demand and not your interpretation". Separate official wording from our assessment.
- 2027-01-01, on the dashboard's layout on phones and resized windows, "Do not fucking hardcore stuff screen differ a lot and it must be relative". Size with relative units and the available space, never fixed pixel widths or heights for one screen.

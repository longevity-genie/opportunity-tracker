import { expect, test } from "bun:test"
import { stages } from "../src/opportunity"
import { applicationChoices, applicationGroups, applied, chosenCall, linked, profileCard, proposalCards } from "../web/sections"

test("applications are grouped by where they stand, the nearest result first and undated ones last", () => {
  const p = (title: string, status: string, more = {}) => ({ title, status, ...more })
  const groups = applicationGroups([
    p("No date", "submitted"),
    p("Later", "submitted", { decision_from: "2027-01-01", decision_to: "2027-03-01" }),
    p("Sooner", "waitlisted", { decision_from: "2027-02-01" }),
    p("Old no", "rejected", { submitted: "2025-01-01" }),
    p("New no", "rejected", { submitted: "2026-01-01" }),
  ])
  expect(groups.map((g) => [g.title, g.items.map((x) => x.title)])).toEqual([
    ["Waiting for a result", ["Sooner", "Later", "No date"]],
    ["Not selected", ["New no", "Old no"]],
  ])
  // Every stage has a place, so no application can vanish from the page.
  const every = applicationGroups(stages.map((s) => p(s, s))).flatMap((g) => g.items.map((x) => x.status))
  expect(every.toSorted()).toEqual([...stages].toSorted())
})

test("a team card counts its own applications, by profile or by the same kind and name", () => {
  const by = (status: string, ...applicants: object[]) => ({ title: status, status, applicants })
  const mira = { id: "p1", kind: "member", name: "Mira" }
  const proposals = [
    by("submitted", { kind: "member", name: "Mira R.", profile_id: "p1" }),
    by("rejected", { kind: "member", name: "mira" }),
    by("accepted", { kind: "team", name: "Mira" }),
    by("accepted", { kind: "member", name: "Mira", profile_id: "someone-else" }),
  ]
  expect(applied(mira, proposals)).toEqual(["1 waiting for a result", "1 not selected"])
})

test("addresses in notes become links and the rest stays text", () => {
  expect(linked("See https://example.org/a?b=1&c=2. <b>x</b>")).toBe(
    'See <a href="https://example.org/a?b=1&amp;c=2" rel="noreferrer" target="_blank">example.org/a?b=1&amp;c=2</a>. &lt;b&gt;x&lt;/b&gt;',
  )
  expect(linked('https://example.org/"onclick="x javascript:alert(1)')).not.toMatch(
    /"onclick|href="javascript/,
  )
})

test("an application card shows what a win asks for and which facts lack a receipt", () => {
  const card = (more: object) =>
    proposalCards({ rows: [], proposals: [] } as any, undefined, [
      {
        id: "x",
        opportunity_id: "o",
        title: "Ours",
        status: "accepted",
        applicants: [],
        drafts: [],
        ...more,
      },
    ])
  const html = card({
    award: "EUR 100",
    conditions: "Attend",
    submitted_basis: "not_recorded",
    outcome_basis: "receipt",
    tasks: [
      { task: "Later", due: "2999-02-01" },
      { task: "Sooner", due: "2000-01-01" },
      { task: "Finished", done: true },
    ],
  })
  for (const part of ["EUR 100", "Attend", "Submission not recorded", "1 of 3 done", "was due 2000-01-01"])
    expect(html).toContain(part)
  expect(html).not.toContain("Result ")
  expect(html).not.toContain("Finished")
  expect(html.indexOf("Sooner")).toBeLessThan(html.indexOf("Later"))
  expect(card({})).not.toContain("To do")
})

test("a team card names its links and escapes their addresses", () => {
  const entry = { id: "p", kind: "member", name: "Ann", revision: 1, groups: [], rubrics: [] }
  const card = (links: object[]) =>
    profileCard({ ...entry, links } as any, { directory: [], proposals: [], rubrics: [] } as any)
  const html = card([
    { kind: "scholar", url: "https://scholar.google.com/citations?user=x&hl=en" },
    { kind: "other", url: 'https://example.org/"><b>' },
  ])
  expect(html).toContain('href="https://scholar.google.com/citations?user=x&amp;hl=en"')
  expect(html).toContain("Google Scholar ↗")
  expect(html).toContain("example.org ↗")
  expect(html).not.toContain('"><b>')
  expect(card([])).not.toContain("docs")
})

test("a new application can be for any call, a closed one included, found by its label, id or unique title", () => {
  const r = (id: string, title: string, expired = false) => ({ id, title, expired })
  const rows = [r("c", "Zeta prize", true), r("a", "Alpha fund"), r("b", "Alpha fund"), r("d", "Beta grant")]
  const choices = applicationChoices(rows)
  // Every call is offered exactly once, the open ones before the closed.
  expect(choices.map((c) => c.id).toSorted()).toEqual(rows.map((x) => x.id).toSorted())
  expect(choices.map((c) => c.closed)).toEqual([false, false, false, true])
  for (const c of choices) expect(chosenCall(rows, c.label)?.id).toBe(c.id)
  expect(chosenCall(rows, "c")?.id).toBe("c")
  expect(chosenCall(rows, " zeta PRIZE ")?.id).toBe("c")
  // Two calls of one title, or nothing typed, choose nothing.
  expect(chosenCall(rows, "Alpha fund")).toBeUndefined()
  expect(chosenCall(rows, "")).toBeUndefined()
  expect(chosenCall(rows, "Gamma")).toBeUndefined()
})

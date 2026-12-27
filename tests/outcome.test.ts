import { expect, test } from "bun:test"
import { exportRecords, importRecords } from "../src/transfer"
import { mutation } from "../src/model"
import { fixture, round } from "./fixture"

const won = {
  type: "proposal" as const,
  id: round.id,
  revision: 0,
  title: "Ours",
  status: "accepted" as const,
  applicants: [],
  drafts: [],
  submitted: "2026-11-01",
  submitted_basis: "reported" as const,
  outcome_basis: "receipt" as const,
  award: "€40,000",
  conditions: "Open-source licence; two reports",
  tasks: [
    { task: "Interim report", due: "2027-03-01" },
    { task: "Kick-off call", done: true },
  ],
}

test("a proposal keeps how its dates are known, the award, its conditions and tasks", () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "me")
  expect(() => c.change("me", { ...won, submitted_basis: "receipt" })).toThrow("needs the receipt")
  expect(() => c.change("me", { ...won, status: "submitted" })).toThrow("decided proposal")
  const id = c.change("me", won) as string
  const p = c.proposals().find((x) => x.id === id)!
  expect(p).toMatchObject({
    submitted_basis: "reported",
    outcome_basis: "receipt",
    award: "€40,000",
    conditions: "Open-source licence; two reports",
    tasks: won.tasks,
  })
  // An edit that does not send tasks keeps them; one that sends an empty list clears them.
  const { tasks, ...noTasks } = won
  c.change("me", { ...noTasks, proposal_id: id, revision: p.revision, notes: "Signed" })
  const kept = c.proposals().find((x) => x.id === id)!
  expect(kept.tasks).toEqual(tasks)
  c.change("me", { ...won, proposal_id: id, revision: kept.revision, tasks: [] })
  expect(c.proposals().find((x) => x.id === id)!.tasks).toEqual([])
})

test("outcome fields travel with a tracker's export into another one", () => {
  using a = fixture()
  using b = fixture()
  a.core.manual(round, "me")
  a.core.change("me", won)
  const records = exportRecords(a.core, 0, 50).records
  const run = importRecords(b.core, { name: "importer", role: "import" }, records, false)
  expect(run.summary.review).toBe(0)
  expect(b.core.proposals()).toMatchObject([
    { award: "€40,000", outcome_basis: "receipt", submitted_basis: "reported", tasks: won.tasks },
  ])
  // Sent again, the same proposal reads as unchanged.
  const again = importRecords(b.core, { name: "importer", role: "import" }, records, true)
  expect(again.summary.created + again.summary.kept).toBe(0)
})

test("a person's links are fields, kept by an edit that omits them, and carried in an export", () => {
  using a = fixture()
  using b = fixture()
  const links = [
    { kind: "github" as const, url: "https://github.com/someone" },
    { kind: "scholar" as const, url: "https://scholar.google.com/citations?user=x" },
  ]
  const id = a.core.change("me", {
    type: "profile",
    revision: 0,
    kind: "member",
    name: "Ann",
    groups: [],
    rubrics: [],
    links,
  }) as string
  expect(a.core.directory().find((p) => p.id === id)!.links).toEqual(links)
  a.core.change("me", {
    type: "profile",
    id,
    revision: 1,
    kind: "member",
    name: "Ann",
    groups: [],
    rubrics: [],
    affiliation: "Lab",
  })
  expect(a.core.directory().find((p) => p.id === id)!.links).toEqual(links)
  expect(() =>
    mutation.parse({
      type: "profile",
      id,
      revision: 2,
      kind: "member",
      name: "Ann",
      groups: [],
      rubrics: [],
      links: [{ kind: "github", url: "not a url" }],
    }),
  ).toThrow()
  importRecords(b.core, { name: "importer", role: "import" }, exportRecords(a.core, 0, 50).records, false)
  expect(b.core.directory().find((p) => p.name === "Ann")!.links).toEqual(links)
})

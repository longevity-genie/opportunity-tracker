import { expect, test } from "bun:test"
import { exportRecords, importRecords } from "../src/transfer"
import { fixture, round } from "./fixture"

function seed(c: ReturnType<typeof fixture>["core"]) {
  c.manual(round, "me")
  const ann = c.change("me", {
    type: "profile",
    revision: 0,
    kind: "member",
    name: "Ann",
    groups: [],
    rubrics: [],
  }) as string
  const direction = c.change("me", {
    type: "topic",
    revision: 0,
    kind: "direction",
    title: "Open sensors",
    summary: "Low-cost environmental sensing",
    rubrics: ["calls"],
    links: [{ kind: "person", id: ann }],
  }) as string
  const project = c.change("me", {
    type: "topic",
    revision: 0,
    kind: "project",
    title: "Harbour pilot",
    period: "2025",
    url: "https://example.org/pilot",
    rubrics: [],
    links: [
      { kind: "topic", id: direction },
      { kind: "opportunity", id: round.id },
      { kind: "person", id: ann },
    ],
  }) as string
  return { ann, direction, project }
}

test("directions and past projects are records linked to people, calls and each other", () => {
  using f = fixture()
  const c = f.core
  const { ann, direction, project } = seed(c)
  const topics = c.topics()
  expect(topics.map((t) => [t.kind, t.title])).toEqual([
    ["direction", "Open sensors"],
    ["project", "Harbour pilot"],
  ])
  expect(topics.find((t) => t.id === project)!.links).toEqual([
    { kind: "opportunity", id: round.id },
    { kind: "person", id: ann },
    { kind: "topic", id: direction },
  ])
  expect(() =>
    c.change("me", {
      type: "topic",
      revision: 0,
      kind: "project",
      title: "x",
      rubrics: [],
      links: [{ kind: "person", id: "nobody" }],
    }),
  ).toThrow("Unknown person")
  expect(() =>
    c.change("me", {
      type: "topic",
      id: direction,
      revision: 1,
      kind: "project",
      title: "x",
      rubrics: [],
      links: [],
    }),
  ).toThrow("cannot become")
  // Removing a person drops the links to them; removing a direction drops the links to it.
  const person = c.directory().find((p) => p.id === ann)!
  c.change("me", { type: "remove_profile", id: ann, revision: person.revision })
  c.change("me", { type: "remove_topic", id: direction, revision: 1 })
  expect(c.topics()).toMatchObject([{ id: project, links: [{ kind: "opportunity", id: round.id }] }])
})

test("topics travel with a tracker's export, links to things not there are dropped and said", () => {
  using a = fixture()
  using b = fixture()
  seed(a.core)
  const page = exportRecords(a.core, 0, 50)
  expect(page.counts.topics).toBe(2)
  const run = importRecords(b.core, { name: "importer", role: "import" }, page.records, false)
  expect(run.summary.review).toBe(0)
  expect(b.core.topics().map((t) => [t.title, t.links.length])).toEqual([
    ["Open sensors", 1],
    ["Harbour pilot", 3],
  ])
  expect(
    importRecords(b.core, { name: "importer", role: "import" }, page.records, true).summary.created,
  ).toBe(0)
  // Only the project, sent to an empty tracker: its links to a direction, a call and a person not there are dropped.
  using c = fixture()
  const lone = importRecords(
    c.core,
    { name: "importer", role: "import" },
    page.records.filter((r: any) => r.title === "Harbour pilot"),
    false,
  )
  expect(lone.results[0]).toMatchObject({
    status: "created",
    reason: "3 links or categories not here were left out",
  })
  expect(c.core.topics()[0].links).toEqual([])
})

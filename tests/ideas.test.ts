import { expect, test } from "bun:test"
import { around } from "../web/directions"
import { connect } from "../web/ideas"

const entries = [
  { id: "wear", title: "Parametric jewellery", text: "3D printed wearable forms" },
  { id: "glucose", title: "Glucose forecasting", text: "Small models on a watch" },
  { id: "genome", title: "Personal genomics", text: "Models that run locally" },
  { id: "sound", title: "Whale song forms", text: "Sound turned into printed objects" },
]

test("an idea finds the entries it shares words with, rare and title words first, and says which words", () => {
  const found = connect("A jewel that prints your glucose forecast", entries)
  expect(found[0].entry.id).toBe("glucose")
  expect(found[0].words).toEqual(["glucose", "forecast"])
  expect(found.map((f) => f.entry.id)).toContain("wear")
  expect(found.map((f) => f.entry.id)).not.toContain("genome")
  expect(connect("models", entries, 1)).toHaveLength(1)
  // Words every sentence has connect nothing, and neither does an empty idea.
  expect(connect("we would make a new project with this", entries)).toEqual([])
  expect(connect("  ", entries)).toEqual([])
  expect(connect("anything", [])).toEqual([])
})

test("a direction carries its projects' people and applications; a link counts from either side", () => {
  const topic = (id: string, kind: string, links: object[] = []) => ({ id, kind, title: id, links })
  const data = {
    topics: [
      topic("d", "direction", [{ kind: "person", id: "ann" }]),
      topic("p", "project", [
        { kind: "topic", id: "d" },
        { kind: "person", id: "bob" },
        { kind: "proposal", id: "won" },
      ]),
      topic("other", "project", [{ kind: "proposal", id: "lost" }]),
    ],
    directory: [{ id: "ann" }, { id: "bob" }, { id: "cy" }],
    proposals: [{ id: "won" }, { id: "lost" }],
    rows: [],
  } as any
  const ids = (list: Record<string, any>[]) => list.map((x) => x.id)
  const d = around(data.topics[0], data)
  expect([ids(d.topics), ids(d.people), ids(d.proposals)]).toEqual([["p"], ["ann", "bob"], ["won"]])
  const p = around(data.topics[1], data)
  expect([ids(p.topics), ids(p.people), ids(p.proposals)]).toEqual([["d"], ["bob"], ["won"]])
})

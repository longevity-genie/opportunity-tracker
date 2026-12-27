import { expect, test } from "bun:test"
import { fixture, round } from "./fixture"

const versions = (c: ReturnType<typeof fixture>["core"], id: string) =>
  c.get("SELECT count(*) AS n FROM opportunity_version WHERE opportunity_id=?", id)!.n

test("a re-read with the same facts adds no version; a changed fact does", () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "me")
  const before = versions(c, round.id)
  const version = c.board("me")[0].version
  f.advance(60)
  c.manual(round, "me")
  expect(versions(c, round.id)).toBe(before)
  expect(c.board("me")[0].version).toBe(version)
  c.manual({ ...round, fields: { ...round.fields, benefit: "Larger grant" } }, "me")
  expect(versions(c, round.id)).toBe(before + 1)
})

test("a round's changed time is its own read, not a later read of another round", () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "me")
  const first = c.board("me").find((r) => r.id === round.id)!.changed
  f.advance(120)
  c.manual({ ...round, id: "round-2", link: "https://example.org/two", title: "Round two" }, "me")
  const rows = c.board("me")
  expect(rows.find((r) => r.id === round.id)!.changed).toBe(first)
  expect(rows.find((r) => r.id === "round-2")!.changed > first).toBe(true)
})

import { expect, test } from "bun:test"
import { fixture, record, round, server } from "./fixture"

// Turso 0.8.4 gave every row the latest run's time when a subquery on run stood beside LEFT JOIN tracking. It showed
// only for rounds read by a worker: manual() did not trigger it.
test("a round read by a worker keeps its changed time when another round is read later", () => {
  using f = fixture()
  const c = f.core
  const other = { ...round, id: "other-round", link: "https://example.org/other-round" }
  const changed = (id: string) => c.board("me").find((r) => r.id === id)!.changed
  c.tick()
  c.observe(server, record(c.claim(server)!, { calls: [round, other] }))
  const first = changed(other.id)
  f.advance(60 * 24 * 40)
  c.tick()
  const reread = { ...round, fields: { ...round.fields, scope: "Changed scope" } }
  c.observe(server, record(c.claim(server)!, { calls: [reread] }))
  expect(changed(other.id)).toBe(first)
  expect(changed(round.id) > first).toBe(true)
})

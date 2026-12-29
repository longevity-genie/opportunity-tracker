import { expect, test } from "bun:test"
import { fixture, round } from "./fixture"

// Two records of one round folded into one, and a stray category dropped, through the change API.
function two() {
  const f = fixture()
  const c = f.core
  c.manual(round, "me")
  c.manual(
    {
      ...round,
      id: "round-dup",
      link: "https://example.org/copy",
      rubrics: ["calls"],
      fields: { deadline_date: "2026-12-20", eligibility: "Open to labs" },
    },
    "me",
  )
  const d = c.board("me").find((x) => x.id === "round-dup")!
  c.change("me", { type: "track", id: d.id, revision: d.revision, status: "applying", priority: 2, next_action: "Ask" })
  c.change("me", { type: "comment", id: d.id, body: "Note on the copy" })
  c.change("me", { type: "bookmark", id: d.id, saved: true })
  return c
}

test("merge moves team data, fills missing facts and marks the copy", () => {
  const c = two()
  const before = c.board("me").find((x) => x.id === "round-1")!
  c.change("me", { type: "merge", id: "round-1", duplicate: "round-dup" })
  const board = c.board("me")
  expect(board.some((x) => x.id === "round-dup")).toBe(false)
  const kept = board.find((x) => x.id === "round-1")!
  expect(kept.status).toBe("applying")
  expect(kept.priority).toBe(2)
  // A fact the kept round lacked is copied; its own deadline stays.
  expect(kept.eligibility).toBe("Open to labs")
  expect(kept.deadline_date).toBe(before.deadline_date)
  expect(c.get("SELECT count(*) n FROM note WHERE opportunity_id='round-1'")!.n).toBe(1)
  expect(c.get("SELECT count(*) n FROM bookmark WHERE opportunity_id='round-1'")!.n).toBe(1)
  const dup = c.get("SELECT state,duplicate_of FROM opportunity WHERE id='round-dup'")
  expect(dup).toMatchObject({ state: "duplicate", duplicate_of: "round-1" })
  expect(() => c.change("me", { type: "merge", id: "round-1", duplicate: "round-dup" })).toThrow()
  expect(() => c.change("me", { type: "merge", id: "round-1", duplicate: "round-1" })).toThrow()
})

test("merge keeps the kept round's own team fields", () => {
  const c = two()
  const k = c.board("me").find((x) => x.id === "round-1")!
  c.change("me", { type: "track", id: k.id, revision: k.revision, status: "conditional", priority: 0 })
  c.change("me", { type: "merge", id: "round-1", duplicate: "round-dup" })
  const kept = c.board("me").find((x) => x.id === "round-1")!
  expect(kept.status).toBe("conditional")
  expect(kept.priority).toBe(0)
  expect(kept.next_action).toBe("Ask")
})

test("categories replace a call's set and refuse an unknown one", () => {
  const c = two()
  c.change("me", { type: "categories", id: "round-1", rubrics: ["art"] })
  const ids = c.all("SELECT rubric_id FROM opportunity_rubric WHERE opportunity_id='round-1'").map((r) => r.rubric_id)
  expect(ids).toEqual(["art"])
  expect(() => c.change("me", { type: "categories", id: "round-1", rubrics: ["nope"] })).toThrow("Unknown category")
})

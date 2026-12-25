import { test, expect } from "bun:test"
import { applyImport, parseDeadline, preview } from "../src/import"
import { fixture } from "./fixture"
test("Sheet migration is idempotent and keeps notes, mixed dates and edits", () => {
  using f = fixture()
  const row = {
    row: 2,
    tab_id: 77,
    tab: "8. Science",
    title: "Grant",
    link: "https://example.org",
    deadline: "5 January 2027, 00:59 Europe/Bucharest",
    priority: "CONDITIONAL — HIGH",
    comment: " review this ",
    next_action: "Prepare.",
  }
  const plan = preview([row, { ...row, tab: "Urgent" }, { ...row, row: 5, deadline: "Rolling" }])
  expect(plan.summary).toMatchObject({
    rounds: 1,
    numbered: 2,
    conflictingDeadlines: 1,
    normalizedDeadlines: 0,
  })
  expect(applyImport(f.core, plan)).toBe(1)
  const r = f.core.board("alice")[0]
  expect(r).toMatchObject({ priority: 1, status: "conditional", comments: 1, deadline_date: null })
  f.core.change("alice", { type: "track", revision: r.revision, status: "applying", id: r.id })
  expect(applyImport(f.core, plan)).toBe(0)
  expect(f.core.board("alice")[0].status).toBe("applying")
  expect(f.core.detail(r.id).notes[0].body).toBe(row.comment)
  expect(parseDeadline(row.deadline)).toEqual({ deadline_utc: "2027-01-04T22:59:00Z" })
  expect(parseDeadline("5 January 2027, date only.")).toEqual({ deadline_date: "2027-01-05" })
  expect(parseDeadline("5 January 2027, 12:00 somewhere")).toEqual({})
})

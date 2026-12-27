import { expect, test } from "bun:test"
import { callStatus } from "../src/opportunity"
import { fixture, round } from "./fixture"

test("a call's status follows its furthest proposal while its own status is an early one", () => {
  expect(callStatus("new", [])).toEqual({ status: "new", source: "person" })
  expect(callStatus("new", ["rejected"])).toEqual({ status: "rejected", source: "proposals" })
  expect(callStatus("conditional", ["rejected", "withdrawn"])).toEqual({
    status: "rejected",
    source: "proposals",
  })
  expect(callStatus("new", ["withdrawn"])).toEqual({ status: "withdrawn", source: "proposals" })
  expect(callStatus("applying", ["draft", "rejected"])).toEqual({ status: "applying", source: "proposals" })
  expect(callStatus("new", ["rejected", "waitlisted"])).toEqual({ status: "submitted", source: "proposals" })
  expect(callStatus("new", ["submitted", "accepted"])).toEqual({ status: "accepted", source: "proposals" })
  // A submitted call follows its proposals once all are decided, and only then.
  expect(callStatus("submitted", ["rejected"])).toEqual({ status: "rejected", source: "proposals" })
  expect(callStatus("submitted", ["rejected", "accepted"])).toEqual({
    status: "accepted",
    source: "proposals",
  })
  expect(callStatus("submitted", ["rejected", "submitted"])).toEqual({
    status: "submitted",
    source: "person",
  })
  expect(callStatus("submitted", ["draft"])).toEqual({ status: "submitted", source: "person" })
  // A status the team set beyond the early ones stands, whatever the proposals say.
  expect(callStatus("passed", ["submitted"])).toEqual({ status: "passed", source: "person" })
  expect(callStatus("accepted", ["rejected"])).toEqual({ status: "accepted", source: "person" })
})

test("the board shows the call's status without writing it over the team's own", () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "me")
  c.change("me", {
    type: "proposal",
    id: round.id,
    revision: 0,
    title: "Ours",
    status: "rejected",
    applicants: [],
    drafts: [],
    submitted: "2026-11-01",
  })
  const r = c.board("me")[0]
  expect(r).toMatchObject({
    status: "new",
    call_status: "rejected",
    status_source: "proposals",
    actionable: false,
  })
  expect(c.get("SELECT status FROM tracking WHERE opportunity_id=?", round.id)?.status ?? "new").toBe("new")
  c.change("me", { type: "track", id: r.id, revision: r.revision, status: "passed" })
  expect(c.board("me")[0]).toMatchObject({ status: "passed", call_status: "passed", status_source: "person" })
})

test("the reason a call was turned down is kept, shown on the board and carried in an export", async () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "me")
  const r = c.board("me")[0]
  c.change("me", {
    type: "track",
    id: r.id,
    revision: r.revision,
    status: "passed",
    declined_reason: "Needs a US entity",
  })
  expect(c.board("me")[0]).toMatchObject({ status: "passed", declined_reason: "Needs a US entity" })
  const { exportRecords } = await import("../src/transfer")
  const rec = exportRecords(c, 0, 50).records.find((x: any) => x.id === round.id) as any
  expect(rec.tracking.declined_reason).toBe("Needs a US entity")
  // A later edit that does not mention it keeps it.
  const again = c.board("me")[0]
  c.change("me", { type: "track", id: again.id, revision: again.revision, status: "passed", priority: 2 })
  expect(c.board("me")[0].declined_reason).toBe("Needs a US entity")
})

test("a search is given the refused calls with their reasons, and how earlier proposals ended", () => {
  using f = fixture()
  const c = f.core
  const add = (n: number, track: Record<string, unknown>, comment?: string) => {
    const id = "call-" + n
    c.manual({ ...round, id, title: "Call " + n, link: "https://example.org/call/" + n }, "me")
    c.change("me", { type: "track", id, revision: 0, ...track } as any)
    if (comment) c.change("me", { type: "comment", id, body: comment })
    f.advance(1)
  }
  add(1, { status: "passed", declined_reason: "Needs relocation", condition: "Old note" })
  add(2, { status: "excluded", condition: "Needs co-funding" })
  add(3, { status: "passed" }, "No cash and no date")
  add(4, { status: "new", condition: "Check the age limit" })
  const propose = (id: string, title: string, status: string) =>
    c.change("me", { type: "proposal", id, revision: 0, title, status, applicants: [], drafts: [] } as any)
  propose("call-4", "Won one", "accepted")
  propose("call-4", "Lost one", "rejected")
  propose("call-4", "Still a draft", "draft")

  const e = c.experience()
  expect(e.turned_down.map((r) => [r.id, r.reason, r.comments])).toEqual([
    ["call-3", null, ["No cash and no date"]],
    ["call-2", "Needs co-funding", []],
    ["call-1", "Needs relocation", []],
  ])
  expect(e.decided_proposals.map((p) => [p.call, p.title, p.status]).sort()).toEqual([
    ["Call 4", "Lost one", "rejected"],
    ["Call 4", "Won one", "accepted"],
  ])
  const short = c.experience(1)
  expect(short.turned_down).toHaveLength(1)
  expect(short.turned_down_total).toBe(3)
  expect(short.decided_total).toBe(2)
})

test("the board carries the latest comment so a single one reads in its cell", () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "me")
  expect(c.board("me")[0]).toMatchObject({ comments: 0, last_comment: null })
  c.change("me", { type: "comment", id: round.id, body: "Ask the TTO first" })
  expect(c.board("me")[0]).toMatchObject({ comments: 1, last_comment: "Ask the TTO first" })
  c.change("me", { type: "comment", id: round.id, body: "TTO says yes" })
  expect(c.board("me")[0]).toMatchObject({ comments: 2, last_comment: "TTO says yes" })
})

test("the board lists upcoming calls by deadline, undated after them, expired calls last", () => {
  using f = fixture()
  const c = f.core
  const add = (id: string, deadline?: string) =>
    c.manual(
      {
        ...round,
        id,
        link: "https://example.org/" + id,
        title: id,
        fields: deadline ? { deadline_date: deadline, benefit: "x" } : { benefit: "x" },
      },
      "me",
    )
  add("past", "2026-12-01")
  add("undated")
  add("later", "2027-03-01")
  add("soon", "2026-12-28")
  expect(c.board("me").map((r) => r.id)).toEqual(["soon", "later", "undated", "past"])
  // A status edit does not move a row.
  const soon = c.board("me")[0]
  c.change("me", { type: "track", id: soon.id, revision: soon.revision, status: "submitted" })
  expect(c.board("me").map((r) => r.id)).toEqual(["soon", "later", "undated", "past"])
})

test("calls due the same day are ordered by priority, then by fit", () => {
  using f = fixture()
  const c = f.core
  for (const [id, deadline] of [
    ["low", "2027-01-10"],
    ["high", "2027-01-10"],
    ["unset", "2027-01-10"],
    ["earlier", "2027-01-09"],
  ])
    c.manual(
      {
        ...round,
        id,
        link: "https://example.org/" + id,
        title: id,
        fields: { deadline_date: deadline, benefit: "x" },
      },
      "me",
    )
  for (const [id, priority] of [
    ["low", 3],
    ["high", 0],
  ] as const) {
    const r = c.board("me").find((x) => x.id === id)!
    c.change("me", { type: "track", id, revision: r.revision, status: "new", priority })
  }
  expect(c.board("me").map((r) => r.id)).toEqual(["earlier", "high", "low", "unset"])
})

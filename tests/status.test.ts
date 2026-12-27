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

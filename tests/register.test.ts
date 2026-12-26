import { test, expect } from "bun:test"
import { applyRegister, previewRegister, proposalId } from "../src/register"
import { fixture, round } from "./fixture"

// Synthetic: two editions of one programme on the board, a register with two proposals for the same round,
// an entry naming the programme by title only, one with no stable id, and a submission with no date.
const lastYear = {
  ...round,
  id: "round-0",
  link: "https://example.org/call-2025",
  fields: { benefit: "Grant" },
}
const register = {
  version: 1,
  proposals: [
    {
      round: { link: "https://example.org/call/" },
      proposal_id: "A-1",
      title: "Lab proposal",
      status: "submitted",
      submitted: "2026-11-02",
      receipt: "REF-001",
      applicants: [{ kind: "team", name: "Test lab" }],
      drafts: [{ label: "Draft", url: "https://example.org/draft-a" }],
    },
    {
      round: { link: "https://example.org/call" },
      proposal_id: "A-2",
      title: "Consortium proposal",
      status: "submitted",
      drafts: [{ label: "Draft", url: "https://example.org/draft-b" }],
    },
    { round: { title: "Round  ONE" }, proposal_id: "A-3", title: "Which edition?", status: "draft" },
    { round: { id: "round-1" }, title: "No id", status: "draft" },
    {
      round: { id: "round-1" },
      proposal_id: "A-4",
      title: "Bad dates",
      status: "draft",
      submitted: "2026-01-01",
    },
    {
      round: { id: "round-1" },
      proposal_id: "A-5",
      title: "Bad kind",
      status: "draft",
      applicants: [{ kind: "x", name: "y" }],
    },
  ],
}

test("register preview matches by stable ids, lists editions for review and keeps unknowns unset", () => {
  using f = fixture()
  f.core.manual(round, "me")
  f.core.manual(lastYear, "me")
  const plan = previewRegister(f.core, register)
  expect(plan.summary).toMatchObject({
    entries: 6,
    create: 2,
    exists: 0,
    unresolved: 4,
    withoutSubmissionDate: 1,
  })
  expect(plan.planned.map((p) => p.round)).toEqual(["round-1", "round-1"])
  expect(new Set(plan.planned.map((p) => p.id)).size).toBe(2)
  const byTitle = plan.unresolved.find((u) => u.index === 2)!
  expect(byTitle.reason).toContain("title only")
  expect(byTitle.candidates.sort()).toEqual(["round-0", "round-1"])
  expect(plan.unresolved.map((u) => u.index).sort()).toEqual([2, 3, 4, 5])
  expect(plan.unresolved.find((u) => u.index === 5)!.reason).toStartWith("invalid")
  // A preview writes nothing.
  expect(f.core.proposals()).toHaveLength(0)
})

test("register apply and replay: two proposals on one round, manual edits kept, no duplicate links", () => {
  using f = fixture()
  f.core.manual(round, "me")
  f.core.manual(lastYear, "me")
  expect(applyRegister(f.core, previewRegister(f.core, register))).toBe(2)
  let proposals = f.core.proposals()
  expect(proposals.map((p) => p.opportunity_id)).toEqual(["round-1", "round-1"])
  const a = proposals.find((p) => p.id === proposalId("round-1", "A-1"))!
  const b = proposals.find((p) => p.id === proposalId("round-1", "A-2"))!
  expect(a).toMatchObject({ submitted: "2026-11-02", receipt: "REF-001", status: "submitted" })
  expect(b.submitted).toBeNull()
  expect(b.decision_from).toBeNull()
  // A person edits one proposal on the dashboard; the replay leaves it and adds nothing.
  f.core.change("alice", {
    type: "proposal",
    id: "round-1",
    proposal_id: b.id,
    revision: b.revision,
    title: b.title,
    status: "waitlisted",
    applicants: [],
    drafts: b.drafts,
    notes: "Heard back by phone",
  })
  const replay = previewRegister(f.core, register)
  expect(replay.summary).toMatchObject({ create: 0, exists: 2 })
  expect(applyRegister(f.core, replay)).toBe(0)
  proposals = f.core.proposals()
  expect(proposals).toHaveLength(2)
  expect(proposals.find((p) => p.id === b.id)).toMatchObject({
    status: "waitlisted",
    notes: "Heard back by phone",
  })
  expect(proposals.flatMap((p) => p.drafts)).toHaveLength(2)
  expect(f.core.all("SELECT * FROM draft")).toHaveLength(2)
})

import { test, expect } from "bun:test"
import { Database } from "bun:sqlite"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Tracker } from "../src/coordinator"
import { calendar } from "../src/report"
import { config, fixture, round } from "./fixture"

const proposal = (title: string, extra: Record<string, unknown> = {}) => ({
  type: "proposal" as const,
  id: "round-1",
  revision: 0,
  title,
  status: "submitted" as const,
  applicants: [],
  drafts: [],
  submitted: "2026-11-01",
  ...extra,
})

test("per-proposal reminders: resolving one proposal leaves its sibling's reminder and question", () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "me")
  const a = c.change(
    "alice",
    proposal("Lab", { decision_from: "2027-02-01", next_check: "2026-12-20" }),
  ) as string
  const b = c.change(
    "alice",
    proposal("Consortium", { decision_to: "2027-03-01", next_check: "2026-12-21" }),
  ) as string
  c.watch()
  const events = (id: string) =>
    c.all("SELECT kind,starts FROM calendar_event WHERE proposal_id=? AND state!='removed' ORDER BY kind", id)
  expect(events(a)).toEqual([
    { kind: "decision", starts: "2027-02-01" },
    { kind: "follow_up", starts: "2026-12-20" },
  ])
  expect(events(b)).toEqual([
    { kind: "decision", starts: "2027-03-01" },
    { kind: "follow_up", starts: "2026-12-21" },
  ])
  const open = (id: string) => c.all("SELECT * FROM open_question WHERE proposal_id=?", id)
  expect(open(a)).toHaveLength(1)
  expect(open(b)).toHaveLength(1)
  expect(calendar(c)).toContain("Expected decision — Round one — Lab")
  // Watching again changes nothing.
  c.watch()
  expect(c.all("SELECT * FROM calendar_event WHERE proposal_id IS NOT NULL")).toHaveLength(4)

  const old = c.proposals().find((p) => p.id === a)!
  c.change("bob", { ...proposal("Lab"), proposal_id: a, revision: old.revision, status: "rejected" })
  c.watch()
  expect(events(a)).toEqual([])
  expect(events(b)).toHaveLength(2)
  expect(open(a)).toHaveLength(0)
  expect(open(b)).toHaveLength(1)
  // The closed question keeps its history, answered by the outcome.
  const closed = c.all(
    "SELECT q.body,a.body AS answer,a.verdict FROM question q JOIN answer a ON a.question_id=q.id WHERE q.proposal_id=?",
    a,
  )
  expect(closed).toEqual([
    {
      body: expect.stringContaining("Check the result for Lab"),
      answer: "Outcome recorded: rejected (by bob)",
      verdict: "dismissed",
    },
  ])
  expect(calendar(c)).not.toContain("— Lab")
  expect(calendar(c)).toContain("— Consortium")
})

test("a version 2 database upgrades to the latest and keeps its proposals and questions", () => {
  const dir = mkdtempSync(join(tmpdir(), "tracker-"))
  try {
    const db = new Database(join(dir, "tracker.db"))
    db.exec(readFileSync(join(import.meta.dir, "../src/schema.sql"), "utf8"))
    db.exec(readFileSync(join(import.meta.dir, "../src/migrations/002.sql"), "utf8"))
    db.exec(`PRAGMA user_version=2;
 INSERT INTO audience(id,title,timezone) VALUES('team','Test lab','Europe/Bucharest');
 INSERT INTO opportunity(id,title,link,state) VALUES('round-1','Round one','https://example.org/call','confirmed');
 INSERT INTO proposal VALUES('p1','round-1','Kept','submitted','[]',NULL,'2026-11-01',NULL,NULL,NULL,NULL,NULL,1,'Ann','2026-11-01');
 INSERT INTO question(audience_id,opportunity_id,kind,body,raised_by,created) VALUES('team','round-1','result','Kept?','coordinator','2026-11-01');`)
    db.close()
    const core = new Tracker(dir, config)
    try {
      expect(core.get("PRAGMA user_version")?.user_version).toBe(15)
      expect(core.proposals()).toMatchObject([{ id: "p1", title: "Kept" }])
      expect(core.all("SELECT body,proposal_id FROM open_question")).toEqual([
        { body: "Kept?", proposal_id: null },
      ])
    } finally {
      core.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

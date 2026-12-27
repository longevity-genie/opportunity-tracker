import { expect, test } from "bun:test"
import { applyBatch, previewBatch, resolveReview, upload } from "../src/importapi"
import { exportRecords } from "../src/transfer"
import { fixture, round } from "./fixture"
import type { Actor } from "../src/model"

// A local tracker moving onto a shared server through the import batch: export, upload in chunks, preview,
// approval, apply, replay. Synthetic data only.
const importer: Actor = { name: "importer", role: "import" }

function localBoard(f: ReturnType<typeof fixture>) {
  const c = f.core
  c.manual(round, "me")
  c.change("me", {
    type: "topic",
    revision: 0,
    kind: "direction",
    title: "Open sensors",
    rubrics: [],
    links: [],
  })
  c.manual({ ...round, id: "round-2", link: "https://example.org/other", title: "Round two" }, "me")
  const r = c.board("me").find((x) => x.id === "round-1")!
  c.change("me", { type: "track", id: r.id, revision: r.revision, status: "applying", priority: 1 })
  c.change("me", { type: "comment", id: r.id, body: "Local note" })
  c.change("me", {
    type: "proposal",
    id: r.id,
    revision: 0,
    title: "Lab proposal",
    status: "submitted",
    applicants: [],
    drafts: [{ label: "Draft", url: "https://example.org/d" }],
    submitted: "2026-11-01",
  })
}

function exported(core: ReturnType<typeof fixture>["core"]) {
  const out: unknown[] = []
  for (let offset = 0; ;) {
    const page = exportRecords(core, offset, 1)
    out.push(...page.records)
    offset += page.records.length || 1
    if (offset >= page.total) break
  }
  return out as Record<string, unknown>[]
}

const approve = (core: ReturnType<typeof fixture>["core"]) => {
  const q = core.all("SELECT * FROM open_question WHERE raised_by='import' ORDER BY id DESC")[0]
  core.change("alice", { type: "answer", question: q.id, body: "ok", verdict: "approved" })
}

test("a local tracker moves onto the server: preview writes nothing, apply after approval, replay adds nothing", () => {
  using local = fixture()
  using server = fixture()
  server.core.importApproval = true
  localBoard(local)
  const records = exported(local.core)
  expect(records.length).toBeGreaterThanOrEqual(2)

  expect(() => upload(server.core, importer, { kind: "records", placements: [{}] })).toThrow("records only")
  const first = upload(server.core, importer, { kind: "records", records: records.slice(0, 1) })
  upload(server.core, importer, { batch: first.batch, records: records.slice(1) })
  expect(() => upload(server.core, importer, { batch: first.batch, kind: "sheet" })).toThrow("kind records")

  const p = previewBatch(server.core, importer, first.batch)
  expect(p.approval).toBe("waiting")
  // The question names what would change, not only how many.
  const asked = server.core.get("SELECT * FROM open_question WHERE raised_by='import'")!
  expect(asked.reason).toContain("New opportunities (2): ")
  for (const title of ["Round one", "Round two"]) expect(asked.reason).toContain(title)
  expect(asked.reason).toContain("New directions and projects (1): Open sensors")
  expect(server.core.board("alice")).toHaveLength(0)
  expect(server.core.proposals()).toHaveLength(0)
  expect(() => applyBatch(server.core, importer, first.batch)).toThrow("Waiting for approval")

  approve(server.core)
  const done = applyBatch(server.core, importer, first.batch)
  expect(done.already).toBe(false)
  const board = server.core.board("alice")
  expect(board.map((r) => r.title).sort()).toEqual(["Round one", "Round two"])
  const moved = board.find((r) => r.title === "Round one")!
  expect(moved).toMatchObject({ status: "applying", priority: 1, comments: 1 })
  expect(server.core.proposals()).toMatchObject([{ title: "Lab proposal", submitted: "2026-11-01" }])

  // The same export sent again: nothing new, and the server's edit since stays.
  server.core.change("alice", { type: "track", id: moved.id, revision: moved.revision, status: "submitted" })
  const again = upload(server.core, importer, { kind: "records", records })
  const p2 = previewBatch(server.core, importer, again.batch)
  expect(p2.summary).toMatchObject({ created: 0 })
  approve(server.core)
  applyBatch(server.core, importer, again.batch)
  expect(server.core.board("alice")).toHaveLength(2)
  expect(server.core.board("alice").find((r) => r.id === moved.id)!.status).toBe("submitted")
  expect(server.core.proposals()).toHaveLength(1)
  expect(server.core.all("SELECT * FROM draft")).toHaveLength(1)
})

test("apply refuses when the board changed the result after the approved preview", () => {
  using local = fixture()
  using server = fixture()
  server.core.importApproval = true
  localBoard(local)
  const records = exported(local.core)
  const b = upload(server.core, importer, { kind: "records", records })
  previewBatch(server.core, importer, b.batch)
  approve(server.core)
  // Someone adds one of the same rounds on the server before the move runs.
  server.core.manual(round, "alice")
  expect(() => applyBatch(server.core, importer, b.batch)).toThrow("preview again")
  expect(server.core.board("alice")).toHaveLength(1)
  // A fresh preview asks again, for the new result.
  previewBatch(server.core, importer, b.batch)
  const open = server.core.all("SELECT * FROM open_question WHERE raised_by='import'")
  expect(open).toHaveLength(1)
  approve(server.core)
  expect(applyBatch(server.core, importer, b.batch).already).toBe(false)
})

test("a new preview replaces a waiting one: only the current approval stays open", () => {
  using local = fixture()
  using server = fixture()
  server.core.importApproval = true
  localBoard(local)
  const b = upload(server.core, importer, { kind: "records", records: exported(local.core) })
  previewBatch(server.core, importer, b.batch)
  server.core.manual(round, "alice")
  previewBatch(server.core, importer, b.batch)
  const open = server.core.all("SELECT * FROM open_question WHERE raised_by='import'")
  expect(open).toHaveLength(1)
  expect(server.core.all("SELECT * FROM answer WHERE author='import'")).toMatchObject([
    { verdict: "dismissed", body: "Replaced by a newer preview of this batch" },
  ])
  approve(server.core)
  expect(applyBatch(server.core, importer, b.batch).already).toBe(false)
})

test("an entry set aside by an import is asked on the dashboard and settled by the answer", () => {
  for (const choice of ["same", "separate", "skip"] as const) {
    using local = fixture()
    using server = fixture()
    server.core.importApproval = true
    localBoard(local)
    // The server already has the same link under another title, found by its own read.
    server.core.manual({ ...round, id: "found-1", title: "Round one, as read" }, "server")
    const b = upload(server.core, importer, { kind: "records", records: exported(local.core) })
    previewBatch(server.core, importer, b.batch)
    approve(server.core)
    expect(applyBatch(server.core, importer, b.batch).summary!.review).toBe(1)
    const q = server.core.get("SELECT * FROM open_question WHERE raised_by='import-review'")!
    expect(q.body).toContain("Round one")
    expect(q.reason).toContain("Round one, as read")
    expect(server.core.get("SELECT * FROM import_review WHERE question_id=?", q.id)).toMatchObject({
      record_id: "round-1",
      candidates: JSON.stringify([{ id: "found-1", title: "Round one, as read" }]),
    })
    const body = choice === "same" ? "same:found-1" : choice
    server.core.change("alice", {
      type: "answer",
      question: q.id,
      body,
      verdict: choice === "skip" ? "dismissed" : "approved",
    })
    const outcome = resolveReview(server.core, q.id)
    const rows = server.core.board("alice")
    if (choice === "same") {
      expect(outcome).toStartWith("merged")
      expect(rows.filter((r) => r.link === round.link)).toHaveLength(1)
      expect(rows.find((r) => r.id === "found-1")).toMatchObject({
        status: "applying",
        priority: 1,
        comments: 1,
      })
    } else if (choice === "separate") {
      expect(outcome).toStartWith("created")
      expect(
        rows
          .filter((r) => r.link === round.link)
          .map((r) => r.id)
          .sort(),
      ).toEqual(["found-1", "round-1"])
    } else {
      expect(outcome).toBe("skipped")
      expect(rows.filter((r) => r.link === round.link)).toHaveLength(1)
      expect(rows.find((r) => r.id === "found-1")!.status).toBe("new")
    }
    expect(server.core.all("SELECT * FROM open_question WHERE raised_by='import-review'")).toHaveLength(0)
    expect(resolveReview(server.core, q.id)).toBeNull()
  }
})

test("by default an import needs no approval: no question, and a board that moved on is no obstacle", () => {
  using local = fixture()
  using server = fixture()
  localBoard(local)
  const records = exported(local.core)
  const b = upload(server.core, importer, { kind: "records", records })
  expect(previewBatch(server.core, importer, b.batch).approval).toBe("not_needed")
  expect(server.core.all("SELECT * FROM question")).toHaveLength(0)
  expect(server.core.board("alice")).toHaveLength(0)
  server.core.manual(round, "alice")
  expect(applyBatch(server.core, importer, b.batch).already).toBe(false)
  expect(server.core.board("alice")).toHaveLength(2)
})

test("changing the approval setting: a waiting question closes on apply, a no stands, turning it on asks", () => {
  using local = fixture()
  using server = fixture()
  localBoard(local)
  const c = server.core
  const records = exported(local.core)
  const open = () => c.all("SELECT * FROM open_question WHERE raised_by='import'")

  c.importApproval = true
  const declined = upload(c, importer, { kind: "records", records })
  previewBatch(c, importer, declined.batch)
  c.change("alice", { type: "answer", question: open()[0].id, body: "no", verdict: "declined" })
  const waiting = upload(c, importer, { kind: "records", records })
  previewBatch(c, importer, waiting.batch)
  expect(open()).toHaveLength(1)

  c.importApproval = false
  expect(() => applyBatch(c, importer, declined.batch)).toThrow("declined")
  const later = upload(c, importer, { kind: "records", records })
  expect(previewBatch(c, importer, later.batch).approval).toBe("not_needed")
  expect(applyBatch(c, importer, waiting.batch).applied).toBeGreaterThan(0)
  expect(open()).toHaveLength(0)

  // Previewed again while approval is off, so only the setting differs below, not the result.
  previewBatch(c, importer, later.batch)
  c.importApproval = true
  expect(() => applyBatch(c, importer, later.batch)).toThrow("Waiting for approval")
  expect(previewBatch(c, importer, later.batch).approval).toBe("waiting")
  expect(open()).toHaveLength(1)
})

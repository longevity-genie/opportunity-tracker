import { expect, test } from "bun:test"
import { applyBatch, previewBatch, upload } from "../src/importapi"
import { exportRecords } from "../src/transfer"
import { fixture, round } from "./fixture"
import type { Actor } from "../src/model"

// A local tracker moving onto a shared server through the import batch: export, upload in chunks, preview,
// approval, apply, replay. Synthetic data only.
const importer: Actor = { name: "importer", role: "import" }

function localBoard(f: ReturnType<typeof fixture>) {
  const c = f.core
  c.manual(round, "me")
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
  localBoard(local)
  const records = exported(local.core)
  expect(records.length).toBeGreaterThanOrEqual(2)

  expect(() => upload(server.core, importer, { kind: "records", placements: [{}] })).toThrow("records only")
  const first = upload(server.core, importer, { kind: "records", records: records.slice(0, 1) })
  upload(server.core, importer, { batch: first.batch, records: records.slice(1) })
  expect(() => upload(server.core, importer, { batch: first.batch, kind: "sheet" })).toThrow("kind records")

  const p = previewBatch(server.core, importer, first.batch)
  expect(p.approval).toBe("waiting")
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

import { expect, test } from "bun:test"
import { Auth, settings } from "../src/auth"
import { handler } from "../src/server"
import { applyBatch, previewBatch, upload } from "../src/importapi"
import { fixture } from "./fixture"
import type { Actor } from "../src/model"

// Synthetic: the old list's export shape, two placements of one round in two numbered tabs, one readback.
const placements = [
  {
    row: 2,
    tab_id: 77,
    tab: "8. Science",
    title: "Grant",
    link: "https://example.org/grant",
    deadline: "5 January 2027, date only.",
    priority: "HIGH",
    comment: "Keep this",
    next_action: "Prepare.",
  },
  {
    row: 3,
    tab_id: 78,
    tab: "8. Art",
    title: "Grant",
    link: "https://example.org/grant",
    priority: "HIGH",
  },
]
const readbacks = [
  {
    tab_id: 77,
    lines: [
      { row: 1, values: ["Opportunity title", "Link", "Benefit"] },
      { row: 2, values: ["Grant", "https://example.org/grant", "Up to 10k"] },
    ],
  },
]
const importer: Actor = { name: "importer", role: "import" }

const cfg = settings({
  TRACKER_MODE: "split",
  TRACKER_ORIGIN: "https://tracker.example.org",
  TRACKER_CLIENTS: JSON.stringify({
    server: "s".repeat(32),
    laptop: "l".repeat(32),
    importer: { sha256: "i".repeat(32), role: "import" },
  }),
})
const call = async (route: ReturnType<typeof handler>, token: string, method: string, params = {}) => {
  const res = await route(
    new Request(cfg.origin + "/mcp", {
      method: "POST",
      headers: {
        host: new URL(cfg.origin).host,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
      body: JSON.stringify({ id: 1, jsonrpc: "2.0", method, params }),
    }),
  )
  return (await res.json()) as any
}

test("roles are set per client; an import client gets import tools only and never works the queue", async () => {
  expect(() =>
    settings({
      TRACKER_MODE: "split",
      TRACKER_ORIGIN: "https://tracker.example.org",
      TRACKER_CLIENTS: JSON.stringify({ server: { sha256: "s".repeat(32), role: "browser" } }),
    }),
  ).toThrow("server role")
  using f = fixture()
  const route = handler(f.core, new Auth(cfg))
  const tools = async (token: string) =>
    (await call(route, token, "tools/list")).result.tools.map((t: any) => t.name).sort()
  expect(await tools("i".repeat(32))).toEqual(
    ["import_apply", "import_preview", "import_upload", "list_opportunities", "tracker_connection"].sort(),
  )
  const browser = await tools("l".repeat(32))
  expect(browser).not.toContain("list_opportunities")
  expect(browser).not.toContain("import_upload")
  expect(await tools("s".repeat(32))).not.toContain("import_apply")
  const context = await call(route, "s".repeat(32), "tools/call", { name: "tracker_context", arguments: {} })
  expect(JSON.parse(context.result.content[0].text)).toMatchObject({ turned_down: [], decided_total: 0 })
  f.core.tick()
  expect(f.core.claim(importer)).toBeNull()
  expect(f.core.pending(importer).open).toBe(0)
  const conn = await call(route, "i".repeat(32), "tools/call", { name: "tracker_connection", arguments: {} })
  expect(JSON.parse(conn.result.content[0].text)).toMatchObject({ role: "import", client: "importer" })
})

test("import over the API: chunks, preview, approval, apply, replay and dashboard edits kept", () => {
  using f = fixture()
  const c = f.core
  c.importApproval = true
  expect(() => upload(c, { name: "laptop", role: "browser" }, { placements })).toThrow()
  const first = upload(c, importer, { placements: placements.slice(0, 1), readbacks })
  upload(c, importer, { batch: first.batch, placements: placements.slice(1) })
  const p = previewBatch(c, importer, first.batch)
  expect(p.summary).toMatchObject({ rounds: 1, new_rounds: 1, already_imported: 0, conflicts_with_board: [] })
  expect(c.board("alice")).toHaveLength(0)
  expect(() => upload(c, importer, { batch: first.batch, placements })).toThrow("previewed")
  expect(() => applyBatch(c, importer, first.batch)).toThrow("Waiting for approval")
  expect(() => applyBatch(c, { name: "other", role: "import" }, first.batch)).toThrow("Unknown import batch")
  const q = c.all("SELECT * FROM open_question WHERE raised_by='import'")
  expect(q).toHaveLength(1)
  expect(q[0].body).toContain("1 new rounds")
  expect(q[0].reason).toContain("New opportunities (1): Grant")
  c.change("alice", {
    type: "answer",
    question: q[0].id,
    body: "Approved on the dashboard",
    verdict: "approved",
  })
  expect(applyBatch(c, importer, first.batch)).toMatchObject({ applied: 1, already: false })
  expect(applyBatch(c, importer, first.batch)).toMatchObject({ applied: 1, already: true })
  const row = c.board("alice")[0]
  expect(row).toMatchObject({
    priority: 1,
    status: "new",
    next_action: "Prepare.",
    comments: 1,
    benefit: "Up to 10k",
  })

  // Someone edits the round on the dashboard; a later batch of the same export adds nothing and keeps the edit.
  c.change("alice", { type: "track", id: row.id, revision: row.revision, status: "applying" })
  const again = upload(c, importer, { placements, readbacks })
  expect(previewBatch(c, importer, again.batch).summary).toMatchObject({ new_rounds: 0, already_imported: 1 })
  const q2 = c.all("SELECT * FROM open_question WHERE raised_by='import'")[0]
  c.change("alice", { type: "answer", question: q2.id, body: "ok", verdict: "approved" })
  expect(applyBatch(c, importer, again.batch).applied).toBe(0)
  expect(c.board("alice")).toHaveLength(1)
  expect(c.board("alice")[0].status).toBe("applying")
  expect(c.detail(row.id).notes).toHaveLength(1)

  // A declined preview never applies.
  const third = upload(c, importer, {
    placements: [{ ...placements[0], title: "Other", link: "https://example.org/o" }],
  })
  previewBatch(c, importer, third.batch)
  const q3 = c.all("SELECT * FROM open_question WHERE raised_by='import'")[0]
  c.change("alice", { type: "answer", question: q3.id, body: "no", verdict: "declined" })
  expect(() => applyBatch(c, importer, third.batch)).toThrow("declined")
  expect(c.board("alice")).toHaveLength(1)
})

test("read back: list_opportunities with changed_since returns only rounds changed after the cursor", async () => {
  using f = fixture()
  const c = f.core
  const route = handler(c, new Auth(cfg))
  const list = async (args: Record<string, unknown> = {}) =>
    JSON.parse(
      (await call(route, "i".repeat(32), "tools/call", { name: "list_opportunities", arguments: args }))
        .result.content[0].text,
    )
  const b = upload(c, importer, { placements })
  previewBatch(c, importer, b.batch)
  applyBatch(c, importer, b.batch)
  const all = await list()
  expect(all.total).toBe(1)
  expect(all.cursor).toBeTruthy()
  expect((await list({ changed_since: all.cursor })).total).toBe(0)
  f.advance(5)
  const row = c.board("alice")[0]
  c.change("alice", { type: "track", id: row.id, revision: row.revision, status: "applying" })
  const fresh = await list({ changed_since: all.cursor })
  expect(fresh.total).toBe(1)
  expect(fresh.rows[0].status).toBe("applying")
  expect(fresh.cursor > all.cursor).toBe(true)
})

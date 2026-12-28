import { expect, test } from "bun:test"
import { Database } from "bun:sqlite"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Tracker } from "../src/coordinator"
import { fixture, server, laptop, record, config } from "./fixture"
import { searchHistory } from "../src/searches"
import { applyBatch, previewBatch, upload } from "../src/importapi"

test("group queued sources once across retries and preserve the reader of each failed attempt", () => {
  using f = fixture()
  const c = f.core
  c.tick()
  const first = searchHistory(c).searches[0]
  expect(first).toMatchObject({ kind: "scheduled", queued: 2, attempted: 0, waiting: 2 })
  expect(first.sources.map((s) => s.id).sort()).toEqual(["login", "public"])
  const j = c.claim(server, false, "public")!
  c.observe(server, record(j, { outcome: "blocked", detail: "sensitive diagnostic" }))
  c.observe(server, record(j, { method: "headless", outcome: "login_wall" }))
  const pending = searchHistory(c).searches[0]
  expect(pending).toMatchObject({ attempted: 1, ok: 0, failed: 1, waiting: 2 })
  const browser = c.claim(laptop, true, "public")!
  c.observe(laptop, record(browser, { method: "browser" }))
  const recovered = searchHistory(c).searches[0]
  expect(recovered).toMatchObject({ attempted: 1, ok: 1, failed: 0, waiting: 1 })
  expect(
    recovered.sources.find((s) => s.id === "public")!.visits.map((v) => [v.side, v.method, v.outcome]),
  ).toEqual([
    ["server", "http", "blocked"],
    ["server", "headless", "login_wall"],
    ["browser", "browser", "ok"],
  ])
  expect(JSON.stringify(recovered)).not.toContain("sensitive diagnostic")
  const mailId = c.trigger("mail")
  expect(c.trigger("mail")).toBe(mailId)
  c.observe(server, record(c.claim(server, false, "mail"), { method: "connector", outcome: "partial" }))
  const searches = searchHistory(c).searches
  expect(searches.map((s) => s.kind)).toEqual(["single", "scheduled"])
  expect(searches[0]).toMatchObject({
    attempted: 1,
    partial: 1,
    failed: 0,
    sources: [{ url: null, visits: [{ side: "server", method: "gmail", outcome: "partial" }] }],
  })
  expect(JSON.stringify(searches)).not.toContain("gmail:label:")
  expect(searchHistory(c, searches[0].id).searches).toEqual([recovered])
})

test("private connector counts go through preview and replay without moving a checkpoint or claiming work", () => {
  using f = fixture()
  const c = f.core
  const by = { role: "import", name: "importer" } as const
  const summary = {
    type: "search",
    id: "catch-up",
    started: c.now(),
    side: "laptop",
    connectors: [
      { connector: "whatsapp", read: 1, unverified: 2, failed: 0 },
      { connector: "telegram", read: 4, unverified: 0, failed: 1 },
    ],
  }
  const send = (r: unknown) =>
    upload(c, by, { kind: "records", records: [r as Record<string, unknown>] }).batch
  const b = send(summary)
  expect(previewBatch(c, by, b).summary).toMatchObject({ created: 1 })
  expect(searchHistory(c).searches).toEqual([])
  applyBatch(c, by, b)
  expect(searchHistory(c).searches[0]).toMatchObject({
    kind: "reported",
    attempted: 8,
    side: "laptop",
    connectors: summary.connectors.toSorted((a, b) => a.connector.localeCompare(b.connector)),
  })
  expect(previewBatch(c, by, send(summary)).summary).toMatchObject({ unchanged: 1 })
  expect(previewBatch(c, by, send({ ...summary, side: "server" })).summary).toMatchObject({ review: 1 })
  for (const connectors of [
    [],
    [...summary.connectors, ...summary.connectors],
    [{ ...summary.connectors[0], read: -1 }],
    [{ ...summary.connectors[0], message: "private" }],
  ])
    expect(() => previewBatch(c, by, send({ ...summary, connectors }))).toThrow()
  expect(c.all("SELECT * FROM job")).toEqual([])
  expect(c.all("SELECT * FROM source_memory")).toEqual([])
})

test("schema 11 retains old attempts without inventing search boundaries and logs later retries", () => {
  const dir = mkdtempSync(join(tmpdir(), "tracker-upgrade-"))
  try {
    const db = new Database(join(dir, "tracker.db"))
    const load = (file: string) => db.exec(readFileSync(join(import.meta.dir, "../src", file), "utf8"))
    db.exec("BEGIN")
    load("schema.sql")
    for (let i = 2; i <= 11; i++) load("migrations/" + String(i).padStart(3, "0") + ".sql")
    const s = config.sources[0],
      at = "2026-12-01T10:00:00.000Z"
    db.run("INSERT INTO source(id,url,kind,cadence) VALUES(?,?,?,?)", [s.id, s.url, s.kind, s.cadence])
    db.run(
      "INSERT INTO job(kind,capability,owner,source_id,url,created,status) VALUES('read_source','public','server',?,?,?,'done')",
      [s.id, s.url, at],
    )
    db.run("INSERT INTO run(actor,started) VALUES('server',?)", [at])
    db.run(
      "INSERT INTO observation(run_id,source_id,url,method,job_id,actor,outcome,at) VALUES(1,?,?,'http',1,'server','ok',?)",
      [s.id, s.url, at],
    )
    db.exec("PRAGMA user_version=11;COMMIT")
    db.close()
    const c = new Tracker(dir, config)
    try {
      const history = searchHistory(c)
      expect(history.searches).toMatchObject([
        {
          kind: "earlier",
          started: null,
          attempted: 1,
          ok: 1,
          sources: [{ url: s.url, visits: [{ side: "service", method: "http", outcome: "ok", at }] }],
        },
      ])
      c.tick(true)
      expect(searchHistory(c).searches.map((r) => r.kind)).toEqual(["manual", "earlier"])
    } finally {
      c.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

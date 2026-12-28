import { expect, test } from "bun:test"
import { Database } from "bun:sqlite"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Tracker } from "../src/coordinator"
import { fixture, server, laptop, record, config } from "./fixture"
import { searchHistory } from "../src/searches"
import { applyBatch, previewBatch, upload } from "../src/importapi"

test("exhausted source checks stay in Sources and a sign-in request survives without a second question", () => {
  for (const outcome of ["blocked", "timeout", "partial", "session_expired", "expired lease"]) {
    using f = fixture()
    const c = f.core
    f.advance(60) // Start after local midnight so no next-day job is due during retries.
    const site = config.sources.find((s) => s.kind === "login")!
    const job = c.trigger(site.id)
    for (let i = 0; i < 4; i++) {
      const claim = c.claim(laptop, true, site.id)!
      expect(claim.job_id).toBe(job)
      if (outcome !== "expired lease") c.observe(laptop, record(claim, { method: "browser", outcome }))
      f.advance(21)
    }
    c.tick()
    expect(c.health().find((s) => s.source_id === site.id)).toMatchObject({ status: "gave_up" })
    const source = searchHistory(c)
      .searches.flatMap((b) => b.sources)
      .find((s) => s.id === site.id)!
    expect(source).toMatchObject({ title: site.title, url: site.url, status: "gave_up" })
    expect(source.visits.map((v) => v.outcome)).toEqual(
      outcome === "expired lease" ? [] : Array(4).fill(outcome),
    )
    expect(c.all("SELECT kind FROM question")).toEqual(
      outcome === "session_expired" ? [{ kind: "sign_in" }] : [],
    )
    const next = c.trigger(site.id)
    expect(next).not.toBe(job)
    expect(c.claim(laptop, true, site.id)!.job_id).toBe(next)
  }
})

test("upgrade from 12 retires only exact unanswered source notices and preserves history", () => {
  const dir = mkdtempSync(join(tmpdir(), "tracker-notices-"))
  try {
    const db = new Database(join(dir, "tracker.db"))
    const load = (file: string) => db.exec(readFileSync(join(import.meta.dir, "../src", file), "utf8"))
    db.exec("BEGIN")
    load("schema.sql")
    for (let i = 2; i <= 12; i++) load("migrations/" + String(i).padStart(3, "0") + ".sql")
    const site = config.sources[0],
      audience = config.audience,
      at = new Date().toISOString()
    db.run("INSERT INTO audience(id,title,timezone) VALUES(?,?,?)", [
      audience.id,
      audience.title,
      audience.timezone,
    ])
    db.run("INSERT INTO source(id,url,kind,cadence) VALUES(?,?,?,?)", [
      site.id,
      site.url,
      site.kind,
      site.cadence,
    ])
    db.run("INSERT INTO search_batch(started,kind) VALUES(?,'single')", [at])
    db.run(
      "INSERT INTO job(kind,capability,owner,source_id,url,created,status,gave_up_reason,search_id) VALUES('read_source','public','server',?,?,?,'gave_up','timeout',1)",
      [site.id, site.url, at],
    )
    db.run("INSERT INTO search_visit(job_id,side,method,outcome,at) VALUES(1,'server','http','timeout',?)", [
      at,
    ])
    const body = "Review " + site.id + " access or coverage"
    const notices = [
      ["coordinator", "other", body],
      ["owner", "other", body],
      ["coordinator", "sign_in", body],
      ["coordinator", "other", body + "?"],
      ["coordinator", "other", "Review missing access or coverage"],
      ["coordinator", "other", body],
    ]
    for (const [author, kind, title] of notices)
      db.run(
        "INSERT INTO question(audience_id,raised_by,kind,body,reason,created) VALUES(?,?,?,?,'timeout',?)",
        [audience.id, author, kind, title, at],
      )
    db.run("INSERT INTO answer(question_id,author,body,created) VALUES(?,'owner','Previously answered',?)", [
      notices.length,
      at,
    ])
    const before = db.query<Record<string, unknown>, []>("SELECT * FROM question ORDER BY id").all()
    const answers = db.query<Record<string, unknown>, []>("SELECT * FROM answer").all()
    db.exec("PRAGMA user_version=12;COMMIT")
    db.close()
    const c = new Tracker(dir, config)
    try {
      expect(c.all("SELECT * FROM open_question ORDER BY id")).toEqual(before.slice(1, -1))
      expect(c.all("SELECT * FROM question ORDER BY id")).toEqual(before)
      expect(c.all("SELECT * FROM answer")).toEqual(answers)
      expect(() =>
        c.change("owner", { type: "answer", question: 1, body: "Stale reply", verdict: "answered" }),
      ).toThrow("unavailable")
      expect(searchHistory(c).searches[0].sources[0]).toMatchObject({
        id: site.id,
        status: "gave_up",
        visits: [{ outcome: "timeout" }],
      })
      expect(c.all("PRAGMA foreign_key_check")).toEqual([])
    } finally {
      c.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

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

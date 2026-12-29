import { test, expect } from "bun:test"
import { existsSync } from "node:fs"
import { Database } from "bun:sqlite"
import { fixture, server, local, laptop, round, record, config } from "./fixture"
import { calendar, csv, report } from "../src/report"
import { Tracker } from "../src/coordinator"
import { catalogSchema } from "../src/model"

test("scope, offline browser handoff, lease expiration and stale writes", () => {
  using f = fixture()
  const c = f.core
  c.tick()
  // pending() counts what claim() finds and leases nothing: asking twice changes nothing.
  const before = { server: c.pending(server).open, laptop: c.pending(laptop).open }
  expect(before.server).toBeGreaterThan(0)
  expect(c.pending(server).open).toBe(before.server)
  expect(c.pending(server, true)).toEqual({ open: 0, waiting: 0, next_available: null })
  expect(c.pending({ role: "browser", name: "other" }).open).toBe(0)
  const j = c.claim(server)!,
    privateJob = c.claim(laptop)!
  expect(j.capability).toBe("public")
  expect(privateJob.capability).toBe("browser_session")
  expect(c.claim(server)).toBeNull()
  expect(c.pending(server).open).toBe(before.server - 1)
  expect(c.pending(laptop).open).toBe(before.laptop - 1)
  expect(c.claim({ role: "browser", name: "other" })).toBeNull()
  expect(() => c.observe(laptop, record(j))).toThrow()
  expect(c.observe(server, record(j, { outcome: "shell_only" })).next).toBe("headless")
  expect(c.observe(server, record(j, { method: "headless", outcome: "blocked" }))).toMatchObject({
    capability: "browser_session",
  })
  expect(c.claim(server)).toBeNull()
  const fallback = c.claim(laptop)!
  expect(fallback.job_id).toBe(j.job_id)
  expect(() => c.observe(laptop, record(fallback, { method: "browser", content: "private" }))).toThrow("Raw")
  expect(() => c.observe(laptop, record(fallback, { method: "browser", excerpt: "private" }))).toThrow(
    "Excerpt",
  )
  expect(() => c.observe(laptop, record(fallback, { method: "browser", validated: false }))).toThrow()
  f.advance(16)
  const retry = c.claim(laptop)!
  expect(retry.generation).toBe(fallback.generation + 1)
  expect(() => c.observe(laptop, record(fallback, { method: "browser" }))).toThrow("Lease")
  c.observe(laptop, record(retry, { method: "browser", calls: [round] }))
  expect(c.health().find((x) => x.source_id === "public")?.status).toBe("done")
  expect(c.board("person")).toHaveLength(1)
  expect(c.all("SELECT * FROM observation")).toHaveLength(3)
})
test("isolated server connectors, one local worker and identical output", () => {
  using f = fixture()
  const c = f.core
  const one = c.claim(local, true)!
  expect(one.source_id).toBe("login")
  c.observe(local, record(one, { method: "browser", outcome: "session_expired" }))
  expect(c.get("SELECT kind FROM open_question")?.kind).toBe("sign_in")
  c.trigger("mail")
  c.observe(local, record(c.claim(local), { calls: [round], cursor: "15" }))
  const mail = c.claim(server)!
  expect(mail.capability).toBe("personal_connector")
  expect(() => c.observe(server, record(mail, { method: "browser" }))).toThrow()
  c.observe(server, record(mail, { method: "connector", items: 0 }))
  expect(c.all("SELECT * FROM urgent")).toHaveLength(2)
  expect(c.board("a").filter((x) => x.urgent)).toHaveLength(1)
})
test("midnight in the audience timezone, elapsed timestamps and inclusive 21-day boundaries", () => {
  using f = fixture()
  const c = f.core
  for (const [id, date] of [
    ["today", "2026-12-24"],
    ["last", "2027-01-13"],
    ["later", "2027-01-14"],
  ])
    c.manual({ ...round, id, fields: { deadline_date: date } }, "owner")
  c.manual({ ...round, id: "elapsed", fields: { deadline_utc: "2026-12-24T21:29:00Z" } }, "owner")
  c.manual({ ...round, id: "tomorrow", fields: { deadline_utc: "2026-12-24T23:59:00Z" } }, "owner")
  const urgent = () =>
    c
      .board("a")
      .filter((x) => x.urgent)
      .map((x) => x.id)
      .sort()
  expect(urgent()).toEqual(["last", "today", "tomorrow"])
  f.advance(35)
  c.tick()
  expect(urgent()).toEqual(["last", "later", "tomorrow"])
  expect(
    c.all("SELECT DISTINCT opportunity_id FROM urgent ORDER BY opportunity_id").map((x) => x.opportunity_id),
  ).toEqual(urgent())
})
test("partial attempts preserve evidence and human work, complete snapshots merge fields", () => {
  using f = fixture()
  const c = f.core
  c.observe(server, record(c.claim(server), { cursor: "45", calls: [round] }))
  const [row] = c.board("alice")
  c.change("alice", { type: "bookmark", id: row.id, saved: true })
  c.change("bob", { type: "comment", id: row.id, body: " verbatim <script> " })
  c.change("alice", { type: "track", id: row.id, status: "applying", revision: 0, next_action: "Talk to Jo" })
  expect(() => c.change("bob", { type: "track", id: row.id, status: "passed", revision: 0 })).toThrow(
    "changed",
  )
  c.trigger("public")
  const j = c.claim(server)!
  expect(() => c.observe(server, record(j, { cursor: "50", outcome: "partial" }))).toThrow("cursor")
  c.observe(server, record(j, { outcome: "partial" }))
  expect(c.get("SELECT watermark FROM source_memory WHERE source_id='public'")?.watermark).toBe("45")
  f.advance(6)
  c.observe(server, record(c.claim(server), { calls: [{ ...round, fields: { location: "Here" } }] }))
  const [updated] = c.board("alice")
  expect(updated).toMatchObject({
    deadline_date: "2026-12-25",
    location: "Here",
    benefit: "Grant",
    saved: true,
    status: "applying",
    next_action: "Talk to Jo",
    comments: 1,
  })
  expect(c.board("bob")[0].saved).toBe(false)
  const detail = c.detail(row.id)
  expect(detail.notes[0].body).toBe(" verbatim <script> ")
  expect(detail.versions).toHaveLength(2)
  for (const v of detail.versions) expect(existsSync(f.folder + "/evidence/" + v.sha256)).toBe(true)
})
test("source memory promotes after two successes, bounds hints and compacts old attempts", () => {
  using f = fixture()
  const c = f.core
  for (let i = 0; i < 32; i++) {
    c.trigger("public")
    c.observe(server, record(c.claim(server), { hint: "Step " + i, cursor: String(i) }))
    if (i === 0) expect(c.get("SELECT preferred FROM source_memory")?.preferred).toBe(0)
  }
  expect(c.get("SELECT * FROM source_memory")).toMatchObject({ recent_ok: 30, preferred: 1, watermark: "31" })
  expect(c.all("SELECT * FROM nav_hint WHERE status='active'")).toHaveLength(5)
  expect(c.get("SELECT attempts FROM observation_month")?.attempts).toBe(2)
  expect(c.all("PRAGMA foreign_key_check")).toEqual([])
})
test("submission watch, calendar reconciliation, no rejection from silence", () => {
  using f = fixture()
  const c = f.core
  c.calendarSync = true
  c.manual(
    {
      ...round,
      fields: { decision_from: "2026-12-25", decision_to: "2026-12-27", decision_basis: "organiser" },
    },
    "me",
  )
  c.change("me", { type: "track", id: round.id, status: "submitted", revision: 0 })
  c.tick()
  c.tick()
  expect(c.all("SELECT * FROM alert")).toHaveLength(1)
  c.observe(server, record(c.claim(server)))
  const cal = c.claim(server)!
  expect(cal.kind).toBe("calendar_write")
  c.receipt(server, { job_id: cal.job_id, generation: cal.generation, provider_id: "event" })
  c.tick()
  expect(c.claim(server)).toBeNull()
  f.advance(5 * 1440)
  c.tick()
  expect(c.all("SELECT * FROM alert")).toHaveLength(2)
  expect(c.get("SELECT * FROM awaiting_decision")?.overdue).toBe(1)
  expect(c.get("SELECT * FROM open_question")?.kind).toBe("result")
  expect(calendar(c)).toContain("DTSTART;VALUE=DATE:20261225")
  c.change("me", { type: "track", id: round.id, status: "accepted", revision: 1 })
  c.tick()
  expect(c.all("SELECT * FROM awaiting_decision")).toHaveLength(0)
  const remove = c.claim(server)!
  expect(remove).toMatchObject({
    operation_id: cal.operation_id,
    action: "remove",
    provider_event_id: "event",
  })
})
test("SQLite-readable backup, restart, HTML escaping and spreadsheet safety", () => {
  using f = fixture()
  const c = f.core
  c.manual({ ...round, title: "=1+1<script>" }, "me")
  c.tick()
  c.backup()
  expect(report(c)).toContain("&lt;script&gt;")
  expect(csv(c)).toContain("'=1+1")
  const db = new Database(f.folder + "/backups/" + c.today() + ".db", { readonly: true })
  expect(db.query("SELECT title FROM opportunity").get()).toEqual({ title: "=1+1<script>" })
  db.close()
  c.close()
  const again = new Tracker(f.folder, config, [], f.clock)
  expect(again.board("me")).toHaveLength(1)
  again.close()
})
test("invalid source routing is rejected before use", () => {
  expect(() =>
    catalogSchema.parse({ ...config, sources: [{ ...config.sources[2], read_by: "laptop" }] }),
  ).toThrow()
})
test("two browser successes prefer the assigned client until a public probe is due", () => {
  using f = fixture()
  const c = f.core
  for (let i = 0; i < 2; i++) {
    c.trigger("public")
    const j = c.claim(server)
    c.observe(server, record(j, { outcome: "blocked", method: "headless" }))
    let browser = c.claim(laptop)!
    if (browser.source_id !== "public") {
      c.observe(laptop, record(browser, { method: "browser" }))
      browser = c.claim(laptop)!
    }
    expect(browser.source_id).toBe("public")
    c.observe(laptop, record(browser, { method: "browser", items: 0 }))
  }
  c.trigger("public")
  expect(c.claim(server)).toBeNull()
  c.observe(laptop, record(c.claim(laptop), { method: "browser" }))
  f.advance(15 * 1440)
  expect(c.claim(server)?.source_id).toBe("public")
})
test("discovery cannot publish a confirmed call or a negative fit without profile evidence", () => {
  using f = fixture()
  const c = f.core
  c.run("UPDATE source SET kind='discovery' WHERE id='public'")
  const j = c.claim(server)!
  expect(() => c.observe(server, record(j, { calls: [round] }))).toThrow("leads")
  c.observe(server, record(j, { calls: [{ ...round, state: "lead" }] }))
  expect(c.board("me")).toHaveLength(0)
  c.run("UPDATE source SET kind='public' WHERE id='public'")
  c.trigger("public")
  c.observe(
    server,
    record(c.claim(server), {
      calls: [{ ...round, fit: { eligibility: "not_eligible", reason: "No qualifying team identified." } }],
    }),
  )
  expect(c.board("me")[0].fit).toBe("unknown")
  // Once the Team page lists someone, the worker's verdict stands.
  c.change("me", { type: "profile", revision: 0, kind: "member", name: "Ada", groups: [], rubrics: [] })
  const run = c.run("INSERT INTO run(actor,started,finished) VALUES('t','x','x')")
  c.assess(round.id, { eligibility: "not_eligible", reason: "Only clinics apply." }, run)
  expect(c.board("me")[0].fit).toBe("not_eligible")
})
test("an account switch starts a new cursor and sign-in rename keeps saved items", () => {
  using f = fixture()
  const c = f.core
  c.run("UPDATE source SET account='work' WHERE id='login'")
  const first = c.claim(laptop)!
  c.observe(
    laptop,
    record(first, { method: "browser", cursor: "42", calls: [{ ...round, rubrics: ["art"] }] }),
  )
  c.run("UPDATE source SET account='personal' WHERE id='login'")
  c.trigger("login")
  expect(c.claim(laptop)?.memory).toEqual([])
  c.change("alice#53", { type: "bookmark", id: round.id, saved: true })
  expect(c.board("renamed#53")[0].saved).toBe(true)
  expect(c.board("alice#61")[0].saved).toBe(false)
})
test("a human reply clears the question until the next follow-up", () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "me")
  c.change("me", { type: "track", id: round.id, status: "submitted", next_check: c.today(), revision: 0 })
  c.tick()
  const q = c.get("SELECT * FROM open_question")!
  c.change("me", { type: "answer", question: q.id, verdict: "answered", body: "No decision yet." })
  c.tick()
  expect(c.all("SELECT * FROM open_question")).toHaveLength(0)
  f.advance(8 * 1440)
  c.tick()
  expect(c.all("SELECT * FROM open_question")).toHaveLength(1)
})

test("a browser batch saves its own calls and names the one belonging to another source", () => {
  using f = fixture()
  const c = f.core
  // A round the server's public source already holds.
  const pub = c.claim(server)!
  c.observe(server, record(pub, { calls: [{ ...round, rubrics: ["calls"] }] }))
  const job = c.claim(laptop)!
  const fresh = { ...round, id: "round-new", link: "https://example.org/new", title: "New", rubrics: ["art"] }
  const out = c.observe(
    laptop,
    record(job, { method: "browser", calls: [{ ...round, rubrics: ["art"] }, fresh] }),
  ) as any
  expect(out.skipped).toEqual([{ id: round.id, reason: "already a round of another source (public)" }])
  expect(c.get("SELECT found_via FROM opportunity WHERE id='round-new'")?.found_via).toBe("login")
  expect(c.get("SELECT title FROM opportunity WHERE id=?", round.id)?.title).toBe(round.title)
})

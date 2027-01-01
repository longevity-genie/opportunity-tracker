import { test, expect } from "bun:test"
import { fixture, config, round, record, server } from "./fixture"
import { Tracker } from "../src/coordinator"
import { mutation, source, update, call, fields as factFields } from "../src/model"
import { factContent } from "../web/board"
import { descriptionInputs } from "../web/forms"
import { applyUpdates } from "../src/updates"
import { csv, report } from "../src/report"
import { preview } from "../src/import"

test("the editor and worker prompts separate project evidence and deliverables from award amounts", () => {
  const project = factFields.shape.expected_project.unwrap().description!
  const benefit = factFields.shape.benefit.unwrap().description!
  expect(project).toMatch(/evidence/i)
  expect(project).toMatch(/deliver/i)
  expect(project).not.toMatch(/budget|amount/i)
  expect(benefit).toMatch(/amount/i)
  expect(benefit).toMatch(/approximate EUR/i)
  expect(descriptionInputs()).toContain(project)
})

test("requirements survive selective reads, corrections are attributed and stale writes fail", () => {
  using f = fixture()
  const c = f.core
  const fields = {
    eligibility: "Three hosts",
    expected_project: "Open dataset",
    ai_policy: "No images",
    ai_policy_status: "restricted",
    previous_winners: "2026 · Team A https://example.org/results",
    source: "Published rules",
    event_decision: "Jury in May",
  }
  c.manual(call.parse({ ...round, fields }), "Alice")
  const version = c.board("Bob")[0].version
  const patch = mutation.parse({
    type: "details",
    id: round.id,
    version,
    fields: { ai_policy: "Only with disclosure" },
  })
  c.change("Bob", patch)
  expect(() => c.change("Alice", patch)).toThrow("changed")
  expect(c.detail(round.id).versions[0].actor).toBe("Bob")
  c.manual(round, "work")
  expect(c.get("SELECT * FROM audience_board")).toMatchObject({
    ...fields,
    ai_policy: "Only with disclosure",
  })
  expect(csv(c)).toContain("2026 · Team A")
  expect(report(c)).toContain("Open dataset")
})
test("separate applicants and proposal drafts, directory renaming and removal preserve history", () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "server")
  const group = {
    type: "profile" as const,
    kind: "consortium" as const,
    revision: 0,
    name: "Team One",
    rubrics: ["calls"],
    groups: [],
  }
  const g = c.change("Bob", group)!
  const m = c.change("Bob", { ...group, name: "Ada", kind: "member", groups: [g], affiliation: "Host" })!
  expect(c.directory().find((p) => p.id === m)?.groups).toEqual([g])
  const applicants = [{ name: "Team One", kind: "consortium" as const, profile_id: g }]
  c.change("Bob", { type: "track", id: round.id, applicants, priority: 0, revision: 0, status: "applying" })
  const p = {
    type: "proposal" as const,
    id: round.id,
    revision: 0,
    title: "First",
    status: "draft" as const,
    applicants,
    drafts: [
      { label: "Draft", url: "https://docs.google.com/document/d/private" },
      { label: "Budget", url: "https://example.org/expenses" },
    ],
  }
  const a = c.change("Bob", p)
  c.change("Bob", {
    ...p,
    title: "Second",
    status: "submitted",
    next_check: c.today(),
    drafts: [],
    applicants: [{ kind: "member", profile_id: m, name: "Ada" }],
  })
  c.tick()
  expect(c.board("Bob")[0]).toMatchObject({
    priority: 0,
    status: "applying",
    awaiting_decision: true,
    proposal_count: 2,
  })
  expect(c.get("SELECT body FROM open_question")?.body).toContain("Second")
  expect(c.proposals().find((p) => p.id === a)?.drafts).toEqual(p.drafts)
  expect(() => c.change("Bob", { ...p, proposal_id: a })).toThrow("changed")
  expect(report(c) + csv(c)).not.toContain("document/d/private")
  c.change("Bob", { ...group, id: g, revision: 1, name: "Team Two" })
  expect(c.board("Bob")[0].applicants[0].name).toBe("Team Two")
  c.change("Bob", { type: "remove_profile", id: g, revision: 2 })
  expect(c.proposals().find((p) => p.id === a)?.applicants).toEqual([
    { name: "Team Two", kind: "consortium" },
  ])
  expect(c.directory()[0].groups).toEqual([])
  expect(mutation.safeParse({ ...p, drafts: [{ label: "Unsafe", url: "javascript:void(0)" }] }).success).toBe(
    false,
  )
})
test("connector configuration persists, scoped automatic updates deduplicate and preserve human decisions", () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "Alice")
  c.change("Alice", {
    type: "track",
    id: round.id,
    status: "conditional",
    priority: 1,
    applicants: [{ kind: "member", name: "Ada" }],
    revision: 0,
  })
  const definition = source.parse({
    id: "chat",
    url: "whatsapp:fixture",
    kind: "connector",
    connector: "whatsapp",
    cadence: "daily",
    rubrics: ["calls"],
    pull: { query: "new rounds", cursor_type: "message_id", initial_cursor: "18" },
  })
  c.change("Alice", { type: "source", definition, revision: 0 })
  const j = c.claim(server, false, "chat")
  expect(j.pull.query).toBe("new rounds")
  const updates = [
    { link: round.link, reference: "chat 19", fields: { expected_project: "A grant proposal" } },
  ]
  expect(() =>
    c.observe(server, record(j, { method: "connector", cursor: "19", items: 0, updates })),
  ).toThrow("Insufficient")
  expect(() => c.observe(server, record(j, { method: "connector", cursor: "17", updates }))).toThrow(
    "backwards",
  )
  expect(() => c.observe(server, record(j, { method: "connector", updates, outcome: "partial" }))).toThrow()
  c.observe(server, record(j, { method: "connector", updates, cursor: "19" }))
  expect(c.board("Alice")[0]).toMatchObject({
    priority: 1,
    applicants: [{ kind: "member", name: "Ada" }],
    expected_project: "A grant proposal",
    benefit: "Grant",
  })
  c.close()
  const core = new Tracker(f.folder, config, [], f.clock)
  try {
    core.trigger("chat")
    const next = core.claim(server, false, "chat")
    expect(next.memory[0].watermark).toBe("19")
    core.observe(server, record(next, { method: "connector", updates, cursor: "20" }))
    expect(core.detail(round.id).versions.length).toBe(2)
    core.change("Alice", {
      type: "source",
      definition: { ...definition, pull: { ...definition.pull, query: "other" } },
      revision: 1,
    })
    core.trigger("chat")
    expect(core.claim(server, false, "chat").memory).toHaveLength(0)
  } finally {
    core.close()
  }
})
test("list changes support preview, precise matching and ambiguous editions", () => {
  using f = fixture()
  const c = f.core
  const u = update.parse({
    id: round.id,
    title: round.title,
    link: round.link,
    fields: round.fields,
    rubrics: round.rubrics,
    reference: "Sheet row 1",
    create_if_missing: true,
  })
  expect(applyUpdates(c, server, [u], true).results[0].status).toBe("created")
  expect(c.board("Alice")).toHaveLength(0)
  applyUpdates(c, server, [u])
  expect(applyUpdates(c, server, [u]).results[0].status).toBe("already_applied")
  c.manual({ ...round, id: "other-year" }, "Alice")
  const patch = update.parse({ link: round.link, reference: "Sheet row 2", fields: { benefit: "New grant" } })
  expect(applyUpdates(c, server, [patch]).results[0].status).toBe("review")
  expect(applyUpdates(c, server, [{ ...patch, id: round.id }]).results[0].status).toBe("updated")
  expect(c.detail("other-year").versions[0].benefit).toBe("Grant")
  expect(update.safeParse({ ...patch, fields: { priority: 1 } }).success).toBe(false)
})
test("report join requires exact title and URL and preserves source links", () => {
  const r = {
    row: 2,
    tab_id: 77,
    tab: "8. Science",
    title: "Grant",
    link: "https://example.org",
    eligibility: "New rules",
  }
  const md =
    '## 8. Science\n| Opportunity title | Link | Expected project | Previous winners | Eligibility |\n| Grant | <a href="https://example.org">Link</a> | Demo | <a href="https://example.org/win">First</a> | Old rules |'
  expect(preview([r], undefined, md).rounds[0].c.fields).toMatchObject({
    eligibility: "New rules",
    previous_winners: "First (https://example.org/win)",
    expected_project: "Demo",
  })
  expect(
    preview([{ ...r, title: "Other" }], undefined, md).rounds[0].c.fields.previous_winners,
  ).toBeUndefined()
})

test("imported registry entries and messaging channels are paused until reviewed", async () => {
  const { prepare } = await import("../scripts/prepare-sources")
  const base = {
    source_id: "new-id",
    source: "New source",
    owner: "funding",
    official_root: "https://example.org/opportunities",
    cadence: "weekly while open",
  }
  const { catalog, skipped } = prepare(
    config,
    [base, { ...base, source_id: "second-id" }],
    [{ jid: "example-chat", title: "" }],
  )
  expect(catalog.sources).toHaveLength(2)
  expect(skipped).toHaveLength(1)
  expect(catalog.sources.every((s) => s.paused)).toBe(true)
  expect(catalog.sources[1].pull?.min_items).toBe(1)
})
test("v1 migration retains facts, comments and tracking and supports the new fields", async () => {
  const { Database } = await import("@tursodatabase/database/compat")
  const { mkdtempSync, rmSync } = await import("node:fs")
  const { tmpdir } = await import("node:os")
  const { join } = await import("node:path")
  const dir = mkdtempSync(join(tmpdir(), "tracker-upgrade-"))
  try {
    const db = new Database(join(dir, "tracker.db"))
    db.exec(await Bun.file(join(import.meta.dir, "../src/schema.sql")).text())
    db.exec(`PRAGMA user_version=1;
 INSERT INTO audience(id,title,timezone) VALUES('team','Test lab','Europe/Bucharest');
 INSERT INTO opportunity(id,title,link,state) VALUES('round-1','Grant','https://example.org','confirmed');
 INSERT INTO run(id,actor,started) VALUES(1,'server','2026-01-01');
 INSERT INTO evidence(id,sha256,url,method,fetched) VALUES(1,'abc','https://example.org','http','2026-01-01');
 INSERT INTO opportunity_version(opportunity_id,run_id,evidence_id,benefit) VALUES('round-1',1,1,'Credit');
 INSERT INTO note(audience_id,opportunity_id,author,body,created) VALUES('team','round-1','Ann','Keep me','2026-01-01');
 INSERT INTO tracking(audience_id,opportunity_id,priority,updated_by,updated) VALUES('team','round-1',2,'Ann','2026-01-01');`)
    db.close()
    const core = new Tracker(dir, config)
    try {
      expect(core.get("PRAGMA user_version")?.user_version).toBe(17)
      expect(core.dashboardRows("Ann")[0].marker).toBeNull()
      core.change("Ben", { type: "comment", id: "round-1", body: "New evidence" })
      expect(core.dashboardRows("Ann")[0].marker).toBe("updated")
      expect(core.board("Ann")[0]).toMatchObject({
        priority: 2,
        applicants: [],
        comments: 2,
        benefit: "Credit",
        ai_policy: null,
      })
      core.change("Ann", {
        type: "details",
        id: "round-1",
        version: 1,
        fields: { expected_project: "Compute benchmark" },
      })
      expect(core.board("Ann")[0].expected_project).toBe("Compute benchmark")
      expect(core.detail("round-1").notes[0].body).toBe("Keep me")
      core.change("Ann", { type: "ask_lead", id: "round-1", body: "What changed?" })
      expect(core.requests()[0].body).toBe("What changed?")
    } finally {
      core.close()
    }
  } finally {
    rmSync(dir, { recursive: true })
  }
})

test("Benefit highlights figures without changing links, escaping or other facts", () => {
  const value = "US$1,250.50–2,000 (≈ €1 150,25), 50% & 'fees' <br> https://example.org/2027"
  const html = factContent({ benefit: value }, "benefit")
  expect(html).toContain("US$<strong>1,250.50</strong>–<strong>2,000</strong> (≈ €<strong>1 150,25</strong>)")
  expect(html).toContain("<strong>50</strong>% &amp; &#39;fees&#39; &lt;br&gt;")
  expect(html).toContain('href="https://example.org/2027"')
  expect(html).toContain(">https://example.org/2027</a>")
  expect(factContent({ eligibility: value }, "eligibility")).not.toContain("<strong>")
  expect(factContent({ benefit: null }, "benefit")).toContain("Not recorded")
})

test("cell highlights preserve qualifiers, links and plain text", () => {
  const eligibility = "Must be enrolled. Membership is not required. https://example.org/mandatory"
  const html = factContent({ eligibility }, "eligibility")
  expect(html).toContain('<span class="fact-keyword">Must be enrolled</span>')
  expect(html).toContain('<span class="fact-keyword">not required</span>')
  expect(html).toContain(">https://example.org/mandatory</a>")
  expect(html.match(/fact-keyword/g)).toHaveLength(2)
  expect(factContent({ benefit: "Up to £500 per year" }, "benefit")).toContain(
    '<span class="fact-keyword">Up to</span> £<strong>500</strong> <span class="fact-keyword">per year</span>',
  )
  expect(factContent({ source: "Up to £500 per year" }, "source")).toBe("Up to £500 per year")
})

test("field references finish the cell after attribution and keep the exact section link", () => {
  const url = "https://example.org/faq#costs-2027"
  const html = factContent({ benefit: "10%\nFAQ — Cost limit " + url, benefit_source: "Report" }, "benefit")
  expect(html).toContain('<div class="field-reference">FAQ — Cost limit ')
  expect(html.indexOf("Report")).toBeLessThan(html.indexOf("FAQ"))
  expect(html).toEndWith('<a href="' + url + '" target="_blank" rel="noreferrer">' + url + "</a></div>")
  expect(factContent({ eligibility: "FAQ — <script> javascript:bad" }, "eligibility")).not.toContain("<a ")
})

test("Only explicit verbatim lines get the official label and the assessment stays outside", () => {
  const quote = "“Students only <b> & staff.”"
  const note = "Our assessment — Unconfirmed."
  const eligibility =
    "Official wording — " + quote + "\n" + note + "\nGuide — Eligibility https://example.org/rules"
  const html = factContent({ eligibility }, "eligibility")
  expect(html).toContain('<span class="official-quote">')
  expect(html).toContain("“Students only &lt;b&gt; &amp; staff.”")
  expect(html.indexOf(note)).toBeGreaterThan(html.indexOf("</span>"))
  expect(html).toContain('href="https://example.org/rules"')
  for (const text of [note, quote, "Official wording — Unquoted", "Official wording — “Incomplete"])
    expect(factContent({ eligibility: text }, "eligibility")).not.toContain("official-quote")
})

test("read markers follow accounts, preserve unseen revisions and ignore bookmarks", () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "agent")
  const row = (who: string) => c.dashboardRows(who).find((r) => r.id === round.id)!
  const first = row("A#1")
  expect(first.marker).toBe("new")
  const read = { type: "read_opportunity" as const, id: round.id, activity: first.activity }
  c.change("A#1", read)
  expect(row("Renamed#1").marker).toBeNull()
  c.change("B#2", { type: "bookmark", id: round.id, saved: true })
  expect(row("A#1").marker).toBeNull()
  c.change("B#2", { type: "comment", id: round.id, body: "A new condition" })
  expect(row("A#1").marker).toBe("updated")
  expect(row("A#1").activity_by).toBe("B#2")
  expect(row("C#3").marker).toBe("new")
  expect(() => c.change("A#1", read)).toThrow(/changed/i)
  const current = row("A#1")
  c.change("A#1", { ...read, activity: current.activity })
  expect(row("A#1").marker).toBeNull()
  c.change("B#2", { type: "details", id: round.id, version: current.version, fields: { scope: "Revised" } })
  expect(row("A#1").marker).toBe("updated")
  expect(row("A#1").activity_by).toBe("B#2")
})

test("schema 15 member access survives upgrade but subsequent contacts receive no grants", async () => {
  const { Database } = await import("@tursodatabase/database/compat")
  const { mkdtempSync, rmSync } = await import("node:fs")
  const { tmpdir } = await import("node:os")
  const { join } = await import("node:path")
  const dir = mkdtempSync(join(tmpdir(), "tracker-access-"))
  try {
    const db = new Database(join(dir, "tracker.db"))
    db.exec(await Bun.file(join(import.meta.dir, "../src/schema.sql")).text())
    for (let i = 2; i <= 15; i++)
      db.exec(
        await Bun.file(
          join(import.meta.dir, "../src/migrations/" + String(i).padStart(3, "0") + ".sql"),
        ).text(),
      )
    db.exec(`PRAGMA user_version=15;
      INSERT INTO directory(id,kind,name,rubrics,revision,updated_by,updated,links)
      VALUES('existing','member','Existing','[]',1,'local','2026-01-01','[{"kind":"github","url":"https://github.com/existing"}]');`)
    db.close()
    const core = new Tracker(dir, config)
    try {
      core.change("owner", {
        type: "profile",
        kind: "member",
        name: "Additional",
        revision: 0,
        groups: [],
        rubrics: [],
        links: [{ kind: "github", url: "https://github.com/additional" }],
      })
      expect(core.all("SELECT login,role FROM collaborator")).toEqual([{ login: "existing", role: "editor" }])
    } finally {
      core.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("schema 16 preserves answered Q&A and keeps direct chat separate on upgrade", async () => {
  const { Database } = await import("@tursodatabase/database/compat")
  const { mkdtempSync, rmSync } = await import("node:fs")
  const { tmpdir } = await import("node:os")
  const { join } = await import("node:path")
  const dir = mkdtempSync(join(tmpdir(), "tracker-chat-"))
  try {
    const db = new Database(join(dir, "tracker.db"))
    db.exec(await Bun.file(join(import.meta.dir, "../src/schema.sql")).text())
    for (let i = 2; i <= 16; i++)
      db.exec(
        await Bun.file(
          join(import.meta.dir, "../src/migrations/" + String(i).padStart(3, "0") + ".sql"),
        ).text(),
      )
    db.exec(`PRAGMA user_version=16;
      INSERT INTO opportunity(id,title,link,state) VALUES('round-1','Grant','https://example.org','confirmed');
      INSERT INTO lead_request(id,opportunity_id,author,body,created,answer,answered) VALUES(9,'round-1','Ann','Question','2026-01-01','Reply','2026-01-02');`)
    db.close()
    const core = new Tracker(dir, config)
    try {
      expect(core.requests("Ann")[0]).toMatchObject({ id: 9, answer: "Reply", unread: true })
      const key = core.change("Ann", { type: "chat_lead", nonce: crypto.randomUUID(), body: "Hello" })
      expect(core.requests("Ann").map((q) => q.id)).toEqual([key, 9])
      expect(core.requests("Bob").map((q) => q.id)).toEqual([9])
    } finally {
      core.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

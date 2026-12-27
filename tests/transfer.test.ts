import { expect, test } from "bun:test"
import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { exportRecords, importRecords, type TransferRecord } from "../src/transfer"
import { source, type Actor } from "../src/model"
import { fixture, local, round } from "./fixture"

const importer: Actor = { name: "importer", role: "import" }
const everything = (core: Parameters<typeof exportRecords>[0], size = 2) => {
  const records: TransferRecord[] = []
  for (let offset = 0; ; offset += size) {
    const page = exportRecords(core, offset, size)
    expect(page.unreadable).toEqual([])
    records.push(...page.records)
    if (offset + size >= page.total) return { ...page, records }
  }
}
const tables = [
  "opportunity",
  "opportunity_version",
  "opportunity_rubric",
  "tracking",
  "note",
  "label",
  "fit",
  "submission",
  "proposal",
  "draft",
  "question",
  "answer",
  "directory",
  "membership",
  "source_settings",
  "import_record",
  "update_receipt",
  "run",
  "evidence",
]
const counts = (core: Parameters<typeof exportRecords>[0]) =>
  Object.fromEntries(tables.map((t) => [t, core.get("SELECT count(*) AS n FROM " + t)!.n]))

// Synthetic: what a person gathers alone, through the same changes the dashboard makes.
function board() {
  const f = fixture()
  const c = f.core
  const add = (m: object) =>
    c.change("local", { type: "profile", revision: 0, groups: [], rubrics: [], ...m } as never) as unknown
  add({ kind: "team", name: "Test team", rubrics: ["calls"] })
  const team = c.directory()[0].id
  add({ kind: "member", name: "Ann Example", expertise: "Statistics", groups: [team] })
  const ann = c.directory().find((p) => p.name === "Ann Example")!.id
  c.manual(round, "local")
  c.manual(
    {
      ...round,
      id: "timed",
      title: "Timed",
      link: "https://example.org/timed",
      fields: { deadline_utc: "2027-02-01T16:00:00Z", deadline_local: "17:00 in Berlin" },
    },
    "local",
  )
  c.manual({ ...round, id: "lead", title: "Lead", link: "https://example.org/lead", state: "lead" }, "local")
  c.change("local", {
    type: "track",
    id: round.id,
    revision: 0,
    status: "submitted",
    priority: 1,
    next_action: "Wait for the panel",
    applicants: [{ kind: "member", name: "Ann Example", profile_id: ann }],
    channel: "Portal",
    evidence: "Receipt 7",
  })
  f.advance(1)
  c.change("local", { type: "comment", id: round.id, body: "Ask about the budget" })
  c.change("local", { type: "label", id: round.id, verdict: "relevant", comment: "Fits" })
  c.change("local", { type: "bookmark", id: round.id, saved: true })
  c.change("local", {
    type: "proposal",
    id: round.id,
    revision: 0,
    title: "Pilot",
    status: "submitted",
    applicants: [{ kind: "member", name: "Ann Example", profile_id: ann }],
    drafts: [{ label: "Text", url: "https://example.org/draft" }],
    submitted: "2026-12-20",
  })
  c.question("Is a partner needed?", "eligibility", "local", "Unclear", round.id)
  c.question("Which budget?", "other", "local", "Unclear", round.id)
  const q = c.get("SELECT id FROM open_question WHERE body='Which budget?'")!.id
  c.change("local", { type: "answer", question: q, body: "The small one", verdict: "answered" })
  c.change("local", {
    type: "source",
    revision: 0,
    definition: source.parse({
      id: "own",
      url: "https://example.org/own",
      title: "Own page",
      kind: "public",
      cadence: "weekly",
      rubrics: ["calls"],
      read_by: "server",
    }),
  })
  return Object.assign(f, { ann, team })
}

test("a whole local tracker arrives in an empty one, and exports the same again", () => {
  using a = board()
  using b = fixture()
  const sent = everything(a.core)
  expect(sent.counts).toEqual({ profiles: 2, sources: 1, opportunities: 3, topics: 0 })
  expect(sent.stays).toMatchObject({ saved_marks: 1, catalog_sources: 3 })
  const result = importRecords(b.core, importer, sent.records, false)
  expect(result.summary).toMatchObject({ records: sent.total, created: sent.total, review: 0, kept: 0 })
  const got = everything(b.core)
  const plain = (records: TransferRecord[]) =>
    JSON.parse(JSON.stringify(records).replaceAll(" (via importer)", ""))
  expect(plain(got.records)).toEqual(plain(sent.records))
  // The author is the sender's claim, never a signed-in person of this server.
  expect(b.core.detail(round.id).notes[0].author).toBe("local (via importer)")
  expect(b.core.board("ann").find((r) => r.id === round.id)).toMatchObject({
    status: "submitted",
    priority: 1,
    next_action: "Wait for the panel",
    comments: 1,
  })
})

test("a preview reports what the import does and leaves nothing behind, on disk either", () => {
  using a = board()
  using b = fixture()
  const { records } = everything(a.core)
  const before = counts(b.core)
  const folder = join(b.folder, "evidence")
  const files = () => (existsSync(folder) ? readdirSync(folder).length : 0)
  const blobs = files()
  const preview = importRecords(b.core, importer, records)
  expect(preview.dry_run).toBe(true)
  expect(counts(b.core)).toEqual(before)
  expect(files()).toBe(blobs)
  // Inside another transaction the undo would be the caller's, and the preview would be saved.
  expect(() => b.core.atomic(() => importRecords(b.core, importer, records))).toThrow(
    "transaction of its own",
  )
  expect(counts(b.core)).toEqual(before)
  const real = importRecords(b.core, importer, records, false)
  expect(real.results).toEqual(preview.results)
  expect(files()).toBeGreaterThan(blobs)
})

test("a replay, and a rerun after an interrupted transfer, add nothing twice", () => {
  using a = board()
  using b = fixture()
  const { records } = everything(a.core)
  importRecords(b.core, importer, records.slice(0, 4), false)
  importRecords(b.core, importer, records, false)
  const done = counts(b.core)
  const again = importRecords(b.core, importer, records, false)
  expect(again.summary).toMatchObject({ unchanged: records.length, created: 0, merged: 0, kept: 0 })
  expect({ ...counts(b.core), run: 0 }).toEqual({ ...done, run: 0 })
})

test("what the server already has is kept, and only missing parts are added", () => {
  using a = board()
  using b = fixture()
  const { records } = everything(a.core)
  b.core.manual({ ...round, id: "server-round", fields: { benefit: "Server's own" } }, "ann")
  b.core.change("ann", { type: "track", id: "server-round", revision: 0, status: "passed", priority: 3 })
  b.core.change("ann", {
    type: "profile",
    revision: 0,
    kind: "member",
    name: "ann example",
    expertise: "Biology",
    groups: [],
    rubrics: [],
  })
  const { results } = importRecords(b.core, importer, records, false)
  expect(results.find((r) => r.title === "Ann Example")).toMatchObject({ status: "kept" })
  const mine = results.find((r) => r.id === round.id)!
  expect(mine).toMatchObject({ status: "merged", matched: "server-round" })
  expect(mine.kept).toEqual(["facts", "tracking"])
  expect(mine.added!.toSorted()).toEqual(["comment", "feedback", "proposal", "question"])
  expect(b.core.board("ann").find((r) => r.id === "server-round")).toMatchObject({
    benefit: "Server's own",
    status: "passed",
    priority: 3,
    comments: 1,
  })
  // The applicant follows the person this server knows.
  const known = b.core.directory().find((p) => p.name === "ann example")!
  expect(b.core.proposals()[0].applicants).toEqual([
    { kind: "member", name: "ann example", profile_id: known.id },
  ])
  // Later dashboard edits survive another run.
  const row = b.core.board("ann").find((r) => r.id === "timed")!
  b.core.change("ann", { type: "track", id: "timed", revision: row.revision, status: "applying" })
  importRecords(b.core, importer, records, false)
  expect(b.core.board("ann").find((r) => r.id === "timed")!.status).toBe("applying")
})

test("doubtful records wait for a person and leave no trace", () => {
  using a = board()
  using b = fixture()
  const { records } = everything(a.core)
  b.core.manual({ ...round, id: "older", title: "Round one, 2025" }, "ann")
  // Same id, but a lead here: its proposal cannot be attached, after other parts were already written.
  b.core.manual(
    { ...round, id: "timed", title: "Timed", link: "https://example.org/timed", state: "lead" },
    "ann",
  )
  const timed = records.find((r) => r.type === "opportunity" && r.id === "timed")!
  const first = records.find((r) => r.type === "opportunity" && r.id === round.id)!
  if (timed.type !== "opportunity" || first.type !== "opportunity") throw new Error("fixture")
  timed.notes = [{ author: "local", body: "Partial", created: "2026-12-24T21:30:00.000Z" }]
  timed.proposals = [{ ...first.proposals[0], id: "p-timed" }]
  // Fails only once its opportunity is written: the window ends before it starts.
  const late = {
    ...first,
    id: "late",
    link: "https://example.org/late",
    proposals: [
      { ...first.proposals[0], id: "p-late", decision_from: "2027-03-02", decision_to: "2027-03-01" },
    ],
  }
  const odd = { ...first, id: "odd", link: "https://example.org/odd", rubrics: ["unknown-here"] }
  const before = counts(b.core)
  const { results } = importRecords(b.core, importer, [first, timed, odd, late], false)
  expect(results.map((r) => r.status)).toEqual(["review", "review", "review", "review"])
  expect(importRecords(b.core, importer, [first, timed, odd, late]).results).toEqual(results)
  expect(results[0].reason).toContain("another title")
  expect(results[1].reason).toContain("confirmed round")
  expect(results[2].reason).toContain("unknown-here")
  expect(counts(b.core)).toEqual(before)
  // The rest of a transfer still goes through around a refused record.
  const good = { ...first, id: "good", link: "https://example.org/good", proposals: [] }
  expect(importRecords(b.core, importer, [late, good], false).summary).toMatchObject({
    review: 1,
    created: 1,
  })
  expect(b.core.get("SELECT id FROM opportunity WHERE id='late'")).toBeUndefined()
})

test("two rounds of one page both arrive, and a round the server already has there is still questioned", () => {
  using a = fixture()
  using b = fixture()
  a.core.manual({ ...round, id: "track-a", title: "Track A" }, "local")
  a.core.manual({ ...round, id: "track-b", title: "Track B" }, "local")
  const { records } = everything(a.core)
  expect(importRecords(b.core, importer, records, false).summary).toMatchObject({ created: 2, review: 0 })
  expect(importRecords(b.core, importer, records, false).summary).toMatchObject({ unchanged: 2, review: 0 })
  using c = fixture()
  c.core.manual({ ...round, id: "older", title: "Track A, 2025" }, "ann")
  expect(importRecords(c.core, importer, records, false).summary).toMatchObject({ created: 0, review: 2 })
})

test("a mailbox source arrives paused, with the checkpoint the local reader reached", () => {
  using a = fixture()
  using b = fixture()
  const definition = {
    id: "inbox",
    url: "gmail:label:own",
    title: "Own label",
    kind: "connector",
    connector: "gmail",
    cadence: "daily",
    rubrics: ["calls"],
    read_by: "server",
    pull: { query: "label:own", cursor_type: "message_id", initial_cursor: "100" },
  }
  a.core.change("local", { type: "source", revision: 0, definition: source.parse(definition) })
  a.core.trigger("inbox")
  const job = a.core.claim(local, false, "inbox") as { job_id: number; generation: number }
  a.core.observe(local, {
    job_id: job.job_id,
    generation: job.generation,
    method: "connector",
    outcome: "ok",
    validated: true,
    items: 0,
    cursor: "250",
    updates: [],
    calls: [],
  })
  const { records } = everything(a.core)
  const result = importRecords(b.core, importer, records, false)
  expect(result.results[0]).toMatchObject({ status: "created", reason: expect.stringContaining("Paused") })
  const saved = b.core.sourceList().find((s) => s.definition.id === "inbox")!.definition
  expect(saved.paused).toBe(true)
  expect(saved.pull.initial_cursor).toBe("250")
  expect(importRecords(b.core, importer, records, false).summary.unchanged).toBe(1)
})

import { expect, test } from "bun:test"
import { Database } from "bun:sqlite"
import { mkdtempSync, readFileSync, rmSync, readdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Tracker } from "../src/coordinator"
import { config, fixture, round } from "./fixture"
import { applyBatch, previewBatch, upload } from "../src/importapi"
import { exportRecords, importRecords } from "../src/transfer"
import { report, csv } from "../src/report"

const actor = { name: "importer", role: "import" } as const
const item = {
  type: "report",
  id: round.id,
  title: round.title,
  link: round.link,
  date: "2026-11-12",
  publication: "published",
  expected_project: "Build and test a pilot.",
  previous_winners: "No earlier cohort identified.",
}

test("recover missing report fields through the import API, retain provenance and respect edits", () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "me")
  const uploadReport = (records: (typeof item)[]) => upload(c, actor, { kind: "records", records }).batch
  const draft = { ...item, publication: "draft", expected_project: "Different description" }
  const published = { ...item, previous_winners: undefined }
  const first = upload(c, actor, { kind: "records", records: [published] }).batch
  const before = c.board("me")[0]
  const blobs = () => readdirSync(join(f.folder, "evidence")).sort()
  const files = blobs()
  expect(previewBatch(c, actor, first).summary).toMatchObject({ merged: 1, created: 0 })
  expect(c.board("me")[0]).toEqual(before)
  expect(blobs()).toEqual(files)
  expect(applyBatch(c, actor, first).applied).toBe(1)
  const second = uploadReport([draft])
  expect(previewBatch(c, actor, second)).toMatchObject({
    results: [{ added: ["previous_winners"], kept: ["expected_project"] }],
  })
  expect(applyBatch(c, actor, second).applied).toBe(1)
  const saved = c.board("me")[0]
  const recovered = {
    ...round.fields,
    expected_project: item.expected_project,
    expected_project_source: "Published report · " + item.date,
    previous_winners: draft.previous_winners,
    previous_winners_source: "Draft report · " + draft.date,
  }
  expect(saved).toMatchObject(recovered)
  expect(report(c)).toContain(recovered.previous_winners_source)
  expect(csv(c)).toContain(recovered.expected_project_source)
  using dest = fixture()
  importRecords(dest.core, actor, exportRecords(c).records, false)
  expect(dest.core.board("me")[0]).toMatchObject(recovered)
  expect(importRecords(c, actor, [draft], false).summary.merged).toBe(0)
  expect(c.board("me")[0].version).toBe(saved.version)
  c.change("me", {
    type: "details",
    id: round.id,
    version: saved.version,
    fields: { previous_winners: null, eligibility: "Open to all" },
  })
  expect(importRecords(c, actor, [draft], false).summary.merged).toBe(0)
  expect(c.board("me")[0]).toMatchObject({
    ...recovered,
    eligibility: "Open to all",
    previous_winners: null,
    previous_winners_source: null,
  })
})

test("report recovery rejects ambiguous or mismatched calls and respects edits between preview and apply", () => {
  using f = fixture()
  const c = f.core
  c.manual(round, "me")
  const batch = upload(c, actor, { kind: "records", records: [item] }).batch
  previewBatch(c, actor, batch)
  c.change("me", {
    type: "details",
    id: round.id,
    version: c.board("me")[0].version,
    fields: { expected_project: "Updated by the team" },
  })
  applyBatch(c, actor, batch)
  expect(c.board("me")[0]).toMatchObject({
    expected_project: "Updated by the team",
    expected_project_source: null,
    previous_winners: item.previous_winners,
  })
  const other = { ...round, id: "other" }
  for (const mismatch of [{ id: other.id }, { link: round.link + "/other" }, { title: "Another edition" }])
    expect(importRecords(c, actor, [{ ...item, ...mismatch }], false).summary.review).toBe(1)
  c.manual(other, "me")
  const before = c.board("me")
  expect(importRecords(c, actor, [{ ...item, id: other.id }], false).summary.review).toBe(1)
  expect(c.board("me")).toEqual(before)
  for (const invalid of [
    { publication: "unknown" },
    { date: "yesterday" },
    { benefit: "Extra" },
    { expected_project: "" },
    { expected_project: undefined, previous_winners: undefined },
  ])
    expect(() => importRecords(c, actor, [{ ...item, ...invalid }], false)).toThrow()
})

test("schema 10 upgrades without assigning a source to existing research", () => {
  const dir = mkdtempSync(join(tmpdir(), "tracker-"))
  try {
    const db = new Database(join(dir, "tracker.db"))
    const sql = (name: string) => db.exec(readFileSync(join(import.meta.dir, "../src", name), "utf8"))
    db.exec("BEGIN")
    sql("schema.sql")
    for (let i = 2; i <= 10; i++) sql("migrations/" + String(i).padStart(3, "0") + ".sql")
    db.exec("PRAGMA user_version=10")
    const stamp = "2026-12-01T12:00:00.000Z"
    db.run("INSERT INTO run(actor,started,finished) VALUES(?,?,?)", ["me", stamp, stamp])
    db.run("INSERT INTO evidence(sha256,url,method,fetched,mime) VALUES(?,?,?,?,?)", [
      Bun.SHA256.hash(item.previous_winners, "hex"),
      round.link,
      "http",
      stamp,
      "text/plain",
    ])
    db.run("INSERT INTO opportunity(id,title,link,state) VALUES(?,?,?,?)", [
      round.id,
      round.title,
      round.link,
      round.state,
    ])
    db.run(
      "INSERT INTO opportunity_version(opportunity_id,run_id,evidence_id,previous_winners) VALUES(?,1,1,?)",
      [round.id, item.previous_winners],
    )
    db.exec("COMMIT")
    db.close()
    const core = new Tracker(dir, config)
    try {
      expect(core.get("PRAGMA user_version")?.user_version).toBe(16)
      expect(core.board("me")[0]).toMatchObject({
        previous_winners: item.previous_winners,
        previous_winners_source: null,
        expected_project_source: null,
      })
    } finally {
      core.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

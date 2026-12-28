// An import over the API while the core runs: an import client uploads in chunks, the server previews against the
// live board, and the client applies it. A server started with TRACKER_IMPORT_APPROVAL=1 first asks the team to approve
// that preview on the dashboard, and then applies only an approved, unchanged one. Two kinds:
// `sheet`, the old list's export (applyImport skips a round already imported), and `records`, another tracker's whole
// data from export_records, merged add-only by importRecords (src/transfer.ts). Replaying adds nothing; what people
// edited on the dashboard is never overwritten.
import { randomBytes } from "node:crypto"
import { z } from "zod"
import { applyImport, preview, readbackLines, type Readbacks } from "./import"
import { check, Problem, type Actor } from "./model"
import { importRecords, type Outcome, type Resolution } from "./transfer"
import { hash, type Store } from "./store"

const MAX_PLACEMENTS = 20000,
  MAX_RECORDS = 50000
export const uploadInput = {
  kind: z.enum(["sheet", "records"]).optional(),
  // Records in export order (profiles, sources, then opportunities): the batch runs whole, in upload order.
  records: z.array(z.record(z.string(), z.unknown())).max(2000).default([]),
  batch: z
    .string()
    .regex(/^imp-[a-f0-9]{16}$/)
    .optional(),
  placements: z.array(z.record(z.string(), z.unknown())).max(2000).default([]),
  readbacks: z
    .array(
      z.strictObject({
        tab_id: z.int(),
        lines: z.array(z.strictObject({ row: z.int().positive(), values: z.array(z.string()) })).max(5000),
      }),
    )
    .max(50)
    .default([]),
  report: z.string().max(400_000).optional(),
}
const uploadSchema = z.object(uploadInput)

function owned(core: Store, actor: Actor, batch: string) {
  const b = core.get("SELECT * FROM import_batch WHERE id=?", batch)
  check(b && b.client === actor.name, "Unknown import batch", 404)
  return b!
}

export function upload(core: Store, actor: Actor, input: z.input<typeof uploadSchema>) {
  check(actor.role === "import", "An import client is required", 403)
  const a = uploadSchema.parse(input)
  return core.atomic(() => {
    const id = a.batch ?? "imp-" + randomBytes(8).toString("hex")
    if (!a.batch)
      core.run(
        "INSERT INTO import_batch(id,client,kind,created) VALUES(?,?,?,?)",
        id,
        actor.name,
        a.kind ?? "sheet",
        core.now(),
      )
    const b = owned(core, actor, id)
    check(!a.kind || a.kind === b.kind, "This batch is of kind " + b.kind, 409)
    check(!b.previewed, "This batch was previewed; start a new batch to change it", 409)
    if (b.kind === "records") {
      check(
        !a.placements.length && !a.readbacks.length && a.report === undefined,
        "A records batch takes records only",
      )
      const records = [...JSON.parse(b.records), ...a.records]
      check(records.length <= MAX_RECORDS, "Too many records in one batch")
      core.run("UPDATE import_batch SET records=? WHERE id=?", JSON.stringify(records), id)
      return { batch: id, kind: "records", records: records.length }
    }
    check(!a.records.length, "A sheet batch takes placements, readbacks and a report")
    const placements = [...JSON.parse(b.placements), ...a.placements]
    check(placements.length <= MAX_PLACEMENTS, "Too many placements in one batch")
    const readbacks: Record<string, { row: number; values: string[] }[]> = JSON.parse(b.readbacks)
    for (const r of a.readbacks) readbacks[r.tab_id] = [...(readbacks[r.tab_id] ?? []), ...r.lines]
    core.run(
      "UPDATE import_batch SET placements=?,readbacks=?,report=? WHERE id=?",
      JSON.stringify(placements),
      JSON.stringify(readbacks),
      a.report ?? b.report,
      id,
    )
    return {
      batch: id,
      kind: "sheet",
      placements: placements.length,
      readback_lines: Object.values(readbacks).reduce((n, l) => n + l.length, 0),
    }
  })
}

const digestOf = (b: Record<string, any>) =>
  hash([b.kind, b.placements, b.readbacks, b.report, b.records].join("\0"))

// A dry run of a records batch against the board as it is now. importRecords undoes a dry run inside its own
// transaction, so it must never run inside another one.
function dryRun(core: Store, actor: Actor, b: Record<string, any>) {
  try {
    return importRecords(core, actor, JSON.parse(b.records), true)
  } catch (e) {
    if (e instanceof z.ZodError)
      throw new Problem(
        "Invalid records: " +
          e.issues
            .slice(0, 5)
            .map((i) => i.path.join(".") + " " + i.message)
            .join("; "),
      )
    throw e
  }
}

function previewRecords(core: Store, actor: Actor, b: Record<string, any>) {
  const run = dryRun(core, actor, b)
  const resultHash = hash(JSON.stringify(run.results))
  const digest = digestOf(b)
  const notable = run.results.filter(
    (r) => (r.status !== "created" && r.status !== "unchanged") || "reason" in r,
  )
  const out = { batch: b.id, kind: "records", summary: run.summary, results: notable }
  if (b.previewed && b.digest === digest && b.result_hash === resultHash && asked(core, b))
    return { ...out, approval: approval(core, b) }
  // A new preview, or the board moved since the last one: where approval is on, it is for this result, not an older one.
  const s = run.summary
  const body =
    `Approve moving ${s.records} records into the board (batch ${b.id} from ${actor.name}): ` +
    `${s.created} new, ${s.merged} merged, ${s.unchanged} unchanged, ${s.kept} kept as on the board, ` +
    `${s.review} for review (preview ${resultHash.slice(0, 8)})`
  return core.atomic(() => {
    // A new preview replaces one still waiting: its question is closed, so only the current one can be approved.
    closeQuestion(core, b, "Replaced by a newer preview of this batch")
    const question = ask(core, body, describe(run.results))
    core.run(
      "UPDATE import_batch SET previewed=?,digest=?,summary=?,result_hash=?,question_id=? WHERE id=?",
      core.now(),
      digest,
      JSON.stringify(s),
      resultHash,
      question,
      b.id,
    )
    return { ...out, approval: approval(core, owned(core, actor, b.id)) }
  })
}

function plan(b: Record<string, any>) {
  const lines: Record<string, { row: number; values: string[] }[]> = JSON.parse(b.readbacks)
  const readbacks: Readbacks = new Map(
    Object.entries(lines).map(([tab, l]) => [Number(tab), readbackLines(l)]),
  )
  return preview(JSON.parse(b.placements), readbacks, b.report)
}

export function previewBatch(core: Store, actor: Actor, batch: string) {
  check(actor.role === "import", "An import client is required", 403)
  const first = owned(core, actor, batch)
  check(!first.applied, "This batch was applied", 409)
  if (first.kind === "records") return previewRecords(core, actor, first)
  return core.atomic(() => {
    const b = owned(core, actor, batch)
    const p = plan(b)
    const known = (id: string) => !!core.get("SELECT 1 FROM import_record WHERE fingerprint=?", id)
    const clash = (id: string) => !known(id) && !!core.get("SELECT 1 FROM opportunity WHERE id=?", id)
    const summary = {
      ...p.summary,
      new_rounds: p.rounds.filter((r) => !known(r.c.id) && !clash(r.c.id)).length,
      already_imported: p.rounds.filter((r) => known(r.c.id)).length,
      conflicts_with_board: p.rounds.filter((r) => clash(r.c.id)).map((r) => r.c.id),
    }
    const digest = digestOf(b)
    if (b.previewed && b.digest === digest && asked(core, b))
      return { batch, summary, approval: approval(core, b) }
    const body =
      `Approve import ${batch} from ${actor.name}: ${summary.new_rounds} new rounds, ` +
      `${summary.already_imported} already imported, ${summary.conflicts_with_board.length} conflicting, ` +
      `${summary.skipped.length} skipped (preview ${digest.slice(0, 8)})`
    const fresh = p.rounds.filter((r) => !known(r.c.id) && !clash(r.c.id)).map((r) => r.c.title)
    const question = ask(
      core,
      body,
      lines([
        ["New opportunities", fresh],
        ["Not added, the board has another entry under the same id", summary.conflicts_with_board],
      ]),
    )
    core.run(
      "UPDATE import_batch SET previewed=?,digest=?,summary=?,question_id=? WHERE id=?",
      core.now(),
      digest,
      JSON.stringify(summary),
      question,
      batch,
    )
    return { batch, summary, approval: approval(core, owned(core, actor, batch)) }
  })
}

// A preview taken while approval was off raised no question; once it is on, the preview has to ask.
const asked = (core: Store, b: Record<string, any>) => !core.importApproval || !!b.question_id

function approval(core: Store, b: Record<string, any>) {
  const a =
    b.question_id &&
    core.get("SELECT verdict FROM answer WHERE question_id=? ORDER BY id DESC LIMIT 1", b.question_id)
  if (a?.verdict === "approved") return "approved" as const
  // A person's no stands whatever the setting says now.
  if (a?.verdict === "declined") return "declined" as const
  if (!core.importApproval) return "not_needed" as const
  return a ? ("declined" as const) : ("waiting" as const)
}

function closeQuestion(core: Store, b: Record<string, any>, why: string) {
  if (!b.question_id || !core.get("SELECT 1 FROM open_question WHERE id=?", b.question_id)) return
  core.run(
    "INSERT INTO answer(question_id,author,body,verdict,created) VALUES(?,?,?,?,?)",
    b.question_id,
    "import",
    why,
    "dismissed",
    core.now(),
  )
}

function ask(core: Store, body: string, contents: string): number | null {
  if (!core.importApproval) return null
  const why = contents + "\nNothing is on the board yet. Approve to add all of it; decline to drop it."
  const id = core.question(body, "other", "import", why, undefined, undefined, "maintainer")
  return id ?? core.get("SELECT id FROM open_question WHERE body=?", body)?.id ?? null
}

// What the person approves, by name: a count alone does not say what would change.
const LISTED = 60
function lines(groups: [string, string[]][]) {
  return groups
    .filter(([, items]) => items.length)
    .map(([label, items]) => {
      const more = items.length - LISTED
      return `${label} (${items.length}): ${items.slice(0, LISTED).join("; ")}${more > 0 ? `; and ${more} more` : ""}`
    })
    .join("\n")
}

function describe(results: Outcome[]) {
  const created = (type: Outcome["type"]) =>
    results.filter((r) => r.status === "created" && r.type === type).map((r) => r.title)
  return lines([
    ["New people and groups", created("profile")],
    ["New opportunities", created("opportunity")],
    ["New directions and projects", created("topic")],
    ["New sources", created("source")],
    ["New connector search summaries", created("search")],
    [
      "Added to what the board already has",
      results
        .filter((r) => r.status === "merged")
        .map((r) => r.title + (r.added ? " (+ " + r.added.join(", ") + ")" : "")),
    ],
    ["Left as the board has them", results.filter((r) => r.status === "kept").map((r) => r.title)],
    [
      "Set aside, asked separately afterwards",
      results.filter((r) => r.status === "review").map((r) => r.title + (r.reason ? ": " + r.reason : "")),
    ],
  ])
}

export function applyBatch(core: Store, actor: Actor, batch: string) {
  check(actor.role === "import", "An import client is required", 403)
  const b = owned(core, actor, batch)
  check(b.previewed, "Preview this batch first", 409)
  if (b.applied) return { batch, applied: b.applied_count, already: true }
  const state = approval(core, b)
  check(state !== "declined", "The import was declined", 409)
  check(state !== "waiting", "Waiting for approval", 409)
  check(digestOf(b) === b.digest, "The batch changed after its preview", 409)
  if (b.kind === "records") {
    // An approval covers the result that was shown. Without one the merge simply runs: it only ever adds.
    check(
      state !== "approved" || hash(JSON.stringify(dryRun(core, actor, b).results)) === b.result_hash,
      "The board changed since the approved preview: preview again for a new approval",
      409,
    )
    const run = importRecords(core, actor, JSON.parse(b.records), false)
    const applied = run.summary.created + run.summary.merged
    core.atomic(() => {
      closeQuestion(core, b, "Applied: this server does not ask for approval")
      core.run("UPDATE import_batch SET applied=?,applied_count=? WHERE id=?", core.now(), applied, batch)
      for (const r of run.results) if (r.status === "review") askReview(core, batch, r)
    })
    return { batch, applied, already: false, summary: run.summary }
  }
  const added = applyImport(core, plan(b))
  closeQuestion(core, b, "Applied: this server does not ask for approval")
  core.run("UPDATE import_batch SET applied=?,applied_count=? WHERE id=?", core.now(), added, batch)
  return { batch, applied: added, already: false }
}

// Each entry an import set aside becomes a question on the dashboard, with its reason in words, the rounds it
// collided with, and buttons to settle it (web/app.ts); resolveReview carries out the answer.
function askReview(core: Store, batch: string, r: Outcome) {
  const candidates = r.candidates ?? []
  const body = `Import set aside "${r.title}": ${r.reason ?? "no reason given"}`
  const why = candidates.length
    ? `Already on the board with the same link: ${candidates.map((c) => `"${c.title}"`).join(", ")}. ` +
      "Choose whether it is the same call (the imported notes, status and comments are added to that round " +
      "where it has none) or a different call (it is added as a round of its own), or skip it."
    : "Fix the cause and import it again, or skip it."
  const id = core.question(body, "other", "import-review", why, candidates[0]?.id, undefined, "maintainer")
  if (id)
    core.run(
      "INSERT INTO import_review(question_id,batch,record_id,title,reason,candidates) VALUES(?,?,?,?,?,?)",
      id,
      batch,
      r.id,
      r.title,
      r.reason ?? "",
      JSON.stringify(candidates),
    )
}

// The person's answer to a set-aside entry: "same:<round id>", "separate", or a dismissal to skip it.
export function resolveReview(core: Store, question: number) {
  const review = core.get("SELECT * FROM import_review WHERE question_id=?", question)
  if (!review || review.outcome) return null
  const answer = core.get("SELECT * FROM answer WHERE question_id=? ORDER BY id DESC LIMIT 1", question)
  if (!answer) return null
  const b = core.get("SELECT * FROM import_batch WHERE id=?", review.batch)!
  const record = JSON.parse(b.records).find((x: { id?: string }) => x.id === review.record_id)
  const choice: string = answer.verdict === "approved" ? answer.body : "skip"
  const resolution: Resolution | null = choice.startsWith("same:")
    ? { as: choice.slice(5) }
    : choice === "separate"
      ? { separate: true }
      : null
  let outcome = "skipped"
  const named = (id: string) => JSON.parse(review.candidates).some((c: { id: string }) => c.id === id)
  if (resolution && "as" in resolution && !named(resolution.as!))
    outcome = "refused: not one of the rounds named"
  else if (resolution && record) {
    const run = importRecords(core, { name: b.client, role: "import" }, [record], false, {
      [review.record_id]: resolution,
    })
    const r = run.results[0]
    outcome = r.status + (r.reason ? ": " + r.reason : "")
  }
  core.run("UPDATE import_review SET outcome=? WHERE question_id=?", outcome, question)
  return outcome
}

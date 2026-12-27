// An import over the API while the core runs: an import client uploads the old list in chunks, the server previews
// it against the live board and asks the team to approve that preview, and only an approved, unchanged preview is
// applied. Replaying adds nothing; what people edited on the dashboard is never overwritten (applyImport skips a
// round already imported).
import { randomBytes } from "node:crypto"
import { z } from "zod"
import { applyImport, preview, readbackLines, type Readbacks } from "./import"
import { check, type Actor } from "./model"
import { hash, type Store } from "./store"

const MAX_PLACEMENTS = 20000
export const uploadInput = {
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
        "sheet",
        core.now(),
      )
    const b = owned(core, actor, id)
    check(!b.previewed, "This batch was previewed; start a new batch to change it", 409)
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
      placements: placements.length,
      readback_lines: Object.values(readbacks).reduce((n, l) => n + l.length, 0),
    }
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
  return core.atomic(() => {
    const b = owned(core, actor, batch)
    check(!b.applied, "This batch was applied", 409)
    const p = plan(b)
    const known = (id: string) => !!core.get("SELECT 1 FROM import_record WHERE fingerprint=?", id)
    const clash = (id: string) => !known(id) && !!core.get("SELECT 1 FROM opportunity WHERE id=?", id)
    const summary = {
      ...p.summary,
      new_rounds: p.rounds.filter((r) => !known(r.c.id) && !clash(r.c.id)).length,
      already_imported: p.rounds.filter((r) => known(r.c.id)).length,
      conflicts_with_board: p.rounds.filter((r) => clash(r.c.id)).map((r) => r.c.id),
    }
    const digest = hash(b.placements + "\0" + b.readbacks + "\0" + b.report)
    if (b.previewed && b.digest === digest) return { batch, summary, approval: approval(core, b) }
    const body =
      `Approve import ${batch} from ${actor.name}: ${summary.new_rounds} new rounds, ` +
      `${summary.already_imported} already imported, ${summary.conflicts_with_board.length} conflicting, ` +
      `${summary.skipped.length} skipped (preview ${digest.slice(0, 8)})`
    const q = core.question(
      body,
      "other",
      "import",
      "An import client previewed this batch against the live board. Approve to let it apply; decline to drop it.",
      undefined,
      undefined,
      "maintainer",
    )
    const question = q ?? core.get("SELECT id FROM open_question WHERE body=?", body)?.id ?? null
    core.run(
      "UPDATE import_batch SET previewed=?,digest=?,summary=?,question_id=? WHERE id=?",
      core.now(),
      digest,
      JSON.stringify(summary),
      question,
      batch,
    )
    return { batch, summary, approval: "waiting" as const }
  })
}

function approval(core: Store, b: Record<string, any>) {
  if (!b.question_id) return "waiting" as const
  const a = core.get("SELECT verdict FROM answer WHERE question_id=? ORDER BY id DESC LIMIT 1", b.question_id)
  return !a ? ("waiting" as const) : a.verdict === "approved" ? ("approved" as const) : ("declined" as const)
}

export function applyBatch(core: Store, actor: Actor, batch: string) {
  check(actor.role === "import", "An import client is required", 403)
  const b = owned(core, actor, batch)
  check(b.previewed, "Preview this batch first", 409)
  if (b.applied) return { batch, applied: b.applied_count, already: true }
  const state = approval(core, b)
  check(state === "approved", state === "declined" ? "The import was declined" : "Waiting for approval", 409)
  check(
    hash(b.placements + "\0" + b.readbacks + "\0" + b.report) === b.digest,
    "The batch changed after its preview",
  )
  const added = applyImport(core, plan(b))
  core.run("UPDATE import_batch SET applied=?,applied_count=? WHERE id=?", core.now(), added, batch)
  return { batch, applied: added, already: false }
}

// Bring an existing application register over: proposals, submission dates, receipts, draft links and outcomes.
// Preview matches each entry to a round already on the board and says what apply would do; apply creates only the
// proposals that are new, under a stable id, so a replay changes nothing and manual edits survive.
import { z } from "zod"
import { readFileSync } from "node:fs"
import { catalogSchema, check, date, mutation } from "./model"
import { stages } from "./opportunity"
import { hash, Store } from "./store"

const text = z.string().trim().min(1)
const entry = z.strictObject({
  round: z.strictObject({ id: text.optional(), link: z.url().optional(), title: text.optional() }),
  // The register's own id for this proposal, stable across exports. Without one an entry is only reviewed.
  proposal_id: text.max(200).optional(),
  title: text.max(300),
  status: z.enum(stages).optional(),
  applicants: z
    .array(z.strictObject({ kind: z.string(), name: text.max(200) }))
    .max(100)
    .default([]),
  channel: text.optional(),
  submitted: date.optional(),
  receipt: text.optional(),
  decision_from: date.optional(),
  decision_to: date.optional(),
  next_check: date.optional(),
  notes: text.optional(),
  drafts: z
    .array(z.strictObject({ label: text.max(180), url: z.url() }))
    .max(50)
    .default([]),
})
export const register = z.strictObject({ version: z.literal(1), proposals: z.array(entry).max(5000) })
export type Entry = z.infer<typeof entry>

type Round = { id: string; title: string; link: string | null }
export type Planned = { index: number; round: string; id: string; title: string; action: "create" | "exists" }
export type Unresolved = { index: number; title: string; reason: string; candidates: string[] }

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ")
const linkKey = (s: string) => s.trim().replace(/\/+$/, "").replace(/#.*$/, "")
export const proposalId = (round: string, own: string) => "reg-" + hash(round + "\0" + own).slice(0, 32)

function matchRound(e: Entry, rounds: Round[]): { round?: string; reason?: string; candidates: string[] } {
  if (e.round.id) {
    const hit = rounds.find((r) => r.id === e.round.id)
    return hit ? { round: hit.id, candidates: [] } : { reason: "no round with this id", candidates: [] }
  }
  if (e.round.link) {
    const hits = rounds.filter((r) => r.link && linkKey(r.link) === linkKey(e.round.link!))
    if (hits.length === 1) return { round: hits[0].id, candidates: [] }
    if (hits.length > 1)
      return { reason: "several rounds share this link", candidates: hits.map((r) => r.id) }
  }
  // A title alone may name another edition of the same programme: listed for review, never applied.
  const byTitle = e.round.title ? rounds.filter((r) => norm(r.title) === norm(e.round.title!)) : []
  return {
    reason: byTitle.length ? "matched by title only: confirm the edition" : "no matching round",
    candidates: byTitle.map((r) => r.id),
  }
}

const toMutation = (e: Entry, round: string) =>
  mutation.safeParse({
    type: "proposal",
    id: round,
    revision: 0,
    title: e.title,
    status: e.status,
    applicants: e.applicants,
    drafts: e.drafts,
    channel: e.channel,
    submitted: e.submitted,
    receipt: e.receipt,
    decision_from: e.decision_from,
    decision_to: e.decision_to,
    next_check: e.next_check,
    notes: e.notes,
  })

export function previewRegister(core: Store, input: unknown) {
  const reg = register.parse(input)
  const rounds = core.all("SELECT id,title,link FROM opportunity WHERE state='confirmed'") as Round[]
  const planned: Planned[] = [],
    unresolved: Unresolved[] = [],
    seen = new Set<string>()
  reg.proposals.forEach((e, index) => {
    const skip = (reason: string, candidates: string[] = []) =>
      unresolved.push({ index, title: e.title, reason, candidates })
    const m = matchRound(e, rounds)
    if (!m.round) return skip(m.reason!, m.candidates)
    if (!e.proposal_id) return skip("no stable proposal id in the register", [m.round])
    if (!e.status) return skip("no stage: the register does not say where this proposal stands", [m.round])
    if (e.submitted && ["draft", "in_review", "ready"].includes(e.status))
      return skip("a submission date on a proposal that is not submitted", [m.round])
    if (e.decision_from && e.decision_to && e.decision_from > e.decision_to)
      return skip("decision dates out of order", [m.round])
    const valid = toMutation(e, m.round)
    if (!valid.success)
      return skip(
        "invalid: " + valid.error.issues.map((i) => i.path.join(".") + " " + i.message).join("; "),
        [m.round],
      )
    const id = proposalId(m.round, e.proposal_id)
    if (seen.has(id)) return skip("the same proposal twice in the register", [m.round])
    seen.add(id)
    const exists = !!core.get("SELECT id FROM proposal WHERE id=?", id)
    planned.push({ index, round: m.round, id, title: e.title, action: exists ? "exists" : "create" })
  })
  const summary = {
    entries: reg.proposals.length,
    create: planned.filter((p) => p.action === "create").length,
    exists: planned.filter((p) => p.action === "exists").length,
    unresolved: unresolved.length,
    withoutSubmissionDate: planned.filter((p) => !reg.proposals[p.index].submitted).length,
  }
  return { reg, planned, unresolved, summary }
}

export function applyRegister(
  core: Store,
  plan: ReturnType<typeof previewRegister>,
  user = "Register import",
) {
  let created = 0
  core.atomic(() => {
    for (const p of plan.planned) {
      if (core.get("SELECT id FROM proposal WHERE id=?", p.id)) continue
      const m = toMutation(plan.reg.proposals[p.index], p.round)
      check(m.success && m.data.type === "proposal", "The register changed since its preview")
      if (m.success && m.data.type === "proposal") core.importProposal(user, m.data, p.id)
      created++
    }
  })
  return created
}

if (import.meta.main) {
  process.umask(0o077)
  const file = Bun.argv[2]
  check(file && !file.startsWith("--"), "Usage: bun src/register.ts /path/to/register.json [--apply]")
  const folder = process.env.TRACKER_DATA ?? ".data/tracker"
  const config = catalogSchema.parse(
    Bun.YAML.parse(readFileSync(process.env.TRACKER_CATALOG ?? "config/rubrics.yaml", "utf8")),
  )
  const core = new Store(folder, config)
  try {
    const plan = previewRegister(core, JSON.parse(readFileSync(file, "utf8")))
    console.log(plan.summary)
    for (const u of plan.unresolved)
      console.log(
        `review #${u.index} ${u.title}: ${u.reason}${u.candidates.length ? " (" + u.candidates.join(", ") + ")" : ""}`,
      )
    if (Bun.argv.includes("--apply")) console.log("Proposals created", applyRegister(core, plan))
    else console.log("Preview only. Nothing written.")
  } finally {
    core.close()
  }
}

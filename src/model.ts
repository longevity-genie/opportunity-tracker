import { z } from "zod"
import { stages, cadences, applicantKinds, policyLabels, factKeys, facts, type Fact } from "./opportunity"

export const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,149}$/)
export const text = z.string().trim().min(1).max(4000)
export const url = z
  .url({ protocol: /^https?$/ })
  .max(2048)
  .refine((v) => {
    const u = URL.parse(v)
    return !!u && !u.username && !u.password
  }, "A link cannot contain credentials")
export const date = z.iso.date()
export const source = z
  .strictObject({
    id,
    title: text.optional(),
    url: text,
    kind: z.enum(["public", "discovery", "login", "connector"]),
    cadence: z.enum(cadences),
    paused: z.boolean().default(false),
    owner: text.optional(),
    rationale: text.optional(),
    discovered: date.optional(),
    alternate_urls: z.array(url).max(25).optional(),
    pull: z
      .strictObject({
        query: text.optional(),
        topic: text.max(200).optional(),
        instructions: text.optional(),
        cursor_type: z.enum(["message_id", "timestamp", "page", "none"]).optional(),
        initial_cursor: text.max(300).optional(),
        min_items: z.int().nonnegative().optional(),
        exclude_own_reports: z.boolean().optional(),
      })
      .optional(),
    read_by: id.default("server"),
    fallback: id.optional(),
    connector: id.optional(),
    account: text.optional(),
    may_leave: z.enum(["facts", "facts+excerpt", "full"]).default("facts"),
    rubrics: z
      .array(id)
      .min(1)
      .refine((rs) => new Set(rs).size === rs.length, "Duplicate categories"),
  })
  .refine(
    (s) => (s.kind === "connector" ? !!s.connector : url.safeParse(s.url).success),
    "Expected connector or web address",
  )
  .refine(
    (s) => (s.kind === "login") === (s.read_by !== "server"),
    "Only login sources require a named Chrome client",
  )
  .refine(
    (s) => !s.fallback || (["public", "discovery"].includes(s.kind) && s.fallback !== "server"),
    "Browser fallback needs a named client and a public page",
  )
export const catalogSchema = z
  .strictObject({
    audience: z.strictObject({
      id,
      title: text,
      timezone: text.refine((t) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: t })
          return true
        } catch {
          return false
        }
      }),
    }),
    rubrics: z
      .array(z.strictObject({ id, title: text, criteria: text, fields: z.array(id).optional() }))
      .min(1),
    sources: z.array(source),
  })
  .superRefine((c, ctx) => {
    for (const list of [c.rubrics, c.sources])
      if (new Set(list.map((x) => x.id)).size !== list.length)
        ctx.addIssue({ code: "custom", message: "Duplicate catalog id" })
    for (const s of c.sources)
      for (const r of s.rubrics)
        if (!c.rubrics.some((x) => x.id === r))
          ctx.addIssue({ code: "custom", message: "Unknown rubric " + r })
  })
export const profiles = z.array(
  z.strictObject({
    id,
    title: text,
    kind: z.enum(["person", "organisation", "project"]),
    facts: z.record(z.string(), z.unknown()),
  }),
)
export type Catalog = z.infer<typeof catalogSchema>
export const statuses = [
  "new",
  "conditional",
  "applying",
  "submitted",
  "accepted",
  "rejected",
  "withdrawn",
  "passed",
  "excluded",
] as const
const narrative = Object.fromEntries(
  factKeys.map((k) => [k, text.describe(facts[k][1]).optional()]),
) as Record<Fact, z.ZodOptional<z.ZodString>>
const policy = z.enum(Object.keys(policyLabels) as (keyof typeof policyLabels)[])
const descriptions = { ...narrative, ai_policy_status: policy.optional() }
const kind = z.enum(Object.keys(applicantKinds) as (keyof typeof applicantKinds)[])
const applicant = z.strictObject({ kind, name: text.max(200), profile_id: id.optional() })
const applicants = z
  .array(applicant)
  .max(100)
  .refine(
    (a) => new Set(a.map((x) => x.kind + "/" + x.name.toLowerCase())).size === a.length,
    "An applicant can only be listed once",
  )
const teamFields = {
  priority: z.int().min(0).max(3).nullable().optional(),
  applicants: applicants.optional(),
  next_action: text.nullable().optional(),
}
const corrections = Object.fromEntries(factKeys.map((k) => [k, text.nullable().optional()])) as Record<
  Fact,
  z.ZodOptional<z.ZodNullable<z.ZodString>>
>
export const fields = z
  .strictObject({
    deadline_utc: z.iso.datetime().optional(),
    deadline_date: date.optional(),
    deadline_local: text.optional(),
    deadline_note: text.optional(),
    decision_from: date.optional(),
    decision_to: date.optional(),
    decision_precision: z.enum(["exact", "window", "month", "unpublished"]).optional(),
    decision_basis: z.enum(["organiser", "internal"]).optional(),
    expected_project_source: text.max(500).optional(),
    previous_winners_source: text.max(500).optional(),
    ...descriptions,
  })
  .refine((f) => !f.expected_project_source || f.expected_project, "A project source requires project text")
  .refine((f) => !f.previous_winners_source || f.previous_winners, "A winners source requires winners text")
  .refine((f) => !(f.deadline_utc && f.deadline_date), "Send either a timestamp in UTC or a date alone")
  .refine(
    (f) => !f.decision_from || !f.decision_to || f.decision_to >= f.decision_from,
    "Invalid decision window",
  )
export const fit = z.strictObject({
  eligibility: z.enum(["eligible", "not_eligible", "unknown"]),
  score: z.int().min(0).max(100).optional(),
  reason: text,
  missing: text.optional(),
  project_id: id.optional(),
})
export const call = z.strictObject({
  id,
  title: text.max(300),
  link: url,
  rubrics: z.array(id).min(1).max(20),
  programme: z.strictObject({ id, title: text, organiser: text.optional() }).optional(),
  state: z.enum(["lead", "confirmed", "excluded", "duplicate"]).default("confirmed"),
  duplicate_of: id.optional(),
  reason: text.optional(),
  fields,
  fit: fit.optional(),
})
export type Call = z.infer<typeof call>
export const update = z
  .strictObject({
    id: id.optional(),
    link: url.optional(),
    title: text.max(300).optional(),
    rubrics: z.array(id).min(1).optional(),
    reference: text
      .max(500)
      .describe(
        "Stable source location, e.g. sheet id + row or mailbox + message id. No credentials or raw messages.",
      ),
    expected_version: z.int().positive().optional(),
    create_if_missing: z.boolean().default(false),
    fields: fields.refine((f) => Object.keys(f).length > 0, "Provide facts to update"),
  })
  .refine((r) => !!(r.id || r.link), "Provide a round id or official link")
export type Update = z.infer<typeof update>
export const lease = z.strictObject({ job_id: z.int().positive(), generation: z.int().positive() })
export const attempt = lease.extend({
  method: z.enum(["http", "headless", "connector", "browser"]),
  outcome: z.enum([
    "ok",
    "partial",
    "shell_only",
    "blocked",
    "login_wall",
    "session_expired",
    "error",
    "timeout",
  ]),
  detail: text.max(500).optional(),
  validated: z.boolean().default(false),
  cursor: text.max(300).optional(),
  items: z.int().nonnegative().optional(),
  excerpt: text.max(1500).optional(),
  content: z.string().min(1).max(500000).optional(),
  updates: z.array(update).max(100).default([]),
  calls: z.array(call).max(100).default([]),
  hint: text.max(300).optional(),
  result: z
    .strictObject({
      kind: z.enum(["accepted", "rejected", "waitlisted", "results_published", "date_moved"]),
      note: text,
    })
    .optional(),
})
export type Attempt = z.infer<typeof attempt>
// How a date or result is known: a receipt or notice in hand, a person's report without one, or not recorded.
export const bases = ["receipt", "reported", "not_recorded"] as const
export const proposalResult = {
  submitted_basis: z.enum(bases).optional(),
  outcome_basis: z.enum(bases).optional(),
  award: text.max(300).optional(),
  conditions: text.max(4000).optional(),
  tasks: z
    .array(z.strictObject({ task: text.max(500), due: date.optional(), done: z.boolean().optional() }))
    .max(50)
    .optional(),
}
export const linkKinds = ["website", "linkedin", "github", "scholar", "orcid", "other"] as const
export const profileLinks = z.array(z.strictObject({ kind: z.enum(linkKinds), url })).max(20)
export const topicLink = z.strictObject({ kind: z.enum(["person", "opportunity", "proposal", "topic"]), id })
export const mutation = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("source"), definition: source, revision: z.int().nonnegative() }),
  z.strictObject({ type: z.literal("check_source"), source_id: id }),
  z.strictObject({
    type: z.literal("proposal"),
    id,
    proposal_id: id.optional(),
    revision: z.int().nonnegative(),
    title: text.max(300),
    status: z.enum(stages),
    applicants,
    drafts: z.array(z.strictObject({ label: text.max(180), url })).max(50),
    channel: text.optional(),
    submitted: date.optional(),
    receipt: text.optional(),
    decision_from: date.optional(),
    decision_to: date.optional(),
    next_check: date.optional(),
    notes: text.optional(),
    ...proposalResult,
  }),
  z.strictObject({
    type: z.literal("comment"),
    id,
    body: z
      .string()
      .min(1)
      .max(6000)
      .refine((s) => !!s.trim()),
  }),
  z.strictObject({ type: z.literal("read_opportunity"), id, activity: z.int().positive() }),
  z.strictObject({ type: z.literal("bookmark"), id, saved: z.boolean() }),
  z.strictObject({
    type: z.literal("track"),
    id,
    status: z.enum(statuses),
    revision: z.int().nonnegative(),
    ...teamFields,
    next_check: date.nullable().optional(),
    condition: text.nullable().optional(),
    // Why the team passed on or excluded the call, for later searches.
    declined_reason: text.max(2000).nullable().optional(),
    channel: text.optional(),
    evidence: text.optional(),
  }),
  z.strictObject({
    type: z.literal("label"),
    id,
    verdict: z.enum(["relevant", "irrelevant", "wrong_rubric", "wrong_eligibility"]),
    comment: text.optional(),
  }),
  z.strictObject({ type: z.literal("chat_lead"), nonce: z.uuid(), body: text }),
  z.strictObject({ type: z.literal("ask_lead"), id, body: text }),
  z.strictObject({ type: z.literal("read_reply"), request_id: z.int().positive() }),
  z.strictObject({
    type: z.literal("answer"),
    question: z.int().positive(),
    body: text,
    verdict: z.enum(["answered", "approved", "declined", "dismissed"]).default("answered"),
  }),
  z.strictObject({
    type: z.literal("add"),
    title: text.max(300),
    link: url,
    rubric: id,
    deadline_date: date.optional(),
    ...descriptions,
    ...teamFields,
  }),
  z.strictObject({
    type: z.literal("details"),
    id,
    version: z.int().positive(),
    fields: z
      .strictObject(corrections)
      .extend({ ai_policy_status: policy.nullable().optional() })
      .refine((v) => Object.keys(v).length > 0, "No changes to save"),
  }),
  z.strictObject({
    type: z.literal("profile"),
    id: id.optional(),
    revision: z.int().nonnegative(),
    kind,
    name: text.max(200),
    affiliation: text.optional(),
    expertise: text.optional(),
    notes: text.optional(),
    groups: z.array(id).max(100),
    rubrics: z.array(id).max(100),
    links: profileLinks.optional(),
  }),
  z.strictObject({
    type: z.literal("topic"),
    id: id.optional(),
    revision: z.int().nonnegative(),
    kind: z.enum(["direction", "project"]),
    title: text.max(300),
    summary: text.max(6000).optional(),
    period: text.max(100).optional(),
    url: url.optional(),
    rubrics: z.array(id).max(100),
    links: z.array(topicLink).max(500),
  }),
  z.strictObject({ type: z.literal("remove_topic"), id, revision: z.int().positive() }),
  // Keep one round and fold a second record of the same round into it.
  z.strictObject({ type: z.literal("merge"), id, duplicate: id }),
  // Replace a call's categories, to drop a stray one or add a missing one.
  z.strictObject({
    type: z.literal("categories"),
    id,
    rubrics: z.array(id).min(1).max(20),
  }),
  z.strictObject({
    type: z.literal("remove_profile"),
    id,
    revision: z.int().positive(),
  }),
])
export type Mutation = z.infer<typeof mutation>
export const clientRoles = ["server", "browser", "import"] as const
export type Actor = { name: string; role: "local" | (typeof clientRoles)[number] }
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}
export function check(value: unknown, message: string, status = 400): asserts value {
  if (!value) throw new Problem(message, status)
}
export function day(now: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}
export const addDays = (d: string, n: number) =>
  new Date(Date.parse(d) + 86400000 * n).toISOString().slice(0, 10)
export const utc = (iso: string) => new Date(iso).toISOString().slice(0, 19).replace("T", " ")

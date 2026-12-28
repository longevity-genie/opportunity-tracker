// Move a tracker's data into another one, usually a person's local tracker into a team's shared server.
// The sender reads self-contained records and the receiver adds what it lacks. What the receiver already holds is
// never changed, so a repeated or interrupted transfer is simply run again.
import { z } from "zod"
import { addSearch, searchRecord } from "./searches"
import {
  call,
  check,
  date,
  fields,
  fit,
  id,
  mutation,
  Problem,
  profileLinks,
  topicLink,
  proposalResult,
  source,
  statuses,
  text,
  type Actor,
  type Mutation,
} from "./model"
import { applicantKinds, stages } from "./opportunity"
import type { Row, Store } from "./store"

const stamp = z.iso.datetime()
const body = z.string().min(1).max(6000)
const kind = z.enum(Object.keys(applicantKinds) as (keyof typeof applicantKinds)[])
const person = z.strictObject({ kind, name: text.max(200), profile_id: id.optional() })
const profileRecord = z.strictObject({
  type: z.literal("profile"),
  id,
  kind,
  name: text.max(200),
  affiliation: text.optional(),
  expertise: text.optional(),
  notes: text.optional(),
  rubrics: z.array(id).max(100),
  groups: z.array(z.strictObject({ id, kind, name: text.max(200) })).max(100),
  links: profileLinks.optional(),
})
const sourceRecord = z.strictObject({ type: z.literal("source"), definition: source })
const proposalRecord = z.strictObject({
  id,
  title: text.max(300),
  status: z.enum(stages),
  applicants: z.array(person).max(100),
  drafts: z.array(z.strictObject({ label: text.max(180), url: z.url() })).max(50),
  channel: text.optional(),
  submitted: date.optional(),
  receipt: text.optional(),
  decision_from: date.optional(),
  decision_to: date.optional(),
  next_check: date.optional(),
  notes: text.optional(),
  ...proposalResult,
})
const opportunityRecord = z.strictObject({
  type: z.literal("opportunity"),
  ...call.omit({ fit: true }).shape,
  fields,
  fit: fit.omit({ project_id: true }).optional(),
  tracking: z
    .strictObject({
      status: z.enum(statuses),
      priority: z.int().min(0).max(3).optional(),
      condition: text.optional(),
      next_action: text.optional(),
      next_check: date.optional(),
      declined_reason: text.optional(),
      applicants: z.array(person).max(100),
      updated: stamp,
    })
    .optional(),
  submissions: z
    .array(
      z.strictObject({
        submitted: stamp,
        evidence: text.optional(),
        channel: text.optional(),
        outcome: z.enum(["accepted", "rejected", "waitlisted", "withdrawn"]).optional(),
        outcome_at: stamp.optional(),
        outcome_basis: z.enum(["user_confirmed", "outcome_seen"]).optional(),
      }),
    )
    .max(100),
  notes: z.array(z.strictObject({ author: text.max(400), body, created: stamp })).max(1000),
  labels: z
    .array(
      z.strictObject({
        verdict: z.enum(["relevant", "irrelevant", "wrong_rubric", "wrong_eligibility"]),
        comment: text.optional(),
        author: text.max(400),
        created: stamp,
      }),
    )
    .max(1000),
  proposals: z.array(proposalRecord).max(100),
  questions: z
    .array(
      z.strictObject({
        kind: z.enum(["result", "sign_in", "eligibility", "rule_proposal", "other"]),
        body: text,
        reason: text.optional(),
        owner: text.optional(),
        due: date.optional(),
        raised_by: text.max(300),
        created: stamp,
        proposal: id.optional(),
        answer: z
          .strictObject({
            author: text.max(400),
            body: text,
            verdict: z.enum(["answered", "approved", "declined", "dismissed"]).optional(),
            created: stamp,
          })
          .optional(),
      }),
    )
    .max(1000),
  // Lets the receiver recognise a list or register entry the sender has already applied.
  imported: z.boolean(),
  receipts: z
    .array(z.strictObject({ fingerprint: z.string().regex(/^[a-f0-9]{64}$/), reference: text.max(700) }))
    .max(1000),
})
const topicRecord = z.strictObject({
  type: z.literal("topic"),
  id,
  kind: z.enum(["direction", "project"]),
  title: text.max(300),
  summary: text.max(6000).optional(),
  period: text.max(100).optional(),
  url: z.url().optional(),
  rubrics: z.array(id).max(100),
  links: z.array(topicLink).max(500),
})
// A historical report can supply missing research for an existing round only.
const reportRecord = z
  .strictObject({
    type: z.literal("report"),
    id,
    title: text.max(300),
    link: call.shape.link,
    date,
    publication: z.enum(["published", "draft"]),
    expected_project: text.optional(),
    previous_winners: text.optional(),
  })
  .refine((r) => r.expected_project || r.previous_winners, "No research supplied")
export const transferRecord = z.discriminatedUnion("type", [
  searchRecord,
  reportRecord,
  profileRecord,
  sourceRecord,
  opportunityRecord,
  topicRecord,
])
export type TransferRecord = z.infer<typeof transferRecord>
type Opportunity = z.infer<typeof opportunityRecord>
type Person = z.infer<typeof person>

const compact = <T extends Row>(r: T) =>
  Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== undefined)) as T
const pick = (r: Row, ...keys: string[]) => compact(Object.fromEntries(keys.map((k) => [k, r[k]])))
const factNames = Object.keys(fields.shape)
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b)
function canonical(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]"
  if (v && typeof v === "object")
    return (
      "{" +
      Object.entries(v)
        .filter(([, x]) => x !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, x]) => JSON.stringify(k) + ":" + canonical(x))
        .join(",") +
      "}"
    )
  return JSON.stringify(v)
}

// The checkpoint a connector reached is keyed to the reader's own context, so it travels as the starting point.
function checkpoint(core: Store, d: z.infer<typeof source>) {
  if (d.kind !== "connector" || !d.pull) return d
  const { topic, query, cursor_type, initial_cursor } = d.pull
  const scope = [d.connector, d.account ?? null, topic, query, cursor_type, initial_cursor].map(
    (x) => x ?? null,
  )
  const memory = core
    .all(
      "SELECT actor,watermark FROM source_memory WHERE source_id=? AND method='connector' AND watermark IS NOT NULL ORDER BY last_complete DESC",
      d.id,
    )
    .find((m) => {
      try {
        return same(JSON.parse(m.actor).slice(1), scope)
      } catch {
        return false
      }
    })
  return memory ? { ...d, pull: { ...d.pull, initial_cursor: memory.watermark } } : d
}

function profileOf(core: Store, key: string) {
  const all = core.directory()
  const p = all.find((x) => x.id === key)
  if (!p) return
  return profileRecord.parse({
    type: "profile",
    ...pick(p, "id", "kind", "name", "affiliation", "expertise", "notes", "rubrics"),
    ...(p.links?.length ? { links: p.links } : {}),
    groups: all
      .filter((g) => p.groups.includes(g.id))
      .map((g) => pick(g, "id", "kind", "name"))
      .sort((a, b) => (a.id < b.id ? -1 : 1)),
  })
}

function opportunityOf(core: Store, key: string): Opportunity | undefined {
  const o = core.get("SELECT * FROM opportunity WHERE id=?", key)
  if (!o) return
  const v = core.get("SELECT * FROM current_version WHERE opportunity_id=?", key) ?? {}
  const facts = pick(v, ...factNames)
  if (facts.deadline_utc) {
    facts.deadline_utc = facts.deadline_utc.replace(" ", "T") + "Z"
    delete facts.deadline_date
  }
  const t = core.get("SELECT * FROM tracking WHERE opportunity_id=?", key)
  const f = core.get("SELECT * FROM current_fit WHERE opportunity_id=?", key)
  const p = o.programme_id && core.get("SELECT id,title,organiser FROM programme WHERE id=?", o.programme_id)
  const rows = (table: string) =>
    core.all("SELECT * FROM " + table + " WHERE opportunity_id=? ORDER BY id", key)
  const links = (proposal: string) =>
    core.all("SELECT label,url FROM draft WHERE proposal_id=? ORDER BY position", proposal)
  return opportunityRecord.parse({
    type: "opportunity",
    ...pick(o, "id", "title", "link", "state", "duplicate_of"),
    ...(o.state_reason ? { reason: o.state_reason } : {}),
    ...(p ? { programme: compact(p) } : {}),
    rubrics: core
      .all("SELECT rubric_id FROM opportunity_rubric WHERE opportunity_id=? ORDER BY rubric_id", key)
      .map((r) => r.rubric_id),
    fields: facts,
    ...(f ? { fit: pick(f, "eligibility", "score", "reason", "missing") } : {}),
    ...(t
      ? {
          tracking: {
            ...pick(
              t,
              "status",
              "priority",
              "condition",
              "next_action",
              "next_check",
              "declined_reason",
              "updated",
            ),
            applicants: JSON.parse(t.applicants),
          },
        }
      : {}),
    submissions: rows("submission").map((s) =>
      pick(s, "submitted", "evidence", "channel", "outcome", "outcome_at", "outcome_basis"),
    ),
    notes: rows("note").map((n) => pick(n, "author", "body", "created")),
    labels: rows("label").map((l) => pick(l, "verdict", "comment", "author", "created")),
    proposals: rows("proposal").map((x) => ({
      ...pick(
        x,
        "id",
        "title",
        "status",
        "channel",
        "submitted",
        "receipt",
        "decision_from",
        "decision_to",
        "next_check",
        "notes",
        "submitted_basis",
        "outcome_basis",
        "award",
        "conditions",
      ),
      applicants: JSON.parse(x.applicants),
      ...(JSON.parse(x.tasks ?? "[]").length ? { tasks: JSON.parse(x.tasks) } : {}),
      drafts: links(x.id),
    })),
    questions: rows("question").map((q) => {
      const a = core.get("SELECT * FROM answer WHERE question_id=? ORDER BY id LIMIT 1", q.id)
      return {
        ...pick(q, "kind", "body", "reason", "owner", "due", "raised_by", "created"),
        ...(q.proposal_id ? { proposal: q.proposal_id } : {}),
        ...(a ? { answer: pick(a, "author", "body", "verdict", "created") } : {}),
      }
    }),
    imported: !!core.get("SELECT 1 AS x FROM import_record WHERE fingerprint=?", key),
    receipts: core.all(
      "SELECT fingerprint,reference FROM update_receipt WHERE opportunity_id=? ORDER BY fingerprint",
      key,
    ),
  })
}

// Groups precede their members and duplicates follow the rounds they point to, so each record finds what it names.
export function exportRecords(core: Store, offset = 0, limit = 50) {
  const profiles = core.all("SELECT id FROM directory ORDER BY kind='member',id").map((r) => r.id)
  const sources = (core.sourceList() as Row[]).filter((s) => s.managed_by === "dashboard")
  const rounds = core.all("SELECT id FROM opportunity ORDER BY duplicate_of IS NOT NULL,id").map((r) => r.id)
  const readers: { id: string; read: () => TransferRecord }[] = [
    ...profiles.map((id) => ({ id, read: () => profileOf(core, id)! })),
    ...sources.map((s) => ({
      id: s.source_id,
      read: () => sourceRecord.parse({ type: "source", definition: checkpoint(core, s.definition) }),
    })),
    ...rounds.map((id) => ({ id, read: () => opportunityOf(core, id)! })),
    // After the people and calls they link to; directions before the projects that serve them.
    ...core
      .topics()
      .sort((a, b) => (a.kind === b.kind ? (a.id < b.id ? -1 : 1) : a.kind === "direction" ? -1 : 1))
      .map((t) => ({
        id: t.id,
        read: () =>
          topicRecord.parse({
            type: "topic",
            ...pick(t, "id", "kind", "title", "summary", "period", "url"),
            rubrics: t.rubrics,
            links: t.links,
          }),
      })),
  ]
  // One entry an older version wrote loosely is named, and does not hold back the rest.
  const page = readers.slice(offset, offset + limit).map(({ id, read }) => {
    try {
      return { record: read() }
    } catch (e) {
      if (!(e instanceof z.ZodError)) throw e
      return { problem: { id, reason: e.issues.map((i) => i.path.join(".") + ": " + i.message).join("; ") } }
    }
  })
  const count = (sql: string) => core.get(sql)!.n as number
  return {
    total: readers.length,
    counts: {
      profiles: profiles.length,
      sources: sources.length,
      opportunities: rounds.length,
      topics: readers.length - profiles.length - sources.length - rounds.length,
    },
    // Said, never dropped in silence.
    stays: {
      catalog_sources: core.sourceList().length - sources.length,
      saved_marks: count("SELECT count(*) AS n FROM bookmark"),
      calendar_events: count("SELECT count(*) AS n FROM calendar_event WHERE state!='removed'"),
      questions_without_a_round: count("SELECT count(*) AS n FROM question WHERE opportunity_id IS NULL"),
      earlier_fact_versions: count(
        "SELECT count(*)-count(DISTINCT opportunity_id) AS n FROM opportunity_version",
      ),
    },
    records: page.flatMap((x) => (x.record ? [x.record] : [])),
    unreadable: page.flatMap((x) => (x.problem ? [x.problem] : [])),
  }
}

export type Outcome = {
  type: TransferRecord["type"]
  id: string
  title: string
  status: "created" | "merged" | "unchanged" | "kept" | "review"
  matched?: string
  added?: string[]
  kept?: string[]
  reason?: string
  candidates?: { id: string; title: string }[]
}

function localPeople(core: Store, people: Person[]) {
  const directory = core.directory()
  return people.map((a) => {
    const match =
      directory.find((p) => p.id === a.profile_id && p.kind === a.kind && p.name === a.name) ??
      directory.find((p) => p.kind === a.kind && p.name.toLowerCase() === a.name.toLowerCase())
    return match && a.profile_id
      ? { kind: a.kind, name: match.name, profile_id: match.id }
      : { kind: a.kind, name: a.name }
  })
}
const names = (people: Person[]) => people.map((a) => a.kind + "/" + a.name.toLowerCase()).sort()

function addProfile(core: Store, by: string, r: z.infer<typeof profileRecord>): Outcome {
  const out = { type: r.type, id: r.id, title: r.name }
  const directory = core.directory()
  const old =
    directory.find((p) => p.id === r.id) ??
    directory.find((p) => p.kind === r.kind && p.name.toLowerCase() === r.name.toLowerCase())
  if (old) {
    const mine = profileOf(core, old.id)!
    const strip = (p: typeof r) => ({ ...p, id: "", groups: names(p.groups) })
    return same(strip(mine), strip(r))
      ? { ...out, status: "unchanged", matched: old.id }
      : { ...out, status: "kept", matched: old.id, kept: ["profile"] }
  }
  const groups = r.groups.map(
    (g) =>
      directory.find((p) => p.id === g.id)?.id ??
      directory.find((p) => p.kind === g.kind && p.name.toLowerCase() === g.name.toLowerCase())?.id,
  )
  const known = r.rubrics.filter((k) => core.config.rubrics.some((x) => x.id === k))
  const m = mutation.parse({
    type: "profile",
    revision: 0,
    ...pick(r, "kind", "name", "affiliation", "expertise", "notes", "links"),
    rubrics: known,
    groups: groups.filter(Boolean),
  })
  check(m.type === "profile", "Invalid directory entry")
  core.importProfile(by, m, r.id)
  const missing = groups.filter((g) => !g).length + r.rubrics.length - known.length
  return {
    ...out,
    status: "created",
    ...(missing ? { reason: "Some groups or categories do not exist here and were left off" } : {}),
  }
}

function addSource(core: Store, by: string, r: z.infer<typeof sourceRecord>): Outcome {
  const d = r.definition
  const out = { type: r.type, id: d.id, title: d.title ?? d.id }
  const old = (core.sourceList() as Row[]).find((s) => s.source_id === d.id)
  // Another machine must hold the account before it may read, and two readers of one inbox would report twice.
  const definition = d.kind === "connector" || d.kind === "login" ? { ...d, paused: true } : d
  if (old)
    return same(source.parse(old.definition), definition) || same(source.parse(old.definition), d)
      ? { ...out, status: "unchanged" }
      : { ...out, status: "kept", kept: ["source"] }
  core.change(by, { type: "source", definition, revision: 0 })
  return {
    ...out,
    status: "created",
    ...(definition.paused && !d.paused ? { reason: "Paused until this server can read it" } : {}),
  }
}

// A direction or past project, with the links whose targets are here; a link to something this tracker lacks is
// dropped and said.
function addTopic(core: Store, by: string, r: z.infer<typeof topicRecord>): Outcome {
  const out = { type: r.type, id: r.id, title: r.title }
  const old = core.topics().find((t) => t.id === r.id)
  if (old) {
    const mine = {
      ...pick(old, "kind", "title", "summary", "period", "url"),
      rubrics: old.rubrics,
      links: old.links,
    }
    const theirs = {
      ...pick(r, "kind", "title", "summary", "period", "url"),
      rubrics: r.rubrics,
      links: r.links,
    }
    // The order links and categories are written in says nothing.
    const sorted = (t: typeof theirs) => ({
      ...t,
      rubrics: [...t.rubrics].sort(),
      links: t.links.map((l: Row) => l.kind + "/" + l.id).sort(),
    })
    return same(sorted(mine as typeof theirs), sorted(theirs))
      ? { ...out, status: "unchanged" }
      : { ...out, status: "kept", kept: ["topic"] }
  }
  const table = { person: "directory", opportunity: "opportunity", proposal: "proposal", topic: "topic" }
  const links = r.links.filter((l) => core.get(`SELECT id FROM ${table[l.kind]} WHERE id=?`, l.id))
  const rubrics = r.rubrics.filter((k) => core.config.rubrics.some((x) => x.id === k))
  core.saveTopic(
    by,
    {
      type: "topic",
      revision: 0,
      ...pick(r, "kind", "title", "summary", "period", "url"),
      rubrics,
      links,
    } as Extract<Mutation, { type: "topic" }>,
    r.id,
  )
  const dropped = r.links.length - links.length + r.rubrics.length - rubrics.length
  return {
    ...out,
    status: "created",
    ...(dropped ? { reason: dropped + " links or categories not here were left out" } : {}),
  }
}

// A person's decision on an entry an earlier import set aside: the same call as a round here, or a round of its own.
export type Resolution = { as: string } | { separate: true }
function addOpportunity(
  core: Store,
  by: string,
  r: Opportunity,
  dryRun: boolean,
  sent: Set<string>,
  resolution?: Resolution,
): Outcome {
  const out = { type: r.type, id: r.id, title: r.title }
  const review = (reason: string): Outcome => ({ ...out, status: "review", reason })
  const unknown = r.rubrics.filter((k) => !core.config.rubrics.some((x) => x.id === k))
  if (unknown.length) return review("Category not configured here: " + unknown.join(", "))
  const own = core.get("SELECT * FROM opportunity WHERE id=?", r.id)
  if (own && own.link !== r.link) return review("This id belongs to another link here")
  // Rounds the sender itself lists beside this one share its link on purpose, such as two tracks of one page.
  const byLink = own
    ? [own]
    : core.all("SELECT * FROM opportunity WHERE link=?", r.link).filter((x) => !sent.has(x.id))
  // One link can serve several editions, so a different title is a person's call.
  let matches = own ? byLink : byLink.filter((x) => x.title.trim() === r.title)
  if (resolution && "as" in resolution) {
    const chosen = core.get("SELECT * FROM opportunity WHERE id=?", resolution.as)
    if (!chosen) return review("The round chosen for it is no longer here")
    matches = [chosen]
  } else if (resolution && "separate" in resolution) {
    if (own) return review("This id belongs to a round here already")
    matches = []
  } else if (byLink.length && matches.length !== 1)
    return {
      ...review("This link is already used here under another title. Confirm the edition"),
      candidates: byLink.map((x) => ({ id: x.id, title: x.title })),
    }
  if (r.proposals.length && (matches[0]?.state ?? r.state) !== "confirmed")
    return review("Its proposals need a confirmed round here")
  const now = core.now()
  const run = core.run("INSERT INTO run(actor,started,finished) VALUES(?,?,?)", by, now, now)
  const evidence = () =>
    dryRun
      ? core.run(
          "INSERT INTO evidence(sha256,url,method,fetched,mime) VALUES('preview',?,'connector',?,'application/json')",
          r.link,
          now,
        )
      : core.evidence(
          r.link,
          "connector",
          JSON.stringify({ id: r.id, title: r.title, link: r.link, fields: r.fields }),
        )
  const old = matches[0]
  const key: string = old?.id ?? r.id
  const added: string[] = [],
    kept: string[] = []
  const mine = old && opportunityOf(core, key)!
  if (!mine) {
    const { duplicate_of, programme } = r
    core.version(
      {
        ...pick(r, "id", "title", "link", "rubrics", "state", "reason", "fields"),
        programme,
        duplicate_of:
          duplicate_of && core.get("SELECT id FROM opportunity WHERE id=?", duplicate_of)
            ? duplicate_of
            : undefined,
      } as Parameters<Store["version"]>[0],
      run,
      evidence(),
    )
  } else {
    if (!same(mine.fields, r.fields)) kept.push("facts")
    if (mine.state !== r.state) kept.push("state")
  }
  if (r.fit)
    if (!mine?.fit) {
      core.assess(key, r.fit, run)
      added.push("fit")
    } else if (!same(mine.fit, r.fit)) kept.push("fit")
  if (r.tracking || r.submissions.length)
    if (!mine?.tracking && !mine?.submissions.length) {
      const t = r.tracking
      if (t)
        core.run(
          "INSERT INTO tracking(audience_id,opportunity_id,status,priority,condition,next_action,next_check,declined_reason,revision,updated_by,updated,applicants) VALUES(?,?,?,?,?,?,?,?,1,?,?,?)",
          core.team,
          key,
          t.status,
          t.priority,
          t.condition,
          t.next_action,
          t.next_check,
          t.declined_reason,
          by,
          t.updated,
          JSON.stringify(localPeople(core, t.applicants)),
        )
      for (const s of r.submissions)
        core.run(
          "INSERT INTO submission(audience_id,opportunity_id,submitted,evidence,channel,outcome,outcome_at,outcome_basis) VALUES(?,?,?,?,?,?,?,?)",
          core.team,
          key,
          s.submitted,
          s.evidence,
          s.channel,
          s.outcome,
          s.outcome_at,
          s.outcome_basis,
        )
      added.push("tracking")
    } else {
      const strip = (x: Opportunity) => ({
        tracking: x.tracking && { ...x.tracking, updated: "", applicants: names(x.tracking.applicants) },
        submissions: x.submissions,
      })
      if (!same(strip(mine), strip(r))) kept.push("tracking")
    }
  // The sender vouches for the name, this server does not: a signed-in person is never impersonated.
  const author = (name: string) => name + " (via " + by + ")"
  for (const n of r.notes) {
    // The same words from the same author are the same comment: a list written again carries a new time for them.
    if (
      mine?.notes.some((x) => x.body === n.body && (x.created === n.created || x.author === author(n.author)))
    )
      continue
    core.run(
      "INSERT INTO note(audience_id,opportunity_id,author,body,created) VALUES(?,?,?,?,?)",
      core.team,
      key,
      author(n.author),
      n.body,
      n.created,
    )
    added.push("comment")
  }
  for (const l of r.labels) {
    if (mine?.labels.some((x) => x.verdict === l.verdict && x.created === l.created)) continue
    core.run(
      "INSERT INTO label(audience_id,opportunity_id,verdict,comment,author,created) VALUES(?,?,?,?,?,?)",
      core.team,
      key,
      l.verdict,
      l.comment,
      author(l.author),
      l.created,
    )
    added.push("feedback")
  }
  for (const p of r.proposals) {
    const prev = core.get("SELECT opportunity_id FROM proposal WHERE id=?", p.id)
    if (prev) {
      const there = mine?.proposals.find((x) => x.id === p.id)
      const strip = (x: typeof p) => ({ ...x, applicants: names(x.applicants) })
      if (!there || !same(strip(there), strip(p))) kept.push("proposal " + p.title)
      continue
    }
    const { id: proposal, ...rest } = p
    const m = mutation.parse({
      type: "proposal",
      id: key,
      revision: 0,
      ...rest,
      applicants: localPeople(core, p.applicants),
    })
    check(m.type === "proposal", "Invalid proposal")
    core.importProposal(by, m, proposal)
    added.push("proposal")
  }
  for (const q of r.questions) {
    if (core.get("SELECT id FROM question WHERE opportunity_id=? AND body=?", key, q.body)) continue
    const proposal =
      q.proposal && core.get("SELECT id FROM proposal WHERE id=? AND opportunity_id=?", q.proposal, key)?.id
    const question = core.run(
      "INSERT INTO question(audience_id,opportunity_id,kind,body,reason,owner,due,raised_by,created,proposal_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
      core.team,
      key,
      q.kind,
      q.body,
      q.reason,
      q.owner,
      q.due,
      q.raised_by,
      q.created,
      proposal,
    )
    if (q.answer)
      core.run(
        "INSERT INTO answer(question_id,author,body,verdict,created) VALUES(?,?,?,?,?)",
        question,
        author(q.answer.author),
        q.answer.body,
        q.answer.verdict,
        q.answer.created,
      )
    added.push("question")
  }
  if (r.imported) core.run("INSERT OR IGNORE INTO import_record VALUES(?,?)", r.id, now)
  for (const x of r.receipts)
    core.run("INSERT OR IGNORE INTO update_receipt VALUES(?,?,?,?)", x.fingerprint, key, x.reference, now)
  return {
    ...out,
    status: !mine ? "created" : added.length ? "merged" : kept.length ? "kept" : "unchanged",
    ...(key !== r.id ? { matched: key } : {}),
    ...(added.length ? { added: [...new Set(added)] } : {}),
    ...(kept.length ? { kept } : {}),
  }
}

function addResearch(core: Store, by: string, r: z.infer<typeof reportRecord>, dryRun: boolean): Outcome {
  const out = { type: r.type, id: r.id, title: r.title }
  const matches = core
    .all("SELECT id,title FROM opportunity WHERE link=? AND state='confirmed'", r.link)
    .filter((x) => x.title.trim() === r.title)
  if (matches.length !== 1 || matches[0].id !== r.id)
    return {
      ...out,
      status: "review",
      reason: "Report needs one confirmed round matching id, title and link.",
    }
  const added: string[] = [],
    kept: string[] = []
  const patch: Record<string, string> = {}
  const label = (r.publication === "published" ? "Published" : "Draft") + " report · " + r.date
  for (const key of ["expected_project", "previous_winners"] as const) {
    if (!r[key]) continue
    // Even an empty cell may have been cleared deliberately. Check every version.
    if (
      core.get(
        `SELECT 1 FROM opportunity_version WHERE opportunity_id=? AND ${key} IS NOT NULL LIMIT 1`,
        r.id,
      )
    ) {
      kept.push(key)
      continue
    }
    patch[key] = r[key]
    patch[key + "_source"] = label
    added.push(key)
  }
  if (!added.length) return { ...out, status: "kept", kept }
  const now = core.now()
  const run = core.run("INSERT INTO run(actor,started,finished) VALUES(?,?,?)", by, now, now)
  const evidence = dryRun
    ? core.run(
        "INSERT INTO evidence(sha256,url,method,fetched,mime) VALUES('preview',?,'connector',?,'application/json')",
        label,
        now,
      )
    : core.evidence(label, "connector", JSON.stringify(r))
  core.appendFacts(r.id, patch, run, evidence)
  return { ...out, status: "merged", added, kept }
}

class Undo extends Error {}

// A preview takes the same path as the import and is then rolled back, so the two cannot disagree. A record refused
// halfway must leave nothing behind and not stop the others: the pass is undone and starts again without it. This
// uses whole transactions because the embedded database fails to roll back to a savepoint on larger ones.
export function importRecords(
  core: Store,
  actor: Actor,
  input: unknown[],
  dryRun = true,
  resolutions: Record<string, Resolution> = {},
) {
  if (core.db.inTransaction) throw new Error("A transfer needs a transaction of its own")
  const records = input.map((r) => transferRecord.parse(r))
  const sent = new Set(records.flatMap((r) => (r.type === "opportunity" ? [r.id] : [])))
  const refused = new Map<TransferRecord, Outcome>()
  const add = (r: TransferRecord): Outcome =>
    r.type === "search"
      ? addSearch(core, actor.name, r)
      : r.type === "report"
        ? addResearch(core, actor.name, r, dryRun)
        : r.type === "profile"
          ? addProfile(core, actor.name, r)
          : r.type === "source"
            ? addSource(core, actor.name, r)
            : r.type === "topic"
              ? addTopic(core, actor.name, r)
              : addOpportunity(core, actor.name, r, dryRun, sent, resolutions[r.id])
  const pass = () => {
    let results: Outcome[] | undefined
    try {
      core.atomic(() => {
        const out = records.map((r) => {
          const known = refused.get(r)
          if (known) return known
          try {
            return add(r)
          } catch (e) {
            if (!(e instanceof Problem)) throw e
            refused.set(r, { type: r.type, ...nameOf(r), status: "review", reason: e.message })
            throw new Undo()
          }
        })
        results = out
        if (dryRun) throw new Undo()
      })
    } catch (e) {
      if (!(e instanceof Undo)) throw e
    }
    return results
  }
  let results = pass()
  while (!results) results = pass()
  const done = results
  const count = (status: Outcome["status"]) => done.filter((x) => x.status === status).length
  return {
    dry_run: dryRun,
    summary: {
      records: done.length,
      created: count("created"),
      merged: count("merged"),
      unchanged: count("unchanged"),
      kept: count("kept"),
      review: count("review"),
    },
    results: done,
  }
}
const nameOf = (r: TransferRecord) =>
  r.type === "source"
    ? { id: r.definition.id, title: r.definition.title ?? r.definition.id }
    : { id: r.id, title: r.type === "search" ? r.started : r.type === "profile" ? r.name : r.title }

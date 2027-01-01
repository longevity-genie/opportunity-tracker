import { callStatus, factKeys, type Applicant, type Profile } from "./opportunity"
import { Database } from "@tursodatabase/database/compat"
import { createHash } from "node:crypto"
import { mkdirSync, writeFileSync, readFileSync, existsSync, renameSync, copyFileSync } from "node:fs"
import { join } from "node:path"
import {
  addDays,
  day,
  utc,
  check,
  fields,
  profiles,
  source,
  type Catalog,
  type Call,
  type Mutation,
} from "./model"

export const hash = (s: string) => createHash("sha256").update(s).digest("hex")
type Value = string | number | null | undefined
export type Row = Record<string, any>
const columns = Object.keys(fields.shape)
// GitHub login names can change. Keep bookmarks associated with the account.
const personId = (user: string) => user.replace(/^.+#(\d+)$/, "github:$1")
export class Store {
  readonly activeProfiles: ReturnType<typeof profiles.parse>
  readonly db: Database
  readonly team: string
  // Whether an import waits for a person's approval on the dashboard (TRACKER_IMPORT_APPROVAL=1). Off by default.
  importApproval = false
  constructor(
    readonly folder: string,
    readonly config: Catalog,
    profile: unknown = [],
    readonly clock = () => new Date(),
  ) {
    this.activeProfiles = profiles.parse(profile)
    mkdirSync(join(folder, "evidence"), { recursive: true, mode: 0o700 })
    this.db = new Database(join(folder, "tracker.db"))
    this.team = config.audience.id
    this.db.exec("PRAGMA foreign_keys=ON")
    const version = this.get("PRAGMA user_version")!.user_version
    const latest = 18
    check(version >= 0 && version <= latest, "Unsupported database version")
    if (version < latest)
      this.atomic(() => {
        if (!version) this.db.exec(readFileSync(join(import.meta.dir, "schema.sql"), "utf8"))
        for (let v = Math.max(version, 1) + 1; v <= latest; v++)
          this.db.exec(
            readFileSync(join(import.meta.dir, "migrations/" + String(v).padStart(3, "0") + ".sql"), "utf8"),
          )
        if (version < 16)
          for (const login of this.teamGithubLogins())
            this.run(
              "INSERT INTO collaborator(id,login,role,accepted,legacy) VALUES(?,?, 'editor',?,1)",
              crypto.randomUUID(),
              login,
              this.now(),
            )
        this.db.exec("PRAGMA user_version=" + latest)
      })
    this.atomic(() => {
      const { id, title, timezone } = config.audience
      const prev = this.get("SELECT id,timezone FROM audience")
      check(
        !prev || (prev.id === id && prev.timezone === timezone),
        "Use a separate data folder for another audience or timezone",
      )
      this.run(
        "INSERT INTO audience(id,title,timezone) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title",
        id,
        title,
        timezone,
      )
      for (const [i, r] of config.rubrics.entries()) {
        this.run(
          "INSERT INTO rubric VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,ord=excluded.ord,criteria=excluded.criteria",
          r.id,
          r.title,
          String(i + 1),
          r.criteria,
        )
        this.run("INSERT OR IGNORE INTO audience_rubric VALUES(?,?)", id, r.id)
      }
      this.run("UPDATE source SET enabled=0")
      const managed = this.all("SELECT * FROM source_settings WHERE managed_by='dashboard'")
      for (const s of config.sources)
        if (!managed.some((m) => m.source_id === s.id)) this.saveSource(s, "yaml")
      for (const m of managed) this.saveSource(source.parse(JSON.parse(m.definition)), "dashboard")
      for (const s of this.all("SELECT id FROM source WHERE enabled=0")) this.retire(s.id)
      for (const p of this.activeProfiles)
        this.run(
          "INSERT INTO profile VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,kind=excluded.kind,facts=excluded.facts",
          p.id,
          id,
          p.kind,
          p.title,
          JSON.stringify(p.facts),
        )
      this.refreshClock()
    })
  }
  private saveSource(s: Catalog["sources"][number], origin: string, user?: string, revision?: number) {
    const settings = this.get("SELECT * FROM source_settings WHERE source_id=?", s.id)
    if (user) check((settings?.revision ?? 0) === revision, "Source changed. Refresh first.", 409)
    check(
      !this.get("SELECT id FROM source WHERE url=? AND id!=?", s.url, s.id),
      "This target already has a source. Use a unique channel, topic or query identifier.",
    )
    check(
      s.rubrics.every((k) => this.config.rubrics.some((r) => r.id === k)),
      "Unknown category",
    )
    const json = JSON.stringify(s)
    if (settings && settings.definition !== json) this.retire(s.id)
    const old = this.get("SELECT * FROM source WHERE id=?", s.id)
    check(!old || old.url === s.url, "Source URLs are stable. Give a changed URL a new source id.")
    if (
      old &&
      (old.kind !== s.kind ||
        old.read_by !== s.read_by ||
        old.connector !== (s.connector ?? null) ||
        old.fallback !== (s.fallback ?? null) ||
        old.account !== (s.account ?? null) ||
        old.may_leave !== s.may_leave)
    ) {
      this.retire(s.id)
      this.run("UPDATE nav_hint SET status='expired' WHERE source_id=?", s.id)
    }
    this.run(
      `INSERT INTO source(id,title,url,kind,connector,cadence,read_by,account,may_leave,fallback)
     VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET enabled=1,title=excluded.title,kind=excluded.kind,connector=excluded.connector,
     cadence=excluded.cadence,read_by=excluded.read_by,account=excluded.account,may_leave=excluded.may_leave,fallback=excluded.fallback`,
      s.id,
      s.title ?? s.id,
      s.url,
      s.kind,
      s.connector,
      s.cadence,
      s.read_by,
      s.account,
      s.may_leave,
      s.fallback,
    )
    this.run("DELETE FROM source_rubric WHERE source_id=?", s.id)
    for (const r of s.rubrics) this.run("INSERT INTO source_rubric VALUES(?,?)", s.id, r)

    if (s.paused) this.run("UPDATE source SET enabled=0 WHERE id=?", s.id)
    if (settings?.definition !== json || user)
      this.run(
        `INSERT INTO source_settings VALUES(?,?,?,?,?,?)
     ON CONFLICT(source_id) DO UPDATE SET definition=excluded.definition,managed_by=excluded.managed_by,revision=excluded.revision,updated_by=excluded.updated_by,updated=excluded.updated`,
        s.id,
        json,
        origin,
        (settings?.revision ?? 0) + 1,
        user ?? "catalog",
        this.now(),
      )
    return s.id
  }
  sourceList() {
    return this.all("SELECT source_id,definition,managed_by,revision FROM source_settings ORDER BY source_id")
      .filter((r) => r.managed_by === "dashboard" || this.config.sources.some((s) => s.id === r.source_id))
      .map((r) => ({ ...r, definition: JSON.parse(r.definition) }))
  }
  proposals() {
    const links = this.all("SELECT * FROM draft ORDER BY position")
    return this.all("SELECT * FROM proposal ORDER BY updated DESC").map((p): Row => ({
      ...p,
      applicants: JSON.parse(p.applicants),
      tasks: JSON.parse(p.tasks ?? "[]"),
      drafts: links.filter((l) => l.proposal_id === p.id).map(({ label, url }) => ({ label, url })),
    }))
  }
  // What earlier calls taught: the ones the team turned down, in its own words, and how decided proposals ended.
  // The newest of each; the totals say when there are more.
  experience(limit = 100) {
    const board = this.board("")
    const declined = board
      .filter((r) => r.call_status === "passed" || r.call_status === "excluded")
      .sort((a, b) => (b.updated ?? "").localeCompare(a.updated ?? "") || a.id.localeCompare(b.id))
    const calls = new Map(board.map((r) => [r.id, r]))
    const decided = this.proposals().filter((p) => p.status === "accepted" || p.status === "rejected")
    return {
      turned_down: declined.slice(0, limit).map((r) => ({
        id: r.id,
        title: r.title,
        link: r.link,
        rubrics: r.rubrics,
        status: r.call_status,
        // Before the reason had a field of its own it was written as the condition or a comment.
        reason: r.declined_reason ?? r.condition ?? null,
        comments: this.all(
          "SELECT body FROM note WHERE opportunity_id=? ORDER BY created DESC LIMIT 3",
          r.id,
        ).map((n) => String(n.body).slice(0, 500)),
      })),
      turned_down_total: declined.length,
      decided_proposals: decided.slice(0, limit).map((p) => ({
        id: p.id,
        opportunity_id: p.opportunity_id,
        call: calls.get(p.opportunity_id)?.title ?? null,
        title: p.title,
        status: p.status,
        applicants: p.applicants,
        notes: p.notes,
      })),
      decided_total: decided.length,
    }
  }
  // An import creates a proposal under its own stable id, once; an existing one is never touched here.
  importProposal(user: string, m: Extract<Mutation, { type: "proposal" }>, id: string) {
    check(!m.proposal_id && m.revision === 0, "An imported proposal is new")
    check(!this.get("SELECT id FROM proposal WHERE id=?", id), "Proposal exists", 409)
    check(this.get("SELECT id FROM opportunity WHERE id=? AND state='confirmed'", m.id), "Unknown round")
    return this.saveProposal(user, m, id)
  }
  private saveProposal(user: string, m: Extract<Mutation, { type: "proposal" }>, newId?: string) {
    const id = m.proposal_id ?? newId ?? crypto.randomUUID()
    const old = this.get("SELECT * FROM proposal WHERE id=?", id)
    check(
      m.proposal_id ? old?.opportunity_id === m.id && old?.revision === m.revision : m.revision === 0 && !old,
      "Proposal changed. Refresh first.",
      409,
    )
    check(
      !m.decision_from || !m.decision_to || m.decision_from <= m.decision_to,
      "Decision dates out of order",
    )
    check(
      !m.submitted || !["draft", "in_review", "ready"].includes(m.status),
      "A draft cannot have a submission date.",
    )
    check(m.submitted_basis !== "receipt" || !!m.receipt, "A submission known by receipt needs the receipt")
    check(
      !m.outcome_basis || ["accepted", "rejected", "waitlisted", "withdrawn"].includes(m.status),
      "Only a decided proposal has a known outcome",
    )
    this.validateApplicants(m.applicants)
    this.run(
      `INSERT INTO proposal(id,opportunity_id,title,status,applicants,channel,submitted,receipt,decision_from,decision_to,
      next_check,notes,revision,updated_by,updated,submitted_basis,outcome_basis,award,conditions,tasks)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,status=excluded.status,applicants=excluded.applicants,channel=excluded.channel,
      submitted=excluded.submitted,receipt=excluded.receipt,decision_from=excluded.decision_from,decision_to=excluded.decision_to,
      next_check=excluded.next_check,notes=excluded.notes,revision=excluded.revision,updated_by=excluded.updated_by,updated=excluded.updated,
      submitted_basis=excluded.submitted_basis,outcome_basis=excluded.outcome_basis,award=excluded.award,
      conditions=excluded.conditions,tasks=excluded.tasks`,
      id,
      m.id,
      m.title,
      m.status,
      JSON.stringify(m.applicants),
      m.channel,
      m.submitted,
      m.receipt,
      m.decision_from,
      m.decision_to,
      m.next_check,
      m.notes,
      m.revision + 1,
      user,
      this.now(),
      m.submitted_basis,
      m.outcome_basis,
      m.award,
      m.conditions,
      m.tasks ? JSON.stringify(m.tasks) : (old?.tasks ?? "[]"),
    )
    this.run("DELETE FROM draft WHERE proposal_id=?", id)
    for (const [i, d] of m.drafts.entries())
      this.run("INSERT INTO draft VALUES(?,?,?,?)", id, i, d.label, d.url)
    return id
  }
  private validateApplicants(applicants: Applicant[]) {
    for (const a of applicants)
      if (a.profile_id)
        check(
          this.get("SELECT id FROM directory WHERE id=? AND name=? AND kind=?", a.profile_id, a.name, a.kind),
          "An applicant changed. Refresh before assigning.",
          409,
        )
  }
  retire(source: string) {
    this.run(
      "UPDATE job SET status='gave_up',gave_up_reason='Source configuration changed' WHERE status IN ('open','leased') AND source_id=?",
      source,
    )
  }
  now() {
    return this.clock().toISOString()
  }
  today() {
    return day(this.clock(), this.config.audience.timezone)
  }
  refreshClock() {
    this.run("UPDATE audience SET today=?,now_utc=?", this.today(), utc(this.now()))
  }
  run(sql: string, ...args: Value[]) {
    return Number(this.db.prepare(sql).run(...args.map((x) => x ?? null)).lastInsertRowid)
  }
  all(sql: string, ...args: Value[]) {
    return this.db.prepare(sql).all(...args.map((x) => x ?? null)) as Row[]
  }
  get(sql: string, ...args: Value[]) {
    return this.db.prepare(sql).get(...args.map((x) => x ?? null)) as Row | undefined
  }
  atomic<T>(fn: () => T): T {
    return this.db.inTransaction ? fn() : this.db.transaction(fn)()
  }
  close() {
    this.db.close()
  }
  backup() {
    const target = join(this.folder, "backups", this.today() + ".db")
    if (existsSync(target)) return
    mkdirSync(join(this.folder, "backups"), { recursive: true, mode: 0o700 })
    const result = this.get("PRAGMA wal_checkpoint(TRUNCATE)")
    check(!result?.busy, "Database checkpoint busy")
    copyFileSync(join(this.folder, "tracker.db"), target + ".tmp")
    renameSync(target + ".tmp", target)
  }
  evidence(url: string, method: string, body: string) {
    const digest = hash(body),
      path = join(this.folder, "evidence", digest)
    if (!existsSync(path)) {
      writeFileSync(path + ".tmp", body, { mode: 0o600 })
      renameSync(path + ".tmp", path)
    } else check(hash(readFileSync(path, "utf8")) === digest, "Evidence mismatch")
    return this.run(
      "INSERT INTO evidence(sha256,url,method,fetched,mime) VALUES(?,?,?,?,?)",
      digest,
      url,
      method,
      this.now(),
      "application/json",
    )
  }
  version(c: Call, run: number, evidence: number, source?: string) {
    const p = c.programme
    if (p)
      this.run(
        "INSERT OR IGNORE INTO programme(id,title,organiser) VALUES(?,?,?)",
        p.id,
        p.title,
        p.organiser,
      )
    const old = this.get("SELECT * FROM opportunity WHERE id=?", c.id)
    check(!old || old.link === c.link || old.state === "lead", "This round id belongs to a different link")
    if (!old)
      this.run(
        "INSERT INTO opportunity(id,programme_id,title,link,state,duplicate_of,found_via,state_reason) VALUES(?,?,?,?,?,?,?,?)",
        c.id,
        p?.id,
        c.title,
        c.link,
        c.state,
        c.duplicate_of,
        source,
        c.reason,
      )
    else if (old.state === "lead" && c.state !== "lead")
      this.run(
        "UPDATE opportunity SET title=?,link=?,state=?,state_reason=?,duplicate_of=?,found_via=? WHERE id=?",
        c.title,
        c.link,
        c.state,
        c.reason,
        c.duplicate_of,
        source,
        c.id,
      )
    else check(old.state === c.state, "A new read cannot change a confirmed round's state")
    for (const rubric of c.rubrics) {
      check(
        this.config.rubrics.some((r) => r.id === rubric),
        "Unknown rubric",
      )
      this.run("INSERT OR IGNORE INTO opportunity_rubric(opportunity_id,rubric_id) VALUES(?,?)", c.id, rubric)
    }
    this.appendFacts(c.id, c.fields, run, evidence)
    if (c.fit) this.assess(c.id, c.fit, run)
  }
  appendFacts(
    id: string,
    patch: Partial<Record<keyof Call["fields"], string | null>>,
    run: number,
    evidence: number,
  ) {
    const last = this.get(
      "SELECT * FROM opportunity_version WHERE opportunity_id=? ORDER BY id DESC LIMIT 1",
      id,
    )
    const f: Row = {
      ...last,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
    }
    // Keep an attribution across unrelated edits, never attach it to replacement text.
    for (const key of ["expected_project", "previous_winners"] as const) {
      const source = `${key}_source` as const
      if (f[key] !== last?.[key] && patch[source] === undefined) f[source] = null
    }
    if (patch.deadline_utc) {
      f.deadline_date = day(new Date(patch.deadline_utc), this.config.audience.timezone)
      f.deadline_utc = utc(patch.deadline_utc)
    } else if (patch.deadline_date) f.deadline_utc = null
    if (patch.deadline_date || patch.deadline_utc) {
      f.deadline_local = patch.deadline_local
      f.deadline_note = patch.deadline_note
    }
    check(!f.decision_from || !f.decision_to || f.decision_from <= f.decision_to, "Invalid decision window")
    if (f.decision_from || f.decision_to) check(f.decision_basis, "Supply decision_basis for decision dates")
    // A read that confirms the current facts adds no version: the history records changes, and an editor holding
    // the current version is not refused as out of date by a re-read that changed nothing.
    if (last && columns.every((k) => (f[k] ?? null) === (last[k] ?? null))) return
    this.run(
      `INSERT INTO opportunity_version(opportunity_id,run_id,evidence_id,fields_read,${columns.join(",")})
    VALUES(?,?,?,?,${columns.map(() => "?").join(",")})`,
      id,
      run,
      evidence,
      JSON.stringify(Object.keys(patch)),
      ...columns.map((k) => f[k]),
    )
  }
  assess(opportunity: string, fit: NonNullable<Call["fit"]>, run: number) {
    check(
      !fit.project_id || this.activeProfiles.some((p) => p.kind === "project" && p.id === fit.project_id),
      "Unknown project",
    )
    // "Not eligible" needs a team to judge against: a profile file, or the Team and Directions pages.
    const teamKnown =
      this.activeProfiles.length > 0 ||
      !!this.get("SELECT id FROM directory LIMIT 1") ||
      !!this.get("SELECT id FROM topic LIMIT 1")
    const incomplete = !!fit.missing || (!teamKnown && fit.eligibility === "not_eligible")
    this.run(
      "INSERT INTO fit(audience_id,opportunity_id,run_id,eligibility,score,reason,project_id,missing) VALUES(?,?,?,?,?,?,?,?)",
      this.team,
      opportunity,
      run,
      incomplete ? "unknown" : fit.eligibility,
      fit.score,
      fit.reason,
      fit.project_id,
      fit.missing ?? (incomplete ? "Team profile" : null),
    )
  }
  manual(c: Call, author: string, sourceData: unknown = c) {
    const run = this.run(
      "INSERT INTO run(actor,started,finished) VALUES(?,?,?)",
      author,
      this.now(),
      this.now(),
    )
    const ev = this.evidence(c.link, "connector", JSON.stringify(sourceData))
    this.version(c, run, ev)
  }
  question(
    body: string,
    kind: string,
    raisedBy: string,
    reason?: string,
    opportunity?: string,
    due?: string,
    owner?: string,
    proposal?: string,
  ) {
    if (
      this.get(
        "SELECT id FROM open_question WHERE body=? AND coalesce(opportunity_id,'')=?",
        body,
        opportunity ?? "",
      )
    )
      return
    // Give a reply time to stand, even if the decision window is still overdue.
    if (
      kind === "result" &&
      opportunity &&
      this.get(
        "SELECT a.id FROM answer a JOIN question q ON q.id=a.question_id WHERE q.opportunity_id=? AND q.body=? AND a.created>? LIMIT 1",
        opportunity,
        body,
        new Date(+this.clock() - 7 * 86400000).toISOString(),
      )
    )
      return
    return this.run(
      "INSERT INTO question(audience_id,opportunity_id,kind,body,reason,owner,due,raised_by,created,proposal_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
      this.team,
      opportunity,
      kind,
      body,
      reason,
      owner,
      due,
      raisedBy,
      this.now(),
      proposal ?? null,
    )
  }
  // A proposal with a confirmed outcome needs no more follow-up: its open questions are closed, answered by the
  // record of that outcome, so the history stays readable.
  closeFollowUps(proposal: Row) {
    for (const q of this.all("SELECT id FROM open_question WHERE proposal_id=?", proposal.id))
      this.run(
        "INSERT INTO answer(question_id,author,body,verdict,created) VALUES(?,?,?,?,?)",
        q.id,
        "coordinator",
        "Outcome recorded: " + proposal.status + " (by " + proposal.updated_by + ")",
        "dismissed",
        this.now(),
      )
  }
  directory(): Profile[] {
    const links = this.all("SELECT * FROM membership")
    return this.all(
      "SELECT id,kind,name,affiliation,expertise,notes,rubrics,links,revision FROM directory ORDER BY name",
    ).map(
      (r) =>
        ({
          ...r,
          rubrics: JSON.parse(r.rubrics),
          links: JSON.parse(r.links ?? "[]"),
          groups: links.filter((l) => l.member_id === r.id).map((l) => l.group_id),
        }) as Profile,
    )
  }
  // The GitHub logins of the team's people, read from their GitHub links (github.com/<login>), for sign-in.
  teamGithubLogins() {
    const logins = new Set<string>()
    for (const p of this.directory())
      if (p.kind === "member")
        for (const l of p.links ?? []) {
          const m =
            l.kind === "github" && /^https?:\/\/(www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/?$/.exec(l.url)
          if (m) logins.add(m[2].toLowerCase())
        }
    return logins
  }
  // Directions and past projects, each with what it links to.
  topics(): Row[] {
    const links = this.all("SELECT * FROM topic_link ORDER BY target_kind,target_id")
    return this.all("SELECT * FROM topic ORDER BY kind,title").map((t) => ({
      ...t,
      rubrics: JSON.parse(t.rubrics),
      links: links.filter((l) => l.topic_id === t.id).map((l) => ({ kind: l.target_kind, id: l.target_id })),
    }))
  }
  private topicTarget(kind: string, target: string) {
    const table = { person: "directory", opportunity: "opportunity", proposal: "proposal", topic: "topic" }[
      kind
    ]!
    return !!this.get(`SELECT id FROM ${table} WHERE id=?`, target)
  }
  saveTopic(user: string, m: Extract<Mutation, { type: "topic" | "remove_topic" }>, newId?: string) {
    const id = m.id ?? newId ?? crypto.randomUUID()
    const old = this.get("SELECT * FROM topic WHERE id=?", id)
    check(
      m.id ? old?.revision === m.revision : m.revision === 0 && !old,
      "This topic changed. Refresh first.",
      409,
    )
    this.run("DELETE FROM topic_link WHERE topic_id=?", id)
    if (m.type === "remove_topic") {
      this.run("DELETE FROM topic_link WHERE target_kind='topic' AND target_id=?", id)
      this.run("DELETE FROM topic WHERE id=?", id)
      return id
    }
    check(!old || old.kind === m.kind, "A direction cannot become a project, or the reverse")
    check(
      m.rubrics.every((k) => this.config.rubrics.some((r) => r.id === k)),
      "Unknown category",
    )
    for (const l of m.links) {
      check(l.kind !== "topic" || l.id !== id, "A topic cannot link to itself")
      check(this.topicTarget(l.kind, l.id), "Unknown " + l.kind + ": " + l.id)
    }
    this.run(
      `INSERT INTO topic(id,kind,title,summary,period,url,rubrics,revision,updated_by,updated) VALUES(?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET title=excluded.title,summary=excluded.summary,period=excluded.period,url=excluded.url,
       rubrics=excluded.rubrics,revision=excluded.revision,updated_by=excluded.updated_by,updated=excluded.updated`,
      id,
      m.kind,
      m.title,
      m.summary,
      m.period,
      m.url,
      JSON.stringify([...new Set(m.rubrics)]),
      m.revision + 1,
      user,
      this.now(),
    )
    for (const l of new Map(m.links.map((l) => [l.kind + "/" + l.id, l])).values())
      this.run("INSERT INTO topic_link VALUES(?,?,?)", id, l.kind, l.id)
    return id
  }
  // A transfer keeps the entry's own id, so applicants and later transfers still find it.
  importProfile(user: string, m: Extract<Mutation, { type: "profile" }>, id: string) {
    check(!m.id && !this.get("SELECT id FROM directory WHERE id=?", id), "Directory entry exists", 409)
    return this.profileChange(user, m, id)
  }
  private profileChange(
    user: string,
    m: Extract<Mutation, { type: "profile" | "remove_profile" }>,
    newId?: string,
  ) {
    const id = m.id ?? newId ?? crypto.randomUUID()
    const old = this.get("SELECT * FROM directory WHERE id=?", id)
    check(
      m.id ? old?.revision === m.revision : m.revision === 0,
      "Directory entry changed. Refresh first.",
      409,
    )
    if (m.type === "remove_profile") {
      this.run("DELETE FROM membership WHERE member_id=? OR group_id=?", id, id)
      this.run("DELETE FROM topic_link WHERE target_kind='person' AND target_id=?", id)
      this.run("DELETE FROM directory WHERE id=?", id)
    } else {
      check(!old || old.kind === m.kind, "The type of an existing entry cannot change.")
      check(
        !this.directory().some(
          (p) => p.id !== id && p.kind === m.kind && p.name.toLowerCase() === m.name.toLowerCase(),
        ),
        "That entry already exists.",
      )
      check(
        m.rubrics.every((k) => this.config.rubrics.some((r) => r.id === k)),
        "Unknown category",
      )
      check(m.kind === "member" || !m.groups.length, "Only people can be assigned to groups")
      this.run(
        `INSERT INTO directory(id,kind,name,affiliation,expertise,notes,rubrics,revision,updated_by,updated,links) VALUES(?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name,affiliation=excluded.affiliation,expertise=excluded.expertise,notes=excluded.notes,
       rubrics=excluded.rubrics,revision=excluded.revision,updated_by=excluded.updated_by,updated=excluded.updated,links=excluded.links`,
        id,
        m.kind,
        m.name,
        m.affiliation,
        m.expertise,
        m.notes,
        JSON.stringify([...new Set(m.rubrics)]),
        m.revision + 1,
        user,
        this.now(),
        m.links ? JSON.stringify(m.links) : (old?.links ?? "[]"),
      )
      this.run("DELETE FROM membership WHERE member_id=?", id)
      for (const group of new Set(m.groups)) {
        check(
          this.get("SELECT id FROM directory WHERE id=? AND kind!='member'", group),
          "Unknown team, organisation or consortium",
        )
        this.run("INSERT INTO membership VALUES(?,?)", id, group)
      }
    }
    // Preserve the application record even if its directory entry is removed.
    if (old && (m.type === "remove_profile" || old.name !== m.name)) {
      for (const [table, column] of [
        ["tracking", "opportunity_id"],
        ["proposal", "id"],
      ])
        for (const r of this.all("SELECT " + column + " AS ident,applicants FROM " + table)) {
          const list: Applicant[] = JSON.parse(r.applicants)
          if (!list.some((a) => a.profile_id === id)) continue
          const updated = list.map((a) =>
            a.profile_id !== id
              ? a
              : m.type === "remove_profile"
                ? { kind: a.kind, name: a.name }
                : { ...a, name: m.name },
          )
          this.run(
            "UPDATE " +
              table +
              " SET applicants=?,revision=revision+1,updated_by=?,updated=? WHERE " +
              column +
              "=?",
            JSON.stringify(updated),
            user,
            this.now(),
            r.ident,
          )
        }
    }
    if (old) {
      const members = this.teamGithubLogins()
      for (const row of this.all("SELECT id,login FROM collaborator WHERE legacy=1"))
        if (!members.has(row.login)) this.run("DELETE FROM collaborator WHERE id=?", row.id)
    }
    return id
  }
  requests(user?: string, includeChat = true) {
    return this.all(
      `SELECT q.*,o.title,o.link,
      (SELECT max(v.id) FROM opportunity_version v WHERE v.opportunity_id=q.opportunity_id) AS version
      FROM lead_request q LEFT JOIN opportunity o ON o.id=q.opportunity_id
      WHERE ${user === undefined ? "q.answered IS NULL" : includeChat ? "q.opportunity_id IS NOT NULL OR q.author=?" : "q.opportunity_id IS NOT NULL"} ORDER BY q.id DESC`,
      ...(user === undefined || !includeChat ? [] : [user]),
    ).map((r): Row => ({
      ...r,
      ...(user === undefined && r.opportunity_id === null
        ? {
            context: this.all(
              "SELECT body,created,answer,answered FROM lead_request WHERE author=? AND opportunity_id IS NULL AND id<? ORDER BY id DESC LIMIT 10",
              r.author,
              r.id,
            ).reverse(),
          }
        : {}),
      changed: JSON.parse(r.changed),
      unread: r.author === user && !!r.answered && !r.read_at,
    }))
  }
  change(user: string, m: Mutation) {
    return this.atomic(() => {
      const now = this.now()
      if (m.type === "source") return this.saveSource(m.definition, "dashboard", user, m.revision)
      if (m.type === "check_source") throw new Error("Schedule with the coordinator")
      if (m.type === "profile" || m.type === "remove_profile") return this.profileChange(user, m)
      if (m.type === "topic" || m.type === "remove_topic") return this.saveTopic(user, m)
      if (m.type === "add") {
        const id = crypto.randomUUID()
        const { type, title, link, rubric, priority, applicants, next_action, ...fields } = m
        this.manual({ id, title, link, rubrics: [rubric], state: "confirmed", fields }, user)
        if (priority != null || applicants?.length || next_action)
          this.change(user, {
            type: "track",
            id,
            priority,
            applicants,
            next_action,
            status: "new",
            revision: 0,
          })
        return id
      }
      if (m.type === "chat_lead") {
        const prior = this.get("SELECT id,body FROM lead_request WHERE author=? AND nonce=?", user, m.nonce)
        if (prior) {
          check(prior.body === m.body, "Message already sent with different text", 409)
          return prior.id
        }
        return this.run(
          "INSERT INTO lead_request(author,body,created,nonce) VALUES(?,?,?,?)",
          user,
          m.body,
          now,
          m.nonce,
        )
      }
      if (m.type === "ask_lead") {
        check(
          this.get("SELECT id FROM opportunity WHERE id=? AND state='confirmed'", m.id),
          "Opportunity unavailable",
          404,
        )
        const pending = this.get(
          "SELECT id FROM lead_request WHERE opportunity_id=? AND author=? AND body=? AND answered IS NULL",
          m.id,
          user,
          m.body,
        )
        return (
          pending?.id ??
          this.run(
            "INSERT INTO lead_request(opportunity_id,author,body,created) VALUES(?,?,?,?)",
            m.id,
            user,
            m.body,
            now,
          )
        )
      }
      if (m.type === "read_reply") {
        check(
          this.get(
            "SELECT id FROM lead_request WHERE id=? AND author=? AND answered IS NOT NULL",
            m.request_id,
            user,
          ),
          "Reply unavailable",
          404,
        )
        this.run("UPDATE lead_request SET read_at=coalesce(read_at,?) WHERE id=?", now, m.request_id)
        return m.request_id
      }
      if (m.type === "answer") {
        check(
          this.get("SELECT id FROM open_question WHERE id=?", m.question),
          "Already answered or unavailable",
          409,
        )
        this.run(
          "INSERT INTO answer(question_id,author,body,verdict,created) VALUES(?,?,?,?,?)",
          m.question,
          user,
          m.body,
          m.verdict,
          now,
        )
        return
      }
      check(
        this.get("SELECT id FROM opportunity WHERE id=? AND state='confirmed'", m.id),
        "Unknown opportunity",
        404,
      )
      if (m.type === "proposal") return this.saveProposal(user, m)
      switch (m.type) {
        case "merge":
          this.merge(user, m.id, m.duplicate)
          break
        case "categories": {
          check(
            m.rubrics.every((k) => this.config.rubrics.some((r) => r.id === k)),
            "Unknown category",
          )
          this.run("DELETE FROM opportunity_rubric WHERE opportunity_id=?", m.id)
          for (const r of new Set(m.rubrics))
            this.run("INSERT INTO opportunity_rubric(opportunity_id,rubric_id) VALUES(?,?)", m.id, r)
          this.run("UPDATE opportunity_activity SET actor=? WHERE opportunity_id=?", user, m.id)
          break
        }
        case "details": {
          const prev = this.get(
            "SELECT v.id,o.link FROM current_version v JOIN opportunity o ON o.id=v.opportunity_id WHERE v.opportunity_id=?",
            m.id,
          )
          check(prev?.id === m.version, "Call details changed. Refresh before editing.", 409)
          const run = this.run("INSERT INTO run(actor,started,finished) VALUES(?,?,?)", user, now, now)
          const ev = this.evidence(
            prev.link,
            "connector",
            JSON.stringify({ opportunity_id: m.id, edited_by: user, fields: m.fields }),
          )
          this.appendFacts(m.id, m.fields, run, ev)
          break
        }
        case "read_opportunity":
          check(
            this.get("SELECT revision FROM opportunity_activity WHERE opportunity_id=?", m.id)?.revision ===
              m.activity,
            "This opportunity changed. Reopen it to see the latest update.",
            409,
          )
          this.run("INSERT OR REPLACE INTO opportunity_read VALUES(?,?,?)", personId(user), m.id, m.activity)
          return m.id
        case "bookmark":
          if (m.saved) this.run("INSERT OR IGNORE INTO bookmark VALUES(?,?,?)", personId(user), m.id, now)
          else this.run("DELETE FROM bookmark WHERE author=? AND opportunity_id=?", personId(user), m.id)
          break
        case "comment":
          this.run(
            "INSERT INTO note(audience_id,opportunity_id,author,body,created) VALUES(?,?,?,?,?)",
            this.team,
            m.id,
            user,
            m.body,
            now,
          )
          break
        case "label":
          this.run(
            "INSERT INTO label(audience_id,opportunity_id,verdict,comment,author,created) VALUES(?,?,?,?,?,?)",
            this.team,
            m.id,
            m.verdict,
            m.comment,
            user,
            now,
          )
          break
        case "track": {
          const prev = this.get("SELECT * FROM tracking WHERE opportunity_id=?", m.id)
          check(
            (prev?.revision ?? 0) === m.revision,
            "This opportunity changed. Refresh before editing.",
            409,
          )
          const t = { ...prev, ...m }
          this.run(
            `INSERT INTO tracking(audience_id,opportunity_id,status,priority,condition,next_action,next_check,declined_reason,revision,updated_by,updated)
      VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(audience_id,opportunity_id) DO UPDATE SET status=excluded.status,
      priority=excluded.priority,condition=excluded.condition,next_action=excluded.next_action,next_check=excluded.next_check,
      declined_reason=excluded.declined_reason,revision=excluded.revision,updated_by=excluded.updated_by,updated=excluded.updated`,
            this.team,
            m.id,
            t.status,
            t.priority,
            t.condition,
            t.next_action,
            t.next_check,
            t.declined_reason,
            m.revision + 1,
            user,
            now,
          )
          if (m.applicants !== undefined) {
            this.validateApplicants(m.applicants)
            this.run(
              "UPDATE tracking SET applicants=? WHERE opportunity_id=?",
              JSON.stringify(m.applicants),
              m.id,
            )
          }
          const open = this.get("SELECT * FROM submission WHERE opportunity_id=? AND outcome IS NULL", m.id)
          if (t.status === "submitted" && !open)
            this.run(
              "INSERT INTO submission(audience_id,opportunity_id,submitted,evidence,channel) VALUES(?,?,?,?,?)",
              this.team,
              m.id,
              now,
              m.evidence,
              m.channel,
            )
          if (open && t.status !== "submitted") {
            check(
              ["accepted", "rejected", "withdrawn"].includes(t.status),
              "Choose an outcome for the submitted application.",
            )
            this.run(
              "UPDATE submission SET outcome=?,outcome_at=?,outcome_basis='user_confirmed' WHERE id=?",
              t.status,
              now,
              open.id,
            )
            this.run(
              "UPDATE job SET status='done' WHERE kind='check_outcome' AND opportunity_id=? AND status IN ('leased','open')",
              m.id,
            )
          }
        }
      }
      return m.id
    })
  }
  // The duplicate's team data, links and categories move to the kept round; facts the kept round
  // lacks are copied, its own are never overwritten. The duplicate stays, marked, so its id still resolves.
  private merge(user: string, keep: string, dup: string) {
    check(keep !== dup, "A call cannot be merged into itself")
    check(
      this.get("SELECT id FROM opportunity WHERE id=? AND state='confirmed'", dup),
      "Unknown opportunity",
      404,
    )
    const a = this.get("SELECT * FROM tracking WHERE opportunity_id=?", keep)
    const b = this.get("SELECT * FROM tracking WHERE opportunity_id=?", dup)
    if (b && !a) this.run("UPDATE tracking SET opportunity_id=? WHERE opportunity_id=?", keep, dup)
    else if (b && a) {
      const fill: Row = {}
      for (const k of ["priority", "condition", "next_action", "next_check", "declined_reason"])
        if (a[k] == null && b[k] != null) fill[k] = b[k]
      if ((a.applicants ?? "[]") === "[]" && b.applicants && b.applicants !== "[]")
        fill.applicants = b.applicants
      const keys = Object.keys(fill)
      if (keys.length)
        this.run(
          `UPDATE tracking SET ${keys.map((k) => k + "=?").join(",")},revision=revision+1,updated_by=?,updated=? WHERE opportunity_id=?`,
          ...keys.map((k) => fill[k]),
          user,
          this.now(),
          keep,
        )
      this.run("DELETE FROM tracking WHERE opportunity_id=?", dup)
    }
    for (const t of ["note", "submission", "proposal", "label", "outcome_seen", "lead_request"])
      this.run(`UPDATE ${t} SET opportunity_id=? WHERE opportunity_id=?`, keep, dup)
    // Reminders already kept for the kept round win; the duplicate's own are dropped.
    for (const t of ["calendar_event", "alert"]) {
      this.run(`UPDATE OR IGNORE ${t} SET opportunity_id=? WHERE opportunity_id=?`, keep, dup)
      this.run(`DELETE FROM ${t} WHERE opportunity_id=?`, dup)
    }
    this.run(
      "INSERT OR IGNORE INTO bookmark SELECT author,?,created FROM bookmark WHERE opportunity_id=?",
      keep,
      dup,
    )
    this.run("DELETE FROM bookmark WHERE opportunity_id=?", dup)
    this.run(
      "INSERT OR IGNORE INTO opportunity_rubric(opportunity_id,rubric_id) SELECT ?,rubric_id FROM opportunity_rubric WHERE opportunity_id=?",
      keep,
      dup,
    )
    this.run(
      "UPDATE OR IGNORE topic_link SET target_id=? WHERE target_kind='opportunity' AND target_id=?",
      keep,
      dup,
    )
    this.run("DELETE FROM topic_link WHERE target_kind='opportunity' AND target_id=?", dup)
    this.run("UPDATE job SET status='done' WHERE opportunity_id=? AND status IN ('leased','open')", dup)
    const kv = this.get("SELECT * FROM current_version WHERE opportunity_id=?", keep)
    const dv = this.get("SELECT * FROM current_version WHERE opportunity_id=?", dup)
    if (dv) {
      const patch: Row = {}
      for (const k of factKeys) if (kv?.[k] == null && dv[k] != null) patch[k] = dv[k]
      if (!kv?.deadline_date && dv.deadline_date)
        for (const k of ["deadline_date", "deadline_utc", "deadline_local", "deadline_note"])
          if (dv[k] != null) patch[k] = dv[k]
      if (patch.deadline_utc) delete patch.deadline_date
      if (Object.keys(patch).length) {
        const now = this.now()
        const run = this.run("INSERT INTO run(actor,started,finished) VALUES(?,?,?)", user, now, now)
        const link = this.get("SELECT link FROM opportunity WHERE id=?", keep)!.link
        const ev = this.evidence(
          link,
          "connector",
          JSON.stringify({ merged: dup, into: keep, by: user, fields: patch }),
        )
        this.appendFacts(keep, patch, run, ev)
      }
    }
    this.run(
      "UPDATE opportunity SET state='duplicate',duplicate_of=?,state_reason=? WHERE id=?",
      keep,
      "merged by " + user,
      dup,
    )
  }
  dashboardRevision(user: string) {
    const author = personId(user)
    return hash(
      JSON.stringify([
        this.get("SELECT revision FROM dashboard_clock"),
        this.get("SELECT sum(revision) AS seen FROM opportunity_read WHERE author=?", author),
        this.all("SELECT opportunity_id FROM bookmark WHERE author=? ORDER BY opportunity_id", author),
      ]),
    )
  }
  dashboardRows(user: string): Row[] {
    const activity = new Map(
      this.all(
        `SELECT a.*,r.revision AS seen FROM opportunity_activity a LEFT JOIN opportunity_read r
       ON r.opportunity_id=a.opportunity_id AND r.author=?`,
        personId(user),
      ).map((a) => [a.opportunity_id, a]),
    )
    return this.board(user).map((row) => {
      const a = activity.get(row.id)
      const unread = a && a.revision > (a.seen ?? 0)
      return {
        ...row,
        activity: a?.revision ?? 0,
        activity_by: a?.actor,
        marker: unread ? (a.fresh && a.seen == null ? "new" : "updated") : null,
      }
    })
  }
  board(author: string) {
    const today = this.today(),
      now = utc(this.now())
    const rubrics = new Map<string, string[]>()
    for (const r of this.all("SELECT * FROM opportunity_rubric")) {
      const list = rubrics.get(r.opportunity_id) ?? []
      list.push(r.rubric_id)
      rubrics.set(r.opportunity_id, list)
    }
    const proposalCounts = new Map<string, { count: number; pending: number; stages: string[] }>()
    for (const p of this.all("SELECT opportunity_id,status FROM proposal")) {
      const counts = proposalCounts.get(p.opportunity_id) ?? { count: 0, pending: 0, stages: [] }
      counts.count++
      counts.stages.push(p.status)
      if (["submitted", "waitlisted"].includes(p.status)) counts.pending++
      proposalCounts.set(p.opportunity_id, counts)
    }
    const data = this.all(
      `SELECT o.id,o.title,o.link,o.found_via,o.programme_id,v.id AS version,t.applicants,${columns.map((c) => "v." + c).join(",")},
    coalesce(t.status,'new') AS status,t.next_action,t.next_check,t.condition,t.declined_reason,t.priority,t.updated_by,t.updated,coalesce(t.revision,0) AS revision,
    f.score, f.eligibility AS fit, f.reason AS fit_reason, f.missing, b.author AS saved_by,
    (SELECT count(*) FROM note n WHERE n.opportunity_id=o.id) AS comments,
    (SELECT n.body FROM note n WHERE n.opportunity_id=o.id ORDER BY n.id DESC LIMIT 1) AS last_comment,
    max(coalesce(t.updated,''),coalesce(rv.started,''),
      coalesce((SELECT max(n.created) FROM note n WHERE n.opportunity_id=o.id),''),
      coalesce((SELECT max(p.updated) FROM proposal p WHERE p.opportunity_id=o.id),'')) AS changed
    FROM opportunity o JOIN current_version v ON v.opportunity_id=o.id LEFT JOIN run rv ON rv.id=v.run_id
    LEFT JOIN tracking t ON t.opportunity_id=o.id LEFT JOIN current_fit f ON f.opportunity_id=o.id
    LEFT JOIN bookmark b ON b.opportunity_id=o.id AND b.author=?
    WHERE o.state='confirmed' ORDER BY coalesce(v.deadline_date,'9999'),coalesce(t.priority,9),coalesce(f.score,-1) DESC,
      coalesce(v.deadline_utc,'9999'),o.title`,
      personId(author),
    )
    const rows = data.map((r): Row => {
      const expired =
        !!r.deadline_date && (r.deadline_date < today || (!!r.deadline_utc && r.deadline_utc < now))
      const call = callStatus(r.status, proposalCounts.get(r.id)?.stages ?? [])
      const actionable = ["new", "applying", "conditional"].includes(call.status) && !expired
      return {
        ...r,
        call_status: call.status,
        status_source: call.source,
        rubrics: rubrics.get(r.id),
        proposal_count: proposalCounts.get(r.id)?.count ?? 0,
        awaiting_decision: call.status === "submitted" || !!proposalCounts.get(r.id)?.pending,
        applicants: JSON.parse(r.applicants ?? "[]"),
        saved: !!r.saved_by,
        expired,
        actionable,
        urgent: actionable && !!r.deadline_date && r.deadline_date <= addDays(today, 20),
      }
    })
    // Soonest deadline first, the same day by priority then fit (the query's order), then undated calls, expired last. Not by urgency, which a
    // status edit changes: a row must not jump away as it is edited.
    const rank = (r: Row) => (r.expired ? 2 : r.deadline_date ? 0 : 1)
    return rows
      .map((r, i) => [r, i] as const)
      .sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1])
      .map(([r]) => r)
  }
  detail(id: string) {
    return {
      notes: this.all("SELECT author,body,created FROM note WHERE opportunity_id=? ORDER BY id", id),
      versions: this.all(
        "SELECT v.*,e.url,e.method,e.sha256,e.fetched,r.actor FROM opportunity_version v JOIN evidence e ON e.id=v.evidence_id JOIN run r ON r.id=v.run_id WHERE v.opportunity_id=? ORDER BY v.id DESC",
        id,
      ),
      outcomes: this.all("SELECT kind,seen,note FROM outcome_seen WHERE opportunity_id=?", id),
      submissions: this.all("SELECT * FROM submission WHERE opportunity_id=?", id),
    }
  }
}

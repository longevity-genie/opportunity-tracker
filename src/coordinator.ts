import { applyUpdates } from "./updates"
import { Store, hash, type Row } from "./store"
import { addDays, day, check, type Actor, type Attempt } from "./model"

const intervals: Record<string, number> = {
  "every-run": 0,
  daily: 1,
  weekly: 7,
  monthly: 30,
  quarterly: 90,
  seasonal: 90,
}
const shift = (at: Date, minutes: number) => new Date(+at + 60000 * minutes).toISOString()
const caps = {
  browser_session: ["browser"],
  personal_connector: ["connector"],
  public: ["http", "headless"],
} as const

// Do not reuse a watermark after changing accounts on the same laptop.
export class Tracker extends Store {
  private context(s: Row, owner: string) {
    const pull = JSON.parse(
      this.get("SELECT definition FROM source_settings WHERE source_id=?", s.id)!.definition,
    ).pull
    const scope = [pull?.topic, pull?.query, pull?.cursor_type, pull?.initial_cursor]
    return s.account || s.connector || scope.some(Boolean)
      ? JSON.stringify([owner, s.connector, s.account, ...scope])
      : owner
  }
  calendarSync = false
  tick(manual = false) {
    return this.atomic(() => {
      this.refreshClock()
      const now = this.now(),
        today = this.today()
      this.run("UPDATE nav_hint SET status='expired' WHERE expires<=?", now)
      if (!this.calendarSync)
        this.run("UPDATE job SET status='done' WHERE kind='calendar_write' AND status IN ('leased','open')")
      for (const j of this.all("SELECT * FROM job WHERE status='leased' AND lease_expires<=?", now)) {
        if (j.attempts >= 4) this.giveUp(j, "Worker lease expired repeatedly")
        else this.run("UPDATE job SET status='open',leased_by=NULL,lease_expires=NULL WHERE id=?", j.id)
      }
      let search: number | undefined
      for (const s of this.all("SELECT * FROM source WHERE enabled=1 ORDER BY rowid")) {
        const last = this.get(
          "SELECT * FROM job WHERE source_id=? AND kind='read_source' ORDER BY id DESC LIMIT 1",
          s.id,
        )
        if (s.cadence === "event-driven" || (last && ["open", "leased"].includes(last.status))) continue
        if (last && last.gave_up_reason !== "Source configuration changed") {
          const previous = day(new Date(last.created), this.config.audience.timezone)
          if (
            s.cadence === "every-run"
              ? !manual && previous === today
              : addDays(previous, intervals[s.cadence]) > today
          )
            continue
        }
        search ??= this.run(
          "INSERT INTO search_batch(started,kind) VALUES(?,?)",
          now,
          manual ? "manual" : "scheduled",
        )
        this.queueSource(s, undefined, search)
      }
      this.watch()
    })
  }
  queueSource(s: Row, callId?: string, search?: number) {
    const preferred =
      s.fallback &&
      this.get(
        "SELECT * FROM source_memory WHERE source_id=? AND actor=? AND method='browser' AND preferred=1 AND next_probe>?",
        s.id,
        this.context(s, s.fallback),
        this.now(),
      )
    const owner = preferred ? s.fallback : s.read_by
    const capability =
      owner !== "server" ? "browser_session" : s.kind === "connector" ? "personal_connector" : "public"
    if (!callId && search === undefined)
      search = this.run("INSERT INTO search_batch(started,kind) VALUES(?,'single')", this.now())
    return this.run(
      "INSERT INTO job(kind,capability,owner,source_id,opportunity_id,url,want,created,search_id) VALUES(?,?,?,?,?,?,?,?,?)",
      callId ? "check_outcome" : "read_source",
      capability,
      owner,
      s.id,
      callId,
      s.url,
      callId
        ? "Look for a published result or revised decision date"
        : "Check all new items and verify the source",
      this.now(),
      search,
    )
  }
  trigger(source: string) {
    const s = this.get("SELECT * FROM source WHERE id=? AND enabled=1", source)
    check(s, "Unknown source")
    return this.atomic(
      () =>
        this.get(
          "SELECT id FROM job WHERE source_id=? AND status IN ('leased','open') AND kind='read_source'",
          source,
        )?.id ?? this.queueSource(s),
    )
  }
  giveUp(j: Row, why: string) {
    this.run(
      "UPDATE job SET status='gave_up',gave_up_reason=?,leased_by=NULL,lease_expires=NULL WHERE id=?",
      why,
      j.id,
    )
    // Sources keeps failed reads and retries. A sign-in request, if needed,
    // already has its own question. A failed search needs no human answer.
    if (j.kind === "read_source") return
    this.question(
      "Review " + (j.source_id ?? j.kind) + " access or coverage",
      "other",
      "coordinator",
      why,
      j.opportunity_id,
    )
  }
  private scope(actor: Actor, browserOnly: boolean) {
    const sql =
      actor.role === "browser"
        ? "capability='browser_session' AND owner=?"
        : actor.role === "server"
          ? "owner='server'"
          : browserOnly
            ? "capability='browser_session'"
            : "1=1"
    return { sql, args: actor.role === "browser" ? [actor.name] : [] }
  }
  // Read-only: what claim_job would find for this client now, without leasing or scheduling anything.
  pending(actor: Actor, browserOnly = false) {
    if (actor.role === "import" || (browserOnly && actor.role === "server"))
      return { open: 0, waiting: 0, next_available: null }
    const { sql, args } = this.scope(actor, browserOnly),
      now = this.now()
    const row = this.get(
      "SELECT sum(CASE WHEN available IS NULL OR available<=? THEN 1 ELSE 0 END) AS open," +
        " sum(CASE WHEN available>? THEN 1 ELSE 0 END) AS waiting, min(CASE WHEN available>? THEN available END) AS next" +
        " FROM job WHERE status='open' AND " +
        sql,
      now,
      now,
      now,
      ...args,
    )
    return { open: row?.open ?? 0, waiting: row?.waiting ?? 0, next_available: row?.next ?? null }
  }
  claim(actor: Actor, browserOnly = false, sourceId?: string) {
    // An import client never works the queue.
    if (actor.role === "import" || (browserOnly && actor.role === "server")) return null
    this.tick()
    return this.atomic(() => {
      const { sql: scope, args } = this.scope(actor, browserOnly)
      const j = this.get(
        "SELECT * FROM job WHERE status='open' AND (available IS NULL OR available<=?) AND (? IS NULL OR source_id=?) AND " +
          scope +
          " ORDER BY id LIMIT 1",
        this.now(),
        sourceId,
        sourceId,
        ...args,
      )
      if (!j) return null
      const expires = shift(this.clock(), 15),
        generation = j.generation + 1
      this.run(
        "UPDATE job SET status='leased',leased_by=?,lease_expires=?,generation=?,attempts=attempts+1 WHERE id=?",
        actor.name,
        expires,
        generation,
        j.id,
      )
      const job = {
        job_id: j.id,
        generation,
        expires,
        kind: j.kind,
        capability: j.capability,
        url: j.url,
        want: j.want,
        opportunity_id: j.opportunity_id,
      }
      if (!j.source_id) return { ...JSON.parse(j.payload), ...job }
      const s = this.get("SELECT * FROM source WHERE id=?", j.source_id)!
      const rubrics = this.all(
        "SELECT r.id,r.title,r.criteria FROM rubric r JOIN source_rubric sr ON sr.rubric_id=r.id WHERE sr.source_id=?",
        s.id,
      )
      for (const r of rubrics) r.fields = this.config.rubrics.find((x) => x.id === r.id)?.fields
      const memory = this.all(
        "SELECT method,watermark,last_complete,preferred FROM source_memory WHERE source_id=? AND actor=?",
        s.id,
        this.context(s, j.owner),
      )
      const hints = this.all(
        "SELECT instruction FROM nav_hint WHERE source_id=? AND status='active' ORDER BY id DESC LIMIT 5",
        s.id,
      )
      const definition = JSON.parse(
        this.get("SELECT definition FROM source_settings WHERE source_id=?", s.id)!.definition,
      )
      const target = j.opportunity_id
        ? this.get("SELECT title,link FROM opportunity WHERE id=?", j.opportunity_id)
        : undefined
      return {
        ...job,
        target,
        source_id: s.id,
        source_kind: s.kind,
        pull: definition.pull,
        alternate_urls: definition.alternate_urls,
        method:
          j.capability === "browser_session"
            ? "browser"
            : s.kind === "connector"
              ? "connector"
              : j.want?.includes("headless")
                ? "headless"
                : "http",
        title: s.title,
        account: s.account,
        connector: s.connector,
        may_leave: s.may_leave,
        rubrics,
        memory,
        hints,
      }
    })
  }
  leased(actor: Actor, l: { job_id: number; generation: number }) {
    const j = this.get(
      "SELECT * FROM job WHERE id=? AND generation=? AND status='leased' AND leased_by=? AND lease_expires>?",
      l.job_id,
      l.generation,
      actor.name,
      this.now(),
    )
    check(j, "Lease expired, superseded or belongs to another worker", 409)
    check(
      actor.role === "local" ||
        (actor.role === "server"
          ? j.owner === "server"
          : j.owner === actor.name && j.capability === "browser_session"),
      "Job outside client scope",
      403,
    )
    return j
  }
  renew(actor: Actor, l: { job_id: number; generation: number }) {
    const j = this.leased(actor, l)
    const expires = shift(this.clock(), 15)
    this.run("UPDATE job SET lease_expires=? WHERE id=?", expires, j.id)
    return { expires }
  }
  observe(actor: Actor, a: Attempt) {
    return this.atomic(() => {
      const j = this.leased(actor, a),
        now = this.now()
      const allowed: readonly string[] = caps[j.capability as keyof typeof caps] ?? []
      check(allowed.includes(a.method), "Method outside job capability")
      const s = this.get("SELECT * FROM source WHERE id=? AND enabled=1", j.source_id)!
      const ok = a.outcome === "ok"
      const definition = JSON.parse(
        this.get("SELECT definition FROM source_settings WHERE source_id=?", s.id)!.definition,
      )
      const minimum = Math.max(
        definition.pull?.min_items ?? 0,
        ["whatsapp", "telegram"].includes(s.connector) ? 1 : 0,
      )
      if (ok && j.kind === "read_source")
        check(
          (a.items ?? a.calls.length + a.updates.length) >= minimum,
          "Insufficient verified items. Record a partial scan instead.",
        )
      check(
        !a.updates.length ||
          (ok && j.kind === "read_source" && actor.role !== "browser" && s.kind === "connector"),
        "Updates require a validated server connector scan",
      )
      check(j.kind === "read_source" || !a.cursor, "Targeted reads cannot move the source watermark")
      check(!ok || a.validated, "Confirm that real source content and the full interval were checked")
      check(
        ok || (!a.calls.length && !a.result && !a.cursor && !a.hint),
        "Failed checks cannot advance a cursor or publish facts",
      )
      check(!a.content || s.may_leave === "full", "Raw content prohibited")
      check(!a.excerpt || s.may_leave !== "facts", "Excerpt prohibited")
      check(!a.result || j.kind === "check_outcome", "No decision requested")
      check(
        !j.opportunity_id || a.calls.every((c) => c.id === j.opportunity_id),
        "Update the assigned round only",
      )
      check(
        !ok || a.items !== undefined || a.calls.length || a.updates.length || a.result,
        "Include item count, including zero, for a validated check",
      )
      if (
        ok &&
        j.kind === "read_source" &&
        definition.pull?.cursor_type &&
        definition.pull.cursor_type !== "none"
      ) {
        check(a.cursor, "This source requires a complete checkpoint")
        const previous =
          this.get(
            "SELECT watermark FROM source_memory WHERE source_id=? AND method=? AND actor=?",
            s.id,
            a.method,
            this.context(s, j.owner),
          )?.watermark ?? definition.pull.initial_cursor
        if (definition.pull.cursor_type === "message_id" && previous && /^\d+$/.test(previous)) {
          check(
            /^\d+$/.test(a.cursor) && BigInt(a.cursor) >= BigInt(previous),
            "Checkpoint cannot move backwards",
          )
        }
        if (definition.pull.cursor_type === "timestamp")
          check(
            Number.isFinite(Date.parse(a.cursor)) &&
              (!previous || Date.parse(a.cursor) >= Date.parse(previous)),
            "Timestamp missing or earlier than checkpoint",
          )
      }
      const rubrics = this.all("SELECT rubric_id FROM source_rubric WHERE source_id=?", s.id).map(
        (r) => r.rubric_id,
      )
      // A call a Chrome client may not write (another source's round) is named and left out; the rest are saved.
      const skipped: { id: string; reason: string }[] = []
      const calls = a.calls.filter((c) => {
        check(
          c.rubrics.every((r) => rubrics.includes(r)),
          "Rubric not assigned to this source: " + c.id,
        )
        check(s.kind !== "discovery" || c.state === "lead", "Discovery items must be leads: " + c.id)
        if (actor.role !== "browser") return true
        check(!c.fit, "Fit assessment runs on the server: " + c.id)
        const prev = this.get("SELECT found_via FROM opportunity WHERE id=?", c.id)
        if (!prev || prev.found_via === s.id) return true
        skipped.push({ id: c.id, reason: "already a round of another source (" + prev.found_via + ")" })
        return false
      })
      const run = this.run("INSERT INTO run(actor,started,finished) VALUES(?,?,?)", actor.name, now, now)
      const ev =
        ok || a.content || a.excerpt
          ? this.evidence(
              s.url,
              a.method,
              JSON.stringify({
                source: s.id,
                calls: a.calls,
                updates: a.updates,
                items: a.items,
                result: a.result,
                excerpt: a.excerpt,
                content: a.content,
                cursor: a.cursor,
              }),
            )
          : null
      const before = this.get(
        "SELECT watermark FROM source_memory WHERE source_id=? AND method=? AND actor=?",
        s.id,
        a.method,
        this.context(s, j.owner),
      )?.watermark
      const obs = this.run(
        `INSERT INTO observation(run_id,source_id,url,method,job_id,actor,outcome,detail,cursor_before,cursor_after,items,evidence_id,at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        run,
        s.id,
        s.url,
        a.method,
        j.id,
        this.context(s, j.owner),
        a.outcome,
        a.detail,
        before,
        ok ? (a.cursor ?? before) : before,
        a.items ?? a.calls.length + a.updates.length,
        ev,
        now,
      )
      if (j.kind === "read_source")
        this.run(
          "INSERT INTO search_visit(job_id,side,method,outcome,at) VALUES(?,?,?,?,?)",
          j.id,
          actor.role,
          a.method === "connector" ? (s.connector ?? a.method) : a.method,
          a.outcome,
          now,
        )
      const changes = a.updates.length
        ? applyUpdates(this, actor, a.updates, false, { id: s.id, rubrics })
        : undefined
      if (ev) for (const c of calls) this.version(c, run, ev, s.id)
      if (a.result) {
        this.run(
          "INSERT INTO outcome_seen(opportunity_id,audience_id,run_id,evidence_id,kind,note,seen) VALUES(?,?,?,?,?,?,?)",
          j.opportunity_id,
          this.team,
          run,
          ev,
          a.result.kind,
          a.result.note,
          now,
        )
        this.alert(j.opportunity_id, "result", hash(JSON.stringify(a.result)))
        this.question(
          "Confirm reported result for " + j.opportunity_id,
          "result",
          actor.name,
          a.result.note,
          j.opportunity_id,
        )
      }
      if (a.hint)
        this.run(
          "INSERT INTO nav_hint(source_id,method,instruction,observation_id,expires) VALUES(?,?,?,?,?)",
          s.id,
          a.method,
          a.hint,
          obs,
          shift(this.clock(), 30 * 1440),
        )
      this.memory(s.id, a.method, this.context(s, j.owner))
      if (ok && j.kind === "check_outcome" && !a.result)
        this.question(
          "Has a decision arrived for " +
            this.get("SELECT title FROM opportunity WHERE id=?", j.opportunity_id)!.title +
            "?",
          "result",
          actor.name,
          "No confirmed result in the latest check",
          j.opportunity_id,
          this.today(),
        )
      if (ok) this.run("UPDATE job SET status='done',leased_by=NULL,lease_expires=NULL WHERE id=?", j.id)
      else if (
        j.capability === "public" &&
        a.method === "http" &&
        ["blocked", "shell_only", "login_wall"].includes(a.outcome)
      ) {
        this.run("UPDATE job SET want='Retry in a clean headless browser' WHERE id=?", j.id)
        return { status: "leased", next: "headless", observation: obs }
      } else if (
        j.capability === "public" &&
        s.fallback &&
        ["blocked", "shell_only", "login_wall", "session_expired"].includes(a.outcome)
      ) {
        this.run(
          "UPDATE job SET status='open',owner=?,capability='browser_session',leased_by=NULL,lease_expires=NULL WHERE id=?",
          s.fallback,
          j.id,
        )
      } else {
        if (["session_expired", "login_wall"].includes(a.outcome))
          this.question(
            "Sign in to " + s.title + " and retry",
            "sign_in",
            "coordinator",
            a.outcome,
            undefined,
            undefined,
            j.owner,
          )
        if (j.attempts >= 4) this.giveUp(j, a.outcome)
        else
          this.run(
            "UPDATE job SET status='open',leased_by=NULL,lease_expires=NULL,available=? WHERE id=?",
            shift(this.clock(), 5 * 2 ** (j.attempts - 1)),
            j.id,
          )
      }
      return {
        observation: obs,
        changes,
        ...(skipped.length ? { skipped } : {}),
        ...this.get("SELECT status,capability FROM job WHERE id=?", j.id),
      }
    })
  }
  memory(source: string, method: string, owner: string) {
    const args = [source, method, owner],
      now = this.now()
    const rows = this.all(
      "SELECT ob.id,ob.outcome,ob.cursor_after,ob.at,j.kind FROM observation ob JOIN job j ON j.id=ob.job_id WHERE ob.source_id=? AND ob.method=? AND ob.actor=? ORDER BY ob.id DESC",
      ...args,
    )
    const last = rows.slice(0, 30),
      ok = last.filter((r) => r.outcome === "ok")
    const old = this.get("SELECT * FROM source_memory WHERE source_id=? AND method=? AND actor=?", ...args)
    const preferred =
      last.length >= 2 && last.slice(0, 2).every((r) => r.outcome === "ok")
        ? 1
        : last.length >= 2 && last.slice(0, 2).every((r) => r.outcome !== "ok")
          ? 0
          : (old?.preferred ?? 0)
    const probe = old?.preferred && old.next_probe > now ? old.next_probe : shift(this.clock(), 14 * 1440)
    this.run(
      `INSERT INTO source_memory VALUES(?,?,?,?,?,?,?,?,?,?,?)
   ON CONFLICT(source_id,method,actor) DO UPDATE SET last_attempt=excluded.last_attempt,last_success=excluded.last_success,last_complete=excluded.last_complete,
    watermark=excluded.watermark,recent_ok=excluded.recent_ok,recent_failed=excluded.recent_failed,preferred=excluded.preferred,next_probe=excluded.next_probe`,
      ...args,
      now,
      ok[0]?.at ?? old?.last_success,
      ok.find((x) => x.kind === "read_source")?.at ?? old?.last_complete,
      ok[0]?.cursor_after ?? old?.watermark,
      ok.length,
      last.length - ok.length,
      preferred,
      probe,
    )
    if ((method === "http" || method === "headless") && last[0].outcome === "ok")
      this.run("UPDATE source_memory SET preferred=0 WHERE source_id=? AND method='browser'", source)
    if (preferred && last[0].outcome === "ok") {
      this.run(
        "UPDATE nav_hint SET status='active',last_validated=? WHERE source_id=? AND method=? AND status='proposed' AND expires>?",
        now,
        source,
        method,
        now,
      )
      for (const hint of this.all(
        "SELECT id FROM nav_hint WHERE source_id=? AND status='active' ORDER BY id DESC",
        source,
      ).slice(5))
        this.run("UPDATE nav_hint SET status='expired' WHERE id=?", hint.id)
    }
    for (const ob of rows.slice(30)) {
      this.run(
        "INSERT INTO observation_month VALUES(?,?,?,?,?,1) ON CONFLICT(source_id,method,actor,month,outcome) DO UPDATE SET attempts=attempts+1",
        ...args,
        ob.at.slice(0, 7),
        ob.outcome,
      )
      this.run("UPDATE nav_hint SET observation_id=NULL WHERE observation_id=?", ob.id)
      this.run("DELETE FROM observation WHERE id=?", ob.id)
    }
  }
  alert(id: string, kind: string, basis: string) {
    this.run(
      "INSERT OR IGNORE INTO alert(audience_id,opportunity_id,kind,basis,fired) VALUES(?,?,?,?,?)",
      this.team,
      id,
      kind,
      basis,
      this.now(),
    )
  }
  watch() {
    const today = this.today(),
      soon = addDays(today, 7),
      keep = new Set<string>()
    // One calendar event per round and kind, or per proposal and kind; a retry moves it, never doubles it.
    const event = (opportunity: string, title: string, kind: string, starts: string, proposal?: Row) => {
      const operation_id = hash(
        JSON.stringify(
          proposal ? [this.team, opportunity, kind, proposal.id] : [this.team, opportunity, kind],
        ),
      )
      keep.add(operation_id)
      const prev = this.get("SELECT * FROM calendar_event WHERE operation_id=?", operation_id)
      if (
        prev &&
        prev.starts === starts &&
        prev.state !== "removed" &&
        (!this.calendarSync ||
          prev.state === "written" ||
          this.get("SELECT id FROM job WHERE url=? AND status IN ('open','leased','gave_up')", operation_id))
      )
        return
      this.run(
        `INSERT INTO calendar_event(operation_id,audience_id,opportunity_id,kind,starts,proposal_id) VALUES(?,?,?,?,?,?)
     ON CONFLICT(operation_id) DO UPDATE SET starts=excluded.starts,state='pending'`,
        operation_id,
        this.team,
        opportunity,
        kind,
        starts,
        proposal?.id ?? null,
      )
      this.calendarJob(operation_id, opportunity, {
        operation_id,
        event_kind: kind,
        starts,
        title: proposal ? title + " — " + proposal.title : title,
        provider_event_id: prev?.provider_event_id,
        action: "upsert",
      })
    }
    const rounds = new Map(this.board("").map((r) => [r.id, r]))
    for (const p of this.proposals()) {
      if (["accepted", "rejected", "withdrawn"].includes(p.status)) {
        this.closeFollowUps(p)
        continue
      }
      if (!["submitted", "waitlisted"].includes(p.status)) continue
      const roundTitle = rounds.get(p.opportunity_id)?.title ?? p.title
      if (p.decision_from ?? p.decision_to)
        event(p.opportunity_id, roundTitle, "decision", p.decision_from ?? p.decision_to, p)
      if (p.next_check) event(p.opportunity_id, roundTitle, "follow_up", p.next_check, p)
      const due = p.next_check ?? p.decision_from ?? p.decision_to
      if (due && due <= today)
        this.question(
          "Check the result for " + p.title + " (" + p.id.slice(0, 6) + ")",
          "result",
          "coordinator",
          p.channel ?? "Proposal follow-up",
          p.opportunity_id,
          due,
          undefined,
          p.id,
        )
      if (p.decision_to && p.decision_to < today)
        this.alert(p.opportunity_id, "decision_overdue", p.id + "/" + p.decision_to)
      else if (p.decision_from && p.decision_from <= addDays(today, 14))
        this.alert(p.opportunity_id, "decision_soon", p.id + "/" + p.decision_from)
    }
    for (const r of rounds.values()) {
      if (r.actionable && r.deadline_date) {
        event(r.id, r.title, "deadline", r.deadline_utc ?? r.deadline_date)
        if (r.deadline_date <= soon) this.alert(r.id, "deadline_soon", r.deadline_utc ?? r.deadline_date)
      }
      if (r.status !== "submitted") continue
      const decision = r.decision_from ?? r.decision_to,
        end = r.decision_to ?? decision
      const internal = r.decision_basis !== "organiser"
      if (decision) event(r.id, r.title, internal ? "follow_up" : "decision", decision)
      if (r.next_check && (!internal || !decision)) event(r.id, r.title, "follow_up", r.next_check)
      if (!internal && decision && decision <= soon && end >= today)
        this.alert(r.id, "decision_soon", decision)
      if (!internal && end && end < today) this.alert(r.id, "decision_overdue", end)
      const due =
        r.next_check ??
        decision ??
        addDays(
          day(
            new Date(
              this.get(
                "SELECT submitted FROM submission WHERE opportunity_id=? ORDER BY id DESC LIMIT 1",
                r.id,
              )?.submitted ?? this.now(),
            ),
            this.config.audience.timezone,
          ),
          7,
        )
      if (due > today) continue
      const prior = this.get(
        "SELECT * FROM job WHERE opportunity_id=? AND kind='check_outcome' ORDER BY id DESC LIMIT 1",
        r.id,
      )
      const s = this.get("SELECT * FROM source WHERE id=? AND enabled=1", r.found_via)
      if (
        s &&
        (!prior ||
          (!["leased", "open"].includes(prior.status) && prior.created < shift(this.clock(), -7 * 1440)))
      )
        this.queueSource(s, r.id)
      if (!s || (end && end < today))
        this.question(
          "Has a decision arrived for " + r.title + "?",
          "result",
          "coordinator",
          s ? "Decision window elapsed" : "No monitored result source",
          r.id,
          today,
        )
    }
    for (const e of this.all("SELECT * FROM calendar_event WHERE state!='removed'"))
      if (!keep.has(e.operation_id)) {
        this.run("UPDATE calendar_event SET state='removed' WHERE operation_id=?", e.operation_id)
        this.calendarJob(e.operation_id, e.opportunity_id, {
          operation_id: e.operation_id,
          action: "remove",
          provider_event_id: e.provider_event_id,
        })
      }
  }
  calendarJob(op: string, id: string, payload: Row) {
    this.run(
      "UPDATE job SET status='done' WHERE kind='calendar_write' AND url=? AND status IN ('leased','open','gave_up')",
      op,
    )
    if (this.calendarSync)
      this.run(
        "INSERT INTO job(kind,capability,owner,opportunity_id,url,payload,created) VALUES('calendar_write','calendar','server',?,?,?,?)",
        id,
        op,
        JSON.stringify(payload),
        this.now(),
      )
  }
  receipt(actor: Actor, l: { job_id: number; generation: number; provider_id: string }) {
    return this.atomic(() => {
      const j = this.leased(actor, l)
      check(["calendar_write", "deliver"].includes(j.kind), "Not a delivery job")
      const p = JSON.parse(j.payload)
      this.run("INSERT OR IGNORE INTO receipt VALUES(?,?,?)", hash(j.payload), l.provider_id, this.now())
      if (j.kind === "calendar_write")
        this.run(
          "UPDATE calendar_event SET state=?,provider_event_id=? WHERE operation_id=?",
          p.action === "remove" ? "removed" : "written",
          l.provider_id,
          p.operation_id,
        )
      this.run("UPDATE job SET status='done' WHERE id=?", j.id)
      return { status: "done" }
    })
  }
  health() {
    return this.all(`SELECT h.*,s.title,j.status,j.capability,j.owner,j.gave_up_reason,j.lease_expires
   FROM source_health h JOIN source s ON s.id=h.source_id
   LEFT JOIN job j ON j.id=(SELECT max(id) FROM job WHERE source_id=s.id AND kind='read_source')
   ORDER BY s.title`)
  }
}

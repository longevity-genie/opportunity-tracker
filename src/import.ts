import { recorded, reportFields, identity } from "./legacy"
import { factKeys } from "./opportunity"
import { z } from "zod"
import { Temporal } from "@js-temporal/polyfill"
import { readFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { call, catalogSchema, check, date, type Call } from "./model"
import { hash, Store } from "./store"

const placement = z.object({
  ...Object.fromEntries(factKeys.map((k) => [k, z.string().nullish()])),
  row: z.int().positive(),
  tab_id: z.int(),
  tab: z.string(),
  title: z.string(),
  link: z.string().nullable(),
  deadline: z.string().nullish(),
  priority: z.string().nullish(),
  next_action: z.string().nullish(),
  comment: z.string().nullish(),
})
type Placement = z.infer<typeof placement>
const tabs: Record<string, string> = {
  "1": "consortia",
  "2": "research",
  "3a": "grants",
  "3b": "equity",
  "4": "compute",
  "5": "support",
  "6": "software",
  "7": "design",
  "8": "art",
  "9": "events",
}
const months = "January February March April May June July August September October November December".split(
  " ",
)
export function parseDeadline(raw: string) {
  const src = raw.trim()
  if (date.safeParse(src).success) return { deadline_date: src }
  const match = /^(\d{1,2}) ([A-Z][a-z]+) (\d{4})(.*)$/s.exec(src)
  if (!match) return {}
  const d =
    match[3] + "-" + String(months.indexOf(match[2]) + 1).padStart(2, "0") + "-" + match[1].padStart(2, "0")
  if (!date.safeParse(d).success) return {}
  const rest = match[4]
  if (
    !rest ||
    /^[,;.]\s*(date.only|time unpublished|exact (closing |cutoff )?time (and time zone )?(unpublished|not published))/i.test(
      rest,
    )
  )
    return { deadline_date: d }
  const hm = /^,?\s+(\d\d:\d\d) (Europe\/Bucharest|UTC)\b/.exec(rest)
  if (hm)
    try {
      return {
        deadline_utc: Temporal.ZonedDateTime.from(d + "T" + hm[1] + "[" + hm[2] + "]", {
          disambiguation: "reject",
        })
          .toInstant()
          .toString(),
      }
    } catch {
      /* Preserve the original wording when the time is ambiguous. */
    }
  return {}
}

// Readback rows by tab and row: the folder's readback-<tab_id>.ndjson files, or the same lines sent over the API.
export type Readbacks = Map<number, Map<number, Record<string, string>>>
export function readbackLines(lines: { row: number; values: string[] }[]) {
  const extra = new Map<number, Record<string, string>>()
  const headers = lines.find((x) => x.row === 1)?.values
  if (headers)
    for (const line of lines)
      if (line.row > 1)
        extra.set(line.row, Object.fromEntries(headers.map((h: string, i: number) => [h, line.values[i]])))
  return extra
}
export function preview(input: unknown, folder?: string | Readbacks, markdown = "") {
  const supplement = reportFields(markdown)
  const placements = z
    .array(z.record(z.string(), z.unknown()))
    .parse(input)
    .map((r) => placement.parse({ ...r, ...recorded(r) }))
  const byRound = new Map<string, { c: Call; rows: Placement[] }>()
  const skipped: string[] = [],
    conflicts = new Set<string>()
  const readbacks = new Map<number, Map<number, Record<string, string>>>()
  function more(r: Placement) {
    if (!folder) return {}
    if (typeof folder !== "string") {
      const v = folder.get(r.tab_id)?.get(r.row)
      return !v || v["Opportunity title"] !== r.title || v.Link !== r.link ? {} : recorded(v)
    }
    if (!readbacks.has(r.tab_id)) {
      const file = join(folder, "readback-" + r.tab_id + ".ndjson")
      readbacks.set(
        r.tab_id,
        existsSync(file)
          ? readbackLines(
              readFileSync(file, "utf8")
                .trim()
                .split("\n")
                .map((line) => JSON.parse(line)),
            )
          : new Map(),
      )
    }
    const v = readbacks.get(r.tab_id)!.get(r.row)
    if (!v || v["Opportunity title"] !== r.title || v.Link !== r.link) return {}
    return recorded(v)
  }
  for (const r of placements) {
    const rubric = tabs[/^([1-9][ab]?)\./.exec(r.tab)?.[1] ?? ""]
    if (!rubric) continue
    const key = "sheet-" + hash(JSON.stringify([r.title, r.link])).slice(0, 32)
    const existing = byRound.get(key)
    if (existing) {
      if (!existing.c.rubrics.includes(rubric)) existing.c.rubrics.push(rubric)
      existing.rows.push(r)
      if (existing.rows[0].deadline !== r.deadline) {
        conflicts.add(key)
        delete existing.c.fields.deadline_date
        delete existing.c.fields.deadline_utc
        existing.c.fields.deadline_note = "Conflicting Sheet deadlines. Review the original placements."
      }
      continue
    }
    const f = r.deadline ? { deadline_local: r.deadline, ...parseDeadline(r.deadline) } : {}
    const parsed = call.safeParse({
      id: key,
      title: r.title,
      link: r.link,
      rubrics: [rubric],
      fields: { ...f, ...supplement.get(identity(r.title, r.link ?? "")), ...more(r), ...recorded(r) },
    })
    if (!parsed.success) {
      skipped.push(r.tab_id + "/" + r.row)
      continue
    }
    byRound.set(key, { c: parsed.data, rows: [r] })
  }
  const rounds = [...byRound.values()]
  const summary = {
    placements: placements.length,
    numbered: rounds.reduce((n, x) => n + x.rows.length, 0),
    rounds: rounds.length,
    normalizedDeadlines: rounds.filter((x) => x.c.fields.deadline_date || x.c.fields.deadline_utc).length,
    conflictingDeadlines: conflicts.size,
    fieldCounts: Object.fromEntries(factKeys.map((k) => [k, rounds.filter((r) => r.c.fields[k]).length])),
    skipped,
  }
  return { rounds, summary }
}

export function applyImport(core: Store, plan: ReturnType<typeof preview>) {
  let added = 0
  core.atomic(() => {
    for (const { c, rows } of plan.rounds) {
      if (core.get("SELECT * FROM import_record WHERE fingerprint=?", c.id)) continue
      check(!core.get("SELECT id FROM opportunity WHERE id=?", c.id), "Existing round conflicts with import")
      core.manual(c, "Sheet import", { placements: rows, fields: c.fields })
      const priority = rows[0].priority ?? ""
      const level = /^URGENT\b/.test(priority)
        ? 0
        : /\bHIGH\b/.test(priority)
          ? 1
          : /\bMEDIUM\b/.test(priority)
            ? 2
            : /\bLOW\b/.test(priority)
              ? 3
              : null
      core.change("Sheet import", {
        type: "track",
        id: c.id,
        revision: 0,
        status: priority.startsWith("CONDITIONAL") ? "conditional" : "new",
        priority: level,
        condition: priority || null,
        next_action: rows[0].next_action || null,
      })
      for (const body of new Set(rows.map((r) => r.comment)))
        if (body?.trim()) core.change("Sheet import", { type: "comment", id: c.id, body })
      core.run("INSERT INTO import_record VALUES(?,?)", c.id, core.now())
      added++
    }
  })
  return added
}
if (import.meta.main) {
  process.umask(0o077)
  const file = Bun.argv[2]
  check(
    file && !file.startsWith("--"),
    "Usage: bun run import-sheet /path/to/sheet-final-placements.json [--apply]",
  )
  const ref = Bun.argv.indexOf("--report")
  const plan = preview(
    JSON.parse(readFileSync(file, "utf8")),
    join(file, ".."),
    ref > 0 ? readFileSync(Bun.argv[ref + 1], "utf8") : "",
  )
  console.log(plan.summary)
  if (Bun.argv.includes("--apply")) {
    const folder = process.env.TRACKER_DATA ?? ".data/tracker"
    const config = catalogSchema.parse(
      Bun.YAML.parse(readFileSync(process.env.TRACKER_CATALOG ?? "config/rubrics.yaml", "utf8")),
    )
    const core = new Store(folder, config)
    try {
      console.log("New rounds imported", applyImport(core, plan))
    } finally {
      core.close()
    }
  } else console.log("Preview only. No database opened.")
}

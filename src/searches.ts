import { z } from "zod"
import { id, url } from "./model"
import type { Store } from "./store"

// A reader outside the service queue can share coverage without importing private chat identifiers.
const amount = z.int().nonnegative().max(1_000_000)
export const searchRecord = z.strictObject({
  type: z.literal("search"),
  id,
  started: z.iso.datetime(),
  side: z.enum(["server", "laptop", "local"]),
  connectors: z
    .array(
      z.strictObject({
        connector: z.enum(["telegram", "whatsapp", "gmail"]),
        read: amount,
        unverified: amount,
        failed: amount,
      }),
    )
    .min(1)
    .refine((rows) => new Set(rows.map((r) => r.connector)).size === rows.length, "Duplicate connector"),
})
export function addSearch(core: Store, by: string, r: z.infer<typeof searchRecord>) {
  const receipt = JSON.stringify([by, r.id])
  const report = JSON.stringify({
    side: r.side,
    connectors: r.connectors.toSorted((a, b) => a.connector.localeCompare(b.connector)),
  })
  const existing = core.get("SELECT started,report FROM search_batch WHERE receipt=?", receipt)
  const out = { type: r.type, id: r.id, title: "Connector search on " + r.side + " · " + r.started }
  if (existing)
    return existing.started === r.started && existing.report === report
      ? { ...out, status: "unchanged" as const }
      : { ...out, status: "review" as const, reason: "Different search for the same receipt" }
  core.run(
    "INSERT INTO search_batch(started,kind,receipt,report) VALUES(?,'reported',?,?)",
    r.started,
    receipt,
    report,
  )
  return { ...out, status: "created" as const }
}
type Visit = { side: string; method: string; outcome: string; at: string }
type Source = {
  id: string
  title: string
  url: string | null
  status: string
  waitingFor: string | null
  visits: Visit[]
}
export function searchHistory(core: Store, before?: number) {
  const batches = core.all(
    "SELECT id,started,kind,report FROM search_batch WHERE id < ? ORDER BY id DESC LIMIT 11",
    before ?? Number.MAX_SAFE_INTEGER,
  )
  const searches = batches.slice(0, 10).map(({ id, started, kind, report }) => {
    const collected = new Map<string, Source>()
    const prevJob = new Map<string, number>()
    if (!report)
      for (const r of core.all(
        `
      SELECT j.id,j.source_id,j.status,j.capability,s.title,s.kind,j.url,
        v.at,v.side,v.method,v.outcome
      FROM job j JOIN source s ON s.id=j.source_id
      LEFT JOIN search_visit v ON v.job_id=j.id
      WHERE j.search_id=? ORDER BY j.id,v.id`,
        id,
      )) {
        // In the earlier group use only each source's latest job. No old search boundaries are implied.
        const prev = collected.get(r.source_id)
        if (!prev || r.id !== prevJob.get(r.source_id)) {
          prevJob.set(r.source_id, r.id)
          collected.set(r.source_id, {
            id: r.source_id,
            title: r.title ?? r.source_id,
            url: r.kind === "connector" ? null : (url.safeParse(r.url).data ?? null),
            status: r.status,
            waitingFor: ["open", "leased"].includes(r.status) ? r.capability : null,
            visits: [],
          })
        }
        if (r.at)
          collected
            .get(r.source_id)!
            .visits.push({ at: r.at, side: r.side, method: r.method, outcome: r.outcome })
      }
    const sources = Array.from(collected.values()).sort((a, b) => a.id.localeCompare(b.id))
    const reported = report
      ? (JSON.parse(report) as Pick<z.infer<typeof searchRecord>, "side" | "connectors">)
      : undefined
    const visits = sources.flatMap((s) => s.visits.slice(-1))
    const failed = visits.filter((v) => !["ok", "partial"].includes(v.outcome)).length
    return {
      id,
      started,
      kind,
      sources,
      queued: sources.length,
      waiting: sources.filter((s) => s.waitingFor).length,
      attempted: reported
        ? reported.connectors.reduce((n, r) => n + r.read + r.unverified + r.failed, 0)
        : visits.length,
      ok: visits.filter((v) => v.outcome === "ok").length,
      failed,
      partial: visits.filter((v) => v.outcome === "partial").length,
      ...reported,
    }
  })
  return { searches, before: batches.length > 10 ? searches.at(-1)!.id : null }
}

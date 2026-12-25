import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { catalogSchema, source, check, date, type Catalog } from "../src/model"
import { hash } from "../src/store"
import { z } from "zod"

// Generate a separate, paused catalog for review. Never copy a live checkpoint
// or activate a personal channel just because it appeared in an old registry.
export function prepare(base: Catalog, registry: unknown, roster: unknown = []) {
  const rows = z.array(z.record(z.string(), z.unknown())).parse(registry)
  const groups = z.array(z.object({ jid: z.string(), title: z.string() })).parse(roster)
  const skipped: { id: string; reason: string }[] = []
  const all = base.rubrics.map((r) => r.id)
  const used = new Set<string>(),
    targets = new Set<string>()
  const sources: Catalog["sources"] = []
  function add(raw: Record<string, unknown>) {
    const id = String(raw.id)
    const result = source.safeParse({ ...raw, paused: true })
    const reason = !result.success
      ? "Review target or access method"
      : used.has(id)
        ? "Repeated id"
        : targets.has(result.data.url)
          ? "Shared target. Reconcile editions or queries."
          : ""
    if (!result.success || reason) {
      skipped.push({ id, reason })
      return
    }
    used.add(id)
    targets.add(result.data.url)
    sources.push(result.data)
  }
  for (const r of rows) {
    const id = String(r.source_id),
      owner = String(r.owner ?? "")
    if (owner === "messaging" || r.retirement_confirmed || r.status === "retired") {
      skipped.push({ id, reason: "Confirm connector, account or retirement" })
      continue
    }
    const schedule = String(r.cadence ?? "")
    const match = schedule
      .toLowerCase()
      .match(/every[- ]run|daily|weekly|monthly|quarterly|seasonal|event-driven/)
    const cadence = match?.[0].replace(" ", "-") ?? "event-driven"
    const found = date.safeParse(r.discovery_date ?? r.discovered_on ?? r.discovered)
    const rubrics = all.filter((k) =>
      owner === "art"
        ? ["art", "design"].includes(k)
        : owner === "funding"
          ? !["art", "design"].includes(k)
          : true,
    )
    add({
      id,
      title: r.source,
      url: r.official_root,
      kind: "public",
      owner: owner || undefined,
      discovered: found.success ? found.data : undefined,
      alternate_urls: r.alternate_roots,
      rationale: r.rationale ?? r.reason,
      cadence,
      rubrics: rubrics.length ? rubrics : all,
      pull: { instructions: [schedule, r.review_boundary].filter(Boolean).join(" · ") || undefined },
    })
  }
  for (const group of groups) {
    add({
      id: "whatsapp-" + hash(group.jid).slice(0, 20),
      url: "whatsapp:" + group.jid,
      title: group.title.trim() || "Unnamed WhatsApp group " + hash(group.jid).slice(0, 6),
      kind: "connector",
      connector: "whatsapp",
      cadence: "every-run",
      rubrics: all,
      pull: { cursor_type: "timestamp", min_items: 1, exclude_own_reports: true },
    })
  }
  return { catalog: catalogSchema.parse({ ...base, sources }), skipped }
}
if (import.meta.main) {
  const [folder, output] = Bun.argv.slice(2)
  check(folder, "Usage: bun run prepare-sources /path/to/sources [new-output.json]")
  const read = (name: string) => JSON.parse(readFileSync(join(folder, name), "utf8"))
  const base = catalogSchema.parse(
    Bun.YAML.parse(readFileSync(process.env.TRACKER_CATALOG ?? "config/rubrics.yaml", "utf8")),
  )
  const result = prepare(base, read("registry.json"), read("whatsapp-groups.json"))
  console.log({
    web: result.catalog.sources.filter((s) => s.kind === "public").length,
    whatsapp: result.catalog.sources.filter((s) => s.connector === "whatsapp").length,
    review: result.skipped.length,
  })
  if (output) {
    mkdirSync(dirname(output), { recursive: true, mode: 0o700 })
    writeFileSync(output, JSON.stringify(result.catalog, null, 2), { flag: "wx", mode: 0o600 })
    writeFileSync(output + ".review.json", JSON.stringify(result.skipped, null, 2), {
      flag: "wx",
      mode: 0o600,
    })
    console.log("Created a paused catalog and review list. Keep both files private.")
  } else console.log("Preview only. No configuration changed.")
}

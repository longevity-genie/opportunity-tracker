// Move a local tracker's data into a shared server: preview, then apply. A server can be set to ask a
// person to approve the preview on its dashboard first.
// The local tracker is only read. The server adds what it lacks, so an interrupted move is simply run again.
import { createHash } from "node:crypto"
import { mkdirSync, renameSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { directory, localOrigin, originOf, pairedClient, send, type Client } from "./client"

const usage =
  "Usage: move preview | apply [--from http://127.0.0.1:4317 | --file /path/records.json] [--to /path/importer.json]\n" +
  "preview reads the local tracker, or a file of records (see the tracker-fill skill), uploads a copy and shows what would change.\n" +
  "apply carries it out and reads the result back. If the server asks for approval, someone approves it there first."
const stateFile = join(directory, "move.json")
// The server accepts requests up to 1 MB. Leave room for the envelope and escaping.
const uploadBytes = 600_000
type Row = Record<string, any>

async function call(client: Client, name: string, args: Row): Promise<any> {
  const response = await send(
    client,
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  )
  const body = (await response.json()) as Row
  const text = body.result?.content?.[0]?.text
  if (body.error || body.result?.isError || typeof text !== "string")
    throw new Error(name + " refused: " + (text ?? body.error?.message ?? "no result"))
  return JSON.parse(text)
}

// Where the records come from: a running local tracker, or a prepared file.
type From = { name: string; read: () => Promise<Awaited<ReturnType<typeof read>>> }

async function localTracker(from: string): Promise<From> {
  const source: Client = { origin: originOf(from) }
  if (!source.origin.startsWith("http:")) throw new Error("--from must be a local tracker.")
  const here = await call(source, "tracker_connection", {}).catch(() => {
    throw new Error("No local tracker answers at " + source.origin + ". Start it, then run this again.")
  })
  if (here.mode !== "local" || here.role !== "local") throw new Error("--from must be a local tracker.")
  if (here.demo) throw new Error("That is the demo board. Start your own local tracker instead.")
  return { name: source.origin, read: () => read(source) }
}

const stable = (...parts: string[]) =>
  "file-" + createHash("sha256").update(parts.join("\0")).digest("hex").slice(0, 32)

// A file may leave out what is empty. Ids come from the names, so the same file sent again adds nothing twice.
function complete(r: Row, now: string): Row {
  if (r.type === "profile") return { id: stable(r.kind, r.name), rubrics: [], groups: [], ...r }
  if (r.type === "topic") return { id: stable(r.kind, r.title), rubrics: [], links: [], ...r }
  if (r.type !== "opportunity") return r
  const id = r.id ?? stable(r.link, r.title)
  return {
    state: "confirmed",
    fields: {},
    submissions: [],
    labels: [],
    questions: [],
    imported: false,
    receipts: [],
    ...r,
    id,
    notes: (r.notes ?? []).map((n: Row) => ({ created: now, ...n })),
    ...(r.tracking ? { tracking: { applicants: [], updated: now, ...r.tracking } } : {}),
    proposals: (r.proposals ?? []).map((p: Row) => ({
      id: stable(id, p.title),
      applicants: [],
      drafts: [],
      ...p,
    })),
  }
}

async function recordFile(path: string): Promise<From> {
  const file = Bun.file(path)
  if (!(await file.exists())) throw new Error("No such file: " + path)
  const now = new Date(file.lastModified).toISOString()
  return {
    name: path,
    read: async () => {
      const rows = await file.json().catch(() => null)
      if (!Array.isArray(rows)) throw new Error("The file must be a JSON list of records.")
      const records = rows.map((r: Row) => complete(r, now))
      const count = (type: string) => records.filter((r) => r.type === type).length
      const counts = {
        opportunities: count("opportunity"),
        profiles: count("profile"),
        sources: count("source"),
        topics: count("topic"),
      }
      return { records, unreadable: [], counts, stays: {} }
    },
  }
}

async function endpoints(source: From, to: string) {
  const target = await pairedClient(to)
  if (!target.token) throw new Error("--to must be the import client file of a shared server.")
  const there = await call(target, "tracker_connection", {})
  if (there.origin !== target.origin) throw new Error("Unexpected tracker identity. Nothing was sent.")
  if (there.role !== "import")
    throw new Error("This client file has the role " + there.role + ". A move needs an import client.")
  return { target, dashboard: there.dashboard_url as string | null }
}

async function read(source: Client) {
  const records: Row[] = []
  const unreadable: Row[] = []
  for (let offset = 0, total: number | undefined; ; offset += 50) {
    const page = await call(source, "export_records", { offset, limit: 50 })
    if (total !== undefined && page.total !== total)
      throw new Error("The local tracker changed while it was read. Run this again.")
    total = page.total as number
    records.push(...page.records)
    unreadable.push(...page.unreadable)
    if (offset + 50 >= total) return { records, unreadable, counts: page.counts, stays: page.stays }
  }
}

function chunks(records: Row[]) {
  const out: Row[][] = [[]]
  let size = 0
  for (const r of records) {
    const bytes = Buffer.byteLength(JSON.stringify(r))
    if (bytes > uploadBytes)
      throw new Error(
        "One entry is too large to send: " + (r.title ?? r.name ?? r.id) + ". Nothing was applied.",
      )
    if (size + bytes > uploadBytes || out.at(-1)!.length === 200) {
      out.push([])
      size = 0
    }
    out.at(-1)!.push(r)
    size += bytes
  }
  return out
}

async function preview(source: From, to: string) {
  const { target, dashboard } = await endpoints(source, to)
  const data = await source.read()
  const c = data.counts
  console.log(
    `Read ${c.opportunities} opportunities, ${c.profiles} people and groups, ${c.topics} directions and projects,`,
    `${c.sources} own sources from`,
    source.name,
  )
  for (const u of data.unreadable) console.log("Cannot be read, stays behind:", u.id, "·", u.reason)
  for (const [k, n] of Object.entries(data.stays))
    if (n) console.log("Stays on this computer:", n, k.replaceAll("_", " "))
  if (!data.records.length) return console.log("Nothing to move.")
  let batch: string | undefined
  for (const records of chunks(data.records))
    batch = (await call(target, "import_upload", { kind: "records", records, ...(batch ? { batch } : {}) }))
      .batch
  const p = await call(target, "import_preview", { batch })
  const s = p.summary
  console.log(
    `Preview on ${target.origin}: ${s.created} new, ${s.merged} completed, ${s.unchanged} already there,`,
    `${s.kept} kept as the server has them, ${s.review} for you to check`,
  )
  for (const r of (p.results ?? []) as Row[])
    if (["merged", "kept", "review"].includes(r.status) || r.reason)
      console.log(
        "-",
        r.title,
        "·",
        r.status,
        [r.reason, r.added && "adds " + r.added.join(", "), r.kept && "server keeps " + r.kept.join(", ")]
          .filter(Boolean)
          .join(" · "),
      )
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const temp = stateFile + "." + crypto.randomUUID()
  const state = { batch, from: source.name, origin: target.origin }
  writeFileSync(temp, JSON.stringify(state, null, 2) + "\n", { flag: "wx", mode: 0o600 })
  renameSync(temp, stateFile)
  console.log("Nothing on the shared board has changed.")
  console.log(
    p.approval === "not_needed" || p.approval === "approved"
      ? "Next: run move apply."
      : `Next: approve the import on ${dashboard ?? target.origin} and run move apply.`,
  )
}

async function apply(source: From, to: string) {
  const { target } = await endpoints(source, to)
  const state = await Bun.file(stateFile)
    .json()
    .catch(() => {
      throw new Error("Run move preview first.")
    })
  if (state.origin !== target.origin || state.from !== source.name)
    throw new Error(
      "The last preview was for " + state.from + " to " + state.origin + ". Run move preview again.",
    )
  const done = await call(target, "import_apply", { batch: state.batch })
  console.log(done.already ? "Already applied:" : "Applied:", done.applied, "entries added or completed")
  // Read back from the board people see, rather than trusting the reply.
  const key = (r: Row) => r.link + "\n" + r.title.trim()
  const seen = new Set<string>()
  for (let offset = 0; ; offset += 100) {
    const page = await call(target, "list_opportunities", { offset, limit: 100 })
    for (const r of page.rows) seen.add(key(r))
    if (offset + 100 >= page.total) break
  }
  const mine = (await source.read()).records.filter(
    (r) => r.type === "opportunity" && r.state === "confirmed",
  )
  const missing = mine.filter((r) => !seen.has(key(r)))
  console.log(
    `Read back: ${mine.length - missing.length} of ${mine.length} opportunities are on the shared board.`,
  )
  for (const r of missing) console.log("- Not there:", r.title)
  if (missing.length) process.exitCode = 1
  else if (source.name.startsWith("http"))
    console.log("The local tracker is unchanged. Next: point the plugin at the server with connect server.")
}

async function main() {
  const [command, ...rest] = Bun.argv.slice(2)
  const options: Record<string, string> = {
    "--from": localOrigin,
    "--file": "",
    "--to": join(directory, "importer.json"),
  }
  for (let i = 0; i < rest.length; i += 2) {
    if (!(rest[i] in options) || !rest[i + 1]) throw new Error(usage)
    options[rest[i]] = rest[i + 1]
  }
  if (command !== "preview" && command !== "apply") throw new Error(usage)
  if (options["--file"] && rest.includes("--from")) throw new Error("Give --from or --file, not both.")
  const from = options["--file"]
    ? await recordFile(resolve(options["--file"]))
    : await localTracker(options["--from"])
  await (command === "preview" ? preview : apply)(from, resolve(options["--to"]))
}
main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})

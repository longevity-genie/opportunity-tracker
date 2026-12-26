#!/usr/bin/env -S bun --no-env-file
// A line-printing watcher for a worker seat: one line when jobs this client may claim appear, silent otherwise.
// Usage: bun scripts/watch-queue.ts [--every SECONDS] [--browser-only] [--once]
// The client is the plugin's (OPPORTUNITY_CLIENT, the connect target, or the default client file). It only calls
// queue_status, which claims, leases and schedules nothing.
import { activeClient, send } from "../plugin/client"

const argv = Bun.argv.slice(2)
const flag = (name: string) => argv.includes(name)
const everyAt = argv.indexOf("--every")
const every = everyAt >= 0 ? Number(argv[everyAt + 1]) : 60
if (!(every >= 5)) throw new Error("--every takes a number of seconds, at least 5")
const browserOnly = flag("--browser-only")

type Status = { open: number; waiting: number; next_available: string | null }

export async function queueStatus(): Promise<Status> {
  const client = await activeClient()
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "queue_status", arguments: { browser_only: browserOnly } },
  })
  const res = (await (await send(client, body)).json()) as any
  const text = res?.result?.content?.[0]?.text
  if (res?.error || res?.result?.isError || typeof text !== "string")
    throw new Error("queue_status failed: " + (res?.error?.message ?? text ?? "no result"))
  return JSON.parse(text)
}

// Said once per change: a count that rises or a queue that empties; an unreachable core once until it answers.
let last = 0,
  down = false
for (;;) {
  try {
    const s = await queueStatus()
    if (down) console.log("queue: the tracker answers again")
    down = false
    if (s.open > last)
      console.log(`queue: ${s.open} job(s) ready to claim${s.waiting ? `, ${s.waiting} waiting` : ""}`)
    else if (s.open === 0 && last > 0) console.log("info: queue: empty")
    last = s.open
  } catch (e) {
    if (!down) console.log(`queue: unknown: ${e instanceof Error ? e.message : String(e)}`)
    down = true
  }
  if (flag("--once")) break
  await Bun.sleep(every * 1000)
}

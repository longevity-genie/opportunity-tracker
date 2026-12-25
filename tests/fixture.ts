import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Tracker } from "../src/coordinator"
import { catalogSchema, attempt, type Actor } from "../src/model"
import { settings } from "../src/auth"
export const server: Actor = { name: "server", role: "server" }
export const laptop: Actor = { name: "laptop", role: "browser" }
export const local: Actor = { name: "local", role: "local" }
export const config = catalogSchema.parse({
  audience: { id: "team", title: "Test lab", timezone: "Europe/Bucharest" },
  rubrics: [
    { id: "calls", title: "Calls", criteria: "Research" },
    { id: "art", title: "Art", criteria: "Art" },
  ],
  sources: [
    {
      id: "public",
      url: "https://example.org/calls",
      title: "Public",
      kind: "public",
      cadence: "weekly",
      rubrics: ["calls", "art"],
      fallback: "laptop",
    },
    {
      id: "login",
      url: "https://example.org/login",
      title: "Portal",
      kind: "login",
      read_by: "laptop",
      cadence: "daily",
      rubrics: ["art"],
    },
    {
      id: "mail",
      url: "gmail:label:grants",
      connector: "gmail",
      kind: "connector",
      cadence: "event-driven",
      rubrics: ["calls"],
    },
  ],
})
export const split = settings({
  TRACKER_MODE: "split",
  TRACKER_DASHBOARD: "1",
  TRACKER_ORIGIN: "https://tracker.example.org",
  GITHUB_CLIENT_ID: "id",
  GITHUB_CLIENT_SECRET: "test-only",
  GITHUB_USER_IDS: "53,61",
  TRACKER_CLIENTS: JSON.stringify({ server: "s".repeat(32), laptop: "l".repeat(32) }),
})
export function fixture() {
  const folder = mkdtempSync(join(tmpdir(), "tracker-"))
  let time = Date.parse("2026-12-24T21:30:00Z")
  const clock = () => new Date(time)
  const core = new Tracker(folder, config, [], clock)
  const advance = (min: number) => (time += min * 60000)
  return {
    core,
    advance,
    folder,
    clock,
    [Symbol.dispose]() {
      core.close()
      rmSync(folder, { recursive: true, force: true })
    },
  }
}
export const round = {
  id: "round-1",
  link: "https://example.org/call",
  title: "Round one",
  state: "confirmed" as const,
  rubrics: ["calls", "art"],
  fields: { deadline_date: "2026-12-25", benefit: "Grant" },
}
export const record = (j: any, fields: Record<string, unknown> = {}) =>
  attempt.parse({
    job_id: j.job_id,
    generation: j.generation,
    method: "http",
    outcome: "ok",
    validated: true,
    items: 1,
    ...fields,
  })

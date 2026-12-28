import { readFileSync, mkdirSync, renameSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { Auth, settings } from "./auth"
import { Tracker } from "./coordinator"
import { catalogSchema, check } from "./model"
import { report, csv, calendar } from "./report"
import { seed, enrichDemo } from "./demo"
import { handler } from "./server"
import { build } from "../scripts/build"

process.umask(0o077)
const demo = Bun.argv.includes("--demo")
const cfg = settings({
  ...process.env,
  ...(Bun.argv.includes("--dashboard") ? { TRACKER_DASHBOARD: "1" } : {}),
})
check(!demo || cfg.local, "Demo data is local only")
const root = join(import.meta.dir, "..")
const folder = demo
  ? join(root, ".data/demo")
  : resolve(process.env.TRACKER_DATA ?? join(root, ".data/tracker"))
const yaml = (file: string) => Bun.YAML.parse(readFileSync(file, "utf8"))
const catalog = catalogSchema.parse(
  yaml((!demo && process.env.TRACKER_CATALOG) || join(root, "config/rubrics.yaml")),
)
if (cfg.dashboard) await build()
const core = new Tracker(
  folder,
  catalog,
  !demo && process.env.TRACKER_PROFILE ? yaml(process.env.TRACKER_PROFILE) : [],
)
if (demo) {
  seed(core)
  enrichDemo(core)
}
core.calendarSync = !demo && process.env.TRACKER_CALENDAR === "1"
core.importApproval = process.env.TRACKER_IMPORT_APPROVAL === "1"
const reports = join(folder, "reports")
mkdirSync(reports, { recursive: true })
function maintain() {
  core.tick()
  core.backup()
  for (const [name, render] of Object.entries({
    "report.html": report,
    "board.csv": csv,
    "calendar.ics": calendar,
  })) {
    const file = join(reports, name)
    writeFileSync(file + ".tmp", render(core))
    renameSync(file + ".tmp", file)
  }
}
maintain()
const auth = new Auth(cfg, fetch, () => core.teamGithubLogins(), join(core.folder, "sessions.json"))
const timer = setInterval(() => {
  try {
    auth.cleanup()
    maintain()
  } catch (e) {
    console.error("Maintenance failed", e)
  }
}, 60000)
const server = Bun.serve({
  hostname: cfg.host,
  port: cfg.port,
  maxRequestBodySize: 1024 * 1024,
  fetch: handler(core, auth, demo),
})
console.log("Tracker " + cfg.mode + " · " + cfg.origin + (cfg.dashboard ? "" : " /mcp only") + " · " + folder)
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    clearInterval(timer)
    await server.stop(true)
    core.close()
    process.exit(0)
  })

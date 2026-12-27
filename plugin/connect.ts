// Pick a destination for new Claude Code and Codex sessions, without rewriting the paired file.
import { mkdirSync, renameSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import {
  activeClient,
  defaultClient,
  directory,
  localOrigin,
  originOf,
  resolveTarget,
  send,
  targetFile,
  type Target,
} from "./client"

const roles = { browser: "Chrome jobs only", import: "import only" }
async function connect() {
  const [mode = "status", value, file, ...extra] = Bun.argv.slice(2)
  let target: Target | undefined
  if (mode === "local" && !file && (!value || /^[1-9]\d{0,4}$/.test(value))) {
    target = { origin: originOf(value ? "http://127.0.0.1:" + value : localOrigin) }
  } else if (mode === "server" && value && !extra.length) {
    const origin = originOf(value)
    if (!origin.startsWith("https:")) throw new Error("Shared servers require an HTTPS origin.")
    target = { origin, clientFile: file ? resolve(file) : defaultClient }
  } else if (mode !== "status" || value) {
    throw new Error("Usage: connect status | local [port] | server https://host [paired-file.json]")
  }
  if (target && process.env.OPPORTUNITY_CLIENT)
    throw new Error(
      "OPPORTUNITY_CLIENT pins this process to its own client file. Unset it to select a default.",
    )
  const client = target ? await resolveTarget(target) : await activeClient()
  console.log("Checking", client.origin)
  const request = {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "tracker_connection", arguments: {} },
  }
  let info
  try {
    const response = await send(client, JSON.stringify(request))
    const result = (await response.json()) as { result: { content: { text: string }[] } }
    info = JSON.parse(result.result.content[0].text)
  } catch {
    throw new Error(
      "Connection check failed. Verify the running tracker, client credentials and version. No settings changed.",
    )
  }
  if (
    info?.origin !== client.origin ||
    !["local", "server", "browser", "import"].includes(info.role) ||
    (client.token
      ? info.mode !== "split" || info.role === "local"
      : info.mode !== "local" || info.role !== "local")
  )
    throw new Error("Unexpected tracker identity. No settings changed.")
  if (target && info.role === "import")
    throw new Error(
      "This is an import client, used by move alone. Select a worker's file. No settings changed.",
    )
  if (target) {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    const temp = targetFile + "." + crypto.randomUUID()
    writeFileSync(temp, JSON.stringify(target, null, 2) + "\n", { flag: "wx", mode: 0o600 })
    renameSync(temp, targetFile)
  }
  console.log("Mode", info.mode, info.demo ? "(demo)" : "")
  console.log("Plugin role", roles[info.role as keyof typeof roles] ?? info.role + " worker")
  console.log("Dashboard", info.dashboard_url === client.origin ? client.origin : "disabled")
  if (target) console.log("Target saved. Restart the opportunities MCP connection in Claude Code or Codex.")
}
connect().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})

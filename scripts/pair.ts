import { randomBytes, createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs"
import { resolve, join, dirname } from "node:path"
import { id, check, clientRoles } from "../src/model"

// bun run pair ORIGIN laptop [importer:import ...]          mint server and the named clients, all new
// bun run pair --add ORIGIN importer:import --clients FILE   add clients to an existing clients.json, keeping the rest
const argv = Bun.argv.slice(2)
const adding = argv[0] === "--add"
const at = argv.indexOf("--clients")
const clientsFile = at > 0 ? argv[at + 1] : undefined
const rest = (adding ? argv.slice(1) : argv).filter(
  (_, i, a) => a[i] !== "--clients" && a[i - 1] !== "--clients",
)
const [base, ...specs] = rest
check(
  base && specs.length && (!adding || clientsFile),
  "Usage: bun run pair https://tracker.example.org laptop [name:role ...]\n" +
    "       bun run pair --add https://tracker.example.org name:role --clients /path/clients.json",
)
const origin = new URL(base)
check(origin.protocol === "https:" && origin.origin + "/" === origin.href, "Use an HTTPS origin")
const parsed = specs.map((spec) => {
  const [name, role = "browser"] = spec.split(":")
  check((clientRoles as readonly string[]).includes(role), "Roles: " + clientRoles.join(", "))
  check(role !== "server", "server is minted on its own")
  return { name: id.parse(name), role }
})
const existing: Record<string, unknown> = adding ? JSON.parse(readFileSync(clientsFile!, "utf8")) : {}
const clients = adding ? parsed : [{ name: "server", role: "server" }, ...parsed]
const names = clients.map((c) => c.name)
check(
  names.every((n) => n !== "clients" && !Object.hasOwn(existing, n)) && new Set(names).size === names.length,
  "Use distinct client names. server and clients are reserved, and an existing client keeps its secret.",
)
const dir = resolve(".data", "pair-" + randomBytes(5).toString("hex"))
mkdirSync(dir, { recursive: true, mode: 0o700 })
const store = (file: string, obj: unknown) =>
  writeFileSync(join(dir, file + ".json"), JSON.stringify(obj, null, 2) + "\n", { flag: "wx", mode: 0o600 })
const hashes: Record<string, unknown> = { ...existing }
for (const { name, role } of clients) {
  const token = randomBytes(32).toString("base64url")
  const sha256 = createHash("sha256").update(token).digest("hex")
  hashes[name] = role === "server" || role === "browser" ? sha256 : { sha256, role }
  store(name, { origin: origin.origin, token })
}
if (adding) {
  const tmp = join(dirname(clientsFile!), ".clients." + randomBytes(4).toString("hex"))
  writeFileSync(tmp, JSON.stringify(hashes, null, 2) + "\n", { mode: 0o600 })
  renameSync(tmp, clientsFile!)
  console.log("Added to", clientsFile, "; restart the core. New client files saved under", dir)
} else {
  store("clients", hashes)
  console.log("Server token hashes and individual client files saved under", dir)
}

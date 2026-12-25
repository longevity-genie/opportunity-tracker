import { randomBytes, createHash } from "node:crypto"
import { mkdirSync, writeFileSync } from "node:fs"
import { resolve, join } from "node:path"
import { id, check } from "../src/model"

const [base, ...names] = Bun.argv.slice(2)
check(base && names.length, "Usage: bun run pair https://tracker.example.org laptop [more clients]")
const origin = new URL(base)
check(origin.protocol === "https:" && origin.origin + "/" === origin.href, "Use an HTTPS origin")
const ids = ["server", ...names.map((n) => id.parse(n))]
check(
  ids.every((n) => n !== "clients") && new Set(ids).size === ids.length,
  "Use distinct client names. server and clients are reserved.",
)
const dir = resolve(".data", "pair-" + randomBytes(5).toString("hex"))
mkdirSync(dir, { recursive: true, mode: 0o700 })
const store = (file: string, obj: unknown) =>
  writeFileSync(join(dir, file + ".json"), JSON.stringify(obj, null, 2) + "\n", { flag: "wx", mode: 0o600 })
const hashes: Record<string, string> = {}
for (const name of ids) {
  const token = randomBytes(32).toString("base64url")
  hashes[name] = createHash("sha256").update(token).digest("hex")
  store(name, { origin: origin.origin, token })
}
store("clients", hashes)
console.log("Server token hashes and individual client files saved under", dir)

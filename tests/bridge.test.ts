import { expect, test } from "bun:test"
import { join } from "node:path"
import { readFileSync, statSync, writeFileSync } from "node:fs"
import { createHash } from "node:crypto"
import { fixture } from "./fixture"
import { Auth, settings } from "../src/auth"
import { handler } from "../src/server"

async function connect(home: string, cert: string, ...args: string[]) {
  const cmd = Bun.spawn(
    [process.execPath, "--no-env-file", join(import.meta.dir, "../plugin/connect.ts"), ...args],
    {
      env: { ...process.env, HOME: home, OPPORTUNITY_CLIENT: "", NODE_EXTRA_CA_CERTS: cert },
      stdout: "pipe",
      stderr: "pipe",
    },
  )
  const [out, err, code] = await Promise.all([
    new Response(cmd.stdout).text(),
    new Response(cmd.stderr).text(),
    cmd.exited,
  ])
  return { out, err, code }
}

test("a local target is verified, persists without credentials, and reports dashboard availability", async () => {
  using f = fixture()
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("starting") })
  const cfg = settings({ PORT: String(server.port), TRACKER_DASHBOARD: "1" })
  server.reload({ fetch: handler(f.core, new Auth(cfg), true) })
  try {
    const saved = await connect(f.folder, "", "local", String(server.port))
    expect(saved.code).toBe(0)
    expect(saved.out).toContain("(demo)")
    expect(saved.out).toContain("Dashboard " + cfg.origin)
    const file = join(f.folder, ".config/opportunity-tracker/target.json")
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ origin: cfg.origin })
    expect((await connect(f.folder, "", "status")).out).toContain("local worker")
    expect((await connect(f.folder, "", "server", "http://example.org")).code).toBe(1)
    expect((await connect(f.folder, "", "status")).out).toContain(cfg.origin)
  } finally {
    await server.stop(true)
  }
})

test("the packaged stdio plugin negotiates MCP over TLS with paired roles", async () => {
  using f = fixture()
  const key = join(f.folder, "test.key"),
    cert = join(f.folder, "test.pem")
  const openssl = Bun.spawnSync([
    "openssl",
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=127.0.0.1",
    "-addext",
    "subjectAltName=IP:127.0.0.1",
    "-keyout",
    key,
    "-out",
    cert,
  ])
  expect(openssl.exitCode).toBe(0)
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    tls: { key: Bun.file(key), cert: Bun.file(cert) },
    fetch: () => new Response("starting"),
  })
  try {
    const origin = "https://127.0.0.1:" + server.port
    const tokens = { server: crypto.randomUUID(), laptop: crypto.randomUUID() }
    const file = join(f.folder, "clients.json")
    writeFileSync(
      file,
      JSON.stringify(
        Object.fromEntries(
          Object.entries(tokens).map(([k, v]) => [k, createHash("sha256").update(v).digest("hex")]),
        ),
      ),
    )
    const cfg = settings({ TRACKER_MODE: "split", TRACKER_ORIGIN: origin, TRACKER_CLIENTS_FILE: file })
    server.reload({ fetch: handler(f.core, new Auth(cfg)) })
    for (const [client, token] of Object.entries(tokens)) {
      const config = join(f.folder, client + ".json")
      writeFileSync(config, JSON.stringify({ origin, token }), { mode: 0o600 })
      const chosen = await connect(f.folder, cert, "server", origin, config)
      expect(chosen.code).toBe(0)
      expect(chosen.out).toContain(client === "server" ? "server worker" : "Chrome jobs only")
      expect(chosen.out).toContain("Dashboard disabled")
      expect(chosen.out).not.toContain(token)
      const target = readFileSync(join(f.folder, ".config/opportunity-tracker/target.json"), "utf8")
      expect(target).not.toContain(token)
      const mismatch = await connect(f.folder, cert, "server", "https://different.example.org", config)
      expect(mismatch.code).toBe(1)
      expect(mismatch.err).toContain("Nothing was sent")
      expect((await connect(f.folder, cert, "status")).out).toContain(origin)
      const bridge = Bun.spawn([join(import.meta.dir, "../plugin/bridge.ts")], {
        env: {
          ...process.env,
          HOME: f.folder,
          OPPORTUNITY_CLIENT: client === "server" ? config : "",
          NODE_EXTRA_CA_CERTS: cert,
        },
        stdin: "pipe",
        stdout: "pipe",
        stderr: "pipe",
      })
      const messages = [
        {
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "test", version: "1" },
          },
        },
        { method: "notifications/initialized" },
        { id: 2, method: "tools/list" },
        { id: 3, method: "tools/call", params: { name: "claim_job", arguments: {} } },
        { id: 4, method: "tools/call", params: { name: "tracker_connection", arguments: {} } },
      ]
      bridge.stdin.write(messages.map((m) => JSON.stringify({ jsonrpc: "2.0", ...m })).join("\n") + "\n")
      bridge.stdin.end()
      const [out, err, code] = await Promise.all([
        new Response(bridge.stdout).text(),
        new Response(bridge.stderr).text(),
        bridge.exited,
      ])
      expect(err).toBe("")
      expect(code).toBe(0)
      expect(out).not.toContain(token)
      const replies = out
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
      expect(replies[0].result?.serverInfo.name).toBe("opportunity-tracker")
      expect(replies[1].result.tools.some((x: any) => x.name === "schedule_check")).toBe(client === "server")
      expect(JSON.parse(replies[3].result.content[0].text)).toEqual({
        origin,
        mode: "split",
        demo: false,
        github_sign_in: false,
        dashboard_url: null,
        role: client === "server" ? "server" : "browser",
        client,
      })
      expect(JSON.parse(replies[2].result.content[0].text).capability).toBe(
        client === "server" ? "public" : "browser_session",
      )
    }
  } finally {
    await server.stop(true)
  }
})

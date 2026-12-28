import { expect, test } from "bun:test"
import { Database } from "@tursodatabase/database/compat"
import { createHash } from "node:crypto"
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Auth, settings } from "../src/auth"
import { handler } from "../src/server"
import { Tracker } from "../src/coordinator"
import { config, fixture, round } from "./fixture"

type Core = ReturnType<typeof fixture>["core"]
const approve = (core: Core, verdict: "approved" | "declined" = "approved") => {
  const open = core.all("SELECT id,body FROM open_question WHERE raised_by='import'")
  expect(open).toHaveLength(1)
  core.change("ann", { type: "answer", question: open[0].id, body: "Seen", verdict })
  return open[0].body as string
}

test("a move over TLS with the real client: preview, approval, apply, read back, worker roles kept out", async () => {
  using mine = fixture()
  using shared = fixture()
  shared.core.importApproval = true
  // Long comments make the upload span several requests under the server's 1 MB limit.
  mine.core.atomic(() => {
    for (let i = 0; i < 130; i++) {
      const id = "own-" + i
      mine.core.manual({ ...round, id, title: "Call " + i, link: "https://example.org/own/" + i }, "local")
      mine.core.change("local", { type: "comment", id, body: String(i % 10).repeat(6000) })
    }
  })
  mine.core.change("local", { type: "track", id: "own-7", revision: 0, status: "applying", priority: 2 })
  const key = join(shared.folder, "test.key"),
    cert = join(shared.folder, "test.pem")
  const openssl = Bun.spawnSync(
    `openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 -addext subjectAltName=IP:127.0.0.1 -keyout ${key} -out ${cert}`.split(
      " ",
    ),
  )
  expect(openssl.exitCode).toBe(0)
  const starting = () => new Response("starting")
  const limits = { hostname: "127.0.0.1", port: 0, maxRequestBodySize: 1024 * 1024 }
  const here = Bun.serve({ ...limits, fetch: starting })
  const there = Bun.serve({ ...limits, tls: { key: Bun.file(key), cert: Bun.file(cert) }, fetch: starting })
  try {
    const local = settings({ PORT: String(here.port) })
    here.reload({ fetch: handler(mine.core, new Auth(local)) })
    const origin = "https://127.0.0.1:" + there.port
    const tokens = Object.fromEntries(
      ["server", "laptop", "importer"].map((name) => [name, crypto.randomUUID()]),
    )
    const sha = (name: string) => createHash("sha256").update(tokens[name]).digest("hex")
    const clients = join(shared.folder, "clients.json")
    writeFileSync(
      clients,
      JSON.stringify({
        server: sha("server"),
        laptop: sha("laptop"),
        importer: { sha256: sha("importer"), role: "import" },
      }),
    )
    const cfg = settings({ TRACKER_MODE: "split", TRACKER_ORIGIN: origin, TRACKER_CLIENTS_FILE: clients })
    let requests = 0
    const route = handler(shared.core, new Auth(cfg))
    there.reload({ fetch: (req: Request) => (requests++, route(req)) })
    const file = (name: string) => join(shared.folder, name + ".json")
    for (const name of Object.keys(tokens))
      writeFileSync(file(name), JSON.stringify({ origin, token: tokens[name] }), { mode: 0o600 })
    const plugin = async (script: string, ...args: string[]) => {
      const cmd = Bun.spawn(
        [process.execPath, "--no-env-file", join(import.meta.dir, "../plugin", script), ...args],
        {
          env: { ...process.env, HOME: shared.folder, OPPORTUNITY_CLIENT: "", NODE_EXTRA_CA_CERTS: cert },
          stdout: "pipe",
          stderr: "pipe",
        },
      )
      const [out, err, code] = await Promise.all([
        new Response(cmd.stdout).text(),
        new Response(cmd.stderr).text(),
        cmd.exited,
      ])
      for (const token of Object.values(tokens)) expect(out + err).not.toContain(token)
      return { out, err, code }
    }
    const move = (command: string, name = "importer") =>
      plugin("move.ts", command, "--from", local.origin, "--to", file(name))

    const wrong = await move("preview", "laptop")
    expect(wrong.code).toBe(1)
    expect(wrong.err).toContain("needs an import client")
    expect((await move("apply")).err).toContain("preview first")
    const target = await plugin("connect.ts", "server", origin, file("importer"))
    expect(target.code).toBe(1)
    expect(target.err).toContain("import client")

    requests = 0
    const preview = await move("preview")
    expect(preview.err).toBe("")
    expect(preview.out).toContain("130 new")
    expect(preview.out).toContain("approve the import on")
    expect(requests).toBeGreaterThan(3)
    expect(shared.core.board("ann")).toHaveLength(0)
    const early = await move("apply")
    expect(early.code).toBe(1)
    expect(early.err).toContain("Waiting for approval")
    expect(approve(shared.core)).toContain("130 new")
    const applied = await move("apply")
    expect(applied.err).toBe("")
    expect(applied.code).toBe(0)
    expect(applied.out).toContain("Read back: 130 of 130")
    expect(shared.core.board("ann").find((r) => r.id === "own-7")).toMatchObject({
      status: "applying",
      priority: 2,
      comments: 1,
    })
    expect(readFileSync(join(shared.folder, ".config/opportunity-tracker/move.json"), "utf8")).toContain(
      origin,
    )

    // Moving again finds everything in place.
    const again = await move("preview")
    expect(again.out).toContain("0 new, 0 completed, 130 already there")

    // A server left on its default asks nobody: preview, then apply.
    shared.core.importApproval = false
    mine.core.manual({ ...round, id: "late", title: "Late call", link: "https://example.org/late" }, "local")
    expect((await move("preview")).out).toContain("Next: run move apply.")
    const direct = await move("apply")
    expect(direct.err).toBe("")
    expect(direct.out).toContain("Read back: 131 of 131")

    // The records shown in the tracker-fill skill, sent as a file: short records are completed, a replay adds nothing.
    const skill = readFileSync(join(import.meta.dir, "../plugin/skills/tracker-fill/SKILL.md"), "utf8")
    const records = JSON.parse(skill.match(/```json\n([\s\S]+?)```/)![1])
    for (const r of records) if (r.rubrics) r.rubrics = ["calls"]
    const prepared = join(shared.folder, "records.json")
    writeFileSync(prepared, JSON.stringify(records))
    const fill = (command: string) => plugin("move.ts", command, "--file", prepared, "--to", file("importer"))
    const shown = await fill("preview")
    expect(shown.err).toBe("")
    expect(shown.out).toContain(records.length + " new, 0 completed")
    expect((await fill("apply")).out).toContain("Read back: 1 of 1")
    expect(shared.core.proposals()).toMatchObject([
      { title: records[2].proposals[0].title, status: "submitted", submitted: "2026-11-03" },
    ])
    const pilot = shared.core.topics().find((t) => t.kind === "project")!
    expect(pilot.links).toEqual(expect.arrayContaining(records[4].links))
    const mara = shared.core.directory().find((p) => p.name === records[1].name)!
    expect(mara.groups).toEqual([records[0].id])
    expect((await fill("preview")).out).toContain(`0 new, 0 completed, ${records.length} already there`)
    // Written again later, a comment without a time of its own is still the same comment.
    records[2].notes = [{ author: "Old list", body: "Ask the harbour first" }]
    for (const day of ["2026-12-20", "2026-12-21"]) {
      writeFileSync(prepared, JSON.stringify(records))
      utimesSync(prepared, new Date(day), new Date(day))
      await fill("preview")
      expect((await fill("apply")).code).toBe(0)
    }
    const coast = shared.core.board("ann").find((r) => r.link === records[2].link)!
    expect(coast.comments).toBe(1)
    writeFileSync(prepared, "{}")
    expect((await fill("preview")).err).toContain("JSON list")
    expect((await plugin("move.ts", "preview", "--file", prepared, "--from", local.origin)).err).toContain(
      "not both",
    )
  } finally {
    await Promise.all([here.stop(true), there.stop(true)])
  }
}, 30000)

test("a version 4 database keeps its import batches and their approval on upgrade", () => {
  const dir = mkdtempSync(join(tmpdir(), "tracker-"))
  try {
    const db = new Database(join(dir, "tracker.db"))
    const sql = (file: string) => db.exec(readFileSync(join(import.meta.dir, "../src", file), "utf8"))
    for (const file of ["schema.sql", "migrations/002.sql", "migrations/003.sql", "migrations/004.sql"])
      sql(file)
    db.exec(`PRAGMA user_version=4;
 INSERT INTO audience(id,title,timezone) VALUES('team','Test lab','Europe/Bucharest');
 INSERT INTO question(id,audience_id,kind,body,raised_by,created) VALUES(9,'team','other','Approve?','import','2026-12-01');
 INSERT INTO import_batch(id,client,kind,placements,created,digest,question_id) VALUES('imp-1','importer','sheet','[1]','2026-12-01','d',9);`)
    db.close()
    const core = new Tracker(dir, config)
    try {
      expect(core.get("PRAGMA user_version")!.user_version).toBe(13)
      expect(
        core.all("SELECT id,client,kind,placements,records,digest,question_id FROM import_batch"),
      ).toEqual([
        {
          id: "imp-1",
          client: "importer",
          kind: "sheet",
          placements: "[1]",
          records: "[]",
          digest: "d",
          question_id: 9,
        },
      ])
    } finally {
      core.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

import { expect, test } from "bun:test"
import { Auth, settings, type Settings } from "../src/auth"
import { handler } from "../src/server"
import { fixture, split, round } from "./fixture"
import { createHash } from "node:crypto"
function request(
  cfg: Settings,
  path: string,
  opts: { headers?: Record<string, string>; body?: unknown } = {},
) {
  return new Request(cfg.origin + path, {
    method: opts.body ? "POST" : "GET",
    headers: { host: new URL(cfg.origin).host, ...opts.headers },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  })
}
const rpc = (method: string, params = {}, token?: string) =>
  request(split, "/mcp", {
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: { id: 5, jsonrpc: "2.0", method, params },
  })
test("split mode is closed to unauthenticated requests and scopes browser tools", async () => {
  using f = fixture()
  const route = handler(f.core, new Auth(split))
  expect((await route(request(split, "/ui/board"))).status).toBe(401)
  expect((await route(request(split, "/ui/searches"))).status).toBe(401)
  expect((await route(request(split, "/export/board.csv"))).status).toBe(401)
  expect((await route(rpc("tools/list"))).status).toBe(401)
  const browser = await route(rpc("tools/list", {}, "l".repeat(32)))
  expect(((await browser.json()) as any).result.tools.map((x: any) => x.name)).toEqual([
    "claim_job",
    "queue_status",
    "renew_lease",
    "record_attempt",
    "tracker_connection",
  ])
  f.core.tick()
  const queued = await route(rpc("tools/call", { name: "queue_status", arguments: {} }, "l".repeat(32)))
  expect(JSON.parse(((await queued.json()) as any).result.content[0].text)).toMatchObject({ open: 1 })
  const blocked = await route(
    rpc("tools/call", { name: "list_opportunities", arguments: {} }, "l".repeat(32)),
  )
  const b = (await blocked.json()) as any
  expect(!!b.error || b.result?.isError).toBe(true)
  for (const [letter, cap] of [
    ["l", "browser_session"],
    ["s", "public"],
  ]) {
    const res = await route(rpc("tools/call", { name: "claim_job", arguments: {} }, letter.repeat(32)))
    const job = JSON.parse(((await res.json()) as any).result.content[0].text)
    expect(job.capability).toBe(cap)
  }
})
test("GitHub state, PKCE, access checks, identity, CSRF, logout and comments", async () => {
  using f = fixture()
  f.core.manual(round, "me")
  let user = 99,
    challenge = ""
  const auth = new Auth(split, async (url, o) => {
    if (url === "https://github.com/login/oauth/access_token") {
      const params = o.body as URLSearchParams
      expect(params.get("redirect_uri")).toBe(split.origin + "/auth/callback")
      expect(createHash("sha256").update(params.get("code_verifier")!).digest("base64url")).toBe(challenge)
      return Response.json({ access_token: "token" })
    }
    expect(url).toBe("https://api.github.com/user")
    expect((o.headers as any).Authorization).toBe("Bearer token")
    return Response.json({ login: "user" + user, id: user })
  })
  const route = handler(f.core, auth)
  const login = async () => {
    const start = await route(request(split, "/auth/github"))
    const url = new URL(start.headers.get("location")!)
    expect(url.host).toBe("github.com")
    challenge = url.searchParams.get("code_challenge")!
    const path = "/auth/callback?code=ok&state=" + url.searchParams.get("state")
    const cookie = start.headers.get("set-cookie")!.split(";")[0]
    expect((await route(request(split, path))).status).toBe(403)
    const result = await route(request(split, path, { headers: { cookie } }))
    expect((await route(request(split, path, { headers: { cookie } }))).status).toBe(403)
    return result
  }
  expect((await login()).status).toBe(403)
  user = 53
  const ok = await login()
  expect(ok.status).toBe(303)
  const value = ok.headers.get("set-cookie")!
  expect(value).toContain("HttpOnly")
  expect(value).toContain("Secure")
  expect(value).not.toContain("token")
  const cookie = value.split(";")[0]
  const headers = { cookie, origin: split.origin, "content-type": "application/json" }
  const body = { type: "comment", id: round.id, body: "Hello there" }
  expect(
    (
      await route(
        request(split, "/ui/change", { headers: { ...headers, origin: "https://other.invalid" }, body }),
      )
    ).status,
  ).toBe(403)
  expect(
    (await route(request(split, "/ui/change", { headers, body: { ...body, author: "someone" } }))).status,
  ).toBe(400)
  expect((await route(request(split, "/ui/change", { headers, body }))).status).toBe(200)
  expect(f.core.detail(round.id).notes[0].author).toBe("user53#53")
  const mark = { type: "bookmark", id: round.id, saved: true }
  expect((await route(request(split, "/ui/change", { headers, body: mark }))).status).toBe(200)
  user = 61
  const second = (await login()).headers.get("set-cookie")!.split(";")[0]
  const board = await route(request(split, "/ui/board", { headers: { cookie: second } }))
  expect(((await board.json()) as any).rows[0]).toMatchObject({ comments: 1, saved: false })
  await route(request(split, "/auth/logout", { headers, body: {} }))
  expect((await route(request(split, "/ui/board", { headers }))).status).toBe(401)
})
test("fail closed on invalid config, host or browser MCP request", async () => {
  expect(() => settings({ TRACKER_HOST: "0.0.0.0" })).toThrow()
  expect(() => settings({ TRACKER_MODE: "split" })).toThrow()
  expect(() =>
    settings({ TRACKER_MODE: "split", TRACKER_ORIGIN: "https://tracker.org", TRACKER_DASHBOARD: "1" }),
  ).toThrow()
  using f = fixture()
  const cfg = settings({})
  const route = handler(f.core, new Auth(cfg))
  expect((await route(request(cfg, "/ui/board"))).status).toBe(404)
  expect((await route(request(cfg, "/healthz", { headers: { host: "other" } }))).status).toBe(403)
  expect((await route(request(cfg, "/mcp", { headers: { origin: cfg.origin }, body: {} }))).status).toBe(403)
})
test("MCP agents publish verified reads in split mode and cannot post comments", async () => {
  using f = fixture()
  const route = handler(f.core, new Auth(split))
  const tools = async (name: string, args: any) => {
    const r = await route(rpc("tools/call", { name, arguments: args }, "l".repeat(32)))
    return (await r.json()) as any
  }
  const j = JSON.parse((await tools("claim_job", {})).result.content[0].text)
  const args = {
    job_id: j.job_id,
    generation: j.generation,
    method: "browser",
    outcome: "ok",
    validated: true,
    calls: [{ ...round, rubrics: ["art"] }],
  }
  const response = await tools("record_attempt", args)
  expect(response.result.isError).toBeFalsy()
  expect(f.core.board("member")[0].title).toBe(round.title)
  const denied = await tools("comment", { id: round.id, body: "not allowed" })
  expect(!!denied.error || denied.result?.isError).toBe(true)
  expect(f.core.detail(round.id).notes).toHaveLength(0)
})
test("server plugin previews and applies a direct list patch, browser tokens cannot invoke it", async () => {
  using f = fixture()
  const route = handler(f.core, new Auth(split))
  f.core.manual(round, "Operator")
  const patch = {
    id: round.id,
    reference: "user list 12 / row 47",
    fields: {
      expected_project: "Open software",
      ai_policy_status: "restricted",
      ai_policy: "Attribution required",
    },
  }
  async function send(token: string, dry_run: boolean) {
    const r = await route(
      rpc(
        "tools/call",
        { name: "update_opportunities", arguments: { updates: [patch], dry_run } },
        token.repeat(32),
      ),
    )
    return (await r.json()) as any
  }
  const rejected = await send("l", false)
  expect(!!rejected.error || rejected.result?.isError).toBe(true)
  const preview = await send("s", true)
  expect(JSON.parse(preview.result.content[0].text).results[0].status).toBe("updated")
  expect(f.core.detail(round.id).versions).toHaveLength(1)
  const applied = await send("s", false)
  expect(applied.result.isError).toBeFalsy()
  expect(f.core.board("Member")[0]).toMatchObject({ ...patch.fields, benefit: "Grant" })
})
test("new GitHub links cannot grant dashboard access, existing legacy grants end when unlinked", async () => {
  using f = fixture()
  const auth = new Auth(split, async (url) =>
    url === "https://github.com/login/oauth/access_token"
      ? Response.json({ access_token: "token" })
      : Response.json({ login: "Newt-Ex", id: 7777 }),
  )
  const route = handler(f.core, auth)
  const login = async () => {
    const start = await route(request(split, "/auth/github"))
    const url = new URL(start.headers.get("location")!)
    const cookie = start.headers.get("set-cookie")!.split(";")[0]
    return route(
      request(split, "/auth/callback?code=ok&state=" + url.searchParams.get("state"), {
        headers: { cookie },
      }),
    )
  }
  expect((await login()).status).toBe(403)
  const id = f.core.change("me", {
    type: "profile",
    revision: 0,
    kind: "member",
    name: "Newt",
    groups: [],
    rubrics: [],
    links: [{ kind: "github", url: "https://github.com/newt-ex" }],
  }) as string
  expect((await login()).status).toBe(403)
  f.core.run(
    "INSERT INTO collaborator(id,login,role,accepted,legacy) VALUES(?,?, 'editor',?,1)",
    crypto.randomUUID(),
    "newt-ex",
    f.core.now(),
  )
  expect((await login()).status).toBe(303)
  f.core.change("me", {
    type: "profile",
    id,
    revision: 1,
    kind: "member",
    name: "Newt",
    groups: [],
    rubrics: [],
    links: [],
  })
  expect((await login()).status).toBe(403)
})
test("a signed-in session survives a restart, and a logout survives it too", async () => {
  using f = fixture()
  const file = f.folder + "/sessions.json"
  const github = async (url: string) =>
    url === "https://github.com/login/oauth/access_token"
      ? Response.json({ access_token: "token" })
      : Response.json({ login: "user53", id: 53 })
  const signIn = async (route: ReturnType<typeof handler>) => {
    const start = await route(request(split, "/auth/github"))
    const url = new URL(start.headers.get("location")!)
    const res = await route(
      request(split, "/auth/callback?code=ok&state=" + url.searchParams.get("state"), {
        headers: { cookie: start.headers.get("set-cookie")!.split(";")[0] },
      }),
    )
    return res.headers.get("set-cookie")!.split(";")[0]
  }
  const cookie = await signIn(handler(f.core, new Auth(split, github, file)))
  const { statSync } = await import("node:fs")
  expect(statSync(file).mode & 0o077).toBe(0)
  expect(await Bun.file(file).text()).not.toContain(cookie.split("=")[1])
  // A new Auth on the same file stands for a restarted core.
  const restarted = handler(f.core, new Auth(split, github, file))
  expect((await restarted(request(split, "/ui/board", { headers: { cookie } }))).status).toBe(200)
  const out = await restarted(
    request(split, "/auth/logout", {
      headers: { cookie, origin: split.origin, "content-type": "application/json" },
      body: {},
    }),
  )
  expect(out.status).toBe(200)
  const again = handler(f.core, new Auth(split, github, file))
  expect((await again(request(split, "/ui/board", { headers: { cookie } }))).status).toBe(401)
  // Without a file, a restart signs everyone out, as before.
  const memory = await signIn(handler(f.core, new Auth(split, github)))
  expect(
    (
      await handler(
        f.core,
        new Auth(split, github),
      )(request(split, "/ui/board", { headers: { cookie: memory } }))
    ).status,
  ).toBe(401)
})

test("team requests go to server agents only, version checks protect answers and corrections", async () => {
  using f = fixture()
  f.core.manual(round, "team")
  const local = settings({ TRACKER_DASHBOARD: "1" })
  const ui = handler(f.core, new Auth(local))
  const route = handler(f.core, new Auth(split))
  const change = async (body: unknown) =>
    ui(
      request(local, "/ui/change", {
        headers: { origin: local.origin, "content-type": "application/json" },
        body,
      }),
    )
  const tool = async (name: string, args = {}, letter = "s") => {
    const packet = (await (
      await route(rpc("tools/call", { name, arguments: args }, letter.repeat(32)))
    ).json()) as any
    return packet.error || packet.result.isError ? null : JSON.parse(packet.result.content[0].text)
  }
  expect((await route(request(split, "/ui/requests"))).status).toBe(401)
  expect((await route(request(split, "/ui/request-events"))).status).toBe(401)
  const ask = { type: "ask_lead", id: round.id, body: "Please verify the amount." }
  expect((await change({ ...ask, body: " " })).status).toBe(400)
  expect((await change({ ...ask, id: "missing" })).status).toBe(404)
  const result = await change(ask)
  expect(result.status).toBe(200)
  const { id } = (await result.json()) as any
  expect(f.core.all("SELECT * FROM open_question")).toEqual([])
  expect(await tool("list_requests", {}, "l")).toBeNull()
  const [q] = await tool("list_requests")
  expect(q).toMatchObject({ id, opportunity_id: round.id, body: ask.body, title: round.title })
  const reply = {
    request_id: id,
    answer: "The award is a travel allowance.",
    correction: {
      expected_version: q.version,
      reference: round.link,
      fields: { benefit: "Travel allowance" },
    },
  }
  expect(await tool("resolve_request", reply, "l")).toBeNull()
  expect(
    await tool("resolve_request", {
      ...reply,
      correction: { ...reply.correction, expected_version: q.version + 1 },
    }),
  ).toBeNull()
  expect(await tool("list_requests")).toHaveLength(1)
  expect(f.core.board("local")[0].benefit).toBe(round.fields.benefit)
  expect(await tool("resolve_request", reply)).toMatchObject({ changed: ["benefit"] })
  expect(await tool("resolve_request", reply)).toBeNull()
  expect(await tool("list_requests")).toEqual([])
  expect(f.core.board("local")[0].benefit).toBe(reply.correction.fields.benefit)
  const read = async () => (await (await ui(request(local, "/ui/requests"))).json()) as any
  expect((await read())[0]).toMatchObject({ answer: reply.answer, changed: ["benefit"], unread: true })
  expect(() => f.core.change("other", { type: "read_reply", request_id: id })).toThrow()
  expect((await change({ type: "read_reply", request_id: id })).status).toBe(200)
  expect((await read())[0].unread).toBe(false)
  const chat = { type: "chat_lead", body: "  Which calls overlap?  ", nonce: crypto.randomUUID() }
  expect((await change({ ...chat, body: " " })).status).toBe(400)
  const sent = await (await change(chat)).json()
  expect(sent).toMatchObject({ ok: true })
  const [msg] = await tool("list_requests")
  expect(msg).toMatchObject({ opportunity_id: null, body: chat.body.trim() })
  expect(msg.seen).toBeNull()
  expect(await tool("acknowledge_request", { request_id: msg.id }, "l")).toBeNull()
  const ack = await tool("acknowledge_request", { request_id: msg.id, note: "Comparing dates" })
  expect(ack.seen).toBeString()
  // A later call keeps the first time and, without a note, the last note.
  expect(await tool("acknowledge_request", { request_id: msg.id })).toEqual(ack)
  expect((await tool("list_requests"))[0]).toMatchObject({ seen: ack.seen, note: "Comparing dates" })
  expect(await tool("resolve_request", { ...reply, request_id: msg.id })).toBeNull()
  expect(await tool("resolve_request", { request_id: msg.id, answer: "Two calls." })).toMatchObject({
    changed: [],
  })
  expect(await tool("acknowledge_request", { request_id: msg.id })).toBeNull()
  expect(await (await change(chat)).json()).toEqual(sent)
  expect(await read()).toHaveLength(1)
  const inbox = (await (await ui(request(local, "/ui/requests?chat=1"))).json()) as any
  expect(inbox[0]).toMatchObject({ answer: "Two calls.", unread: true })
  expect((await change({ type: "read_reply", request_id: msg.id })).status).toBe(200)
  await change({ ...chat, nonce: crypto.randomUUID(), body: "Which two?" })
  expect((await tool("list_requests"))[0].context).toMatchObject([
    { body: chat.body.trim(), answer: "Two calls." },
  ])
})

test("invitations bind one account, enforce least privilege, expire and revoke live access", async () => {
  using f = fixture()
  f.core.manual(round, "team")
  let id = 53
  const auth = new Auth(split, async (url) =>
    url.includes("access_token")
      ? Response.json({ access_token: "test" })
      : url.includes("/users/")
        ? Response.json({ id: 777, login: "guest", type: "User" })
        : Response.json({ id, login: id === 777 ? "guest" : "member" + id }),
  )
  const route = handler(f.core, auth)
  const call = (path: string, cookie = "", body?: unknown) =>
    route(
      request(split, path, {
        headers: { cookie, origin: split.origin, "content-type": "application/json" },
        body,
      }),
    )
  const login = async (token?: string) => {
    const start = token ? await call("/auth/accept", "", { token }) : await call("/auth/github")
    if (start.status >= 400) return start
    const location = token ? ((await start.json()) as any).location : start.headers.get("location")
    const state = new URL(location).searchParams.get("state")
    return call("/auth/callback?code=ok&state=" + state, start.headers.get("set-cookie")!.split(";")[0])
  }
  const cookie = (r: Response) => r.headers.get("set-cookie")!.split(";")[0]
  const admin = cookie(await login())
  const invite = async (role: string) => {
    const res = await call("/ui/access", admin, { login: "guest", role })
    expect(res.status).toBe(200)
    const result = (await res.json()) as any
    return { token: new URL(result.link).hash.slice("#invite=".length), key: result.id }
  }
  const expired = await invite("viewer")
  f.core.run("UPDATE collaborator SET expires='2000-01-01T00:00:00.000Z'")
  expect((await login(expired.token)).status).toBe(403)
  await call("/ui/access", admin, { revoke: expired.key })
  let revoked = ""
  for (const role of ["viewer", "commenter", "editor"]) {
    const { token, key } = await invite(role)
    id = 778
    expect((await login(token)).status).toBe(403)
    id = 777
    const joined = await login(token)
    expect(joined.status).toBe(303)
    const session = cookie(joined)
    if (revoked) expect((await call("/ui/board", revoked)).status).toBe(401)
    revoked = session
    expect((await login(token)).status).toBe(403)
    expect((await call("/ui/access", session)).status).toBe(403)
    expect((await call("/ui/access", session, { login: "guest", role: "editor" })).status).toBe(403)
    const board = (await (await call("/ui/board", session)).json()) as any
    expect(board.rows[0].title).toBe(round.title)
    if (role !== "editor") {
      expect(board.sources).toEqual([])
      expect(
        (await call("/ui/change", session, { type: "chat_lead", nonce: crypto.randomUUID(), body: "Hello" }))
          .status,
      ).toBe(403)
      expect(
        (
          await call("/ui/selection", session, {
            action: "remove",
            items: [{ id: round.id, activity: board.rows[0].activity }],
          })
        ).status,
      ).toBe(403)
      expect(board.rows[0].found_via).toBeUndefined()
      for (const path of [
        "/ui/searches",
        "/ui/requests",
        "/export/board.csv",
        "/export/report.html",
        "/export/calendar.ics",
      ])
        expect((await call(path, session)).status).toBe(403)
      expect(
        (await call("/ui/change", session, { type: "track", id: round.id, revision: 0, status: "excluded" }))
          .status,
      ).toBe(403)
    }
    expect(
      (await call("/ui/change", session, { type: "comment", id: round.id, body: "Check the scope" })).status,
    ).toBe(role === "viewer" ? 403 : 200)
    expect((await call("/ui/access", admin, { revoke: key })).status).toBe(200)
    expect((await call("/ui/board", session)).status).toBe(401)
    expect((await login()).status).toBe(403)
  }
})

test("selected rows update together, respect revision conflicts and preserve stars", async () => {
  using f = fixture()
  for (const id of ["one", "two"]) f.core.manual({ ...round, id }, "worker")
  const cfg = settings({ TRACKER_DASHBOARD: "1" })
  const ui = handler(f.core, new Auth(cfg))
  const rows = f.core.dashboardRows("local").map(({ id, activity }) => ({ id, activity }))
  const batch = (action: string, items = rows) =>
    ui(
      request(cfg, "/ui/selection", {
        body: { action, items },
        headers: { origin: cfg.origin, "content-type": "application/json" },
      }),
    )
  expect((await batch("save")).status).toBe(200)
  expect(
    f.core
      .board("local")
      .filter((r) => r.saved)
      .map((r) => r.id)
      .sort(),
  ).toEqual(["one", "two"])
  expect(f.core.board("other").some((r) => r.saved)).toBe(false)
  expect((await batch("remove", [])).status).toBe(400)
  expect((await batch("remove", [rows[0], rows[0]])).status).toBe(400)
  f.core.change("other", { type: "comment", id: rows[1].id, body: "Changed since selection" })
  expect((await batch("remove")).status).toBe(409)
  expect(f.core.board("local").every((r) => r.status === "new")).toBe(true)
  const latest = () => f.core.dashboardRows("local").map(({ id, activity }) => ({ id, activity }))
  expect((await batch("remove", latest())).status).toBe(200)
  expect(f.core.board("local").every((r) => r.status === "excluded" && r.saved)).toBe(true)
  expect((await batch("restore", latest())).status).toBe(200)
  expect(f.core.board("local").every((r) => r.status === "new" && r.saved)).toBe(true)
})

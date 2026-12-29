import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { randomBytes, createHash, timingSafeEqual } from "node:crypto"
import { z } from "zod"
import { check, clientRoles, id, type Actor } from "./model"
import { hash } from "./store"

type Env = Record<string, string | undefined>
export function settings(env: Env) {
  const mode = z.enum(["local", "split"]).parse(env.TRACKER_MODE ?? "local")
  const port = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .parse(env.PORT ?? 4317)
  const host = env.TRACKER_HOST ?? "127.0.0.1"
  const origin = new URL(env.TRACKER_ORIGIN ?? "http://127.0.0.1:" + port)
  const local = mode === "local"
  const dashboard = env.TRACKER_DASHBOARD === "1"
  if (local)
    check(
      host === "127.0.0.1" && origin.origin === "http://127.0.0.1:" + port,
      "Local mode requires a loopback address",
    )
  else
    check(
      origin.protocol === "https:" && !!env.TRACKER_ORIGIN,
      "Split mode requires an HTTPS public origin behind a proxy",
    )
  check(origin.href === origin.origin + "/", "Configure an origin without a path")
  const githubId = env.GITHUB_CLIENT_ID,
    githubSecret = env.GITHUB_CLIENT_SECRET
  const ids = (env.GITHUB_USER_IDS ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
  const oauth = !!(githubId || githubSecret || ids.length)
  if (oauth || (!local && dashboard))
    check(
      githubId && githubSecret && ids.length && ids.every((x) => /^\d+$/.test(x)),
      "GitHub client id, secret and allowed numeric user ids required",
    )
  const clients = new Map<string, Actor>()
  if (!local) {
    const file = env.TRACKER_CLIENTS_FILE
    // A client is its secret (a sha256 in a file, the token itself in TRACKER_CLIENTS), or { secret, role }.
    // Without a role, the client named server is the server and every other is a browser worker.
    const secret = file ? z.string().regex(/^[a-f0-9]{64}$/) : z.string().min(32)
    const tokens = z
      .record(id, z.union([secret, z.strictObject({ sha256: secret, role: z.enum(clientRoles) })]))
      .parse(JSON.parse(file ? readFileSync(file, "utf8") : (env.TRACKER_CLIENTS ?? "{}")))
    check(Object.hasOwn(tokens, "server"), "Add server and named Chrome tokens to TRACKER_CLIENTS")
    for (const [name, value] of Object.entries(tokens)) {
      const token = typeof value === "string" ? value : value.sha256
      const role = typeof value === "string" ? (name === "server" ? "server" : "browser") : value.role
      check(name !== "server" || role === "server", "The client named server has the server role")
      const digest = file ? token : hash(token)
      check(!clients.has(digest), "Each client needs a distinct secret")
      clients.set(digest, { name, role })
    }
  }
  return {
    mode,
    local,
    port,
    host,
    origin: origin.origin,
    dashboard,
    githubId,
    githubSecret,
    ids,
    oauth,
    clients,
  }
}
export type Settings = ReturnType<typeof settings>
const random = () => randomBytes(32).toString("base64url")
type Session = { user: string; expires: number }
type AuthFlow = { invitation?: string; verifier: string; expires: number }

export class Auth {
  private sessions = new Map<string, Session>()
  private flows = new Map<string, AuthFlow>()
  constructor(
    readonly cfg: Settings,
    readonly request: (url: string, options: RequestInit) => Promise<Response> = fetch,
    // Where sessions survive a restart (hashes of the session keys only, mode 0600); none keeps them in memory.
    readonly sessionFile?: string,
  ) {
    if (sessionFile && existsSync(sessionFile))
      try {
        const saved: Record<string, Session> = JSON.parse(readFileSync(sessionFile, "utf8"))
        for (const [k, v] of Object.entries(saved))
          if (typeof v?.user === "string" && v.expires > Date.now()) this.sessions.set(k, v)
      } catch {
        /* An unreadable file only means everyone signs in again. */
      }
  }
  private persist() {
    if (!this.sessionFile) return
    const tmp = this.sessionFile + ".tmp"
    writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.sessions)), { mode: 0o600 })
    renameSync(tmp, this.sessionFile)
  }
  agent(req: Request): Actor {
    check(!req.headers.has("origin") && !req.headers.has("sec-fetch-site"), "Use a tracker agent", 403)
    if (this.cfg.local) return { name: "local", role: "local" }
    const bearer = req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1]
    const actor = bearer && this.cfg.clients.get(hash(bearer))
    check(actor, "Invalid agent token", 401)
    return actor
  }
  cookieName(name: string) {
    return (this.cfg.local ? "" : "__Host-") + "ot-" + name
  }
  read(req: Request, name: string) {
    const prefix = this.cookieName(name) + "="
    return (
      req.headers
        .get("cookie")
        ?.split(/;\s*/)
        .find((c) => c.startsWith(prefix))
        ?.slice(prefix.length) ?? ""
    )
  }
  cookie(name: string, value: string, age: number) {
    return (
      this.cookieName(name) +
      "=" +
      value +
      "; HttpOnly; SameSite=Lax; Path=/; Max-Age=" +
      age +
      (this.cfg.local ? "" : "; Secure")
    )
  }
  user(req: Request) {
    if (this.cfg.local && !this.cfg.oauth) return "local"
    const session = this.sessions.get(hash(this.read(req, "session")))
    if (session && session.expires > Date.now()) return session.user
    return null
  }
  revokeSessions(id: string) {
    for (const [key, session] of this.sessions) if (session.user.endsWith("#" + id)) this.sessions.delete(key)
    this.persist()
  }
  cleanup() {
    let swept = false
    for (const [k, v] of this.sessions)
      if (v.expires < Date.now()) {
        this.sessions.delete(k)
        swept = true
      }
    if (swept) this.persist()
    for (const [k, v] of this.flows) if (v.expires < Date.now()) this.flows.delete(k)
  }
  start(invitation?: string) {
    check(this.cfg.oauth, "GitHub sign-in is disabled", 404)
    this.cleanup()
    check(this.flows.size < 1000, "Too many pending logins", 429)
    const state = random(),
      verifier = random()
    this.flows.set(state, { invitation, verifier, expires: Date.now() + 600000 })
    const params = new URLSearchParams({
      client_id: this.cfg.githubId!,
      redirect_uri: this.cfg.origin + "/auth/callback",
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      scope: "",
    })
    return new Response(null, {
      status: 302,
      headers: {
        location: "https://github.com/login/oauth/authorize?" + params,
        "set-cookie": this.cookie("flow", state, 600),
      },
    })
  }
  async callback(req: Request, admit: (user: string, invitation?: string) => boolean) {
    const params = new URL(req.url).searchParams,
      state = params.get("state") ?? "",
      code = params.get("code")
    const flow = this.flows.get(state),
      cookie = this.read(req, "flow")
    check(
      flow &&
        code &&
        flow.expires > Date.now() &&
        timingSafeEqual(Buffer.from(hash(state)), Buffer.from(hash(cookie))),
      "Sign-in expired. Return to the dashboard and try again.",
      403,
    )
    this.flows.delete(state)
    const token = await this.request("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json" },
      body: new URLSearchParams({
        client_id: this.cfg.githubId!,
        client_secret: this.cfg.githubSecret!,
        code,
        redirect_uri: this.cfg.origin + "/auth/callback",
        code_verifier: flow.verifier,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    })
    const access = z
      .object({ access_token: z.string().min(1) })
      .safeParse(token.ok ? await token.json() : null)
    check(access.success, "GitHub authorization failed", 403)
    const profile = await this.request("https://api.github.com/user", {
      headers: {
        Authorization: "Bearer " + access.data.access_token,
        Accept: "application/vnd.github+json",
        "User-Agent": "opportunity-tracker",
      },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    })
    const info = z
      .object({ id: z.int().positive(), login: z.string().min(1) })
      .safeParse(profile.ok ? await profile.json() : null)
    check(
      info.success && admit(info.data.login + "#" + info.data.id, flow.invitation),
      "Access denied. Sign in with the invited GitHub account or request an invitation.",
      403,
    )
    if (flow.invitation) this.revokeSessions(String(info.data.id))
    const key = random()
    this.sessions.set(hash(key), {
      user: info.data.login + "#" + info.data.id,
      expires: Date.now() + 8 * 3600000,
    })
    this.persist()
    const headers = new Headers({ location: "/" })
    headers.append("set-cookie", this.cookie("session", key, 28800))
    headers.append("set-cookie", this.cookie("flow", "", 0))
    return new Response(null, { status: 303, headers })
  }
  logout(req: Request) {
    this.sessions.delete(hash(this.read(req, "session")))
    this.persist()
    return Response.json({ ok: true }, { headers: { "set-cookie": this.cookie("session", "", 0) } })
  }
}

import { changeSelection } from "./selection"
import { access, admit, manage, pending, sharedBoard } from "./access"
import { join } from "node:path"
import { searchHistory } from "./searches"
import { Auth } from "./auth"
import { mcp } from "./mcp"
import type { Tracker } from "./coordinator"
import { mutation, Problem, check, id } from "./model"
import { calendar, csv, report } from "./report"
import { resolveReview } from "./importapi"

export function handler(core: Tracker, auth: Auth, demo = false) {
  const cfg = auth.cfg
  async function dispatch(req: Request) {
    const u = new URL(req.url),
      p = u.pathname,
      get = req.method === "GET"
    check(req.headers.get("host") === new URL(cfg.origin).host, "Invalid host", 403)
    if (p === "/healthz" && get) return Response.json({ status: "ok" })
    if (p === "/mcp") {
      check(req.method === "POST", "POST required", 405)
      return mcp(req, core, auth.agent(req), {
        mode: cfg.mode,
        origin: cfg.origin,
        dashboard_url: cfg.dashboard ? cfg.origin : null,
        github_sign_in: cfg.oauth,
        demo,
      })
    }
    check(cfg.dashboard, "Dashboard disabled", 404)
    if (get && ["/", "/app.js", "/app.css", "/inter.woff2", "/brand.svg"].includes(p)) {
      const asset = Bun.file(join(import.meta.dir, "../dist", p === "/" ? "index.html" : p.slice(1)))
      check(await asset.exists(), "Dashboard assets missing. Run bun run build.", 503)
      return new Response(asset)
    }
    if (get && p === "/auth/github") return auth.start()
    if (get && p === "/auth/callback")
      return auth.callback(req, (user, token) => admit(core, auth, user, token))
    if (req.method === "POST")
      check(
        req.headers.get("origin") === cfg.origin &&
          req.headers.get("content-type")?.split(";")[0] === "application/json",
        "Same-origin JSON required",
        403,
      )
    if (req.method === "POST" && cfg.oauth && (p === "/auth/accept" || p === "/auth/invitation")) {
      const { digest, grant } = pending(core, await req.json().catch(() => null))
      if (p === "/auth/invitation") return Response.json(grant)
      const redirect = auth.start(digest)
      return Response.json(
        { location: redirect.headers.get("location") },
        { headers: { "set-cookie": redirect.headers.get("set-cookie")! } },
      )
    }
    const identity = auth.user(req)
    const role = access(core, auth, identity)
    const user = role ? identity : null
    const guest = role === "viewer" || role === "commenter"
    if (get && p === "/ui/session")
      return Response.json({ user, role, mode: cfg.mode, demo, github: cfg.oauth })
    check(user, "Sign in to continue", 401)
    if (p === "/ui/access") {
      check(role === "admin", "Administrator access required", 403)
      if (get)
        return Response.json(
          core.all("SELECT id,login,role,expires,accepted,legacy FROM collaborator ORDER BY login"),
        )
      if (req.method === "POST") return manage(core, auth, user, await req.json().catch(() => null))
    }
    if (get) {
      if (guest) {
        if (p === "/ui/board") return Response.json(sharedBoard(core, user))
        if (p === "/ui/detail") {
          const key = id.safeParse(u.searchParams.get("id"))
          check(
            key.success && core.get("SELECT id FROM opportunity WHERE id=? AND state='confirmed'", key.data),
            "Unknown opportunity",
            404,
          )
          return Response.json({
            notes: core
              .all("SELECT author,body,created FROM note WHERE opportunity_id=? ORDER BY id", key.data)
              .map((n) => ({ ...n, author: n.author.split("#")[0] })),
            versions: [],
            outcomes: [],
            submissions: [],
          })
        }
        check(p === "/ui/request-events", "Editor access required", 403)
      }
      if (p === "/ui/requests") return Response.json(core.requests(user, u.searchParams.get("chat") === "1"))
      if (p === "/ui/request-events") {
        // Only send invalidations. Each read of the actual thread requires a current dashboard session.
        let timer: ReturnType<typeof setInterval>
        const stream = new ReadableStream({
          start(controller) {
            let previous = "",
              board = ""
            const tick = () => {
              if (req.signal.aborted || auth.user(req) !== user || access(core, auth, user) !== role) {
                clearInterval(timer)
                controller.close()
                return
              }
              const revision = guest
                ? ""
                : JSON.stringify([
                    core.get(
                      "SELECT count(*) AS n,count(answered) AS answers,count(read_at) AS opened FROM lead_request",
                    ),
                    core.all("SELECT id,seen,note FROM lead_request WHERE answered IS NULL ORDER BY id"),
                  ])
              const current = core.dashboardRevision(user)
              if (current !== board) {
                controller.enqueue(new TextEncoder().encode("event: board\ndata: " + current + "\n\n"))
                board = current
              }
              controller.enqueue(
                new TextEncoder().encode(revision === previous ? ": keepalive\n\n" : "data: refresh\n\n"),
              )
              previous = revision
            }
            timer = setInterval(tick, 4000)
            tick()
          },
          cancel() {
            clearInterval(timer)
          },
        })
        return new Response(stream, {
          headers: { "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" },
        })
      }
      if (p === "/ui/searches") {
        const before = u.searchParams.get("before")
        check(
          before === null || (/^\d+$/.test(before) && Number.isSafeInteger(Number(before))),
          "Invalid search cursor",
        )
        return Response.json(searchHistory(core, before === null ? undefined : Number(before)))
      }
      if (p === "/ui/board")
        return Response.json({
          audience: core.config.audience,
          directory: core.directory(),
          topics: core.topics(),
          sources: core.sourceList(),
          proposals: core.proposals(),
          today: core.today(),
          rubrics: core.config.rubrics,
          revision: core.dashboardRevision(user),
          rows: core.dashboardRows(user),
          questions: core.all(
            "SELECT q.*,r.candidates AS import_candidates FROM open_question q LEFT JOIN import_review r ON r.question_id=q.id ORDER BY q.created DESC",
          ),
          health: core.health(),
          alerts: core.all("SELECT * FROM alert ORDER BY id DESC LIMIT 100"),
        })
      if (p === "/ui/detail") {
        const key = id.safeParse(u.searchParams.get("id"))
        check(key.success, "Invalid id")
        return Response.json(core.detail(key.data))
      }
      if (p === "/export/report.html")
        return new Response(report(core), { headers: { "Content-Type": "text/html; charset=utf-8" } })
      if (p === "/export/board.csv" || p === "/export/calendar.ics") {
        const ics = p.endsWith("ics")
        return new Response(ics ? calendar(core) : csv(core), {
          headers: {
            "Content-Disposition": "attachment; filename=" + (ics ? "calendar.ics" : "board.csv"),
            "Content-Type": ics ? "text/calendar; charset=utf-8" : "text/csv; charset=utf-8",
          },
        })
      }
    } else if (req.method === "POST") {
      if (p === "/auth/logout") return auth.logout(req)
      if (p === "/ui/selection") {
        const body = await req.json().catch(() => null)
        check(access(core, auth, auth.user(req)) === role, "Access changed. Sign in again.", 403)
        return Response.json(changeSelection(core, user, guest, body))
      }
      if (p === "/ui/change") {
        const parsed = mutation.safeParse(await req.json().catch(() => null))
        check(parsed.success, parsed.error?.issues[0]?.message ?? "Invalid request")
        if (guest)
          check(
            ["bookmark", "read_opportunity"].includes(parsed.data.type) ||
              (role === "commenter" && parsed.data.type === "comment"),
            "You do not have permission to change this record.",
            403,
          )
        check(access(core, auth, user) === role, "Access changed. Sign in again.", 403)
        const key = core.atomic(() => {
          if (parsed.data.type === "check_source") return core.trigger(parsed.data.source_id)
          const key = core.change(user, parsed.data)
          if (["track", "add", "source", "proposal"].includes(parsed.data.type)) core.tick()
          return key
        })
        // An answer to an entry an import set aside is carried out at once, in a transaction of its own.
        const outcome = parsed.data.type === "answer" ? resolveReview(core, parsed.data.question) : null
        return Response.json({ ok: true, id: key, ...(outcome ? { outcome } : {}) })
      }
    }
    throw new Problem("Not found", 404)
  }
  return async (req: Request) => {
    let res: Response
    try {
      res = await dispatch(req)
    } catch (e) {
      if (!(e instanceof Problem)) console.error(e)
      res = Response.json(
        { error: e instanceof Problem ? e.message : "Tracker error" },
        { status: e instanceof Problem ? e.status : 500 },
      )
    }
    res.headers.set("Cache-Control", "no-store")
    res.headers.set("Referrer-Policy", "no-referrer")
    res.headers.set("X-Content-Type-Options", "nosniff")
    res.headers.set(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
    )
    return res
  }
}

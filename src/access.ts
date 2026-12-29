import { randomBytes, randomUUID } from "node:crypto"
import { z } from "zod"
import type { Auth } from "./auth"
import { check } from "./model"
import { hash, type Store, type Row } from "./store"

const login = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/)
const invite = z.strictObject({ login, role: z.enum(["viewer", "commenter", "editor"]) })
const revoke = z.strictObject({ revoke: z.string().min(1) })
const now = () => new Date().toISOString()

export function access(core: Store, auth: Auth, user: string | null) {
  if (!user) return null
  if (!auth.cfg.oauth && auth.cfg.local) return "local"
  const [name, id] = user.split("#")
  if (!id) return null
  if (auth.cfg.ids.includes(id)) return "admin"
  const grant = core.get(
    "SELECT role,legacy,login FROM collaborator WHERE (github_id=? OR (github_id IS NULL AND login=? AND legacy=1)) AND accepted IS NOT NULL",
    id,
    name.toLowerCase(),
  )
  if (!grant || (grant.legacy && !core.teamGithubLogins().has(grant.login))) return null
  return grant.role as "viewer" | "commenter" | "editor"
}
export function admit(core: Store, auth: Auth, user: string, digest?: string) {
  const [name, id] = user.split("#")
  return core.atomic(() => {
    if (digest) {
      const row = core.get(
        "SELECT id FROM collaborator WHERE digest=? AND github_id=? AND expires>? AND accepted IS NULL",
        digest,
        id,
        now(),
      )
      if (!row) return false
      core.run(
        "UPDATE collaborator SET accepted=?,digest=NULL,expires=NULL,login=? WHERE id=?",
        now(),
        name.toLowerCase(),
        row.id,
      )
    }
    const role = access(core, auth, user)
    if (role === "editor")
      core.run(
        "UPDATE collaborator SET github_id=? WHERE login=? AND legacy=1 AND github_id IS NULL",
        id,
        name.toLowerCase(),
      )
    return !!role
  })
}
export function pending(core: Store, token: unknown) {
  const result = z.strictObject({ token: z.string().regex(/^[\w-]{43}$/) }).safeParse(token)
  check(result.success, "Invalid invitation", 403)
  const digest = hash(result.data.token)
  const grant = core.get(
    "SELECT login,role FROM collaborator WHERE digest=? AND expires>? AND accepted IS NULL",
    digest,
    now(),
  )
  check(grant, "Invitation expired, revoked or already used.", 403)
  return { digest, grant }
}
export async function manage(core: Store, auth: Auth, user: string, body: unknown) {
  const del = revoke.safeParse(body)
  if (del.success) {
    const record = core.get("SELECT github_id FROM collaborator WHERE id=?", del.data.revoke)
    check(record, "Access entry no longer exists.", 404)
    if (record.github_id) auth.revokeSessions(record.github_id)
    core.run("DELETE FROM collaborator WHERE id=?", del.data.revoke)
    return Response.json({ ok: true })
  }
  const input = invite.safeParse(body)
  check(input.success, "Enter a GitHub username and choose an access level.")
  const { role } = input.data
  const result = await auth.request("https://api.github.com/users/" + input.data.login, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "opportunity-tracker" },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  })
  check(
    result.ok,
    result.status === 404 ? "GitHub account not found." : "GitHub lookup unavailable. Try again.",
  )
  const person = z
    .object({ id: z.int().positive(), login, type: z.literal("User") })
    .safeParse(await result.json())
  check(
    person.success && person.data.login.toLowerCase() === input.data.login.toLowerCase(),
    "Verify the recipient’s current GitHub username.",
  )
  const name = person.data.login.toLowerCase(),
    github = String(person.data.id)
  const token = randomBytes(32).toString("base64url"),
    id = randomUUID(),
    expires = new Date(Date.now() + 7 * 86400000).toISOString()
  core.atomic(() => {
    check(
      !auth.cfg.ids.includes(github) &&
        !core.get("SELECT id FROM collaborator WHERE login=? OR github_id=?", name, github),
      "Already invited or approved. Revoke the previous grant first.",
      409,
    )
    core.run(
      "INSERT INTO collaborator(id,login,github_id,role,digest,expires,invited_by) VALUES(?,?,?,?,?,?,?)",
      id,
      name,
      github,
      role,
      hash(token),
      expires,
      user,
    )
  })
  return Response.json({ id, link: auth.cfg.origin + "/#invite=" + token, expires })
}

// Allow only public call facts and the shared discussion through to collaborators.
export function sharedBoard(core: Store, user: string) {
  const keys =
    "id title link version deadline_date deadline_utc deadline_local deadline_note benefit eligibility expected_project ai_policy ai_policy_status previous_winners scope event_decision mechanism location status call_status priority rubrics saved expired actionable urgent comments last_comment activity marker".split(
      " ",
    )
  return {
    audience: { title: core.config.audience.title, timezone: core.config.audience.timezone },
    today: core.today(),
    revision: core.dashboardRevision(user),
    rubrics: core.config.rubrics.map(({ id, title }) => ({ id, title })),
    directory: [],
    topics: [],
    sources: [],
    proposals: [],
    questions: [],
    health: [],
    alerts: [],
    rows: core
      .dashboardRows(user)
      .map((r: Row) => ({ ...Object.fromEntries(keys.map((k) => [k, r[k]])), applicants: [] })),
  }
}

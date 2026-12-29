import { cap, esc, type Row } from "./forms"

type Requester = (path: string, body?: unknown) => Promise<any>
const descriptions: Record<string, string> = {
  viewer: "View all board opportunities and comments, including removed calls.",
  commenter: "View all board opportunities and comments, including removed calls, and post comments.",
  editor:
    "View and edit the full workspace, including applications, drafts, team profiles and sources. Export data. Only administrators manage invitations.",
}
export async function landing(request: Requester) {
  if (!location.hash.startsWith("#invite=")) return false
  const token = location.hash.slice(8)
  const login = document.querySelector<HTMLElement>("#login")!
  login.hidden = false
  const panel = login.querySelector("div")!
  panel.innerHTML = "<h1>Opportunity Tracker</h1><p>Checking invitation…</p>"
  const fail = (e: Error) => {
    panel.innerHTML = `<h1>Invitation unavailable</h1><p>${esc(e.message)}</p><a href="/">Return to sign-in</a>`
  }
  try {
    const { role, login: name } = await request("/auth/invitation", { token })
    panel.innerHTML = `<h1>Join as ${esc(role)}</h1><p>Sign in as <b>@${esc(name)}</b> on GitHub.</p><p>${esc(descriptions[role])}</p><button id="accept-invite" class="primary">Accept and sign in with GitHub</button> <a href="/">Cancel</a>`
    panel.querySelector("button")!.onclick = async () => {
      try {
        const result = await request("/auth/accept", { token })
        history.replaceState(null, "", "/")
        location.assign(result.location)
      } catch (e) {
        fail(e as Error)
      }
    }
  } catch (e) {
    fail(e as Error)
  }
  return true
}

export function invitePanel(request: Requester) {
  const button = document.querySelector<HTMLButtonElement>("#invite")!
  button.hidden = false
  const dialog = document.querySelector<HTMLDialogElement>("#access")!
  const form = dialog.querySelector("form")!
  const role = dialog.querySelector("select")!
  const explain = () => {
    dialog.querySelector("p")!.textContent = descriptions[role.value]
  }
  role.onchange = explain
  const message = dialog.querySelector<HTMLElement>("[role=status]")!
  const link = dialog.querySelector<HTMLInputElement>("#invite-url")!
  const result = dialog.querySelector<HTMLElement>("#invite-result")!
  const list = dialog.querySelector<HTMLElement>("#collaborators")!
  const fail = (e: Error) => {
    message.textContent = e.message
  }
  async function load() {
    const rows: Row[] = await request("/ui/access")
    list.innerHTML =
      rows
        .map((r) => {
          const state = r.legacy
            ? "Existing team access"
            : r.accepted
              ? "Accepted"
              : Date.parse(r.expires) < Date.now()
                ? "Expired"
                : "Pending until " + new Date(r.expires).toLocaleDateString()
          return `<div class="line"><div><b>@${esc(r.login)}</b> · ${cap(r.role)}<br><small>${esc(state)}</small></div><button data-revoke="${esc(r.id)}" aria-label="Revoke access for ${esc(r.login)}">Revoke</button></div>`
        })
        .join("") || "<small>No invitations or additional collaborators.</small>"
  }
  button.onclick = () => {
    form.reset()
    explain()
    result.hidden = true
    link.value = ""
    message.textContent = ""
    list.innerHTML = ""
    dialog.showModal()
    load().catch(fail)
  }
  dialog.querySelector<HTMLButtonElement>("#close-access")!.onclick = () => dialog.close()
  dialog.onclose = () => {
    link.value = ""
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    const submit = form.querySelector("button")!
    submit.disabled = true
    message.textContent = ""
    result.hidden = true
    try {
      const data = await request("/ui/access", {
        login: form.querySelector("input")!.value.trim().replace(/^@/, ""),
        role: role.value,
      })
      link.value = data.link
      result.hidden = false
      link.select()
      await load()
    } catch (e) {
      fail(e as Error)
    } finally {
      submit.disabled = false
    }
  }
  dialog.querySelector<HTMLButtonElement>("#copy-invite")!.onclick = async () => {
    try {
      await navigator.clipboard.writeText(link.value)
      message.textContent = "Invitation link copied"
    } catch {
      link.select()
      message.textContent = "Copy the selected link manually."
    }
  }
  list.onclick = async (e) => {
    const action = (e.target as Element).closest("button")
    if (!action) return
    if (!action.dataset.confirm) {
      action.dataset.confirm = "true"
      action.textContent = "Confirm revoke"
      return
    }
    try {
      await request("/ui/access", { revoke: action.dataset.revoke })
      result.hidden = true
      link.value = ""
      message.textContent = "Access revoked"
      await load()
    } catch (e) {
      fail(e as Error)
    }
  }
}

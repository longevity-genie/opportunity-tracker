import { links } from "./board"
import { esc, type Row } from "./forms"

// Where an unanswered request stands: not opened yet, opened, or what the lead says it is doing.
export function waiting(q: Row) {
  return q.seen ? "👁 Seen by the lead · " + (q.note ?? "Working on a reply") : "Sent · Waiting for the lead"
}

export function leadChat(
  request: (path: string, body?: unknown) => Promise<any>,
  stamp: (s: string) => string,
  sync: () => Promise<void>,
) {
  const launcher = document.querySelector<HTMLButtonElement>("#lead-launch")!
  const panel = document.querySelector<HTMLElement>("#lead-chat")!
  const count = launcher.querySelector("span")!
  const log = panel.querySelector<HTMLElement>("[role=log]")!
  const minimize = panel.querySelector("button")!
  const form = panel.querySelector("form")!
  const input = form.querySelector("textarea")!
  const submit = form.querySelector("button")!
  const status = form.querySelector("small")!
  const pending = panel.querySelector<HTMLElement>("#lead-pending")!
  const connection = panel.querySelector("header small")!
  let rows: Row[] = []
  let attempt: { body: string; nonce: string } | undefined
  let reading = false
  function failure() {
    status.textContent = "Could not refresh chat. Reopen to retry."
  }
  async function markSeen() {
    if (
      reading ||
      document.hidden ||
      !log.getClientRects().length ||
      log.scrollHeight - log.scrollTop - log.clientHeight > 8
    )
      return
    const unread = rows.filter((q) => q.unread)
    if (!unread.length) return
    reading = true
    try {
      for (const q of unread) await request("/ui/change", { type: "read_reply", request_id: q.id })
      await sync()
    } catch {
      failure()
    } finally {
      reading = false
    }
  }
  function update(next: Row[]) {
    const unread = next.filter((q) => q.unread).length
    count.textContent = unread ? String(unread) : ""
    const follow = log.scrollHeight - log.scrollTop - log.clientHeight < 48
    const same =
      next.length === rows.length &&
      next.every((q, i) => q.id === rows[i].id && q.answered === rows[i].answered && q.seen === rows[i].seen)
    rows = next
    if (!same) {
      const messages = rows
        .flatMap((q) => [
          { time: q.created, lead: false, body: q.body, seen: q.seen },
          ...(q.answered ? [{ time: q.answered, lead: true, body: q.answer, seen: null }] : []),
        ])
        .sort((a, b) => a.time.localeCompare(b.time))
      log.innerHTML = messages
        .map(
          (m) =>
            `<div class="${m.lead ? "lead" : "mine"}"><small>${m.lead ? "Lead" : "You"} · ${stamp(m.time)}${m.seen ? ` · <span title="Seen ${esc(stamp(m.seen))}">👁 Seen</span>` : ""}</small><p>${links(m.body)}</p></div>`,
        )
        .join("")
      if (follow) log.scrollTop = log.scrollHeight
    }
    const open = rows.filter((q) => !q.answered)
    // Requests come newest first. Show the one the lead is on, else the newest.
    const current = open.find((q) => q.seen) ?? open[0]
    pending.hidden = !current
    const state = current ? waiting(current) : ""
    if (pending.textContent !== state) pending.textContent = state
    void markSeen()
  }
  function show() {
    launcher.hidden = true
    panel.hidden = false
    log.scrollTop = log.scrollHeight
    input.focus({ preventScroll: true })
    sync().catch(failure)
  }
  launcher.hidden = false
  launcher.onclick = show
  minimize.onclick = () => {
    panel.hidden = true
    launcher.hidden = false
    launcher.focus({ preventScroll: true })
  }
  log.onscroll = markSeen
  document.addEventListener("visibilitychange", markSeen)
  panel.onkeydown = (e) => {
    if (e.key === "Escape") minimize.click()
    if (e.target === input && e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      if (!submit.disabled) form.requestSubmit()
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    const body = input.value.trim()
    if (!body || submit.disabled) return
    if (attempt?.body !== body) attempt = { body, nonce: crypto.randomUUID() }
    const message = attempt
    submit.disabled = true
    status.textContent = "Sending…"
    try {
      try {
        const receipt = await request("/ui/change", { type: "chat_lead", ...message })
        if (!receipt?.ok || !Number.isSafeInteger(receipt.id)) throw Error("Missing receipt")
      } catch {
        await sync().catch(() => {})
        if (!rows.some((q) => q.nonce === message.nonce)) {
          status.textContent = "Delivery unconfirmed. Retry to check or send."
          return
        }
      }
      attempt = undefined
      if (input.value.trim() === body) input.value = ""
      status.textContent = ""
      await sync().catch(failure)
      log.scrollTop = log.scrollHeight
    } finally {
      submit.disabled = false
    }
  }
  return {
    show,
    update,
    isOpen: () => !panel.hidden,
    connected: (online: boolean) => {
      connection.textContent = online ? "Replies appear here" : "Reconnecting…"
    },
  }
}

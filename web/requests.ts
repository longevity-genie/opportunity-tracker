import { leadChat, waiting } from "./chat"
import { esc, cap, type Row } from "./forms"
import { links } from "./board"
import { facts, type Fact } from "../src/opportunity"

export function requestInbox(
  request: (path: string, body?: unknown) => Promise<any>,
  stamp: (s: string) => string,
  notice: (s: string) => void,
  user: string,
  board: (revision: string) => void,
  open: (id: string) => Promise<void>,
) {
  const dialog = document.querySelector<HTMLDialogElement>("#qa")!
  const history = dialog.querySelector<HTMLElement>("#qa-history")!
  const form = dialog.querySelector<HTMLFormElement>("form")!
  const input = form.querySelector("textarea")!
  const status = dialog.querySelector<HTMLElement>("[role=status]")!
  const badge = document.querySelector<HTMLElement>("#qa-count")!
  const alerts = dialog.querySelector<HTMLButtonElement>("#qa-alerts")!
  const drafts = new Map<string, string>()
  let selected = "",
    generation = 0,
    rows: Row[] = [],
    initialized = false
  const chat = leadChat(request, stamp, sync)
  let previousChat: Row[] = []
  function render() {
    const items = rows.filter((q) => !selected || selected === q.opportunity_id)
    items.sort((a, b) => Number(b.unread) - Number(a.unread) || Number(!!a.answered) - Number(!!b.answered))
    history.innerHTML =
      items
        .map(
          (q) => `<section class="qa-item">
      <button class="link" data-round="${esc(q.opportunity_id)}">${esc(q.title)} ↗</button>
      <small>${esc(q.author.split("#")[0])} · ${stamp(q.created)}</small>
      <p>${esc(q.body)}</p>
      ${
        q.answered
          ? `<div class="qa-answer">
      <strong>${q.changed.length ? "Updated" : "Answered"} · ${stamp(q.answered)}</strong>
      ${q.changed.length ? `<p>Changed: ${esc(q.changed.map((k: Fact) => facts[k]?.[0] ?? cap(k)).join(", "))}</p>` : ""}
      <p>${links(q.answer)}</p>
      ${q.reference ? links(q.reference) : ""}
      ${q.unread ? `<button data-read="${q.id}">Mark as read</button>` : ""}</div>`
          : `<strong>${esc(waiting(q))}</strong>`
      }
    </section>`,
        )
        .join("") ||
      `<p>${selected ? "No questions yet." : "Choose Q&A under an opportunity title to ask about it."}</p>`
  }
  async function sync() {
    const token = ++generation
    const all: Row[] = await request("/ui/requests?chat=1")
    if (token !== generation) return
    const next = all.filter((q) => q.opportunity_id !== null)
    const direct = all.filter((q) => q.opportunity_id === null).reverse()
    const prior = new Set([...rows, ...previousChat].filter((q) => q.unread).map((q) => q.id))
    const fresh = all.filter((q) => q.unread && !prior.has(q.id))
    previousChat = direct
    chat.update(direct)
    rows = next
    const unread = rows.filter((q) => q.unread).length
    badge.textContent = unread ? String(unread) : ""
    if (dialog.open) render()
    if (initialized && fresh.length) {
      const isChat = fresh[0].opportunity_id === null
      const message = isChat ? "New reply from the lead" : "New reply in opportunity Q&A"
      if (!isChat || !chat.isOpen()) {
        if (!dialog.open) notice(message)
        else status.textContent = message
      }
      if (
        "Notification" in window &&
        Notification.permission === "granted" &&
        document.hidden &&
        localStorage.getItem("alert-qa") !== "no"
      ) {
        try {
          const n = new Notification(message, { tag: "tracker-qa-" + fresh[0].id })
          n.onclick = () => {
            window.focus()
            if (isChat) chat.show()
            else if (!dialog.open) show()
            n.close()
          }
        } catch {
          alerts.textContent = "Desktop alerts unavailable"
        }
      }
    }
    initialized = true
  }
  function report(e: Error) {
    if (dialog.open) status.textContent = e.message
    else notice(e.message)
  }
  function show(id = "", title = "Team Q&A") {
    selected = id
    dialog.querySelector("h2")!.textContent = title
    form.hidden = !id
    input.value = drafts.get(id) ?? ""
    status.textContent = ""
    render()
    dialog.showModal()
    if (id) input.focus()
    sync().catch(report)
  }
  input.oninput = () => drafts.set(selected, input.value)
  form.onsubmit = async (e) => {
    e.preventDefault()
    const key = selected,
      body = input.value.trim()
    if (!body) {
      status.textContent = "Enter a question or correction."
      return
    }
    const submit = form.querySelector("button")!
    submit.disabled = true
    status.textContent = "Sending…"
    const prior = new Set(rows.filter((q) => q.answered).map((q) => q.id))
    const matching = (q: Row) =>
      q.author === user && q.opportunity_id === key && q.body === body && !prior.has(q.id)
    try {
      let refreshed = false
      try {
        const receipt = await request("/ui/change", { type: "ask_lead", id: key, body })
        if (!receipt?.ok || !Number.isSafeInteger(receipt.id)) throw new Error("Missing receipt")
      } catch (error) {
        // A dropped reply does not tell us whether the server committed the question.
        if (selected === key) status.textContent = "Checking whether your question arrived…"
        const latest = await request("/ui/requests?chat=1").catch(() => null)
        if (!Array.isArray(latest) || !latest.some(matching)) {
          if (selected === key)
            status.textContent =
              error instanceof Error && error.message.startsWith("Sign in")
                ? "Your draft is still here. Sign in again in another tab, then try again."
                : "Delivery unconfirmed. Your draft is still here. Check your connection and try again."
          return
        }
        generation++
        rows = latest.filter((q: Row) => q.opportunity_id !== null)
        refreshed = true
        if (dialog.open) render()
      }
      if (drafts.get(key)?.trim() === body) {
        drafts.delete(key)
        if (selected === key) input.value = ""
      }
      if (selected === key) status.textContent = "Sent to the lead."
      if (!refreshed)
        await sync().catch(() => {
          if (selected === key)
            status.textContent = "Sent to the lead. Reopen Q&A to refresh the conversation."
        })
    } finally {
      submit.disabled = false
    }
  }
  dialog.querySelector<HTMLButtonElement>("#qa-close")!.onclick = () => dialog.close()
  history.onclick = (e) => {
    const b = (e.target as Element).closest("button")
    if (b?.dataset.read)
      request("/ui/change", { type: "read_reply", request_id: Number(b.dataset.read) })
        .then(sync)
        .catch(report)
    if (b?.dataset.round) {
      dialog.close()
      open(b.dataset.round).catch(report)
    }
  }
  document.querySelector<HTMLButtonElement>("#qa-inbox")!.onclick = () => show()
  const choices = document.querySelectorAll<HTMLInputElement>("[data-alert]")
  for (const choice of choices) {
    const key = "alert-" + choice.dataset.alert
    choice.checked =
      localStorage.getItem(key) === "yes" ||
      (choice.dataset.alert === "qa" && localStorage.getItem(key) === null)
    choice.onchange = () => localStorage.setItem(key, choice.checked ? "yes" : "no")
  }
  alerts.hidden = !("Notification" in window)
  const alertLabel = () => {
    alerts.textContent =
      Notification.permission === "granted"
        ? "Desktop alerts enabled"
        : Notification.permission === "denied"
          ? "Desktop alerts blocked"
          : "Enable desktop alerts"
    alerts.disabled = Notification.permission !== "default"
  }
  if (!alerts.hidden) alertLabel()
  alerts.onclick = () => Notification.requestPermission().then(alertLabel).catch(report)
  sync().catch(report)
  let reconnect: ReturnType<typeof setTimeout>
  function connect() {
    const events = new EventSource("/ui/request-events")
    events.addEventListener("board", (event) => board(event.data))
    events.onmessage = () => sync().catch(report)
    events.onerror = () => {
      chat.connected(false)
      dialog.querySelector("small")!.textContent = "Reconnecting to live updates…"
      if (events.readyState === EventSource.CLOSED) {
        clearTimeout(reconnect)
        reconnect = setTimeout(connect, 5000)
      }
    }
    events.onopen = () => {
      chat.connected(true)
      dialog.querySelector("small")!.textContent = "Live replies while the tracker is open."
    }
  }
  connect()
  return show
}

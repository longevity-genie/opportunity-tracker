import { cap, esc } from "./forms"
import type { searchHistory } from "../src/searches"
type Page = ReturnType<typeof searchHistory>
type Search = Page["searches"][number]
type Source = Search["sources"][number]
const names: Record<string, string> = {
  http: "HTTP",
  headless: "Headless",
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  gmail: "Gmail",
  server: "Server",
  local: "Local",
  browser: "Chrome",
  service: "Service",
  laptop: "Laptop",
  browser_session: "Chrome",
  personal_connector: "Connector",
  public: "Server",
  blocked: "Access blocked",
  partial: "Only part of this source was checked",
  timeout: "The check timed out",
  session_expired: "Sign-in expired",
  login_wall: "Sign-in required",
  shell_only: "Page opened without its content",
}
export const sourceOutcome = (outcome: string) => (Object.hasOwn(names, outcome) ? names[outcome] : outcome)
const name = (s: string) => (Object.hasOwn(names, s) ? names[s] : cap(s.replaceAll("_", " ")))
const reader = (v: Source["visits"][number]) =>
  v.side === v.method ? name(v.side) : name(v.side) + " / " + name(v.method)
export function sourceLink(link: string, title: string) {
  const u = URL.parse(link)
  return u && ["https:", "http:"].includes(u.protocol) && !u.username && !u.password
    ? `<a href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">${esc(title)} ↗</a>`
    : esc(title)
}
function detail(s: Source, stamp: (at: string) => string) {
  const last = s.visits.at(-1)
  const status = last ? name(last.outcome) : "No recorded attempt"
  const pending = s.waitingFor
    ? " · Waiting for " + name(s.waitingFor)
    : s.status === "gave_up"
      ? " · Stopped"
      : ""
  return `<li class="search-problem"><div>${s.url ? sourceLink(s.url, s.title) : esc(s.title)}<strong>${esc(status + pending)}</strong></div>
 ${s.visits.map((v) => `<small>${esc(stamp(v.at))} · ${esc(reader(v))} · ${esc(name(v.outcome))}</small>`).join("")}</li>`
}
function render(search: Search, stamp: (at: string) => string) {
  const when = search.started ? esc(stamp(search.started)) : "Before batch tracking"
  if (search.connectors) {
    return `<section class="connector-report"><b>${when} · ${esc(name(search.side!))} report</b>
  <span>${search.attempted} sources queried</span>
  ${search.connectors.map((c) => `<div>${esc(name(c.connector))} · ${c.read} read · ${c.unverified} unverified · ${c.failed} failed</div>`).join("")}</section>`
  }
  const problems = search.sources.filter(
    (s) => s.visits.at(-1)?.outcome !== "ok" && (s.visits.length || s.status === "gave_up"),
  )
  const recovered = search.sources.filter(
    (s) => s.visits.at(-1)?.outcome === "ok" && s.visits.some((v) => v.outcome !== "ok"),
  )
  const routes = new Map<string, Map<string, string>>()
  for (const s of search.sources)
    for (const v of s.visits) {
      const label = reader(v)
      const latest = routes.get(label) ?? new Map()
      latest.set(s.id, v.outcome)
      routes.set(label, latest)
    }
  const breakdown = Array.from(routes.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, results]) => {
      const outcomes = Array.from(results.values())
      const count = (v: string) => outcomes.filter((x) => x === v).length
      return `<span>${esc(k)} · ${outcomes.length} checked · ${count("partial")} partial · ${outcomes.length - count("ok") - count("partial")} failed</span>`
    })
    .join("")
  const title = search.kind === "earlier" ? when : when + " · " + cap(search.kind) + " #" + search.id
  return `<details class="search-batch"><summary><b>${title}</b><span>${search.attempted} of ${search.queued} attempted · ${search.ok} OK · ${search.partial} partial · ${search.failed} failed · ${search.waiting} pending</span></summary>
 ${search.kind === "earlier" ? "<small>Latest job per source. Only retained attempts are available. Original search boundaries are unknown.</small>" : ""}
 <div class="search-routes">${breakdown}</div>
 ${problems.length ? `<ul>${problems.map((s) => detail(s, stamp)).join("")}</ul>` : ""}
 ${recovered.length ? `<details><summary>Recovered after retry (${recovered.length})</summary><ul>${recovered.map((s) => detail(s, stamp)).join("")}</ul></details>` : ""}
 </details>`
}

export function searches(
  root: HTMLElement,
  request: (path: string) => Promise<Page>,
  stamp: (at: string) => string,
) {
  const list = document.createElement("div")
  const more = document.createElement("button")
  root.innerHTML =
    "<h3>Search history</h3><small>Each batch counts a source once. Expand it for failures and retries by reader. Pending includes retries.</small>"
  root.append(list, more)
  let before: number | null = null
  const load = async () => {
    more.disabled = true
    more.textContent = "Loading…"
    try {
      const page = await request("/ui/searches" + (before === null ? "" : "?before=" + before))
      if (!root.isConnected) return
      list.insertAdjacentHTML(
        "beforeend",
        page.searches.map((s) => render(s, stamp)).join("") || "<p>No searches recorded.</p>",
      )
      before = page.before
      more.hidden = before === null
      more.textContent = "Older searches"
    } catch {
      more.textContent = "History unavailable · Retry"
    } finally {
      more.disabled = false
    }
  }
  more.onclick = load
  void load()
}

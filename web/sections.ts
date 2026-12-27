import { applicantLabel, applicantKinds, cadences, pendingStage, type Applicant } from "../src/opportunity"
import {
  esc,
  cap,
  editProfile,
  profileInfo,
  editSource,
  editProposal,
  option,
  type Data,
  type Row,
} from "./forms"

const groups: [string, string[]][] = [
  ["Waiting for a result", ["submitted", "waitlisted"]],
  ["In preparation", ["draft", "in_review", "ready"]],
  ["Won or accepted", ["accepted"]],
  ["Not selected", ["rejected"]],
  ["Withdrawn", ["withdrawn"]],
]
const resultDate = (p: Row): string => p.decision_to ?? p.decision_from ?? "9999"
// Every application by where it stands: the nearest result first while waiting, the newest first once decided.
export function applicationGroups(proposals: Row[]) {
  return groups
    .map(([title, stages]) => ({
      title,
      items: proposals
        .filter((p) => stages.includes(p.status))
        .sort((a, b) =>
          title === groups[0][0]
            ? resultDate(a).localeCompare(resultDate(b)) || a.title.localeCompare(b.title)
            : (b.submitted ?? "").localeCompare(a.submitted ?? "") || a.title.localeCompare(b.title),
        ),
    }))
    .filter((g) => g.items.length)
}
function resultLine(p: Row) {
  if (!pendingStage(p.status) || !(p.decision_from || p.decision_to)) return ""
  const span = [...new Set([p.decision_from, p.decision_to].filter(Boolean))].join(" to ")
  // The day as the person reading sees it, not in UTC.
  const late = resultDate(p) < new Date().toLocaleDateString("sv")
  return (late ? "Result was due " : p.decision_from ? "Result expected " : "Result expected by ") + span
}

export function proposalCards(data: Data, id?: string, list = data.proposals) {
  return list
    .filter((p) => !id || p.opportunity_id === id)
    .map((p) => {
      const r = data.rows.find((r) => r.id === p.opportunity_id)
      return `<div class="proposal entry" data-stage="${p.status}">
 ${id ? "" : `<button class="link" data-detail="${esc(p.opportunity_id)}">${esc(r?.title)} ↗</button>`}
 <div class="line"><h3>${esc(p.title)}</h3><span class="badge ${p.status}">${cap(p.status)}</span></div>
 <small>${esc(p.applicants.map(applicantLabel).join(", ") || "Unassigned")}</small>
 ${p.notes ? `<p>${esc(p.notes)}</p>` : ""}
 <div class="docs">${p.drafts.map((d: Row) => `<a href="${esc(d.url)}" rel="noreferrer" target="_blank">${esc(d.label)} ↗</a>`).join("")}</div>
 <div class="line"><small>${esc([p.submitted ? "Submitted " + p.submitted : "", resultLine(p), pendingStage(p.status) && p.next_check ? "Next check " + p.next_check : ""].filter(Boolean).join(" · "))}</small><button data-proposal="${p.id}">Edit application</button></div></div>`
    })
    .join("")
}
const applications = { group: "", search: "" }
export function otherPage(page: string, root: HTMLElement, data: Data, save: (v: Row) => Promise<unknown>) {
  if (page === "directory") {
    root.innerHTML = `<div class="line"><p>Optional profiles help match people and groups to opportunities.</p><button class="primary" data-person="">+ Add entry</button></div>
   <div class="directory">${data.directory
     .map(
       (
         p,
       ) => `<section class="entry"><div class="line"><small>${applicantKinds[p.kind]}</small><button data-person="${p.id}">Edit</button></div><h3>${esc(p.name)}</h3>
   <p>${esc(profileInfo(p, data))}</p>
   <div class="tags">${data.rubrics
     .filter((r) => p.rubrics.includes(r.id))
     .map((r) => `<span class="chip c4">${esc(r.title)}</span>`)
     .join("")}</div>
   <small>${esc(
     data.directory
       .filter((m) => m.groups.includes(p.id))
       .map((m) => m.name)
       .join(", "),
   )}</small></section>`,
     )
     .join("")}</div>`
    for (const btn of root.querySelectorAll<HTMLButtonElement>("[data-person]"))
      btn.onclick = () =>
        editProfile(
          data,
          save,
          data.directory.find((p) => p.id === btn.dataset.person),
        )
  } else if (page === "proposals") {
    const found = applicationGroups(data.proposals)
    const refused = data.rows.filter((r) => r.call_status === "passed" || r.call_status === "excluded")
    const sections = [
      ...found.map((g) => ({
        title: g.title,
        count: g.items.length,
        html: proposalCards(data, undefined, g.items),
      })),
      ...(refused.length
        ? [
            {
              title: "Turned down by us",
              count: refused.length,
              html: refused
                .map(
                  (r) =>
                    `<div class="proposal entry"><button class="link" data-detail="${esc(r.id)}">${esc(r.title)} ↗</button><p>${esc(r.declined_reason ?? r.condition ?? "No reason recorded")}</p></div>`,
                )
                .join(""),
            },
          ]
        : []),
    ]
    root.innerHTML = `<div class="application-tools"><input type="search" placeholder="Find an application, person or note…" aria-label="Find an application">
  <div class="tags"><button data-group="" aria-pressed="true">All</button>${sections.map((s) => `<button data-group="${esc(s.title)}" aria-pressed="false">${esc(s.title)} ${s.count}</button>`).join("")}</div></div>
  <div class="entry proposal-add"><select aria-label="Opportunity for new application"><option value="">Choose an opportunity…</option>${data.rows.map((r) => option(r.id, r.title)).join("")}</select><button class="primary" disabled>+ New application</button></div>
  ${sections.map((s) => `<section class="application-group" data-title="${esc(s.title)}"><h2>${esc(s.title)}</h2>${s.html}</section>`).join("") || "<p>No applications yet. Choose an opportunity above to start one.</p>"}`
    const select = root.querySelector("select")!,
      add = root.querySelector<HTMLButtonElement>(".proposal-add button")!,
      search = root.querySelector<HTMLInputElement>("input[type=search]")!
    const show = () => {
      const words = applications.search.toLowerCase()
      for (const b of root.querySelectorAll<HTMLElement>("[data-group]"))
        b.setAttribute("aria-pressed", String(b.dataset.group === applications.group))
      for (const s of root.querySelectorAll<HTMLElement>(".application-group")) {
        let seen = 0
        for (const c of s.querySelectorAll<HTMLElement>(".proposal")) {
          c.hidden = !c.textContent!.toLowerCase().includes(words)
          if (!c.hidden) seen++
        }
        s.hidden = !seen || (applications.group !== "" && s.dataset.title !== applications.group)
      }
    }
    // Kept while the page redraws after an edit; a group that emptied falls back to all.
    if (!sections.some((s) => s.title === applications.group)) applications.group = ""
    search.value = applications.search
    search.oninput = () => {
      applications.search = search.value
      show()
    }
    for (const b of root.querySelectorAll<HTMLElement>("[data-group]"))
      b.onclick = () => {
        applications.group = b.dataset.group!
        show()
      }
    show()
    select.onchange = () => (add.disabled = !select.value)
    add.onclick = () =>
      editProposal(
        data,
        data.rows.find((r) => r.id === select.value)!,
        save,
      )
  } else if (page === "sources") {
    root.innerHTML = `<div class="line"><p>${data.sources.length} sources · ${data.health.filter((s) => s.status === "open" || s.status === "leased").length} pending</p><button class="primary" id="new-source">+ Add source</button></div>
  <input type="search" placeholder="Find a source, channel or owner…" aria-label="Find a source">
  ${data.sources
    .map((entry) => {
      const s = entry.definition,
        h = data.health.find((x) => x.source_id === s.id)
      const status = s.paused
        ? "Paused"
        : h?.capability === "browser_session" && h.status === "open"
          ? "Waiting for Chrome · " + h.owner
          : (h?.gave_up_reason ?? cap(h?.status ?? "not due"))
      return `<div class="entry source-row"><div class="line"><h3>${esc(s.title ?? s.id)}</h3><b>${esc(status)}</b></div>
     <small>${esc([s.connector ?? s.kind, s.cadence, s.owner, s.account, h?.last_ok ? "Last verified " + h.last_ok.slice(0, 10) : "Awaiting first check", h?.last_outcome].filter(Boolean).join(" · "))}</small>
     <p>${esc(s.url)}</p><p>${esc([s.pull?.query, s.pull?.instructions].filter(Boolean).join(" · "))}</p>
     <div class="end"><button data-source="${esc(s.id)}">Edit</button>${s.paused ? "" : `<button data-queue="${esc(s.id)}">Queue check</button>`}</div></div>`
    })
    .join("")}`
    const search = root.querySelector("input")!
    search.oninput = () => {
      for (const r of root.querySelectorAll<HTMLElement>(".source-row"))
        r.hidden = !r.textContent?.toLowerCase().includes(search.value.toLowerCase())
    }
    root.querySelector<HTMLButtonElement>("#new-source")!.onclick = () => editSource(data, save)
    for (const btn of root.querySelectorAll<HTMLButtonElement>("[data-source]"))
      btn.onclick = () =>
        editSource(
          data,
          save,
          data.sources.find((s) => s.source_id === btn.dataset.source),
        )
  }
}

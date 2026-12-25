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

export function proposalCards(data: Data, id?: string) {
  return data.proposals
    .filter((p) => !id || p.opportunity_id === id)
    .map((p) => {
      const r = data.rows.find((r) => r.id === p.opportunity_id)
      return `<div class="proposal entry" data-stage="${p.status}">
 ${id ? "" : `<button class="link" data-detail="${esc(p.opportunity_id)}">${esc(r?.title)} ↗</button>`}
 <div class="line"><h3>${esc(p.title)}</h3><span class="badge ${p.status}">${cap(p.status)}</span></div>
 <small>${esc(p.applicants.map(applicantLabel).join(", ") || "Unassigned")}</small>
 <div class="docs">${p.drafts.map((d: Row) => `<a href="${esc(d.url)}" rel="noreferrer" target="_blank">${esc(d.label)} ↗</a>`).join("")}</div>
 <div class="line"><small>${esc([p.submitted ? "Submitted " + p.submitted : "", p.next_check ? "Next check " + p.next_check : "", p.decision_to ? "Decision by " + p.decision_to : ""].filter(Boolean).join(" · "))}</small><button data-proposal="${p.id}">Edit proposal</button></div></div>`
    })
    .join("")
}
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
    const pending = data.proposals.filter((p) => pendingStage(p.status))
    root.innerHTML = `<div class="line"><p>${data.proposals.length} proposals · ${pending.length} awaiting decisions</p></div>
  <div class="entry proposal-add"><select aria-label="Opportunity for new proposal"><option value="">Choose an opportunity…</option>${data.rows.map((r) => option(r.id, r.title)).join("")}</select><button class="primary" disabled>+ New proposal</button></div>${proposalCards(data)}`
    const select = root.querySelector("select")!,
      add = root.querySelector("button")!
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

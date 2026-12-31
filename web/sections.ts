import { sourceLink, sourceOutcome } from "./searches"
import { applicantLabel, applicantKinds, cadences, pendingStage, type Applicant } from "../src/opportunity"
import { esc, cap, editProfile, editSource, editProposal, option, type Data, type Row } from "./forms"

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
// Every call a new application can be for, expired ones included (a late report of a submission is normal):
// open calls first, then by title, each labelled "title · id" so two calls of one name stay apart.
export function applicationChoices(rows: Row[]) {
  return rows
    .toSorted((a, b) => Number(!!a.expired) - Number(!!b.expired) || a.title.localeCompare(b.title))
    .map((r) => ({ id: r.id as string, label: `${r.title} · ${r.id}`, closed: !!r.expired }))
}
// The call a typed or picked label names: its exact label, else its id, else the only title that matches.
export function chosenCall(rows: Row[], value: string) {
  const v = value.trim()
  if (!v) return undefined
  const exact = applicationChoices(rows).find((c) => c.label === v || c.id === v)
  if (exact) return rows.find((r) => r.id === exact.id)
  const same = rows.filter((r) => r.title.toLowerCase() === v.toLowerCase())
  return same.length === 1 ? same[0] : undefined
}
function resultLine(p: Row) {
  if (!pendingStage(p.status) || !(p.decision_from || p.decision_to)) return ""
  const span = [...new Set([p.decision_from, p.decision_to].filter(Boolean))].join(" to ")
  // The day as the person reading sees it, not in UTC.
  const late = resultDate(p) < today()
  return (late ? "Result was due " : p.decision_from ? "Result expected " : "Result expected by ") + span
}

const today = () => new Date().toLocaleDateString("sv")
function taskList(tasks: { task: string; due?: string; done?: boolean }[]) {
  const open = tasks.filter((t) => !t.done).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"))
  if (!tasks.length) return ""
  const line = (t: (typeof tasks)[number]) =>
    `<li>${esc(t.task)}${t.due ? ` <b>${t.due < today() ? "was due" : "due"} ${esc(t.due)}</b>` : ""}</li>`
  return `<p><b>To do</b> <small>${tasks.length - open.length} of ${tasks.length} done</small></p>${open.length ? `<ul>${open.map(line).join("")}</ul>` : ""}`
}
const basis: Record<string, string> = {
  receipt: "",
  reported: "reported, no receipt",
  not_recorded: "not recorded",
}
// Only what weakens a fact is worth saying: a receipt is the normal case.
function basisLines(p: Row) {
  return [
    p.submitted_basis && basis[p.submitted_basis] ? "Submission " + basis[p.submitted_basis] : "",
    p.outcome_basis && basis[p.outcome_basis] ? "Result " + basis[p.outcome_basis] : "",
  ]
}

const ring = '<circle cx="12" cy="12" r="9.5"/>'
const tick = '<path d="M4 12l5 5L20 6"/>'
const clock = ring + '<path d="M12 6v6l4 2"/>'
const stateIcons = {
  submitted: ["Submitted · Awaiting results", [tick, clock]],
  waitlisted: ["Waitlisted · Awaiting results", [clock]],
  rejected: ["Rejected", [ring + '<path d="M8 8l8 8m0-8l-8 8"/>']],
  accepted: ["Accepted", [ring + '<path d="M7 12l3 3 7-7"/>']],
  withdrawn: ["Withdrawn", ['<path d="M9 4L3 10l6 6M3 10h11q7 0 7 9"/>']],
} as const
export function applicationState(status: string) {
  if (!Object.hasOwn(stateIcons, status)) return ""
  const [label, icons] = stateIcons[status as keyof typeof stateIcons]
  const symbols = icons
    .map(
      (i) =>
        `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${i}</svg>`,
    )
    .join("")
  return `<span class="application-state state-${status}" role="img" aria-label="${label}" title="${label}">${symbols}</span>`
}
export function proposalCards(data: Data, id?: string, list = data.proposals) {
  return list
    .filter((p) => !id || p.opportunity_id === id)
    .map((p) => {
      const r = data.rows.find((r) => r.id === p.opportunity_id)
      return `<div class="proposal entry" data-stage="${p.status}">
 ${id ? "" : `<button class="link" data-detail="${esc(p.opportunity_id)}">${esc(r?.title)} ↗</button>`}
 <div class="line"><h3>${applicationState(p.status)}${esc(p.title)}</h3><span class="badge ${p.status}">${cap(p.status)}</span></div>
 <small>${esc(p.applicants.map(applicantLabel).join(", ") || "Unassigned")}</small>
 ${p.award ? `<p><b>Award:</b> ${esc(p.award)}</p>` : ""}${p.conditions ? `<p><b>Conditions:</b> ${esc(p.conditions)}</p>` : ""}
 ${taskList(p.tasks ?? [])}
 ${p.notes ? `<p>${linked(p.notes)}</p>` : ""}
 <div class="docs">${p.drafts.map((d: Row) => `<a href="${esc(d.url)}" rel="noreferrer" target="_blank">${esc(d.label)} ↗</a>`).join("")}</div>
 <div class="line"><small>${esc([p.submitted ? "Submitted " + p.submitted : "", ...basisLines(p), resultLine(p), pendingStage(p.status) && p.next_check ? "Next check " + p.next_check : ""].filter(Boolean).join(" · "))}</small><button data-proposal="${p.id}">Edit application</button></div></div>`
    })
    .join("")
}
const applications = { group: "", search: "" }
export function teamGroups<T extends { kind: string }>(directory: T[]) {
  const of = (...kinds: string[]) => directory.filter((p) => kinds.includes(p.kind))
  return [
    { title: "People", items: of("member") },
    { title: "Teams and projects", items: of("team") },
    { title: "Partners", items: of("organisation", "consortium") },
  ].filter((g) => g.items.length)
}
// What a person, project or partner has applied for, by where it stands.
export function applied(p: { id: string; kind: string; name: string }, proposals: Row[]) {
  const theirs = proposals.filter((x) =>
    x.applicants.some((a: Applicant) =>
      a.profile_id
        ? a.profile_id === p.id
        : a.kind === p.kind && a.name.toLowerCase() === p.name.toLowerCase(),
    ),
  )
  return applicationGroups(theirs).map((g) => `${g.items.length} ${g.title.toLowerCase()}`)
}
// Web addresses written in a note become links; everything else stays text.
export const linked = (text: string) =>
  text
    .split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:)])/)
    .map((x, i) =>
      i % 2
        ? `<a href="${esc(x)}" rel="noreferrer" target="_blank">${esc(x.replace(/^https?:\/\/(www\.)?/, ""))}</a>`
        : esc(x),
    )
    .join("")
const linkNames: Record<string, string> = {
  website: "Website",
  linkedin: "LinkedIn",
  github: "GitHub",
  scholar: "Google Scholar",
  orcid: "ORCID",
}
export function profileCard(p: Data["directory"][number], data: Data) {
  const names = (list: Data["directory"]) => esc(list.map((x) => x.name).join(", "))
  const members = data.directory.filter((m) => m.groups.includes(p.id))
  const groups = data.directory.filter((g) => p.groups.includes(g.id))
  const counts = applied(p, data.proposals)
  return `<section class="entry"><div class="line"><small>${applicantKinds[p.kind]}</small><button data-person="${p.id}">Edit</button></div><h3>${esc(p.name)}</h3>
   ${p.affiliation ? `<small>${esc(p.affiliation)}</small>` : ""}
   ${p.expertise ? `<p>${linked(p.expertise)}</p>` : ""}
   ${p.notes ? `<p class="muted">${linked(p.notes)}</p>` : ""}
   ${p.links?.length ? `<div class="docs">${p.links.map((l) => `<a href="${esc(l.url)}" rel="noreferrer" target="_blank">${esc(linkNames[l.kind] ?? URL.parse(l.url)?.hostname ?? "Link")} ↗</a>`).join("")}</div>` : ""}
   ${groups.length ? `<small>Works in: ${names(groups)}</small>` : ""}${members.length ? `<small>People: ${names(members)}</small>` : ""}
   <div class="tags">${data.rubrics
     .filter((r) => p.rubrics.includes(r.id))
     .map((r) => `<span class="chip c4">${esc(r.title)}</span>`)
     .join("")}</div>
   ${counts.length ? `<button class="link" data-page="proposals" data-applied="${esc(p.name)}">Applications: ${esc(counts.join(", "))}</button>` : ""}</section>`
}
export function otherPage(page: string, root: HTMLElement, data: Data, save: (v: Row) => Promise<unknown>) {
  if (page === "directory") {
    root.innerHTML = `<div class="line"><p>${data.directory.length ? "Who we are, what we work on, and what each has applied for." : "Add people, projects and partners to match them with opportunities."}</p><button class="primary" data-person="">+ Add entry</button></div>
   ${teamGroups(data.directory)
     .map(
       (g) =>
         `<section class="team-group"><h2>${g.title}</h2><div class="directory">${g.items.map((p) => profileCard(p, data)).join("")}</div></section>`,
     )
     .join("")}`
    for (const b of root.querySelectorAll<HTMLElement>("[data-applied]"))
      // The page's own click handler opens Applications next, already narrowed to this name.
      b.onclick = () => Object.assign(applications, { search: b.dataset.applied!, group: "" })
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
  <div class="entry proposal-add"><input type="search" list="application-calls" aria-label="Opportunity for new application" placeholder="Type to find the opportunity, closed ones included…"><datalist id="application-calls">${applicationChoices(
    data.rows,
  )
    .map((c) => `<option value="${esc(c.label)}">${c.closed ? "Deadline passed" : ""}</option>`)
    .join("")}</datalist><button class="primary" disabled>+ New application</button></div>
  ${sections.map((s) => `<section class="application-group" data-title="${esc(s.title)}"><h2>${esc(s.title)}</h2>${s.html}</section>`).join("") || "<p>No applications yet. Choose an opportunity above to start one.</p>"}`
    const select = root.querySelector<HTMLInputElement>(".proposal-add input")!,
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
    select.oninput = () => (add.disabled = !chosenCall(data.rows, select.value))
    add.onclick = () => {
      const call = chosenCall(data.rows, select.value)
      if (call) editProposal(data, call, save)
    }
  } else if (page === "sources") {
    const problems = new Set(
      data.health
        .filter((h) => (h.last_outcome && h.last_outcome !== "ok") || h.status === "gave_up")
        .map((h) => h.source_id),
    )
    const paused = data.sources.filter(({ definition: s }) => s.kind === "connector" && s.paused).length
    root.innerHTML = `<div class="line"><p>${data.sources.length} sources · ${data.health.filter((s) => s.status === "open" || s.status === "leased").length} pending${paused ? " · " + paused + " paused connector sources" : ""}</p><button class="primary" id="new-source">+ Add source</button></div>
  <section id="searches" class="entry"></section>
  <div class="line source-filters"><input type="search" placeholder="Find a source, channel or owner…" aria-label="Find a source">
  <button id="failed-only" aria-pressed="false">Failed or partial (${problems.size})</button></div>
  ${data.sources
    .map((entry) => {
      const s = entry.definition,
        h = data.health.find((x) => x.source_id === s.id)
      const status = s.paused
        ? "Paused"
        : h?.capability === "browser_session" && h.status === "open"
          ? "Waiting for Chrome · " + h.owner
          : h?.gave_up_reason
            ? sourceOutcome(h.gave_up_reason)
            : cap(h?.status ?? "not due")
      return `<div class="entry source-row"><div class="line"><h3>${esc(s.title ?? s.id)}</h3><b>${esc(status)}</b></div>
     <small>${esc([s.connector ?? s.kind, s.cadence, s.owner, s.account, h?.last_ok ? "Last verified " + h.last_ok.slice(0, 10) : h?.last_attempt ? "No complete check yet" : "Awaiting first check", h?.last_outcome && h.last_outcome !== h.gave_up_reason ? sourceOutcome(h.last_outcome) : ""].filter(Boolean).join(" · "))}</small>
     <p>${s.kind === "connector" ? esc(s.url) : sourceLink(s.url, s.url)}</p><p>${esc([s.pull?.query, s.pull?.instructions].filter(Boolean).join(" · "))}</p>
     <div class="end"><button data-source="${esc(s.id)}">Edit</button>${s.paused ? "" : `<button data-queue="${esc(s.id)}">Queue check</button>`}</div></div>`
    })
    .join("")}`
    const search = root.querySelector("input")!
    const failed = root.querySelector<HTMLButtonElement>("#failed-only")!
    const filter = () => {
      for (const r of root.querySelectorAll<HTMLElement>(".source-row"))
        r.hidden =
          (failed.ariaPressed === "true" &&
            !problems.has(r.querySelector<HTMLButtonElement>("[data-source]")!.dataset.source)) ||
          !r.textContent?.toLowerCase().includes(search.value.toLowerCase())
    }
    search.oninput = filter
    failed.onclick = () => {
      failed.ariaPressed = String(failed.ariaPressed !== "true")
      filter()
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

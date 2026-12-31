import {
  applicantKinds,
  applicantLabel,
  priorityLabel,
  policyLabels,
  factKeys,
  facts,
  stages,
  type Applicant,
} from "../src/opportunity"
import { esc, cap, options, option, levels, type Row, type Data } from "./forms"

export const names = (people: Applicant[]) => people.map((a) => a.name).join(", ")
export const priority = (n: number | null) =>
  `<span class="rank rank-${n ?? "unset"}">${priorityLabel(n)}</span>`
export function organiser(r: Row) {
  const url = URL.parse(r.link)
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password)
    return '<span class="muted">No usable link</span>'
  return `<a class="organiser" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(r.title)} in a new tab">${esc(r.link)}</a>`
}
function benefitText(value: string) {
  return value
    .split(/(\d+(?:[.,\u00a0\u202f ’']\d+)*)/)
    .map((part, i) => (i % 2 ? `<strong>${esc(part)}</strong>` : esc(part)))
    .join("")
}
export function links(v: string, renderText: (part: string) => string = esc) {
  return v
    .split(/(https?:\/\/[^\s<>"']+)/i)
    .map((part, i) => {
      if (i % 2 === 0) return renderText(part)
      let addr = part.replace(/[.,;]+$/, "")
      // Reports cite pages as "recipient (URL)". Keep parentheses belonging to the actual path.
      while (addr.endsWith(")") && addr.split(")").length > addr.split("(").length) addr = addr.slice(0, -1)
      const url = URL.parse(addr)
      return url && !url.username && !url.password
        ? `<a href="${esc(url.href)}" target="_blank" rel="noreferrer">${esc(addr)}</a>${esc(part.slice(addr.length))}`
        : esc(part)
    })
    .join("")
}
export function describe(r: Row, k: string) {
  if (k === "ai_policy") {
    const label = policyLabels[r.ai_policy_status as keyof typeof policyLabels]
    return [label, r.ai_policy].filter(Boolean).join(" · ")
  }
  return r[k]
}
// Highlight the organiser’s wording without inferring an eligibility verdict.
const cues: Partial<Record<string, RegExp>> = {
  benefit:
    /\b(up to|at most|at least|per (?:year|month|week|day|applicant|team|project)|cost sharing|matching funds|in[- ]kind|non[- ]cash|reimbursement)\b/gi,
  eligibility:
    /\b(must (?:not )?be (?:enrolled|registered|based)|must not|not (?:required|eligible|permitted)|students only|worldwide|mandatory|excluded|ineligible|on[- ]site|in person|full[- ]time|at least|only open to)\b/gi,
  expected_project:
    /\b(deliverables?|must (?:include|submit|provide)|proof of concept|prototype|final report|work samples?|portfolio)\b/gi,
  ai_policy: /\b(not (?:allowed|permitted|stated)|prohibited|disclosure required|proofreading only)\b/gi,
  previous_winners: /\b(20\d\d|19\d\d|shortlisted|finalists?|honou?rable mention)\b/gi,
}
function renderFact(key: string, value: string) {
  const cue = cues[key]
  const plain = key === "benefit" ? benefitText : esc
  if (!cue) return esc(value)
  return value
    .split(cue)
    .map((part, i) => (i % 2 ? `<span class="fact-keyword">${esc(part)}</span>` : plain(part)))
    .join("")
}

export function factContent(r: Row, key: string) {
  const value = describe(r, key)
  if (!value) return '<span class="muted">Not recorded</span>'
  const source = r[key + "_source"]
  const lines = value.trimEnd().split(/\r?\n/)
  const refs = []
  while (lines.length && /^(FAQ|Guide) — .+ https?:\/\/\S+$/i.test(lines.at(-1)!)) {
    refs.unshift(`<div class="field-reference">${links(lines.pop()!)}</div>`)
  }
  return (
    lines
      .map((line: string) => {
        const quote = /^Official wording — (“.+”)$/.exec(line)
        return quote
          ? `<span class="official-quote"><b>Official wording</b> — ${esc(quote[1])}</span>`
          : links(line, (part) => renderFact(key, part))
      })
      .join("\n") +
    (source ? `<small class="attribution">${links(source)}</small>` : "") +
    refs.join("")
  )
}
export function comparison(rows: Row[], deadline: (row: Row) => string) {
  const keys = ["eligibility", "expected_project", "ai_policy", "previous_winners"] as const
  return (
    rows
      .map(
        (r) => `<section class="compare-entry">
  <div class="line"><button class="link" data-detail="${esc(r.id)}">${esc(r.title)} ↗</button>${r.awaitingOnly ? "Awaiting decision" : priority(r.priority)}</div>
  ${organiser(r)}
  ${deadline(r)}
  <small>${[r.benefit && factContent(r, "benefit"), esc(names(r.applicants))].filter(Boolean).join(" · ")}</small>
  <div class="compare-fields">${keys.map((k) => `<div><b>${facts[k][0]}</b>${factContent(r, k)}</div>`).join("")}</div></section>`,
      )
      .join("") || '<p class="entry">No opportunities match these filters.</p>'
  )
}
function select(label: string, k: string, values: string) {
  return `<label>${label}<select name="${k}">${option("", "Any")}${values}</select></label>`
}
export function advanced(form: HTMLFormElement, data: Data, current = new FormData(form)) {
  const candidates: Applicant[] = [
    ...data.directory,
    ...data.rows.flatMap((r) => r.applicants),
    ...data.proposals.flatMap((p) => p.applicants),
  ]
  const labels = [...new Set(candidates.map(applicantLabel))].sort()
  const sources = [...new Set(data.rows.map((r) => r.found_via).filter(Boolean))]
  form.innerHTML = [
    select("Priority", "priority", option("unset", "Unset") + levels().replace(option("", "Unset"), "")),
    select(
      "Who applies",
      "person",
      option("unassigned", "Unassigned") + labels.map((l) => option(l, l)).join(""),
    ),
    select("Applicant type", "kind", options(applicantKinds)),
    select("AI policy", "policy", options(policyLabels) + option("unknown", "Not classified")),
    select(
      "Team eligibility",
      "fit",
      options({ eligible: "Eligible", not_eligible: "Likely not a match", unknown: "Unknown" }),
    ),
    select(
      "Proposal stage",
      "stage",
      option("empty", "No proposal") + stages.map((s) => option(s, cap(s))).join(""),
    ),
    select(
      "Deadline",
      "due",
      options({
        soon: "Within 14 days",
        window: "Within 21 days",
        expired: "Elapsed",
        unknown: "No exact date",
      }),
    ),
    '<label>Due from<input type="date" name="from"></label><label>Due through<input type="date" name="to"></label>',
    select("Missing information", "missing", factKeys.map((k) => option(k, facts[k][0])).join("")),
    select(
      "Source",
      "source",
      sources.map((k) => option(k, data.health.find((s) => s.source_id === k)?.title ?? k)).join(""),
    ),
    '<label>Eligibility contains<input name="eligibility" placeholder="Country, degree, role…"></label>',
    '<label>Expected project contains<input type="search" name="expected_project"></label>',
    '<label>Previous winners contains<input type="search" name="previous_winners"></label>',
    '<label>Opportunity title contains<input name="title" type="search" placeholder="Title…"></label>',
    '<label>Benefit contains<input name="benefit" type="search" placeholder="Amount, credit, grant…"></label>',
  ].join("")
  const priorities = form.querySelector<HTMLSelectElement>("[name=priority]")!
  priorities.multiple = true
  priorities.selectedIndex = -1
  for (const [key, value] of current) {
    if (key === "priority") {
      const option = [...priorities.options].find((o) => o.value === value)
      if (option) option.selected = true
      continue
    }
    const input = form.elements.namedItem(key)
    if (input instanceof HTMLInputElement || input instanceof HTMLSelectElement) input.value = String(value)
  }
}
export function predicate(data: Data, form: HTMLFormElement, q: string) {
  const formData = new FormData(form)
  const priorities = new Set(formData.getAll("priority").filter(Boolean))
  const f = Object.fromEntries(formData) as Record<string, string>
  const count = Object.values(f).filter(Boolean).length
  const button = document.querySelector<HTMLElement>("#filter-count")!
  button.textContent = count ? String(count) : ""
  const proposals = new Map<string, Row[]>()
  for (const p of data.proposals) {
    const list = proposals.get(p.opportunity_id) ?? []
    list.push(p)
    proposals.set(p.opportunity_id, list)
  }
  return {
    count,
    test: (r: Row) => {
      const items = proposals.get(r.id) ?? []
      if (
        priorities.size &&
        (r.awaitingOnly || !priorities.has(r.priority == null ? "unset" : String(r.priority)))
      )
        return false
      if (f.policy && (r.ai_policy_status ?? "unknown") !== f.policy) return false
      if (f.fit && (r.fit ?? "unknown") !== f.fit) return false
      for (const key of ["title", "benefit", "eligibility", "expected_project", "previous_winners"])
        if (f[key] && !r[key]?.toLowerCase().includes(f[key].trim().toLowerCase())) return false
      if ((f.source && f.source !== r.found_via) || (f.missing && describe(r, f.missing))) return false
      if (
        (f.from && (!r.deadline_date || r.deadline_date < f.from)) ||
        (f.to && (!r.deadline_date || r.deadline_date > f.to))
      )
        return false
      if (
        (f.due === "expired" && !r.expired) ||
        (f.due === "unknown" && r.deadline_date) ||
        (f.due === "window" && !r.urgent) ||
        (f.due === "soon" &&
          (!r.urgent || Date.parse(r.deadline_date) - Date.parse(data.today) >= 14 * 86400000))
      )
        return false
      if (f.stage === "empty" && items.length) return false
      const matching = f.stage && f.stage !== "empty" ? items.filter((p) => p.status === f.stage) : items
      if (f.stage && f.stage !== "empty" && !matching.length) return false
      const people: Applicant[] = [
        ...(f.stage && f.stage !== "empty" ? [] : r.applicants),
        ...matching.flatMap((p) => p.applicants),
      ]
      if (f.person === "unassigned" && people.length) return false
      if (
        (f.kind || (f.person && f.person !== "unassigned")) &&
        !people.some((a) => (!f.kind || a.kind === f.kind) && (!f.person || applicantLabel(a) === f.person))
      )
        return false
      return (
        !q ||
        [
          r.title,
          r.next_action,
          r.condition,
          r.fit_reason,
          r.link,
          ...factKeys.map((k) => describe(r, k)),
          names(people),
          ...items.map((p) => p.title),
          ...data.rubrics.filter((x) => r.rubrics.includes(x.id)).map((x) => x.title),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q)
      )
    },
  }
}

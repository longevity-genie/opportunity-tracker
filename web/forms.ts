import {
  applicantKinds,
  applicantLabel,
  priorities,
  policyLabels,
  factKeys,
  facts,
  stages,
  cadences,
  type Applicant,
  type Profile,
} from "../src/opportunity"
export type Row = Record<string, any>
export type Data = {
  revision: string
  today: string
  audience: { title: string; timezone: string }
  rows: Row[]
  questions: Row[]
  health: Row[]
  rubrics: { id: string; title: string }[]
  alerts: Row[]
  directory: Profile[]
  proposals: Row[]
  topics: Row[]
  sources: Row[]
}
export const esc = (v: unknown) =>
  String(v ?? "").replaceAll(
    /[<>&"']/g,
    (k) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[k]!,
  )
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1).replaceAll("_", " ")
export const option = (id: string, label: string, sel = "") =>
  `<option value="${esc(id)}" ${sel === id ? "selected" : ""}>${esc(label)}</option>`
export const options = (map: Record<string, string>, sel = "") =>
  Object.entries(map)
    .map(([k, v]) => option(k, v, sel))
    .join("")
export const levels = (v?: number) =>
  option("", "Unset") + priorities.map((p, i) => option(String(i), p, String(v))).join("")
const input = (label: string, key: string, value = "", type = "text", extra = "") =>
  `<label>${label}<input type="${type}" name="${key}" value="${esc(value)}" ${extra}></label>`
const area = (label: string, key: string, value = "", hint = "") =>
  `<label>${label}<textarea maxlength="4000" rows="2" name="${key}" placeholder="${esc(hint)}">${esc(value)}</textarea></label>`
const select = (label: string, key: string, content: string) =>
  `<label>${label}<select name="${key}">${content}</select></label>`
const choices = (list: readonly string[], v?: string) => list.map((x) => option(x, cap(x), v)).join("")
const pair = (a: string, b: string) => `<div class="pair">${a}${b}</div>`
const checkboxes = (
  title: string,
  key: string,
  list: { id: string; title: string }[],
  values: string[] = [],
) =>
  `<fieldset><legend>${title}</legend><div class="checks">${list.map((x) => `<label><input type="checkbox" name="${key}" value="${esc(x.id)}" ${values.includes(x.id) ? "checked" : ""}>${esc(x.title)}</label>`).join("")}</div></fieldset>`
export function descriptionInputs(r: Row = {}) {
  return factKeys
    .map(
      (k) =>
        (k === "ai_policy"
          ? select(
              "AI rules",
              "ai_policy_status",
              option("", "Not recorded") + options(policyLabels, r.ai_policy_status),
            )
          : "") + area(facts[k][0], k, r[k], facts[k][1]),
    )
    .join("")
}
export function profileInfo(p: Profile, data: Data) {
  return [
    p.affiliation,
    ...data.directory.filter((g) => p.groups.includes(g.id)).map((g) => g.name),
    p.expertise,
    p.notes,
  ]
    .filter(Boolean)
    .join(" · ")
}
const personRow = (a?: Applicant) =>
  `<div class="input-row"><select aria-label="Applicant type">${options(applicantKinds, a?.kind)}</select><input aria-label="Applicant name" maxlength="200" value="${esc(a?.name)}" placeholder="Enter a name"><button type="button" aria-label="Remove applicant">×</button></div>`
export function picker(
  container: HTMLElement,
  data: Data,
  assigned: Applicant[] = [],
  categories: string[] = [],
  legend = "Who applies",
) {
  const suggested = data.directory.filter((p) => p.rubrics.some((k) => categories.includes(k)))
  container.innerHTML = `<fieldset><legend>${esc(legend)}</legend><div class="people-rows"></div>
 <div class="picker-buttons"><button type="button" data-another>+ Applicant</button>${data.directory.length ? `<select aria-label="Choose from team directory"><option value="">From directory…</option>${data.directory.map((p) => option(p.id, applicantLabel(p))).join("")}</select>` : ""}</div>
 ${suggested.length ? `<div class="suggestions"><small>Suggested by category · verify eligibility</small>${suggested.map((p) => `<div><button type="button" data-pick="${p.id}">+ ${esc(p.name)}</button> <small>${esc(profileInfo(p, data))}</small></div>`).join("")}</div>` : ""}
 </fieldset>`
  const list = container.querySelector(".people-rows")!
  function add(a?: Applicant) {
    const blank = Array.from(list.querySelectorAll("input")).find((x) => !x.value.trim())
    if (a) {
      if (readPeople(container).some((x) => x.name === a.name && x.kind === a.kind)) return
      if (blank) {
        blank.value = a.name
        blank.parentElement!.querySelector("select")!.value = a.kind
        return
      }
    }
    list.insertAdjacentHTML("beforeend", personRow(a))
    const row = list.lastElementChild!
    row.querySelector("button")!.onclick = () => row.remove()
  }
  for (const a of assigned) add(a)
  if (!assigned.length) add()
  container.querySelector<HTMLButtonElement>("[data-another]")!.onclick = () => add()
  const choose = container.querySelector<HTMLSelectElement>(".picker-buttons select")
  if (choose)
    choose.onchange = () => {
      if (choose.value) add(data.directory.find((p) => p.id === choose.value))
      choose.value = ""
    }
  for (const btn of container.querySelectorAll<HTMLButtonElement>("[data-pick]"))
    btn.onclick = () => add(data.directory.find((p) => p.id === btn.dataset.pick))
  peopleData.set(container, data.directory)
}
const peopleData = new WeakMap<HTMLElement, Profile[]>()
export function readPeople(container: HTMLElement): Applicant[] {
  return Array.from(container.querySelectorAll(".input-row"))
    .map((row) => {
      const name = row.querySelector("input")!.value.trim(),
        kind = row.querySelector("select")!.value as Applicant["kind"]
      const profile = peopleData
        .get(container)
        ?.find((p) => p.kind === kind && p.name.toLowerCase() === name.toLowerCase())
      return { name: profile?.name ?? name, kind, profile_id: profile?.id }
    })
    .filter((a) => a.name)
}
type Save = (payload: Row) => Promise<unknown>
function editor(
  title: string,
  html: string,
  submit: (v: Record<string, string>, fd: FormData) => Promise<unknown>,
  action = "Save",
) {
  const dialog = document.querySelector<HTMLDialogElement>("#editor")!
  dialog.innerHTML = `<form><div class="line"><h2>${esc(title)}</h2><button type="button" data-dismiss aria-label="Close editor">×</button></div>${html}<p class="soon" role="alert"></p><div class="end"><button type="button" data-dismiss>Cancel</button><button class="primary">${esc(action)}</button></div></form>`
  dialog
    .querySelectorAll<HTMLButtonElement>("[data-dismiss]")
    .forEach((b) => (b.onclick = () => dialog.close()))
  const form = dialog.querySelector("form")!
  form.onsubmit = async (e) => {
    e.preventDefault()
    const b = form.querySelector<HTMLButtonElement>(".primary")!
    if (b.disabled) return
    b.disabled = true
    try {
      const fd = new FormData(form)
      const values = Object.fromEntries([...fd].filter(([, v]) => String(v).trim())) as Record<string, string>
      await submit(values, fd)
      dialog.close()
    } catch (e) {
      form.querySelector("[role=alert]")!.textContent = (e as Error).message
    } finally {
      b.disabled = false
    }
  }
  dialog.showModal()
  return form
}
export function editDetails(r: Row, save: Save) {
  editor("Edit call details", descriptionInputs(r), async (v) => {
    const fields = Object.fromEntries(
      [...factKeys, "ai_policy_status"]
        .filter((k) => (v[k] ?? null) !== (r[k] ?? null))
        .map((k) => [k, v[k] ?? null]),
    )
    if (Object.keys(fields).length) await save({ type: "details", id: r.id, version: r.version, fields })
  })
}
export function editProfile(data: Data, save: Save, p?: Profile) {
  const groups = data.directory.filter((a) => a.kind !== "member").map((a) => ({ id: a.id, title: a.name }))
  const form = editor(
    p ? "Edit directory entry" : "Add to directory",
    `
 ${pair(select("Type", "kind", options(applicantKinds, p?.kind)), input("Name", "name", p?.name, "text", "required maxlength=200"))}
 ${groups.length ? checkboxes("Memberships", "groups", groups, p?.groups) : ""}
 ${input("Affiliation or role", "affiliation", p?.affiliation)}
 ${area("Expertise", "expertise", p?.expertise, "Research areas, creative practice or capabilities")}
 ${area("Eligibility notes", "notes", p?.notes, "Host conditions, qualifications or unconfirmed requirements")}
 ${area("Links", "links", (p?.links ?? []).map((l: Row) => l.url).join("\n"), "One per line: site, LinkedIn, GitHub, Scholar, ORCID")}
 ${checkboxes("Suggest for these categories", "rubrics", data.rubrics, p?.rubrics)}
 <small>Only the name and type are required. The team and server worker can read this directory.</small>
 ${p ? '<button type="button" data-remove>Remove from directory</button>' : ""}`,
    async (v, fd) => {
      await save({
        type: "profile",
        ...v,
        id: p?.id,
        revision: p?.revision ?? 0,
        kind: p?.kind ?? v.kind,
        groups: kind.value === "member" ? fd.getAll("groups") : [],
        rubrics: fd.getAll("rubrics"),
        links: profileLinks(v.links ?? ""),
      })
    },
  )
  const kind = form.querySelector<HTMLSelectElement>("[name=kind]")!
  kind.disabled = !!p
  const groupList = form.querySelector("[name=groups]")?.closest("fieldset")
  const toggle = () => {
    if (groupList) groupList.hidden = kind.value !== "member"
  }
  kind.onchange = toggle
  toggle()
  if (p)
    form.querySelector<HTMLButtonElement>("[data-remove]")!.onclick = async () => {
      if (!confirm("Remove this directory entry? Existing applications keep the name.")) return
      try {
        await save({ type: "remove_profile", id: p.id, revision: p.revision })
        form.closest("dialog")!.close()
      } catch (e) {
        form.querySelector("[role=alert]")!.textContent = (e as Error).message
      }
    }
}
export function editTopic(data: Data, save: Save, kind = "direction", t?: Row) {
  kind = t?.kind ?? kind
  const linked = (k: string): string[] =>
    (t?.links ?? []).filter((l: Row) => l.kind === k).map((l: Row) => l.id)
  const others = (k: string) => data.topics.filter((x) => x.kind === k && x.id !== t?.id)
  const boxes = (title: string, key: string, list: Row[], values: string[]) =>
    list.length
      ? checkboxes(
          title,
          key,
          list.map((x) => ({ id: x.id, title: x.title ?? x.name })),
          values,
        )
      : ""
  const form = editor(
    (t ? "Edit " : "Add ") + kind,
    `${input("Title", "title", t?.title, "text", "required maxlength=300")}
 ${area("What it is", "summary", t?.summary, "Methods, materials and questions. An idea is matched on these words")}
 ${pair(input("Period", "period", t?.period, "text", 'maxlength=100 placeholder="2024 to now"'), input("Website or code", "url", t?.url, "url", 'placeholder="https://"'))}
 ${boxes("People and groups", "person", data.directory, linked("person"))}
 ${boxes("Directions", "topic", others("direction"), linked("topic"))}
 ${boxes("Projects", "topic", others("project"), linked("topic"))}
 ${boxes("Applications", "proposal", data.proposals, linked("proposal"))}
 ${checkboxes("Categories", "rubrics", data.rubrics, t?.rubrics)}
 ${t ? '<button type="button" data-remove>Remove</button>' : ""}`,
    (v, fd) =>
      save({
        type: "topic",
        id: t?.id,
        revision: t?.revision ?? 0,
        kind,
        title: v.title,
        summary: v.summary,
        period: v.period,
        url: v.url,
        rubrics: fd.getAll("rubrics"),
        // Calls are linked by the agents and have no list here, so an edit keeps them.
        links: [
          ...linked("opportunity").map((id) => ({ kind: "opportunity", id })),
          ...["person", "topic", "proposal"].flatMap((k) => fd.getAll(k).map((id) => ({ kind: k, id }))),
        ],
      }),
  )
  if (t)
    form.querySelector<HTMLButtonElement>("[data-remove]")!.onclick = async () => {
      if (!confirm("Remove this " + kind + "? People, calls and applications stay.")) return
      try {
        await save({ type: "remove_topic", id: t.id, revision: t.revision })
        form.closest("dialog")!.close()
      } catch (e) {
        form.querySelector("[role=alert]")!.textContent = (e as Error).message
      }
    }
}
// One address per line; its kind read from the host, else "other".
export function profileLinks(text: string) {
  const kinds: [RegExp, string][] = [
    [/(^|\.)linkedin\.com$/, "linkedin"],
    [/(^|\.)github\.com$/, "github"],
    [/^scholar\.google\./, "scholar"],
    [/(^|\.)orcid\.org$/, "orcid"],
  ]
  return text
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((url) => {
      const full = /^https?:\/\//.test(url) ? url : "https://" + url
      const host = URL.parse(full)?.hostname ?? ""
      return { kind: kinds.find(([re]) => re.test(host))?.[1] ?? "website", url: full }
    })
}
const basisLabels: Record<string, string> = {
  receipt: "Receipt or notice in hand",
  reported: "Reported by a person, no receipt",
  not_recorded: "Not recorded",
}
const basisChoices = (v?: string) =>
  Object.entries(basisLabels)
    .map(([k, l]) => option(k, l, v))
    .join("")
// "2027-03-01 [x] Interim report" per line: an optional due date, an optional done mark, the task.
export function parseTasks(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = /^(\d{4}-\d{2}-\d{2})?\s*(\[x\])?\s*(.*)$/i.exec(line)!
      return { task: m[3] || line, ...(m[1] ? { due: m[1] } : {}), ...(m[2] ? { done: true } : {}) }
    })
}
export function editProposal(data: Data, r: Row, save: Save, p?: Row) {
  const form = editor(
    p ? "Edit proposal" : "New proposal",
    `
 <small>${esc(r.title)}</small>
 ${input("Project or proposal title", "title", p?.title, "text", "required maxlength=300")}
 <div id="proposal-people"></div>
 ${pair(select("Proposal status", "status", choices(stages, p?.status)), input("Submitted on", "submitted", p?.submitted, "date"))}
 <fieldset><legend>Drafts and documents</legend><div id="drafts"></div><button type="button" id="more-drafts">+ Draft link</button></fieldset>
 ${input("Notification route", "channel", p?.channel)}
 ${area("Submission evidence", "receipt", p?.receipt, "Receipt reference or confirmation")}
 ${pair(input("Decision from", "decision_from", p?.decision_from, "date"), input("Decision by", "decision_to", p?.decision_to, "date"))}
 ${input("Next check", "next_check", p?.next_check, "date")}
 ${pair(
   select(
     "Submission known by",
     "submitted_basis",
     option("", "Not said", p?.submitted_basis ?? "") + basisChoices(p?.submitted_basis),
   ),
   select(
     "Result known by",
     "outcome_basis",
     option("", "Not said", p?.outcome_basis ?? "") + basisChoices(p?.outcome_basis),
   ),
 )}
 ${input("Award", "award", p?.award, "text", 'maxlength=300 placeholder="Amount and currency, if won"')}
 ${area("Conditions", "conditions", p?.conditions, "What the award requires")}
 ${area("Tasks due", "tasks", (p?.tasks ?? []).map((t: Row) => (t.due ? t.due + " " : "") + (t.done ? "[x] " : "") + t.task).join("\n"), "One per line: 2027-03-01 Interim report")}
 ${area("Notes", "notes", p?.notes, "Planned work or conflicting dates")}`,
    async (values) => {
      const drafts = Array.from(form.querySelectorAll(".draft-line"))
        .map((d) => ({
          label: d.querySelector<HTMLInputElement>("[data-label]")!.value.trim() || "Draft",
          url: d.querySelector<HTMLInputElement>("[data-url]")!.value.trim(),
        }))
        .filter((d) => d.url)
      await save({
        type: "proposal",
        id: r.id,
        proposal_id: p?.id,
        revision: p?.revision ?? 0,
        ...values,
        tasks: parseTasks(values.tasks ?? ""),
        applicants: readPeople(people),
        drafts,
      })
    },
  )
  const people = form.querySelector<HTMLElement>("#proposal-people")!
  picker(people, data, p?.applicants ?? r.applicants, r.rubrics)
  const drafts = form.querySelector("#drafts")!
  function add(d?: Row) {
    drafts.insertAdjacentHTML(
      "beforeend",
      `<div class="draft-line input-row"><input data-label aria-label="Document name" placeholder="Draft" value="${esc(d?.label)}"><input data-url type="url" aria-label="Document link" placeholder="https://docs.google.com/…" value="${esc(d?.url)}"><button type="button" aria-label="Remove link">×</button></div>`,
    )
    const row = drafts.lastElementChild!
    row.querySelector("button")!.onclick = () => row.remove()
  }
  if (p?.drafts.length) p.drafts.forEach(add)
  else add()
  form.querySelector<HTMLButtonElement>("#more-drafts")!.onclick = () => add()
}
export const preparing = (p: Row) => ["draft", "in_review", "ready"].includes(p.status)
// One submission per application, so people who apply separately each get their own.
export function recordSubmission(data: () => Data, r: Row, save: Save) {
  const own = () => data().proposals.filter((p) => p.opportunity_id === r.id)
  const drafts = own().filter(preparing)
  const people = (p: Row) => p.applicants.map((a: Applicant) => a.name).join(", ") || "Nobody named"
  const sent = own().filter((p) => !preparing(p))
  const form = editor(
    "Record a submission",
    `<small>${esc(r.title)}</small>
 ${sent.length ? `<div id="recorded"><small>Already recorded</small><ul>${sent.map((p) => `<li>${esc(people(p))} · ${esc(cap(p.status))}${p.submitted ? " " + esc(p.submitted) : ""}<br><small>${esc(p.title)}</small></li>`).join("")}</ul></div>` : ""}
 ${drafts.length ? select("Which application", "draft", drafts.map((p) => option(p.id, `${p.title} (${people(p)})`, drafts[0].id)).join("") + option("", "Another application", drafts[0].id)) : ""}
 <div id="submitters"></div>
 ${pair(input("Submitted on, if known", "submitted", "", "date", `max="${esc(data().today)}"`), input("Application title", "title", "", "text", 'maxlength=300 placeholder="Optional"'))}
 <details><summary class="more-planners">+ Someone else still plans to apply</summary><small>Each person gets a draft, and the call stays in Open.</small><div id="planners"></div></details>`,
    async (values) => {
      const applicants = readPeople(submitters)
      if (!recorded) {
        if (!applicants.length) throw new Error("Choose who submitted.")
        const p = own().find((x) => x.id === values.draft)
        if (values.draft && (!p || !preparing(p) || p.revision !== chosen()?.revision))
          throw new Error("This application changed. Close this form and check it before recording.")
        const names = applicants.map((a) => a.name).join(", ")
        const title =
          values.title ?? p?.title ?? (own().length ? `${r.title} — ${names}` : r.title).slice(0, 300)
        const same = own().find(
          (x) =>
            !preparing(x) &&
            x.title === title &&
            x.applicants.some((a: Applicant) =>
              applicants.some((b) => a.kind === b.kind && a.name.toLowerCase() === b.name.toLowerCase()),
            ),
        )
        const first = own().find(
          (x) =>
            !values.title &&
            !p &&
            !preparing(x) &&
            x.applicants.some((a: Applicant) =>
              applicants.some((b) => a.kind === b.kind && a.name.toLowerCase() === b.name.toLowerCase()),
            ),
        )
        if (same ?? first)
          throw new Error(
            `${people((same ?? first)!)} already has a recorded application. For a second one, enter its own title.`,
          )
        // The proposal endpoint replaces optional fields. Carry the entire draft forward.
        const kept = [
          "channel",
          "receipt",
          "decision_from",
          "decision_to",
          "next_check",
          "notes",
          "award",
          "conditions",
          "tasks",
        ]
        await save({
          ...Object.fromEntries(kept.filter((k) => p?.[k] != null).map((k) => [k, p![k]])),
          type: "proposal",
          id: r.id,
          proposal_id: p?.id,
          revision: p?.revision ?? 0,
          title,
          status: "submitted",
          submitted: values.submitted,
          submitted_basis: p?.submitted_basis || "reported",
          applicants,
          drafts: p?.drafts ?? [],
        })
        recorded = true
      }
      // A retry after a failure must not repeat what is already saved.
      for (const a of readPeople(planners)) {
        const key = a.kind + "/" + a.name.toLowerCase()
        if (planned.has(key)) continue
        await save({
          type: "proposal",
          id: r.id,
          revision: 0,
          title: `${r.title} — ${a.name}`.slice(0, 300),
          status: "draft",
          applicants: [a],
          drafts: [],
        })
        planned.add(key)
      }
    },
    "Record submission",
  )
  let recorded = false
  const planned = new Set<string>()
  const submitters = form.querySelector<HTMLElement>("#submitters")!
  const planners = form.querySelector<HTMLElement>("#planners")!
  const choice = form.querySelector<HTMLSelectElement>("[name=draft]")
  const chosen = () => drafts.find((p) => p.id === choice?.value)
  const fill = () =>
    picker(
      submitters,
      data(),
      chosen()?.applicants ?? (sent.length ? [] : r.applicants),
      r.rubrics,
      "Who submitted",
    )
  if (choice) choice.onchange = fill
  fill()
  picker(planners, data(), [], [], "Who plans to apply")
}
export function editSource(data: Data, save: Save, entry?: Row) {
  const s = entry?.definition ?? {},
    p = s.pull ?? {}
  const form = editor(
    entry ? "Edit source" : "Add source",
    `
 ${pair(input("Source name", "title", s.title, "text", "required"), input("Stable ID", "id", s.id, "text", entry ? "readonly" : "required placeholder=research-mail"))}
 ${pair(select("Access", "kind", options({ public: "Public web", discovery: "Discovery list", login: "Local Chrome", connector: "Server connector" }, s.kind)), select("Frequency", "cadence", choices(cadences, s.cadence ?? "weekly")))}
 ${input("Source URL or connector target", "url", s.url, "text", entry ? "readonly" : "required")}
 <small id="target-help"></small>
 <div class="pair"><label data-for="connector">Connector<input name="connector" list="connectors" value="${esc(s.connector)}"><datalist id="connectors"><option value="gmail"><option value="whatsapp"><option value="telegram"><option value="sheet"></datalist></label>
 ${input("Account label", "account", s.account)}</div>
 <div data-for="login">${input("Paired Chrome client", "read_by", s.kind === "login" ? s.read_by : "laptop")}</div>
 <div data-for="public discovery">${input("Fallback Chrome client", "fallback", s.fallback)}</div>
 ${pair(input("Search query or selector", "query", p.query), input("Topic ID", "topic", p.topic))}
 ${area("How to read this source", "instructions", p.instructions, "Pages to inspect, pagination and verification rules")}
 ${pair(select("Checkpoint", "cursor_type", choices(["none", "message_id", "timestamp", "page"], p.cursor_type)), input("Initial boundary", "initial_cursor", p.initial_cursor))}
 ${pair(input("Minimum items for a complete read", "min_items", p.min_items, "number", "min=0"), select("Allowed evidence", "may_leave", choices(["facts", "facts+excerpt", "full"], s.may_leave)))}
 ${area("Alternate URLs", "alternate_urls", s.alternate_urls?.join("\n"), "One URL per line")}
 ${input("Responsible team", "owner", s.owner)}${area("Why monitor this source?", "rationale", s.rationale)}
 ${checkboxes("Categories", "rubrics", data.rubrics, s.rubrics)}
 <label class="inline"><input name="exclude_own_reports" type="checkbox" ${p.exclude_own_reports !== false ? "checked" : ""}>Exclude our own reports</label>
 <label class="inline"><input name="paused" type="checkbox" ${s.paused ? "checked" : ""}>Pause monitoring</label>
 <small>Use account labels and stable IDs only. Keep credentials in the connector. Saving a configured source creates a dashboard override.</small>`,
    async (v, fd) => {
      const {
        instructions,
        query,
        topic,
        cursor_type,
        initial_cursor,
        min_items,
        exclude_own_reports,
        paused,
        alternate_urls,
        connector,
        fallback,
        read_by,
        ...rest
      } = v
      if (!fd.getAll("rubrics").length) throw new Error("Choose at least one category.")
      await save({
        type: "source",
        revision: entry?.revision ?? 0,
        definition: {
          ...rest,
          connector: v.kind === "connector" ? connector : undefined,
          read_by: v.kind === "login" ? read_by : "server",
          fallback: ["public", "discovery"].includes(v.kind) ? fallback : undefined,
          paused: !!paused,
          discovered: s.discovered ?? data.today,
          alternate_urls: alternate_urls
            ?.split("\n")
            .map((x) => x.trim())
            .filter(Boolean),
          rubrics: fd.getAll("rubrics"),
          pull: {
            instructions,
            query,
            topic,
            cursor_type,
            initial_cursor,
            min_items: min_items ? Number(min_items) : undefined,
            exclude_own_reports: !!exclude_own_reports,
          },
        },
      })
    },
  )
  const kind = form.querySelector<HTMLSelectElement>("[name=kind]")!
  const toggle = () => {
    for (const item of form.querySelectorAll<HTMLElement>("[data-for]"))
      item.hidden = !item.dataset.for!.split(" ").includes(kind.value)
    form.querySelector("#target-help")!.textContent =
      kind.value === "connector"
        ? "Use a unique target such as gmail:label:grants, whatsapp:<group JID> or telegram:<chat>/<topic>."
        : "Use the organiser’s full web address."
  }
  kind.onchange = toggle
  toggle()
}

import { deadlineHtml, refreshCountdowns } from "./deadline"
import { landing, invitePanel } from "./access"
import { requestInbox } from "./requests"
import { factKeys, facts, applicantLabel, pendingStage, type Applicant } from "../src/opportunity"
import {
  picker,
  readPeople,
  descriptionInputs,
  editDetails,
  editProposal,
  levels,
  esc,
  cap,
  option,
  type Data,
  type Row,
} from "./forms"
import { comparison, predicate, priority, names, factContent, organiser, advanced } from "./board"
import {
  multiButton,
  choices,
  setChoices,
  headerFilters,
  assignApplicants,
  columnPicker,
} from "./table-controls"
import { applicationState, proposalCards, otherPage } from "./sections"
import { searches } from "./searches"
import { directionsPage } from "./directions"
import {
  TabulatorFull as Tabulator,
  type CellComponent,
  type RowComponent,
  type ColumnDefinition,
} from "tabulator-tables"
import {
  createElement,
  createIcons,
  Compass,
  Users,
  SlidersHorizontal,
  Columns2,
  Table2,
  MessageCircleQuestion,
  Radio,
  Plus,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  Layers,
  CircleDot,
  X,
  Star,
  MessageSquare,
  ArrowUpRight,
  CalendarDays,
  Inbox,
  Send,
  MapPin,
  Check,
  Clock3,
  Bookmark,
  FileText,
  ExternalLink,
  ArrowRight,
  Trash,
  RotateCcw,
  Ban,
} from "lucide"
const icons = {
  Compass,
  Users,
  SlidersHorizontal,
  Columns2,
  Table2,
  MessageCircleQuestion,
  Radio,
  Plus,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  Layers,
  CircleDot,
  X,
  Star,
  MessageSquare,
  ArrowUpRight,
  CalendarDays,
  Inbox,
  Send,
  MapPin,
  Check,
  Clock3,
  Bookmark,
  FileText,
  ExternalLink,
  ArrowRight,
  Trash,
  RotateCcw,
  Ban,
}
const paint = () => createIcons({ icons, attrs: { "aria-hidden": "true", "stroke-width": 1.8 } })
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
// Render icons inside Tabulator formatters as rows enter the virtual viewport.
const svg = new Map<string, string>()
function icon(name: string) {
  if (!svg.has(name)) {
    const key = name
      .split("-")
      .map((x) => x[0].toUpperCase() + x.slice(1))
      .join("") as keyof typeof icons
    svg.set(name, createElement(icons[key], { "aria-hidden": "true", "stroke-width": 1.8 }).outerHTML)
  }
  return svg.get(name)!
}
const username = (s: string) => s.split("#")[0]
const statuses = [
  "new",
  "conditional",
  "applying",
  "submitted",
  "accepted",
  "rejected",
  "withdrawn",
  "passed",
  "excluded",
]
let data: Data,
  table: Tabulator,
  page = "board",
  view = "open",
  visible: Row[] = [],
  cursor = -1,
  selected = "",
  loaded = false
const dialog = $<HTMLDialogElement>("#drawer"),
  create = $<HTMLDialogElement>("#create")
const search = $<HTMLInputElement>("#query"),
  status = $<HTMLSelectElement>("#status"),
  category = $<HTMLSelectElement>("#rubric")
const filters = $<HTMLFormElement>("#filters")
let comparing = false,
  guest = false
const rubric = (r: Row) =>
  r.rubrics.map((id: string) => data.rubrics.find((x) => x.id === id)?.title ?? id).join(", ")
function stamp(s: string) {
  return new Date(s).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: data.audience.timezone,
  })
}
function deadline(r: Row) {
  return deadlineHtml(r, data.audience.timezone)
}
function star(r: Row) {
  const action = r.saved ? "Unsave" : "Save"
  return `<button class="icon star ${r.saved ? "saved" : ""}" aria-pressed="${r.saved}" aria-label="${action} ${esc(r.title)}" title="${action}">${icon("star")}</button>`
}
const removed = (r: Row) => ["passed", "excluded"].includes(r.status)
const removable = (r: Row) =>
  ["new", "conditional", "applying"].includes(r.call_status ?? r.status) &&
  ["new", "conditional", "applying"].includes(r.status)
const picks = new Map<string, number>()
let anchor = "",
  busy = false
function pickBox(r: Row) {
  return `<input class="pick-row" type="checkbox" aria-label="Select ${esc(r.title)}" ${picks.has(r.id) ? "checked" : ""}>`
}
function pickHeader() {
  return '<input type="checkbox" class="pick-all" aria-label="Select all matching opportunities" title="Select all matching opportunities">'
}
function pickedRows() {
  return visible.filter((r) => picks.has(r.id))
}
function syncPicks() {
  const rows = pickedRows(),
    hidden = picks.size - rows.length
  $("#selection").hidden = !picks.size
  const stale = rows.some((r) => picks.get(r.id) !== r.activity)
  $("#selection-count").textContent =
    picks.size +
    " selected" +
    (hidden ? " · " + hidden + " hidden" : "") +
    (stale ? " · Changes detected. Reselect changed rows." : "")
  for (const box of document.querySelectorAll<HTMLInputElement>(".pick-all")) {
    box.checked = !!visible.length && rows.length === visible.length
    box.indeterminate = !!rows.length && !box.checked
    box.disabled = busy || !visible.length
  }
  for (const el of document.querySelectorAll<HTMLButtonElement>("#selection [data-bulk]")) {
    const key = el.dataset.bulk!
    const shared = !["save", "unsave"].includes(key)
    el.hidden =
      (shared && guest) ||
      (key === "submit" && !rows.every(canSubmit)) ||
      (key === "remove" && !rows.every(removable)) ||
      (key === "restore" && !rows.every(removed))
    el.disabled = busy || !rows.length || !!hidden || (shared && stale)
  }
  if (loaded)
    for (const row of table.getRows("visible")) {
      const r = row.getData()
      const input = row.getElement().querySelector<HTMLInputElement>(".pick-row")
      if (input) input.checked = picks.has(r.id)
      row.getElement().classList.toggle("picked", picks.has(r.id))
    }
}
function selectRows(rows: Row[], checked: boolean) {
  for (const r of rows)
    if (checked) picks.set(r.id, r.activity)
    else picks.delete(r.id)
  syncPicks()
}
function clearPicks() {
  anchor = ""
  picks.clear()
  syncPicks()
  if (comparing) filter()
}
function enableSelection() {
  $("#table").addEventListener("click", (event) => {
    const input = event.target as HTMLInputElement
    if (input.matches(".pick-all")) {
      anchor = ""
      selectRows(visible, input.checked)
    } else if (input.matches(".pick-row")) {
      const ordered = table.getRows("active").map((row) => row.getData())
      const row = table
        .getRows("visible")
        .find((r) => r.getElement().contains(input))
        ?.getData()
      if (!row) return
      const start = ordered.findIndex((r) => r.id === anchor),
        end = ordered.findIndex((r) => r.id === row.id)
      selectRows(
        (event as MouseEvent).shiftKey && start >= 0 && end >= 0
          ? ordered.slice(Math.min(start, end), Math.max(start, end) + 1)
          : [row],
        input.checked,
      )
      anchor = row.id
    }
  })
  $("#clear-selected").onclick = clearPicks
  $("#selected-priority").innerHTML =
    option("", "Set priority…") + option("unset", "Unset") + levels().replace(option("", "Unset"), "")
  $("#selection").addEventListener("change", (e) => {
    const select = e.target as HTMLSelectElement
    if (select.value) run(() => bulk("priority", select.value))
    select.value = ""
  })
  $("#selection").addEventListener("click", (e) => {
    const action = (e.target as Element).closest("button")?.dataset.bulk
    if (action) run(() => bulk(action))
  })
}
async function bulk(action: string, level?: string) {
  const items = pickedRows().map((r) => ({ id: r.id, activity: picks.get(r.id) }))
  if (busy || !items.length || items.length !== picks.size) return
  if (action === "submit") return recordSubmission(pickedRows())
  const reason =
    action === "remove"
      ? prompt(`Move ${items.length} selected opportunities to Removed for the team? Optional reason:`)
      : ""
  if (reason === null) return
  busy = true
  syncPicks()
  try {
    await request("/ui/selection", {
      action,
      items,
      reason: reason || undefined,
      priority: level === "unset" ? null : level ? Number(level) : undefined,
    })
    picks.clear()
    anchor = ""
    if (comparing) $("#compare").click()
    await refresh()
    notice(`${items.length} opportunities updated`)
  } finally {
    busy = false
    syncPicks()
  }
}

const preparing = (p: Row) => ["draft", "in_review", "ready"].includes(p.status)
function canSubmit(r: Row) {
  if (guest || !["new", "conditional", "applying", "submitted"].includes(r.call_status ?? r.status))
    return false
  return inPreparation.has(r.id) || (removable(r) && !data.proposals.some((p) => p.opportunity_id === r.id))
}
const submitting = new Set<string>()
function recordSubmission(rows: Row[]) {
  if (!rows.every(canSubmit)) return
  const targets = rows.flatMap((r) => {
    const drafts = data.proposals.filter((p) => p.opportunity_id === r.id && preparing(p))
    return (drafts.length ? drafts : [undefined]).map((p) => ({ r, p }))
  })
  function open({ r, p }: (typeof targets)[number]) {
    if (submitting.has(r.id)) return
    run(async () => {
      submitting.add(r.id)
      try {
        const current = data.rows.find((row) => row.id === r.id)
        if (!current || current.activity !== r.activity || !canSubmit(current))
          throw new Error("This opportunity changed. Check the latest application before recording it.")
        // The proposal endpoint replaces optional fields. Carry the entire draft forward.
        const details = Object.fromEntries(
          [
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
            .filter((k) => p?.[k] != null)
            .map((k) => [k, p![k]]),
        )
        await change({
          type: "proposal",
          id: r.id,
          proposal_id: p?.id,
          revision: p?.revision ?? 0,
          title: p?.title ?? r.title,
          status: "submitted",
          submitted_basis: p?.submitted_basis || "reported",
          applicants: p?.applicants ?? r.applicants ?? [],
          drafts: p?.drafts ?? [],
          ...details,
        })
        picks.delete(r.id)
        syncPicks()
        notice("Submission recorded · Edit details in Applications")
      } finally {
        submitting.delete(r.id)
      }
    })
  }
  if (targets.length === 1) return open(targets[0])
  const chooser = $<HTMLDialogElement>("#editor")
  chooser.innerHTML = `<form method="dialog"><h2>Which application did you submit?</h2>
  ${targets.map(({ r, p }, i) => `<button type="button" data-target-index="${i}">${esc(r.title)}${p ? " — " + esc(p.title) : ""}</button>`).join("")}
  <button>Cancel</button></form>`
  chooser.querySelectorAll<HTMLButtonElement>("[data-target-index]").forEach((button, i) => {
    button.onclick = () => {
      chooser.close()
      open(targets[i])
    }
  })
  chooser.showModal()
}

function rowActions(r: Row) {
  if (guest) return `<div class="row-actions">${pickBox(r)}${star(r)}</div>`
  const button = removed(r)
    ? `<button class="restore-call" aria-label="Restore ${esc(r.title)}" title="Restore to the board">${icon("rotate-ccw")}Restore</button>`
    : removable(r)
      ? `<button class="icon remove-call" aria-label="Remove ${esc(r.title)}" title="Move to Removed">${icon("trash")}</button>`
      : ""
  const submit = canSubmit(r)
    ? `<button class="icon submit-call" title="Mark as submitted" aria-label="Mark ${esc(r.title)} as submitted">${icon("send")}</button>`
    : ""
  return `<div class="row-actions">${pickBox(r)}${star(r)}${submit}${button}</div>`
}
async function toggleRemoved(r: Row, inDrawer = false) {
  const restore = removed(r)
  if (!restore && !removable(r)) return
  const reason = restore
    ? ""
    : prompt(`Move “${r.title}” to Removed for the team? Enter an optional reason.`, r.declined_reason ?? "")
  if (reason === null) return
  await tracking(
    r,
    restore ? { status: "new" } : { status: "excluded", declined_reason: reason.trim() || null },
  )
  if (inDrawer) await openDetail(r.id)
  notice(restore ? "Restored" : "Moved to Removed")
}
function fitWarning(r: Row) {
  if (r.fit !== "not_eligible") return ""
  return `<div class="fit-warning"><strong>Likely not a match</strong>${esc(r.fit_reason ?? "")}</div>`
}
function badge(r: Row) {
  const status = r.call_status ?? r.status
  const from =
    r.status_source === "proposals"
      ? ` title="From its proposals; the team's own status is ${cap(r.status)}"`
      : ""
  return `<span class="badge ${status}"${from}><em></em>${cap(status)}${r.status_source === "proposals" ? " ·" : ""}</span>`
}
function label(r: Row) {
  const ix = data.rubrics.findIndex((x) => x.id === r.rubrics[0])
  return `<span class="chip c${ix % 7}" title="${esc(rubric(r))}">${esc(rubric(r))}</span>`
}
let timeout: ReturnType<typeof setTimeout>
const box = $("#notice")
function notice(s: string) {
  box.textContent = s
  box.hidden = false
  if (dialog.open || create.open) (dialog.open ? dialog : create).append(box)
  else document.body.append(box)
  clearTimeout(timeout)
  timeout = setTimeout(() => (box.hidden = true), 4500)
}
async function request(path: string, body?: unknown) {
  const r = await fetch(
    path,
    body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : {},
  )
  if (r.status === 401) {
    if (!document.querySelector("#qa[open]")) location.reload()
    throw new Error("Sign in again before continuing.")
  }
  const result = await r.json().catch(() => null)
  if (result === null) throw new Error("The tracker did not return a complete response. Please try again.")
  if (!r.ok) throw new Error(result.error ?? "Request failed")
  return result
}
function run(fn: () => Promise<unknown>) {
  fn().catch((e) => notice(e.message))
}
async function change(body: Row) {
  const result = await request("/ui/change", body)
  await refresh()
  return result
}
const narrow = matchMedia("(max-width:760px)")
const inPreparation = new Set<string>()
const tabs = [
  [
    "open",
    "Open",
    "inbox",
    (r: Row) =>
      !["passed", "excluded", "rejected", "withdrawn", "accepted"].includes(r.call_status ?? r.status) &&
      !r.awaitingOnly &&
      (!r.expired || (r.call_status ?? r.status) === "applying" || inPreparation.has(r.id)),
  ],
  ["all", "All opportunities", "layers", (_: Row) => true],
  [
    "completed",
    "Completed",
    "check",
    (r: Row) => ["accepted", "rejected", "withdrawn"].includes(r.call_status ?? r.status),
  ],
  ["bin", "Removed", "trash", (r: Row) => ["passed", "excluded"].includes(r.call_status ?? r.status)],
  ["urgent", "Due soon", "clock-3", (r: Row) => r.urgent],
  ["saved", "Saved", "star", (r: Row) => r.saved],
  ["submitted", "Submitted", "send", (r: Row) => r.awaiting_decision],
] as const
function updateTabs() {
  $("#views").innerHTML = tabs
    .map(
      ([key, title, symbol, filter]) =>
        `<button data-view="${key}" aria-pressed="${view === key}" ${key === "urgent" ? 'title="Actionable in the next 21 days"' : key === "open" ? 'title="Open calls and unfinished applications, including those past deadline"' : ""}>${icon(symbol)}${narrow.matches && key === "all" ? "All" : title}<span>${data.rows.filter(filter).length}</span></button>`,
    )
    .join("")
  paint()
}
let syncHeaders = () => {}
// Calls whose full details are open on a phone. Kept here because a live update redraws the rows.
const expanded = new Set<string>()
function filter() {
  multiButton(status, "Status", filter)
  multiButton(category, "Category", filter)
  multiButton(filters.querySelector<HTMLSelectElement>("[name=priority]")!, "Priority", filter)
  const statuses = choices(status),
    categories = choices(category)
  syncHeaders()
  const test = tabs.find((t) => t[0] === view)![3],
    q = search.value.toLowerCase().trim()
  const result = predicate(data, filters, q)
  const inView = data.rows.filter(test)
  const matches = (r: Row) =>
    (!statuses.length || statuses.includes(r.call_status ?? r.status)) &&
    (!categories.length || categories.some((k) => r.rubrics.includes(k))) &&
    result.test(r)
  visible = inView.filter(matches)
  const past = $("#past-matches")
  const hidden =
    view === "open" && q && !comparing
      ? data.rows.filter((r) => r.expired && !test(r) && matches(r)).length
      : 0
  past.hidden = !hidden
  past.textContent = hidden ? `Show all matches, including ${hidden} past the deadline` : ""
  syncPicks()
  if (comparing)
    $("#comparison").innerHTML = comparison(
      picks.size ? data.rows.filter((r) => picks.has(r.id)) : visible,
      deadline,
    )
  cursor = -1
  $("#clear").hidden = !(q || category.value || status.value || result.count)
  const shown = visible.length + " of " + inView.length
  $('#views [aria-pressed="true"] span').textContent =
    visible.length === inView.length ? String(inView.length) : shown
  $("#count").textContent =
    view === "saved"
      ? shown + " saved opportunities"
      : visible.length + " of " + data.rows.length + " opportunities"
  if (loaded && !comparing) table.replaceData(visible)
}
function tracking(r: Row, patch: Row) {
  return change({ type: "track", id: r.id, revision: r.revision, status: r.status, ...patch })
}
function quickChoice(r: Row, key: "priority" | "status") {
  if (key === "priority" && r.awaitingOnly) return '<span class="muted">Awaiting decision</span>'
  if (guest) return key === "priority" ? priority(r.priority) : badge(r)
  const rank = key === "priority"
  const choices = rank
    ? levels(r.priority)
    : statuses
        .filter(
          (s) => r.status !== "submitted" || ["submitted", "accepted", "rejected", "withdrawn"].includes(s),
        )
        .map((s) => option(s, cap(s), r.status))
        .join("")
  return `<span class="quick-choice"><span aria-hidden="true">${rank ? priority(r.priority) : badge(r)}</span>${icon("chevron-down")}<select aria-label="${cap(key)} for ${esc(r.title)}" data-tracking="${key}" data-row="${esc(r.id)}">${choices}</select></span>`
}
function quickPeople(r: Row, compact = false) {
  if (guest) return ""
  const a: Applicant[] = r.applicants
  const label = a.length ? names(a) : "Unassigned"
  const kinds = [...new Set(a.map((x) => cap(x.kind)))].join(", ")
  return `<button type="button" class="quick-people" aria-expanded="false" aria-label="Who applies for ${esc(r.title)}: ${esc(label)}" title="${esc(a.map(applicantLabel).join(", ") || "Choose applicants")}">${compact ? esc(label) : a.length ? `<span class="stack"><b>${esc(label)}</b><small>${esc(kinds)}</small></span>` : "<small>Unassigned</small>"}${icon("chevron-down")}</button>`
}
const decisionWidths = {
  benefit: "15%",
  eligibility: "18%",
  expected_project: "13%",
  previous_winners: "16%",
}
const decisionFields = Object.keys(decisionWidths) as (keyof typeof decisionWidths)[]
function researchColumn(field: string, title: string, minWidth: number, visible = true): ColumnDefinition {
  return {
    field,
    title,
    minWidth,
    visible,
    resizable: "header",
    widthGrow: 2,
    formatter: (c) => `<div class="research">${factContent(c.getRow().getData(), field)}</div>`,
  }
}
function boardColumns(mobile: boolean): ColumnDefinition[] {
  return mobile
    ? [
        {
          title: "",
          field: "saved",
          titleFormatter: pickHeader,
          width: 54,
          headerSort: false,
          hozAlign: "center",
          formatter: (c) => rowActions(c.getRow().getData()),
        },
        {
          title: "Opportunity",
          field: "title",
          widthGrow: 3,
          minWidth: 115,
          formatter: (c) => {
            const r = c.getRow().getData()
            return `<div class="stack"><b>${applicationState(r.call_status ?? r.status)}${esc(r.title)}</b>${unread(r)}${fitWarning(r)}<button class="link ask" data-ask="${esc(r.id)}">Q&amp;A</button>${organiser(r)}<small>${quickChoice(r, "status")} · ${esc(rubric(r))}</small><small class="compact-edit">${quickChoice(r, "priority")} ${quickPeople(r, true)}</small></div>`
          },
        },
        {
          title: "Deadline",
          field: "deadline_date",
          width: 142,
          variableHeight: true,
          formatter: (c) => deadline(c.getRow().getData()),
        },
      ]
    : [
        {
          title: "",
          field: "saved",
          titleFormatter: pickHeader,
          width: 56,
          frozen: true,
          headerSort: false,
          hozAlign: "center",
          formatter: (c) => rowActions(c.getRow().getData()),
        },
        {
          title: "Opportunity",
          field: "title",
          width: "14%",
          minWidth: 206,
          frozen: true,
          formatter: (c) => {
            const r = c.getRow().getData()
            return `<div class="stack"><b>${applicationState(r.call_status ?? r.status)}${esc(r.title)}</b>${unread(r)}${fitWarning(r)}<button class="link ask" data-ask="${esc(r.id)}">Q&amp;A</button>${organiser(r)}<small>${[r.location && icon("map-pin") + esc(r.location), r.proposal_count ? r.proposal_count + " proposal" + (r.proposal_count > 1 ? "s" : "") : ""].filter(Boolean).join(" · ")}</small></div>`
          },
        },
        {
          title: "Priority",
          field: "priority",
          width: 110,
          formatter: (c) => quickChoice(c.getRow().getData(), "priority"),
          sorter: "number",
          sorterParams: { alignEmptyValues: "bottom" },
        },
        {
          title: "Deadline",
          field: "deadline_date",
          widthGrow: 1.27,
          minWidth: 186,
          variableHeight: true,
          formatter: (c) => deadline(c.getRow().getData()),
          sorter: "string",
          sorterParams: { alignEmptyValues: "bottom" },
        },
        ...decisionFields.map((k) => ({
          ...researchColumn(k, facts[k][0], k === "eligibility" ? 242 : 196),
          width: decisionWidths[k],
        })),
        {
          title: "Status",
          field: "call_status",
          widthGrow: 1.2,
          minWidth: 132,
          formatter: (c) => quickChoice(c.getRow().getData(), "status"),
        },
        {
          title: "Who applies",
          field: "applicants",
          minWidth: 145,
          widthGrow: 1.55,
          formatter: (c) => quickPeople(c.getRow().getData()),
          sorter: (a, b) => names(a).localeCompare(names(b)),
        },
        {
          title: "Category",
          field: "rubrics",
          widthGrow: 1.55,
          minWidth: 135,
          formatter: (c) => label(c.getRow().getData()),
          sorter: (_a, _b, a, b) => rubric(a.getData()).localeCompare(rubric(b.getData())),
        },
        {
          title: "Comments",
          field: "comments",
          width: "25%",
          minWidth: 320,
          resizable: "header",
          headerSort: false,
          // The latest comment, readable in the cell; a count only when there are more.
          formatter: (c) => {
            const r = c.getRow().getData(),
              n = c.getValue() as number
            return n
              ? `<div class="comment-text"><button class="link comments">Comments (${n})</button><span class="clip">${esc(r.last_comment)}</span></div>`
              : `<button class="icon comments" aria-label="Add a comment">${icon("message-square")}</button>`
          },
        },
        researchColumn("next_action", "Next action", 260),
        researchColumn("link", "Link", 185, false),
        ...factKeys
          .filter((k) => !decisionFields.some((field) => field === k))
          .map((k) => researchColumn(k, facts[k][0], 280)),
        { title: "", field: "id", width: 32, headerSort: false, formatter: () => icon("chevron-right") },
      ]
}
let showQA: ReturnType<typeof requestInbox>
function unread(r: Row) {
  if (!r.marker) return ""
  const by = r.activity_by ? " · " + esc(username(r.activity_by)) : ""
  return `<span class="unread-call" data-kind="${r.marker}">${cap(r.marker)}${by}</span>`
}
const expandLabel = (open: boolean) =>
  open ? "Show less" + icon("chevron-up") : "Full details" + icon("chevron-down")
function makeTable() {
  let mobile = narrow.matches
  table = new Tabulator("#table", {
    layout: "fitColumns",
    index: "id",
    // The least it takes; the page layout stretches it over whatever height the screen has left.
    height: "67dvh",
    autoResize: false,
    placeholder: "No opportunities match this view",
    // Calls that ended without a win are struck through; a won call is marked.
    rowFormatter: (row: RowComponent) => {
      const status = row.getData().call_status ?? row.getData().status
      const el = row.getElement()
      el.classList.toggle("picked", picks.has(row.getData().id))
      el.classList.toggle("closed-out", ["rejected", "withdrawn", "passed", "excluded"].includes(status))
      el.classList.toggle("won", status === "accepted")
      // A call the team has doubts about (conditional) stands out at a glance.
      el.classList.toggle("doubt", status === "conditional")
      el.querySelector(".mobile-facts")?.remove()
      if (mobile) {
        const r = row.getData()
        const open = expanded.has(r.id)
        el.classList.toggle("expanded", open)
        // Collapsed, a phone row shows what decides a first look; the rest is one tap away.
        const keys = [
          "benefit",
          ...(r.location ? ["location" as const] : []),
          ...decisionFields.slice(1),
        ] as const
        const blocks = keys.map(
          (key) =>
            `<div class="research" data-fact="${key}"><b>${facts[key][0]}</b><div class="fact-text">${factContent(r, key)}</div></div>`,
        )
        el.insertAdjacentHTML(
          "beforeend",
          `<div class="mobile-facts">${blocks.join("")}<button type="button" class="link expand-row" aria-expanded="${open}" aria-label="Full details for ${esc(r.title)}">${expandLabel(open)}</button></div>`,
        )
      }
    },
    columnDefaults: { resizable: false, variableHeight: true, vertAlign: "top", headerSortTristate: true },
    columns: boardColumns(mobile),
  })
  // Keep the table alive across breakpoints. A queued resize can still run after destroy().
  const connectHeaders = () => {
    if (mobile !== narrow.matches) {
      document.querySelector<HTMLElement>(".table-popover:popover-open")?.hidePopover()
      mobile = narrow.matches
      table.clearSort()
      table.setColumns(boardColumns(mobile))
      updateTabs()
    }
    if (!mobile) columnPicker($<HTMLButtonElement>("#columns"), table)
    syncHeaders = headerFilters(table, filters, filter)
    loaded = true
    filter()
  }
  table.on("tableBuilt", () => {
    connectHeaders()
    narrow.onchange = () => {
      if (mobile !== narrow.matches) connectHeaders()
    }
    // Tabulator's own resize handling is off: it redraws from the top whenever the height changes, and on a
    // phone opening a row changes it. There only the width matters.
    // Tabulator resolves percentage widths when it builds a column, even when the board is hidden.
    // Recalculate them when the board itself changes width, leaving manual drags alone between resizes.
    let lastWidth = 0,
      lastHeight = 0
    new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width),
        height = Math.floor(entry.contentRect.height)
      const wider = width !== lastWidth
      if (!width || (!wider && (mobile || height === lastHeight))) return
      lastWidth = width
      lastHeight = height
      if (!mobile && wider)
        for (const column of table.getColumns()) {
          const share = column.getDefinition().width
          if (typeof share === "string" && share.endsWith("%"))
            column.setWidth(Math.floor((width * parseFloat(share)) / 100))
        }
      table.redraw()
    }).observe($("#table"))
  })

  $("#table").addEventListener("click", (e: MouseEvent) => {
    const button = (e.target as Element).closest<HTMLButtonElement>(".expand-row")
    if (!button) return
    const row = table.getRows("active").find((x) => x.getElement().contains(button))
    if (!row) return
    const key = row.getData().id
    const open = !expanded.delete(key)
    if (open) expanded.add(key)
    const el = row.getElement()
    el.classList.toggle("expanded", open)
    button.setAttribute("aria-expanded", String(open))
    button.innerHTML = expandLabel(open)
    // Closing a long call from its end would leave the reader somewhere further down the list.
    if (!open && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" })
  })
  table.on("cellClick", (e: UIEvent, c: CellComponent) => {
    if ((e.target as Element).closest("a,[data-ask]")) return
    const r = c.getRow().getData()
    if (c.getField() === "saved") {
      const target = e.target as Element
      if (target.closest(".remove-call, .restore-call")) run(() => toggleRemoved(r))
      else if (target.closest(".submit-call")) recordSubmission([r])
      else if (target.closest(".star")) run(() => change({ type: "bookmark", id: r.id, saved: !r.saved }))
    } else if (c.getField() === "applicants" || (e.target as Element).closest(".quick-people")) {
      e.preventDefault()
      if (guest) return
      assignApplicants(c.getElement().querySelector<HTMLButtonElement>(".quick-people")!, data, r, (patch) =>
        tracking(r, patch),
      )
    } else if (
      ["priority", "status", "call_status"].includes(c.getField()) ||
      (e.target as Element).closest(".quick-choice")
    )
      return
    else if (
      (e.target as Element).closest("[tabulator-field=title] .stack > b, .comments, [tabulator-field=id]")
    ) {
      const selection = window.getSelection()
      if (selection?.rangeCount && !selection.isCollapsed && selection.containsNode(c.getElement(), true))
        return
      run(() => openDetail(r.id, c.getField() === "comments"))
    }
  })
}
// A self-contained prompt for researching one call further in a chat assistant: what is known, what to find out.
function researchPrompt(r: Row, notes: Row[]) {
  const line = (label: string, v: unknown) => (v ? `- ${label}: ${String(v).trim()}` : "")
  const known = [
    line("Official page", r.link),
    line("Deadline", r.deadline_local ?? r.deadline_date),
    line("Benefit", r.benefit),
    line("Eligibility", r.eligibility),
    line("Expected project", r.expected_project),
    line("Mechanism", r.mechanism),
    line("Location and dates", r.location),
    line("Previous winners", r.previous_winners),
    line("AI use rules", r.ai_policy),
    line("Our status", r.call_status ?? r.status),
    line("Our condition or doubt", r.condition),
    line("Our next action", r.next_action),
  ].filter(Boolean)
  const comments = notes.slice(-5).map((n) => `- ${n.author}: ${String(n.body).trim()}`)
  return [
    `I am researching a funding call: "${r.title}".`,
    "",
    "What our tracker already records (it may be outdated or incomplete; verify against the official page):",
    ...known,
    ...(comments.length ? ["", "Our team's latest comments:", ...comments] : []),
    "",
    "Please find out, citing the official sources for each point:",
    "1. Is the call still open, and what is the exact deadline with its time zone? Are there earlier stages or registrations?",
    "2. Who exactly may apply (country, legal entity, career stage, consortium rules), and anything that would exclude us?",
    "3. What do they fund, how much, and what must the application contain (forms, signatures, letters, budget rules)? Quote decisive rules verbatim on a separate line as Official wording — “…” with a source link below. Keep interpretation separate under Our assessment. For credits, explain what the product does and which services the credits cover. Give a concrete use, limits, expiry, exclusions and charges after exhaustion. Flag unknown terms. Keep each original amount and currency. Add approximate EUR for non-euro amounts with the rate source and date. Flag unclear currencies or unavailable rates.",
    "Inspect the official blank application form, templates and portal where accessible without starting or submitting an application. Check the closing time and time zone. Flag hidden steps and unknowns.",
    "In Expected project, explain the work and deliverables. Add an Application materials line listing how to submit, required answers, PDF or video specifications, portfolios, signatures, limits and a public form link where available. Separate optional and later-stage items.",
    "For each field, end with a clickable official FAQ or guide section URL when available. Verify the anchor, or link the page and name the relevant question.",
    "4. Who won in earlier rounds, and what do successful projects have in common?",
    "5. What are the rules on using AI in the application?",
    "6. When and where must a person or the work be present (event, residency, delivery, mandatory sessions)? Say if remote participation is possible.",
    "7. What is still unclear, and whom should we ask?",
    "Separate what you verified from what you inferred.",
  ].join("\n")
}
async function openDetail(key: string, focus = false) {
  selected = key
  const d = await request("/ui/detail?id=" + encodeURIComponent(key))
  if (selected !== key) return
  const r = data.rows.find((x) => x.id === key)!
  const section = (title: string, value: unknown) =>
    value ? `<div class="fact"><small>${title}</small><div>${esc(value)}</div></div>` : ""
  const prev = dialog.open ? dialog.scrollTop : 0
  if (dialog.contains(box)) document.body.append(box)
  dialog.innerHTML = `<div class="drawer-head line"><span>Opportunity details</span><div>${star(r)}<button data-close class="icon" aria-label="Close">${icon("x")}</button></div></div>
 <article><div class="line">${label(r)}${badge(r)}</div>
 <h2>${esc(r.title)}</h2><a class="source" href="${esc(r.link)}" target="_blank" rel="noreferrer">Open organiser page ${icon("arrow-up-right")}</a>
 ${data.alerts
   .filter(
     (a) =>
       a.opportunity_id === key && ["decision_overdue", "result"].includes(a.kind) && r.awaiting_decision,
   )
   .slice(0, 1)
   .map((a) => `<p class="soon">${cap(a.kind)} · ${stamp(a.fired)}</p>`)
   .join("")}
 <div class="quick-actions"><button data-ask="${esc(key)}">Q&amp;A</button><button data-jump="track">Who applies</button><button data-jump="proposals">Proposals (${data.proposals.filter((p) => p.opportunity_id === r.id).length})</button><button data-jump="discussion">Comments (${r.comments})</button><button id="copy-prompt" title="A prompt to research this call further in Claude or ChatGPT">Copy research prompt</button>${
   removed(r)
     ? `<button id="restore">${icon("rotate-ccw")}Restore</button>`
     : removable(r)
       ? `<button id="exclude">${icon("trash")}Remove…</button>`
       : ""
 }</div>
 ${r.declined_reason && ["passed", "excluded"].includes(r.status) ? `<p class="excluded-why"><b>Excluded:</b> ${esc(r.declined_reason)}</p>` : ""}
 <div class="facts"><div class="fact"><small>Deadline</small>${deadline(r)}</div>${r.benefit ? `<div class="fact"><small>Benefit</small><div>${factContent(r, "benefit")}</div></div>` : ""}${r.location ? `<div class="fact"><small>${facts.location[0]}</small><div>${factContent(r, "location")}</div></div>` : ""}${section("Categories", rubric(r))}</div>
 <div class="line subsection"><h3>Call requirements</h3><button id="edit-details">Edit details</button></div>
 ${factKeys
   .filter((k) => k !== "benefit" && k !== "location")
   .map((k) => `<div class="fact"><small>${facts[k][0]}</small><div>${factContent(r, k)}</div></div>`)
   .join("")}
 ${section("Team fit", r.fit ? cap(r.fit) + " · " + (r.fit_reason ?? "") : "")}${section("Missing information", r.missing)}
 ${section(r.decision_basis === "internal" ? "Internal follow-up" : "Expected decision", [r.decision_from, r.decision_to].filter(Boolean).join(" – "))}
 ${d.outcomes.map((o: Row) => section("Reported result · " + cap(o.kind), o.note)).join("")}
 <form id="track"><h3>Team tracking</h3><div class="pair"><label>Status<select name="status">${statuses.map((s) => option(s, cap(s), r.status)).join("")}</select></label>
 <label>Next check<input type="date" name="next_check" value="${esc(r.next_check)}"></label></div>
 <div class="pair"><label>Priority<select name="priority">${levels(r.priority)}</select></label>
 <label>Condition<input name="condition" value="${esc(r.condition)}" placeholder="Optional"></label></div>
 <label>Why we passed or excluded it<input name="declined_reason" value="${esc(r.declined_reason)}" placeholder="Optional: used to spot similar calls"></label>
 <div id="track-people"></div>
 <label>Next action<textarea rows="2" name="next_action" placeholder="What happens next?">${esc(r.next_action)}</textarea></label>
 <div class="line"><small>${r.updated_by ? "By " + esc(username(r.updated_by)) + " · " + stamp(r.updated) : ""}</small><button class="primary">Save changes</button></div></form>
 <section id="proposals"><div class="line"><h3>Proposals</h3><button id="add-proposal">+ New proposal</button></div>
 ${proposalCards(data, key) || "<small>Track drafts and submissions separately for each project.</small>"}</section>
 <section id="discussion"><h3>Comments <span>${d.notes.length}</span></h3>
 ${d.notes.map((n: Row) => `<div class="note"><b>${esc(username(n.author))}</b> <small>${stamp(n.created)}</small><p>${esc(n.body)}</p></div>`).join("")}
 <form id="comment"><textarea name="body" rows="3" placeholder="Add a comment…" aria-label="Add a comment" required maxlength="6000"></textarea><div class="end"><button class="primary">${icon("send")}Post comment</button></div></form></section>
 <details class="evidence" id="organise"><summary>Categories and duplicates</summary>
 <form id="categories"><div class="checks">${data.rubrics.map((x) => `<label><input type="checkbox" name="rubric" value="${esc(x.id)}" ${r.rubrics.includes(x.id) ? "checked" : ""}>${esc(x.title)}</label>`).join("")}</div><button>Save categories</button></form>
 <form id="merge"><label>Another record of this same round<input name="duplicate" list="merge-list" placeholder="Start typing its title" required></label>
 <datalist id="merge-list">${data.rows
   .filter((x) => x.id !== r.id)
   .map((x) => `<option value="${esc(x.title)} · ${esc(x.id)}"></option>`)
   .join("")}</datalist>
 <small>Its comments, team status, proposals and bookmarks move here; facts this call lacks are copied. It then leaves the board.</small><button>Merge into this call</button></form></details>
 <details class="evidence"><summary>Review the recommendation</summary>
 <form id="feedback"><select name="verdict" aria-label="Your assessment">${["relevant", "irrelevant", "wrong_rubric", "wrong_eligibility"].map((v) => option(v, cap(v))).join("")}</select><textarea name="comment" placeholder="Reason (optional)"></textarea><button>Record feedback</button></form></details>
 <details class="evidence"><summary>Evidence history (${d.versions.length})</summary>${d.versions.map((v: Row) => `<p>${stamp(v.fetched)} · ${esc(v.method)} · ${esc(username(v.actor))}<small>${esc(v.url)}</small><small>SHA-256 ${esc(v.sha256)}</small></p>`).join("")}</details>
 </article>`
  paint()
  picker($("#track-people"), data, r.applicants, r.rubrics)
  const save = async (v: Row) => {
    await change(v)
    await openDetail(key)
  }
  const exclude = dialog.querySelector<HTMLButtonElement>("#exclude"),
    restore = dialog.querySelector<HTMLButtonElement>("#restore")
  const moveButton = exclude ?? restore
  if (moveButton) moveButton.onclick = () => run(() => toggleRemoved(r, true))
  $("#categories").onsubmit = async (e: Event) => {
    e.preventDefault()
    const rubrics = [...dialog.querySelectorAll<HTMLInputElement>("#categories input:checked")].map(
      (x) => x.value,
    )
    if (!rubrics.length) return notice("Keep at least one category")
    try {
      await change({ type: "categories", id: key, rubrics })
    } catch (err) {
      return notice((err as Error).message)
    }
    notice("Categories saved")
    await openDetail(key)
  }
  $("#merge").onsubmit = async (e: Event) => {
    e.preventDefault()
    const text = new FormData(e.target as HTMLFormElement).get("duplicate") as string
    const dup = data.rows.find((x) => x.id !== key && (text.endsWith(" · " + x.id) || x.id === text.trim()))
    if (!dup) return notice("Pick the other record from the list")
    if (!confirm(`Merge "${dup.title}" into this call? It leaves the board.`)) return
    try {
      await change({ type: "merge", id: key, duplicate: dup.id })
    } catch (err) {
      return notice((err as Error).message)
    }
    notice("Merged")
    await openDetail(key)
  }
  dialog.querySelector<HTMLButtonElement>("#copy-prompt")!.onclick = async () => {
    try {
      await navigator.clipboard.writeText(researchPrompt(r, d.notes ?? []))
      notice("Prompt copied: paste it into Claude or ChatGPT")
    } catch {
      notice("The browser refused the clipboard; allow it for this site and try again")
    }
  }
  $("#edit-details").onclick = () => editDetails(r, save)
  $("#add-proposal").onclick = () => editProposal(data, r, save)
  for (const b of dialog.querySelectorAll<HTMLButtonElement>("[data-jump]"))
    b.onclick = () => $("#" + b.dataset.jump).scrollIntoView()
  if (!dialog.open) dialog.showModal()
  if (r.marker)
    run(async () => {
      await request("/ui/change", { type: "read_opportunity", id: key, activity: r.activity })
      r.marker = null
      const row = table.getRow(key)
      if (row && row.getData().activity === r.activity) {
        row.getData().marker = null
        row.getElement().querySelector(".unread-call")?.remove()
        row.normalizeHeight()
      }
    })
  dialog.scrollTop = prev
  if (focus) {
    if (!document.body.classList.contains("viewer")) $("#comment textarea").focus()
    $("#comment").scrollIntoView({ block: "center" })
  }
  $(".drawer-head .star").onclick = () =>
    run(async () => {
      await change({ type: "bookmark", id: key, saved: !r.saved })
      await openDetail(key)
    })
  submit("#track", async (f) => {
    await change({
      type: "track",
      id: key,
      revision: r.revision,
      applicants: readPeople($("#track-people")),
      status: f.status,
      priority: f.priority ? Number(f.priority) : null,
      condition: f.condition || null,
      next_action: f.next_action || null,
      next_check: f.next_check || null,
      declined_reason: f.declined_reason || null,
    })
    await openDetail(key)
    notice("Team tracking saved")
  })
  submit("#feedback", async (f) => {
    await change({ type: "label", id: key, verdict: f.verdict, comment: f.comment || undefined })
    notice("Feedback saved")
  })
  submit("#comment", async (f) => {
    await change({ type: "comment", id: key, body: f.body })
    await openDetail(key, true)
  })
}
function submit(sel: string, fn: (values: Record<string, string>) => Promise<unknown>) {
  const form = $<HTMLFormElement>(sel)
  form.onsubmit = (e) => {
    e.preventDefault()
    const button = form.querySelector<HTMLButtonElement>("button:not([type=button])")!
    if (button.disabled) return
    button.disabled = true
    run(async () => {
      try {
        await fn(Object.fromEntries(new FormData(form)) as Record<string, string>)
      } finally {
        button.disabled = false
      }
    })
  }
}
function navigation() {
  for (const n of document.querySelectorAll<HTMLElement>("nav button"))
    n.setAttribute("aria-current", String(n.dataset.page === page))
  $("#page-title").textContent =
    page === "board"
      ? "Opportunities"
      : page === "directory"
        ? "Teams and members"
        : page === "proposals"
          ? "Applications"
          : cap(page)
  $("#board").hidden = $("#add").hidden = page !== "board"
  const other = $("#other")
  other.hidden = page === "board"
  if (page === "board") {
    if (loaded && other.dataset.wasOpen) table.redraw(true)
    delete other.dataset.wasOpen
    return
  }
  other.dataset.wasOpen = "true"
  if (page === "questions") {
    other.innerHTML =
      data.questions
        .map(
          (
            q,
          ) => `<div class="entry"><small>${cap(q.kind)} · ${stamp(q.created)}</small><h3>${esc(q.body)}</h3><p>${esc(q.reason)}</p>
  ${q.opportunity_id ? `<button class="link" data-detail="${esc(q.opportunity_id)}">${esc(data.rows.find((r) => r.id === q.opportunity_id)?.title)} ${icon("arrow-up-right")}</button>` : ""}
  ${
    q.raised_by === "import-review"
      ? `<form id="q${q.id}" class="actions">${(
          JSON.parse(q.import_candidates ?? "[]") as { id: string; title: string }[]
        )
          .map(
            (c) =>
              `<button class="primary" name="verdict" value="approved" data-choice="same:${esc(c.id)}">Same call as “${esc(c.title)}”</button>`,
          )
          .join(
            "",
          )}<button name="verdict" value="approved" data-choice="separate">Different call: add it</button><button name="verdict" value="dismissed" data-choice="skip">Skip</button></form></div>`
      : q.raised_by === "import"
        ? `<form id="q${q.id}" class="actions"><button class="primary" name="verdict" value="approved">Approve import</button><button name="verdict" value="declined">Decline</button></form></div>`
        : `<form id="q${q.id}"><input name="body" required placeholder="Write an answer" aria-label="Your answer"><button class="primary">Answer</button></form></div>`
  }`,
        )
        .join("") || "<p>No questions are waiting for an answer.</p>"
    for (const q of data.questions)
      if (q.raised_by === "import-review")
        for (const button of other.querySelectorAll<HTMLButtonElement>(`#q${q.id} button`))
          button.addEventListener("click", async (e) => {
            e.preventDefault()
            const choice = button.dataset.choice!
            await change({
              type: "answer",
              question: q.id,
              body: choice,
              verdict: choice === "skip" ? "dismissed" : "approved",
            })
            notice(
              choice === "skip"
                ? "Skipped"
                : choice === "separate"
                  ? "Added as its own round"
                  : "Merged into that round",
            )
          })
      else if (q.raised_by === "import")
        for (const button of other.querySelectorAll<HTMLButtonElement>(`#q${q.id} button`))
          button.addEventListener("click", async (e) => {
            e.preventDefault()
            const verdict = button.value as "approved" | "declined"
            await change({
              type: "answer",
              question: q.id,
              body: verdict === "approved" ? "Approved on the dashboard" : "Declined on the dashboard",
              verdict,
            })
            notice(verdict === "approved" ? "Import approved" : "Import declined")
          })
      else
        submit("#q" + q.id, async (f) => {
          await change({ type: "answer", question: q.id, body: f.body })
          notice("Answer saved")
        })
  } else if (page === "directions") directionsPage(other, data, change)
  else {
    otherPage(page, other, data, change)
    if (page === "sources") searches($("#searches"), request, stamp)
  }
  paint()
}
let pendingBoard: Data | undefined
let liveId = 0
function liveUpdate(revision: string) {
  const serial = ++liveId
  if (revision === data.revision) return
  const generation = refreshId
  run(async () => {
    let next: Data
    try {
      next = await request("/ui/board")
    } catch (e) {
      if (serial === liveId)
        setTimeout(() => {
          if (serial === liveId) liveUpdate(revision)
        }, 5000)
      throw e
    }
    if (serial !== liveId || generation !== refreshId || next.revision === data.revision) return
    const before = new Map((pendingBoard ?? data).rows.map((r) => [r.id, r]))
    if (document.hidden && "Notification" in window && Notification.permission === "granted") {
      const enabled = (key: string) => localStorage.getItem("alert-" + key) === "yes"
      const changes = next.rows.filter((r) => {
        const old = before.get(r.id)
        return (
          old?.activity !== r.activity &&
          (enabled("all") ||
            (r.saved && enabled("saved")) ||
            (enabled("comments") && r.comments > (old?.comments ?? 0)))
        )
      })
      if (changes.length) {
        try {
          const n = new Notification(
            changes.length === 1 ? changes[0].title : changes.length + " opportunity updates",
            { tag: "tracker-board" },
          )
          n.onclick = () => {
            window.focus()
            n.close()
          }
        } catch {
          notice("Desktop notifications unavailable")
        }
      }
    }
    pendingBoard = next
    if (
      dialog.open &&
      !dialog.querySelector(".live-warning") &&
      data.rows.find((r) => r.id === selected)?.activity !==
        next.rows.find((r) => r.id === selected)?.activity
    )
      dialog
        .querySelector(".drawer-head")
        ?.insertAdjacentHTML(
          "afterend",
          '<div class="live-warning" role="status">This opportunity changed. Your draft is still here. Reopen the opportunity to see the latest version.</div>',
        )
    const editor = document.querySelector("#editor[open]")
    if (
      editor &&
      !editor.querySelector(".live-warning") &&
      next.rows.some((r) => before.get(r.id)?.activity !== r.activity)
    )
      editor.insertAdjacentHTML(
        "afterbegin",
        '<div class="live-warning" role="status">The board changed while you were editing. Your draft is still here. Check for changes before saving.</div>',
      )
    flushLive()
  })
}
function flushLive() {
  if (
    !pendingBoard ||
    !loaded ||
    document.querySelector("dialog[open], :popover-open") ||
    !window.getSelection()?.isCollapsed ||
    document.activeElement?.closest(
      "#table select, #filters, #other input, #other textarea, #other select",
    ) ||
    [...document.querySelectorAll<HTMLInputElement>("#other input, #other textarea")].some(
      (el) => el.value && el.type !== "hidden",
    )
  )
    return
  const before = new Map(data.rows.map((r) => [r.id, r]))
  const next = pendingBoard
  const scroller = $("#table .tabulator-tableholder")
  const left = scroller.scrollLeft,
    top = scroller.scrollTop
  const y = window.scrollY
  applyBoard(next)
  requestAnimationFrame(() => {
    if (data !== next) return
    scroller.scrollLeft = left
    scroller.scrollTop = top
    window.scrollTo(window.scrollX, y)
    for (const row of table.getRows("visible")) {
      const r = row.getData(),
        old = before.get(r.id)
      if (old?.activity === r.activity) continue
      for (const cell of row.getCells()) {
        const field = cell.getField()
        if (field === "title" || !old || JSON.stringify(r[field]) !== JSON.stringify(old[field]))
          cell.getElement().classList.add("live-change")
      }
    }
  })
}

let refreshId = 0
async function refresh() {
  const id = ++refreshId
  const next = await request("/ui/board")
  if (id !== refreshId) return
  applyBoard(next)
}
function applyBoard(next: Data) {
  pendingBoard = undefined
  data = next
  inPreparation.clear()
  for (const p of data.proposals) if (preparing(p)) inPreparation.add(p.opportunity_id)
  for (const row of data.rows) {
    row.awaitingOnly = row.awaiting_decision && !inPreparation.has(row.id)
  }
  const present = new Set(data.rows.map((r) => r.id))
  for (const id of picks.keys()) if (!present.has(id)) picks.delete(id)
  $("#question-count").textContent = String(data.questions.length)
  $("#zone").textContent = data.audience.timezone.replace("_", " ") + " time"
  $("#team").textContent = $("#workspace-name").textContent = data.audience.title
  if (!category.options.length) {
    const options = data.rubrics.map((r) => option(r.id, r.title)).join("")
    category.innerHTML = option("", "All categories") + options
    $("#new-rubric").innerHTML = options
    status.innerHTML = option("", "All statuses") + statuses.map((s) => option(s, cap(s))).join("")
  }
  advanced(filters, data)
  updateTabs()
  navigation()
  filter()
}
function reset() {
  filters.reset()
  search.value = category.value = status.value = ""
  filter()
}
// Saved starts with every bookmark. Keep the team's board filters while visiting it,
// even when a refresh rebuilds the form (for example after removing a star).
let boardFilters: { query: string; category: string[]; status: string[]; fields: FormData } | undefined
function switchView(next: string) {
  if (next === view) return
  if (next === "saved") {
    boardFilters = {
      query: search.value,
      category: choices(category),
      status: choices(status),
      fields: new FormData(filters),
    }
    filters.reset()
    search.value = category.value = status.value = ""
  } else if (view === "saved" && boardFilters) {
    search.value = boardFilters.query
    setChoices(category, boardFilters.category)
    setChoices(status, boardFilters.status)
    advanced(filters, data, boardFilters.fields)
    boardFilters = undefined
  }
  view = next
  updateTabs()
  filter()
}
async function init() {
  paint()
  if (await landing(request)) return
  const session = await request("/ui/session")
  if (!session.user) {
    $("#login").hidden = false
    return
  }
  if (session.role === "admin") invitePanel(request)
  guest = ["viewer", "commenter"].includes(session.role)
  if (guest) document.body.classList.add("guest", session.role)
  $("#workspace").hidden = false
  $("#mode").textContent = guest
    ? cap(session.role)
    : session.demo
      ? "Local demo"
      : session.mode === "split"
        ? "Connected"
        : "Local only"
  $("#avatar").textContent = username(session.user).slice(0, 2).toUpperCase()
  $("#user").textContent = session.github ? "@" + username(session.user) : "Local user"
  $("#logout").hidden = !session.github
  $("#logout").onclick = () =>
    run(async () => {
      await request("/auth/logout", {})
      location.reload()
    })
  await refresh()
  makeTable()
  enableSelection()
  setInterval(flushLive, 750)
  setInterval(refreshCountdowns, 15000)
  document.addEventListener("visibilitychange", refreshCountdowns)
  if (guest) {
    const events = new EventSource("/ui/request-events")
    events.addEventListener("board", (e) => liveUpdate(e.data))
    events.onerror = () => {
      request("/ui/session")
        .then((s) => {
          if (!s.user) location.reload()
        })
        .catch(() => notice("Live updates disconnected"))
    }
  } else
    showQA = requestInbox(request, stamp, notice, session.user, liveUpdate, async (id) => {
      if (dialog.open) {
        notice("Close the details panel before reloading to keep any unsaved edits.")
        return
      }
      await refresh()
      await openDetail(id)
    })
  $("#table").addEventListener("change", (e) => {
    const input = e.target
    if (!(input instanceof HTMLSelectElement) || !input.dataset.tracking) return
    const row = data.rows.find((r) => r.id === input.dataset.row)!
    const key = input.dataset.tracking
    const value = key === "priority" ? (input.value ? Number(input.value) : null) : input.value
    if (row[key] === value) return
    input.disabled = true
    run(async () => {
      try {
        await tracking(row, { [key]: value })
        notice(cap(key) + " saved")
      } catch (error) {
        input.value = String(row[key] ?? "")
        input.disabled = false
        throw error
      }
    })
  })
  $("#refresh").onclick = () =>
    run(async () => {
      await refresh()
      notice("Workspace refreshed")
    })
  $("#clear").onclick = reset
  $("#past-matches").onclick = () => switchView("all")
  search.oninput = category.onchange = status.onchange = filter
  $("#new-details").innerHTML = descriptionInputs()
  $("#new-priority").innerHTML = levels()
  $("#add").onclick = () => {
    picker($("#new-people"), data)
    create.showModal()
  }
  filters.oninput = filter
  filters.onsubmit = (e) => e.preventDefault()
  $("#advanced").onclick = () => {
    filters.hidden = !filters.hidden
    $("#advanced").setAttribute("aria-expanded", String(!filters.hidden))
  }
  $("#compare").onclick = () => {
    comparing = !comparing
    $("#table").hidden = $("#columns").hidden = comparing
    $("#comparison").hidden = !comparing
    $("#compare").setAttribute("aria-pressed", String(comparing))
    if (!comparing) table.redraw(true)
    filter()
  }
  submit("#new-form", async (v) => {
    const result = await change({
      type: "add",
      ...Object.fromEntries(Object.entries(v).filter(([, value]) => value)),
      priority: v.priority ? Number(v.priority) : null,
      applicants: readPeople($("#new-people")),
    })
    create.close()
    $<HTMLFormElement>("#new-form").reset()
    boardFilters = undefined
    view = "all"
    updateTabs()
    reset()
    await openDetail(result.id)
  })
  document.addEventListener("click", (e) => {
    const t = e.target as Element
    const b = t.closest<HTMLElement>("button")
    for (const d of document.querySelectorAll<HTMLDetailsElement>("header details, #export"))
      if (!d.contains(t) || t.closest("a")) d.open = false
    if (b?.dataset.ask) showQA(b.dataset.ask, data.rows.find((r) => r.id === b.dataset.ask)?.title)
    if (b?.dataset.view) switchView(b.dataset.view)
    if (b?.dataset.page) {
      page = b.dataset.page
      navigation()
    }
    if (b?.dataset.queue)
      run(async () => {
        await change({ type: "check_source", source_id: b.dataset.queue })
        notice("Source check queued")
      })
    if (b?.dataset.proposal) {
      const p = data.proposals.find((p) => p.id === b.dataset.proposal)!
      const r = data.rows.find((r) => r.id === p.opportunity_id)!
      editProposal(
        data,
        r,
        async (v) => {
          await change(v)
          if (dialog.open) await openDetail(r.id)
        },
        p,
      )
    }
    if (b?.dataset.detail) run(() => openDetail(b.dataset.detail!))
    if (t === create || t === dialog || b?.hasAttribute("data-close")) {
      dialog.close()
      create.close()
    }
  })
  document.addEventListener("keydown", (e) => {
    if (
      page !== "board" ||
      $<HTMLDialogElement>("#access").open ||
      $<HTMLDialogElement>("#qa").open ||
      document.querySelector(".table-popover:popover-open") ||
      comparing ||
      $<HTMLDialogElement>("#editor").open ||
      dialog.open ||
      create.open ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      (e.target as Element).matches("input,textarea,select")
    )
      return
    if (e.key === "/") {
      e.preventDefault()
      search.focus()
    }
    const rows = table.getRows("active") as RowComponent[]
    if (!rows.length) return
    if (e.key === "j" || e.key === "k") {
      rows[cursor]?.getElement().classList.remove("current")
      cursor = Math.max(0, Math.min(rows.length - 1, cursor + (e.key === "j" ? 1 : -1)))
      table.scrollToRow(rows[cursor], "center", false)
      rows[cursor].getElement().classList.add("current")
    }
    if (e.key === "Enter" && rows[cursor] && e.target === document.body)
      run(() => openDetail(rows[cursor].getData().id))
  })
}
run(init)

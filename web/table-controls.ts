import type { TabulatorFull as Tabulator } from "tabulator-tables"
import { createElement, Funnel } from "lucide"
import { picker, readPeople, type Data, type Row } from "./forms"

// Keep menus outside the virtual table so scrolling and clipped cells don't crop them.
function popover(anchor: HTMLButtonElement, label: string) {
  if (anchor.popoverTargetElement instanceof HTMLElement) {
    anchor.popoverTargetElement.hidePopover()
    return
  }
  const panel = document.createElement("form")
  panel.className = "table-popover"
  panel.popover = "auto"
  panel.setAttribute("aria-label", label)
  document.body.append(panel)
  anchor.popoverTargetElement = panel
  anchor.setAttribute("aria-expanded", "true")
  const position = () => {
    const rect = anchor.getBoundingClientRect()
    if (!anchor.isConnected || rect.bottom < 0 || rect.top > innerHeight) {
      panel.hidePopover()
      return
    }
    const below = innerHeight - rect.bottom
    const above = rect.top
    const flip = below < panel.scrollHeight + 20 && above > below
    panel.style.maxHeight = Math.max(100, (flip ? above : below) - 16) + "px"
    panel.style.left = Math.max(8, Math.min(rect.left - 8, innerWidth - panel.offsetWidth - 8)) + "px"
    panel.style.top = (flip ? rect.top - panel.offsetHeight - 5 : rect.bottom + 5) + "px"
  }
  const observer = new ResizeObserver(position)
  observer.observe(panel)
  observer.observe(anchor)
  const scroll = (e: Event) => {
    if (!panel.contains(e.target as Node)) position()
  }
  document.addEventListener("scroll", scroll, true)
  window.addEventListener("resize", position)
  panel.onbeforetoggle = (e) => {
    if (e.newState !== "closed") return
    observer.disconnect()
    window.removeEventListener("resize", position)
    document.removeEventListener("scroll", scroll, true)
    anchor.popoverTargetElement = null
    anchor.setAttribute("aria-expanded", "false")
    queueMicrotask(() => panel.remove())
  }
  panel.onsubmit = (e) => {
    e.preventDefault()
    panel.hidePopover()
  }
  panel.showPopover()
  return panel
}

const fields: Record<string, string[]> = {
  title: ["title"],
  priority: ["priority"],
  applicants: ["person", "kind"],
  rubrics: ["rubric"],
  deadline_date: ["due", "from", "to"],
  eligibility: ["eligibility"],
  expected_project: ["expected_project"],
  previous_winners: ["previous_winners"],
  benefit: ["benefit"],
  call_status: ["status"],
}
type Control = HTMLInputElement | HTMLSelectElement

// Keep choices as the board refreshes and switches between phone and desktop layouts.
const chosen = new Map<string, boolean>()
const preference = (field: string) => "opportunity-tracker.columns.v1." + field
let storageWarning = ""
function warnStorage() {
  storageWarning = "Browser storage unavailable. Changes last only until reload."
}
export function columnPicker(button: HTMLButtonElement, table: Tabulator) {
  const columns = table.getColumns().filter((c) => c.getDefinition().title && c.getField() !== "title")
  for (const c of columns) {
    const field = c.getField()
    if (!chosen.has(field)) {
      try {
        const value = localStorage.getItem(preference(field))
        if (value === "true" || value === "false") chosen.set(field, value === "true")
        else if (value !== null) storageWarning = "Invalid column setting. Using the default for that field."
      } catch {
        warnStorage()
      }
    }
    const show = chosen.get(field)
    if (show !== undefined && show !== c.isVisible()) c.toggle()
  }
  button.onclick = (event) => {
    event.preventDefault()
    const panel = popover(button, "Board columns")
    if (!panel) return
    panel.classList.add("column-picker")
    const warning = document.createElement("small")
    warning.setAttribute("role", "status")
    warning.textContent = storageWarning
    panel.append(warning)
    for (const column of columns) {
      const input = document.createElement("input")
      input.type = "checkbox"
      input.value = column.getField()
      input.checked = column.isVisible()
      input.onchange = () => {
        chosen.set(input.value, input.checked)
        try {
          localStorage.setItem(preference(input.value), String(input.checked))
        } catch {
          warnStorage()
          warning.textContent = storageWarning
        }
        column.toggle()
        table.redraw(true)
      }
      const label = document.createElement("label")
      label.append(input, column.getDefinition().title)
      panel.append(label)
    }
    panel.querySelector("input")?.focus({ preventScroll: true })
  }
}

export const choices = (select: HTMLSelectElement) =>
  [...select.selectedOptions].map((o) => o.value).filter(Boolean)
export function setChoices(select: HTMLSelectElement, values: string[]) {
  const wanted = new Set(values)
  for (const item of select.options) item.selected = item.value ? wanted.has(item.value) : !values.length
}
function multiMenu(panel: HTMLFormElement, select: HTMLSelectElement, apply: () => void) {
  panel.classList.add("filter-choices")
  const sync = () => {
    const active = choices(select)
    for (const choice of panel.querySelectorAll<HTMLButtonElement>("[data-value]"))
      choice.setAttribute(
        "aria-pressed",
        String(choice.dataset.value ? active.includes(choice.dataset.value) : !active.length),
      )
  }
  for (const item of select.options) {
    const button = document.createElement("button")
    button.type = "button"
    button.dataset.value = item.value
    button.textContent = item.text
    button.onclick = () => {
      const values = new Set(choices(select))
      if (!item.value) values.clear()
      else if (values.has(item.value)) values.delete(item.value)
      else values.add(item.value)
      setChoices(select, [...values])
      sync()
      apply()
    }
    panel.append(button)
  }
  panel.insertAdjacentHTML("beforeend", '<button class="done primary">Done</button>')
  sync()
  panel.querySelector<HTMLElement>("[aria-pressed=true]")?.focus({ preventScroll: true })
}
export function multiButton(select: HTMLSelectElement, label: string, apply: () => void) {
  select.multiple = true
  select.hidden = true
  let button = select.nextElementSibling as HTMLButtonElement | null
  if (!button?.classList.contains("multi-filter")) {
    const anchor = document.createElement("button")
    anchor.type = "button"
    anchor.className = "multi-filter"
    anchor.dataset.filter = select.id || select.name
    anchor.setAttribute("aria-expanded", "false")
    select.after(anchor)
    anchor.onclick = (e) => {
      e.preventDefault()
      const panel = popover(anchor, label)
      if (panel) multiMenu(panel, select, apply)
    }
    button = anchor
  }
  const labels = [...select.selectedOptions].filter((o) => o.value).map((o) => o.text)
  button.textContent =
    labels.length > 1 ? label + " (" + labels.length + ")" : labels[0] || select.options[0]?.text || label
  button.title = label + (labels.length ? " · " + labels.join(", ") : "")
  button.setAttribute("aria-label", button.title)
}

export function headerFilters(table: Tabulator, filters: HTMLFormElement, apply: () => void) {
  // Resolve the original controls on demand. A board refresh rebuilds the advanced form.
  const sync: (() => void)[] = []
  for (const column of table.getColumns()) {
    const field = column.getField()
    if (!fields[field]) continue
    const label = "Filter by " + column.getDefinition().title
    const button = document.createElement("button")
    button.type = "button"
    button.className = "column-filter"
    button.append(createElement(Funnel, { "aria-hidden": "true" }))
    button.setAttribute("aria-label", label)
    button.setAttribute("aria-expanded", "false")
    const controls = () =>
      fields[field].map((k) => (filters.elements.namedItem(k) ?? document.getElementById(k)) as Control)
    sync.push(() => {
      const values = controls()
        .filter((c) => c.value)
        .map((c) =>
          c instanceof HTMLSelectElement ? [...c.selectedOptions].map((o) => o.text).join(", ") : c.value,
        )
      button.classList.toggle("active", !!values.length)
      button.title = label + (values.length ? " · " + values.join(", ") : "")
      button.setAttribute("aria-label", button.title)
    })
    button.onclick = (event) => {
      event.preventDefault()
      event.stopPropagation()
      const panel = popover(button, label)
      if (!panel) return
      const inputs = controls()
      const first = inputs[0]
      if (inputs.length === 1 && first instanceof HTMLSelectElement) {
        multiMenu(panel, first, apply)
        return
      }
      for (const input of inputs) {
        const copy = input.parentElement!.cloneNode(true) as HTMLLabelElement
        const control = copy.querySelector<Control>("input,select")!
        control.value = input.value
        control.oninput = () => {
          input.value = control.value
          apply()
        }
        panel.append(copy)
      }
      panel.insertAdjacentHTML(
        "beforeend",
        '<div class="line"><button type="button">Clear</button><button class="primary">Done</button></div>',
      )
      panel.querySelector("button")!.onclick = () => {
        for (const input of inputs) input.value = ""
        panel.hidePopover()
        apply()
      }
      panel.querySelector<Control>("input,select")!.focus({ preventScroll: true })
    }
    column.getElement().querySelector(".tabulator-col-title-holder")!.append(button)
  }
  return () => sync.forEach((update) => update())
}

export function assignApplicants(
  button: HTMLButtonElement,
  data: Data,
  r: Row,
  save: (v: Row) => Promise<unknown>,
) {
  const panel = popover(button, "Who applies")
  if (!panel) return
  panel.classList.add("assign-panel")
  panel.innerHTML =
    '<div class="assign-people"></div><small role="alert" class="soon" hidden></small><div class="end"><button type="button">Cancel</button><button class="primary">Save</button></div>'
  const people = panel.querySelector<HTMLElement>(".assign-people")!
  picker(people, data, r.applicants, r.rubrics)
  panel.querySelector<HTMLButtonElement>(".end button")!.onclick = () => panel.hidePopover()
  const submit = panel.querySelector<HTMLButtonElement>(".primary")!
  panel.onsubmit = async (e) => {
    e.preventDefault()
    if (submit.disabled) return
    submit.disabled = true
    try {
      await save({ applicants: readPeople(people) })
      panel.hidePopover()
    } catch (e) {
      const alert = panel.querySelector<HTMLElement>("[role=alert]")!
      alert.textContent = (e as Error).message
      alert.hidden = false
      submit.disabled = false
    }
  }
  panel.querySelector("select")!.focus({ preventScroll: true })
}

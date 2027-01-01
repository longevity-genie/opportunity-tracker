import { Temporal } from "@js-temporal/polyfill"
import { esc, type Row } from "./forms"

export function remaining(end: number, now: number, estimate: boolean) {
  const ms = end - now
  if (ms <= 0) return estimate ? "Local day ended" : "Elapsed"
  const minutes = Math.floor(ms / 60000)
  const duration =
    minutes < 1
      ? "<1 min"
      : minutes < 60
        ? minutes + " min"
        : Math.floor(minutes / 60) + " h " + (minutes % 60) + " min"
  return duration + (estimate ? " to day-end" : " left")
}

function relative(day: string, zone: string, now: number) {
  const today = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(zone).toPlainDate()
  const days = today.until(day).days
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : days > 1 ? "In " + days + " days" : ""
}

// Use the team's calendar day only as a planning reference. It never sets the deadline.
export function deadlineHtml(r: Row, zone: string, now = Date.now()) {
  if (!r.deadline_date && !r.deadline_utc)
    return `<span class="muted">${esc(r.deadline_local || "Unpublished")}</span>`
  const estimate = !r.deadline_utc
  const local = estimate
    ? Temporal.PlainDate.from(r.deadline_date).toZonedDateTime({ timeZone: zone, plainTime: "23:59" })
    : Temporal.Instant.from(
        r.deadline_utc.includes("T") ? r.deadline_utc : r.deadline_utc.replace(" ", "T") + "Z",
      ).toZonedDateTimeISO(zone)
  const date = local.toPlainDate()
  const day = date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric" })
  const clock = local.toPlainTime().toString({ smallestUnit: local.second ? "second" : "minute" })
  const end = estimate ? local.add({ minutes: 1 }).epochMilliseconds : local.epochMilliseconds
  const original = [r.deadline_local, r.deadline_note]
    .filter(Boolean)
    .map((s) => `<small class="deadline-more">${esc(s)}</small>`)
    .join("")
  return `<div class="stack deadline"><b>${esc(day)}</b>
    ${r.awaitingOnly ? "" : `<small data-day="${date.toString()}" data-zone="${esc(zone)}">${relative(date.toString(), zone, now)}</small>`}
    ${estimate ? "<strong>Cutoff unconfirmed</strong><small class='deadline-more'>Day-end estimate</small>" : ""}
    <b>${clock} · UTC${local.offset}</b><small class="deadline-more">${esc(zone)}</small>
    ${r.awaitingOnly ? "" : `<strong class="${r.actionable && r.urgent ? "soon" : ""}" data-until="${end}" data-estimate="${estimate}">${esc(remaining(end, now, estimate))}</strong>`}
    ${original}</div>`
}

export function refreshCountdowns() {
  const now = Date.now()
  for (const el of document.querySelectorAll<HTMLElement>(".deadline [data-day]")) {
    const text = relative(el.dataset.day!, el.dataset.zone!, now)
    if (text !== el.textContent) el.textContent = text
  }
  for (const el of document.querySelectorAll<HTMLElement>(".deadline [data-until]")) {
    const text = remaining(Number(el.dataset.until), now, el.dataset.estimate === "true")
    if (text !== el.textContent) el.textContent = text
  }
}

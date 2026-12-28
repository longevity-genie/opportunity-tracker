import { facts, factKeys, priorityLabel, applicantLabel, policyLabels, type Policy } from "./opportunity"
import type { Tracker } from "./coordinator"
import type { Row } from "./store"

const esc = (x: unknown) => Bun.escapeHTML(String(x ?? ""))
export function report(core: Tracker) {
  const rows = core.board(""),
    sources = core.health()
  const waiting = sources.filter((s) => s.status && s.status !== "done").length
  const table = (list: Row[]) =>
    list
      .map((r) => {
        const labels: Record<string, string> = {
          ...Object.fromEntries(factKeys.map((k) => [k, facts[k][0]])),
          deadline: "Deadline",
          priority: "Priority",
          status: "Status",
          next_action: "Next action",
          applicants: "Who applies",
          link: "Link",
        }
        const values: Row = {
          ...r,
          priority: priorityLabel(r.priority),
          applicants: r.applicants.map(applicantLabel).join(", "),
          deadline: [
            r.deadline_utc ? r.deadline_utc + " UTC" : r.deadline_date,
            r.deadline_local,
            r.deadline_note,
          ]
            .filter(Boolean)
            .join(" · "),
          ai_policy: [policyLabels[r.ai_policy_status as Policy], r.ai_policy].filter(Boolean).join(" · "),
        }
        for (const k of ["expected_project", "previous_winners"])
          if (r[k] && r[k + "_source"]) values[k] = r[k] + "\n" + r[k + "_source"]
        const keys = [
          "priority",
          "status",
          "applicants",
          "deadline",
          "eligibility",
          "expected_project",
          "benefit",
          "ai_policy",
          "previous_winners",
          "next_action",
          "link",
          "scope",
          "event_decision",
          "mechanism",
          "location",
          "focus",
          "source",
        ]
        return `<article><h3><a href="${esc(r.link)}">${esc(r.title)}</a></h3><dl>${keys.map((k) => `<dt>${labels[k]}</dt><dd>${esc(values[k] || "Not recorded")}</dd>`).join("")}</dl></article>`
      })
      .join("") || "<p>No entries.</p>"
  return `<!doctype html><meta charset="utf-8"><title>Opportunity report</title><style>body{font:15px/1.5 system-ui;color:#17233b;margin:4%}article{border-top:1px solid #dfe4ed}dl{display:grid;grid-template-columns:160px 1fr;gap:8px}dt{font-weight:bold}dd{margin:0;white-space:pre-line;overflow-wrap:anywhere;min-width:0}@media(max-width:600px){dl{display:block}dt{margin-top:12px}}a{color:#174acb}h2{margin-top:2em}</style>
 <h1>${esc(core.config.audience.title)} · ${core.today()}</h1><p>${waiting} of ${sources.length} configured sources pending or incomplete. Dates use ${esc(core.config.audience.timezone)} unless explicitly timed in UTC.</p>
 <h2>Due within 21 days</h2>${table(rows.filter((r) => r.urgent))}
 <h2>Awaiting a decision</h2>${table(rows.filter((r) => r.awaiting_decision))}
 <h2>All opportunities</h2>${table(rows)}<h2>Source coverage</h2><ul>${sources.map((s) => `<li>${esc(s.title)} · ${esc(s.status ?? "not due")} · last verified ${esc(s.last_ok ?? "never")}</li>`).join("")}</ul>`
}
export function csv(core: Tracker) {
  const keys = [
    "priority",
    "title",
    "deadline_date",
    "eligibility",
    "expected_project",
    "benefit",
    "previous_winners",
    "next_action",
    "link",
    "scope",
    "event_decision",
    "mechanism",
    "location",
    "focus",
    "source",
    "ai_policy_status",
    "ai_policy",
    "applicants",
    "status",
    "condition",
    "next_check",
    "deadline_utc",
    "deadline_local",
    "deadline_note",
    "decision_from",
    "decision_to",
    "decision_basis",
    "comments",
    "id",
    "expected_project_source",
    "previous_winners_source",
  ]
  const cell = (value: unknown) => {
    const s = String(value ?? "")
    return '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"'
  }
  return [
    keys.join(","),
    ...core
      .board("")
      .map((r) =>
        keys
          .map((k) =>
            cell(
              k === "priority"
                ? priorityLabel(r.priority)
                : k === "applicants"
                  ? r.applicants.map(applicantLabel).join(" | ")
                  : r[k],
            ),
          )
          .join(","),
      ),
  ].join("\r\n")
}
const clean = (s: string) =>
  s
    .replaceAll("\\", "\\\\")
    .replace(/\r?\n|\r/g, "\\n")
    .replace(/[,;]/g, "\\$&")
const stamp = (s: string) =>
  s
    .replaceAll(/[-:]/g, "")
    .replace(" ", "T")
    .replace(/\.\d+Z$/, "Z")
function fold(line: string) {
  let size = 0,
    out = ""
  for (const ch of line) {
    const bytes = Buffer.byteLength(ch)
    if (size + bytes > 75) {
      out += "\r\n "
      size = 1
    }
    out += ch
    size += bytes
  }
  return out
}
export function calendar(core: Tracker) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Opportunity Tracker//EN", "CALSCALE:GREGORIAN"]
  for (const e of core.all(
    "SELECT c.*,o.title,o.link,p.title AS proposal FROM calendar_event c JOIN opportunity o ON o.id=c.opportunity_id LEFT JOIN proposal p ON p.id=c.proposal_id WHERE c.state!='removed' ORDER BY starts",
  )) {
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + e.operation_id + "@opportunity-tracker",
      "DTSTAMP:" + stamp(core.now()),
      e.starts.length === 10 ? "DTSTART;VALUE=DATE:" + stamp(e.starts) : "DTSTART:" + stamp(e.starts) + "Z",
      "SUMMARY:" +
        clean(
          (
            {
              follow_up: "Internal follow-up",
              deadline: "Deadline",
              decision: "Expected decision",
            } as Record<string, string>
          )[e.kind] +
            " — " +
            e.title +
            (e.proposal ? " — " + e.proposal : ""),
        ),
      "URL:" + clean(e.link),
      "END:VEVENT",
    )
  }
  return [...lines, "END:VCALENDAR", ""].map(fold).join("\r\n")
}

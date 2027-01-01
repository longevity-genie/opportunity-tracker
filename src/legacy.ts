import { decodeHTML } from "entities"
import { facts, factKeys, type Fact } from "./opportunity"
// Headers of sheets and reports written before a column was renamed.
const formerLabels: Partial<Record<Fact, string>> = { location: "Location" }
type Recorded = Partial<Record<Fact, string>>
export function recorded(v: Record<string, unknown>) {
  const out: Recorded = {}
  for (const k of factKeys) {
    const former = formerLabels[k]
    const value = v[k] ?? v[facts[k][0]] ?? (former && v[former])
    if (typeof value === "string" && value.trim()) out[k] = value.trim()
  }
  return out
}
export const identity = (title: string, link: string) => JSON.stringify([title.trim(), link.trim()])
// The legacy Markdown renderer emits pipe tables with embedded HTML anchors.
// Parse the numbered sections only. Preserve citations as text, never raw markup.
export function reportFields(md: string) {
  const rounds = new Map<string, Recorded>(),
    conflicts = new Set<string>()
  const plain = (s: string) => decodeHTML(s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim()
  let numbered = false,
    headers: string[] = []
  for (const line of md.split(/\r?\n/)) {
    if (line.startsWith("## ")) {
      numbered = /^## [1-9][ab]?\./.test(line)
      headers = []
      continue
    }
    if (!numbered || !line.startsWith("|")) continue
    const cells = line
      .slice(1, -1)
      .split(/(?<!\\)\|/)
      .map((x) => x.replaceAll("\\|", "|").trim())
    if (cells.includes("Opportunity title")) {
      headers = cells
      continue
    }
    if (!headers.length || headers.length !== cells.length) continue
    const title = cells[headers.indexOf("Opportunity title")]
    const href = (s: string) => s?.match(/<a\b[^>]*href="([^"]+)"/i)?.[1]
    const url = href(cells[headers.indexOf("Link")]) ?? href(title)
    if (!url) continue
    const key = identity(plain(title), decodeHTML(url))
    const obj = recorded(
      Object.fromEntries(
        headers.map((h, i) => [
          h,
          plain(cells[i].replace(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>(.*?)<\/a>/gi, "$2 ($1)")),
        ]),
      ),
    )
    const fields = rounds.get(key) ?? {}
    for (const k of factKeys) {
      if (!obj[k] || conflicts.has(key + k)) continue
      if (fields[k] && fields[k] !== obj[k]) {
        conflicts.add(key + k)
        delete fields[k]
      } else fields[k] = obj[k]
    }
    rounds.set(key, fields)
  }
  return rounds
}

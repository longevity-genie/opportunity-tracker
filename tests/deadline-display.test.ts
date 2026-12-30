import { expect, test } from "bun:test"
import { deadlineHtml, remaining } from "../web/deadline"

const zone = "Europe/Bucharest"
test("an exact cutoff crosses midnight and preserves the source zone", () => {
  const end = Date.parse("2027-01-01T23:59:00Z")
  const html = deadlineHtml(
    { deadline_utc: "2027-01-01 23:59:00", deadline_local: "23:59 GMT" },
    zone,
    end - 90 * 60000,
  )
  for (const s of ["2 Jan 2027", "01:59", "UTC+02:00", zone, "23:59 GMT", "1 h 30 min left", "Today"])
    expect(html).toContain(s)
  expect(html).not.toContain("Day-end estimate")
  expect(remaining(end, end, false)).toBe("Elapsed")
  expect(remaining(end, end - 1, false)).toBe("<1 min left")
})

test("a missing zone gives a separate day-end estimate across daylight saving", () => {
  const row = {
    deadline_date: "2027-03-28",
    deadline_local: "17:30, zone unknown",
    deadline_note: "Check <portal>",
  }
  const html = deadlineHtml(row, zone, Date.parse("2027-03-27T22:00:00Z"))
  for (const s of [
    "Cutoff unconfirmed",
    "Day-end estimate",
    "23:59",
    "UTC+03:00",
    "23 h 0 min to day-end",
    row.deadline_local,
    "Check &lt;portal&gt;",
  ])
    expect(html).toContain(s)
  expect(html).not.toContain("min left")
  expect(row).not.toHaveProperty("deadline_utc")
  expect(deadlineHtml({ deadline_local: "Rolling" }, zone)).not.toContain("23:59")
})

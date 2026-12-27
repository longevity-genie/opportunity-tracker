import { expect, test } from "bun:test"
import { stages } from "../src/opportunity"
import { applicationGroups } from "../web/sections"

test("applications are grouped by where they stand, the nearest result first and undated ones last", () => {
  const p = (title: string, status: string, more = {}) => ({ title, status, ...more })
  const groups = applicationGroups([
    p("No date", "submitted"),
    p("Later", "submitted", { decision_from: "2027-01-01", decision_to: "2027-03-01" }),
    p("Sooner", "waitlisted", { decision_from: "2027-02-01" }),
    p("Old no", "rejected", { submitted: "2025-01-01" }),
    p("New no", "rejected", { submitted: "2026-01-01" }),
  ])
  expect(groups.map((g) => [g.title, g.items.map((x) => x.title)])).toEqual([
    ["Waiting for a result", ["Sooner", "Later", "No date"]],
    ["Not selected", ["New no", "Old no"]],
  ])
  // Every stage has a place, so no application can vanish from the page.
  const every = applicationGroups(stages.map((s) => p(s, s))).flatMap((g) => g.items.map((x) => x.status))
  expect(every.toSorted()).toEqual([...stages].toSorted())
})

import { expect, test } from "bun:test"
import { recorded, reportFields, identity } from "../src/legacy"
import { facts } from "../src/opportunity"

const place = "1–3 May 2027. Example City, on site."

test("a location is read under its current label, its former one and its key", () => {
  for (const header of [facts.location[0], "Location", "location"])
    expect(recorded({ [header]: place })).toEqual({ location: place })
  expect(recorded({ "": place })).toEqual({})
})

test("a report with the former Location header keeps its locations", () => {
  const link = "https://example.org/call"
  const report = [
    "## 1. Calls",
    "| Opportunity title | Link | Location |",
    "|---|---|---|",
    `| Example call | <a href="${link}">open</a> | ${place} |`,
  ].join("\n")
  expect(reportFields(report).get(identity("Example call", link))).toEqual({ location: place })
})

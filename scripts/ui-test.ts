import { chromium } from "playwright-core"
import { strict as assert } from "node:assert"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { factKeys } from "../src/opportunity"
import { build } from "./build"
import { seed, enrichDemo } from "../src/demo"
import { catalogSchema } from "../src/model"
import { Tracker } from "../src/coordinator"
import { Auth, settings } from "../src/auth"
import { handler } from "../src/server"
import { record, server as worker } from "../tests/fixture"
import { importRecords } from "../src/transfer"

await build()
const folder = mkdtempSync(join(tmpdir(), "tracker-ui-"))
let now = Date.parse("2026-12-01T10:00:00Z")
const core = new Tracker(
  folder,
  catalogSchema.parse(Bun.YAML.parse(await Bun.file("config/rubrics.yaml").text())),
  [],
  () => new Date(now),
)
seed(core)
enrichDemo(core)
const sample = core.board("local").find((r) => r.id === "demo-0")!
const discussion = [
  "Confirm which partner can maintain the service and provide training after the first six months.",
  "The budget review needs the hosting estimate and the updated support plan. Include the figures for both years and explain who will handle each request.",
].join("\n\n")
core.change("demo", { type: "comment", id: sample.id, body: discussion })
const resultsUrl = "https://example.org/results/" + "a".repeat(64)
const research = {
  expected_project:
    sample.expected_project + "\nPublish the results of a usability study with an external partner.",
  expected_project_source: "Published report · 2026-11-12",
  previous_winners: sample.previous_winners + " (" + resultsUrl + ")",
  previous_winners_source: "Draft report · 2026-11-13",
  benefit: "Up to " + sample.benefit + " for infrastructure, maintenance and documentation",
}
const blocker = "Requires an enrolled student. No team member is enrolled."
core.manual(
  {
    id: sample.id,
    title: sample.title,
    link: sample.link,
    rubrics: sample.rubrics,
    state: "confirmed",
    fields: research,
    fit: { eligibility: "not_eligible", reason: blocker },
  },
  "demo",
)
const fromProposal = core.board("local").find((r) => r.status === "conditional")!
core.change("demo", {
  type: "proposal",
  id: fromProposal.id,
  revision: 0,
  title: "Pilot application",
  status: "draft",
  applicants: [],
  notes: "Keep the supporting figures",
  drafts: [{ label: "Figures", url: "https://example.org/figures" }],
})
core.tick()
const failedSource = core.config.sources[0]
const decisions = core.all("SELECT body FROM open_question ORDER BY id")
for (let i = 0; i < 4; i++) {
  core.observe(worker, record(core.claim(worker, false, failedSource.id), { outcome: "timeout" }))
  now += 21 * 60_000
}
importRecords(
  core,
  { name: "reader", role: "import" },
  [
    {
      type: "search",
      id: "test-coverage",
      side: "laptop",
      started: core.now(),
      connectors: [{ connector: "whatsapp", read: 3, unverified: 2, failed: 1 }],
    },
  ],
  false,
)
const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("starting") })
const cfg = settings({ PORT: String(server.port), TRACKER_DASHBOARD: "1" })
server.reload({ fetch: handler(core, new Auth(cfg), true) })
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? Bun.which("google-chrome") ?? Bun.which("chromium") ?? undefined,
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.goto(cfg.origin)
  await page.locator(".tabulator-row").first().waitFor()
  const click = async (sel: string) => page.locator(sel).first().click()
  const wait = async (sel: string) => page.locator(sel).first().waitFor()
  const sampleRow = page.locator('.tabulator-row:has([data-row="demo-0"])')
  const organiser = sampleRow.locator("[tabulator-field=title] a")
  const checkEvidence = async () => {
    // A phone row starts collapsed; its full text is one tap away.
    const more = sampleRow.locator('.expand-row[aria-expanded="false"]')
    if (await more.count()) await more.click()
    const timing = await sampleRow.locator("[tabulator-field=deadline_date]").innerText()
    assert(timing.includes(core.config.audience.timezone), timing)
    assert(timing.includes("Cutoff unconfirmed"), timing)
    assert(timing.includes("23:59"), timing)
    assert.equal(await page.locator(".tabulator-col[tabulator-field=title] .column-filter").count(), 1)
    const facts = sampleRow.locator(".research")
    assert((await facts.nth(0).innerText()).includes(research.benefit))
    assert.equal(await facts.filter({ hasText: sample.eligibility }).filter({ visible: true }).count(), 1)
    assert.equal(await facts.nth(0).locator("strong").first().innerText(), sample.benefit.slice(1))
    assert.equal(await facts.nth(0).locator(".fact-keyword").first().innerText(), "Up to")
    const warning = sampleRow.locator("[tabulator-field=title] .fit-warning")
    assert.equal(await warning.count(), 1)
    assert.equal(await warning.innerText(), "Likely not a match\n" + blocker)
    assert.equal(await page.locator(".tabulator-row .fit-warning").count(), 1)
    const text = await sampleRow.textContent()
    for (const value of [sample.title, sample.eligibility, ...Object.values(research)])
      assert(text?.includes(value), "Missing board text: " + value)
    assert.equal(
      await sampleRow.locator("a").filter({ hasText: resultsUrl }).getAttribute("href"),
      resultsUrl,
    )
    const clipped = await sampleRow
      .locator(".tabulator-cell, .stack > *, .research, .comment-text span")
      .evaluateAll((nodes) =>
        nodes
          .filter(
            (el) =>
              el.clientWidth &&
              (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1),
          )
          .map((el) => el.className + " " + el.getAttribute("tabulator-field")),
      )
    assert.deepEqual(clipped, [])
    assert.equal(await organiser.count(), 1)
    assert.equal(await organiser.getAttribute("href"), sample.link)
    assert.equal(await organiser.innerText(), sample.link)
  }
  await checkEvidence()
  const chooseFilter = async (field: string, value: string) => {
    await click('button[data-filter="' + field + '"]')
    await click('.filter-choices [data-value="' + value + '"]')
    await click(".filter-choices .done")
  }
  const picks = page.locator(".tabulator-row .pick-row")
  assert((await picks.count()) > 1)
  await picks.first().check()
  await picks.nth(1).check()
  await wait('#selection-count:text("2 selected")')
  await click("#compare")
  assert.equal(await page.locator(".compare-entry").count(), 2)
  await click("#compare")
  await page.fill("#query", "no matching title in this view")
  await wait('#selection-count:has-text("2 hidden")')
  assert(await page.isDisabled("#save-selected"))
  await page.fill("#query", "")
  await click("#clear-selected")
  assert.equal(await page.locator(".pick-row:checked").count(), 0)
  await page.fill("#query", sample.title)
  await page.locator(".pick-all").check()
  assert.equal(await page.locator(".pick-row:checked").count(), 1)
  await page.fill("#query", "")
  assert.equal(await page.locator(".pick-all").evaluate((e) => (e as HTMLInputElement).indeterminate), true)
  await click("#clear-selected")
  const remove = sampleRow.locator(".remove-call")
  assert.equal(await remove.count(), 1)
  const savedBefore = await sampleRow.locator(".star").getAttribute("aria-pressed")
  page.once("dialog", (dialog) => dialog.dismiss())
  await remove.click()
  assert.equal(await sampleRow.locator(".star").getAttribute("aria-pressed"), savedBefore)
  page.once("dialog", (dialog) => dialog.accept("Team decision"))
  await remove.click()
  await wait('#notice:text("Moved to Removed")')
  await click('[data-view="bin"]')
  await sampleRow.locator(".restore-call").click()
  await wait('#notice:text("Restored")')
  await click('[data-view="open"]')
  await remove.waitFor()
  assert.equal(await sampleRow.locator(".star").getAttribute("aria-pressed"), savedBefore)
  assert.equal(await page.locator("#drawer[open]").count(), 0)
  const marker = sampleRow.locator(".unread-call")
  assert.equal(await marker.count(), 1)
  assert((await marker.innerText()).includes("New"))
  await sampleRow.locator("[tabulator-field=title] .stack > b").click()
  await wait("#drawer[open]")
  await marker.waitFor({ state: "detached" })
  await page.fill("#comment textarea", "Unsent review")
  core.change("Colleague", {
    type: "details",
    id: sample.id,
    version: core.board("local").find((r) => r.id === sample.id)!.version,
    fields: { scope: "Eligibility revised." },
  })
  await page.locator("#drawer .live-warning").waitFor({ timeout: 10000 })
  assert.equal(await page.inputValue("#comment textarea"), "Unsent review")
  await page.keyboard.press("Escape")
  await marker.waitFor({ timeout: 10000 })
  assert((await marker.innerText()).includes("Updated"))
  assert((await marker.innerText()).includes("Colleague"))
  await sampleRow.locator("[tabulator-field=title] .stack > b").click()
  await wait('#drawer:has-text("Eligibility revised.")')
  await marker.waitFor({ state: "detached" })
  await page.keyboard.press("Escape")
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: cfg.origin })
  const benefitText = sampleRow.locator("[tabulator-field=benefit] .research")
  await benefitText.scrollIntoViewIfNeeded()
  const box = (await benefitText.boundingBox())!
  await page.mouse.move(box.x + 1, box.y + 8)
  await page.mouse.down()
  await page.mouse.move(box.x + 110, box.y + 8, { steps: 10 })
  await page.mouse.up()
  assert.equal(await page.locator("#drawer[open]").count(), 0)
  const selected = await page.evaluate(() => getSelection()?.toString())
  assert(selected?.includes("Up to"))
  await page.keyboard.press("Control+c")
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), selected)
  await benefitText.dblclick({ position: { x: 10, y: 8 } })
  assert.equal(await page.locator("#drawer[open]").count(), 0)
  assert(await page.evaluate(() => getSelection()?.toString().includes("Up")))
  await click('[data-ask="demo-0"]')
  const questionText = "Is this open to individuals?"
  const padded = questionText + "  "
  await page.fill("#ask-body", padded)
  await page.route("**/ui/change", (route) => route.fulfill({ status: 502, body: "" }), { times: 1 })
  await click("#ask-lead .primary")
  await page
    .locator("#qa [role=status]")
    .filter({ hasText: /draft.*try again/i })
    .waitFor()
  assert.match(await page.innerText("#qa [role=status]"), /draft.*try again/i)
  assert.equal(await page.inputValue("#ask-body"), padded)
  assert.equal(core.requests().length, 0)
  // The server accepted the retry but the connection broke before the response arrived.
  await page.route(
    "**/ui/change",
    async (route) => {
      await route.fetch()
      await route.fulfill({ status: 200, body: "" })
    },
    { times: 1 },
  )
  await click("#ask-lead .primary")
  await wait('#qa-history:has-text("Waiting for the lead")')
  await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>("#ask-lead button")!.disabled)
  assert.equal(await page.inputValue("#ask-body"), "")
  assert.deepEqual(
    core.requests().map((q) => q.body),
    [questionText],
  )
  const [pending] = core.requests()
  assert.equal(pending.opportunity_id, sample.id)
  const clientFile = join(folder, "qa-client.json")
  await Bun.write(clientFile, JSON.stringify({ origin: cfg.origin }))
  const watcher = Bun.spawn([process.execPath, "--no-env-file", "scripts/watch-requests.ts", "--once"], {
    env: { ...process.env, OPPORTUNITY_CLIENT: clientFile },
    stdout: "pipe",
  })
  const line = await new Response(watcher.stdout).text()
  assert.equal(await watcher.exited, 0)
  assert(line.includes("1 open") && !line.includes(pending.body))
  await page.fill("#ask-body", "Unsent follow-up")
  const reply = await page.request.post(cfg.origin + "/mcp", {
    headers: { Accept: "application/json, text/event-stream" },
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "resolve_request",
        arguments: {
          request_id: pending.id,
          answer: "Yes. See https://example.org/faq#individuals",
          correction: {
            expected_version: pending.version,
            reference: "https://example.org/faq",
            fields: { scope: "Individual applications accepted." },
          },
        },
      },
    },
  })
  assert.equal((await reply.json()).result.isError, undefined)
  await page.locator('#qa-history a[href="https://example.org/faq#individuals"]').waitFor({ timeout: 10000 })
  await wait('#qa-history:has-text("Changed: Scope")')
  assert.equal(await page.inputValue("#ask-body"), "Unsent follow-up")
  await page.keyboard.press("Escape")
  await page.reload()
  await wait('#qa-count:text("1")')
  await click("#qa-inbox")
  await click("#qa-history [data-read]")
  await page.locator("#qa-count:empty").waitFor({ state: "attached" })
  await click("#qa-history [data-round]")
  await wait('#drawer:has-text("Individual applications accepted.")')
  await page.keyboard.press("Escape")
  await page.locator(".tabulator-row").first().waitFor()
  await page.context().route(sample.link, (route) => route.fulfill({ body: sample.title }))
  const [external] = await Promise.all([page.waitForEvent("popup"), organiser.click()])
  await external.waitForURL(sample.link)
  await external.close()
  assert.equal(await page.locator("#drawer[open]").count(), 0)
  await click("#lead-launch")
  const chatInput = page.locator("#lead-chat textarea")
  await chatInput.fill("Which deadlines overlap?  ")
  await chatInput.press("Enter")
  await wait("#lead-pending")
  assert.equal(await page.locator("#lead-pending").innerText(), "Sent · Waiting for the lead")
  const [direct] = core.requests()
  assert.equal(direct.opportunity_id, null)
  assert.equal(direct.body, "Which deadlines overlap?")
  const acknowledge = (note?: string) =>
    page.request.post(cfg.origin + "/mcp", {
      headers: { Accept: "application/json, text/event-stream" },
      data: {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "acknowledge_request", arguments: { request_id: direct.id, note } },
      },
    })
  await acknowledge()
  await wait('#lead-pending:has-text("Seen by the lead · Working on a reply")')
  await wait('#lead-chat .mine small:has-text("Seen")')
  await acknowledge("Comparing <b>dates</b>")
  await wait('#lead-pending:has-text("Comparing <b>dates</b>")')
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "seen.png") })
  await chatInput.fill("Unsent follow-up")
  await chatInput.press("Escape")
  const answer = await page.request.post(cfg.origin + "/mcp", {
    headers: { Accept: "application/json, text/event-stream" },
    data: {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "resolve_request",
        arguments: { request_id: direct.id, answer: "Two overlap. See https://example.org/calendar" },
      },
    },
  })
  assert.equal((await answer.json()).result.isError ?? false, false)
  await page.locator('#lead-launch span:text("1")').waitFor({ timeout: 10000 })
  await click("#lead-launch")
  await wait('#lead-chat a[href="https://example.org/calendar"]')
  assert.equal(await chatInput.inputValue(), "Unsent follow-up")
  await page.locator("#lead-launch span:empty").waitFor({ state: "attached" })
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "chat.png") })
  await click("#lead-chat header button")
  for (const tab of ["proposals", "directions", "directory", "questions", "sources", "board"]) {
    await click(`[data-page="${tab}"]`)
    await page.locator("#lead-launch").click({ trial: true, timeout: 3000 })
  }
  const cellWidth = (field: string) =>
    sampleRow.locator(`[tabulator-field="${field}"]`).evaluate((el) => el.clientWidth)
  const initialWidth = await cellWidth("eligibility")
  const initialComments = await cellWidth("comments")
  await page.setViewportSize({ width: 1920, height: 940 })
  await page.waitForFunction(
    (before) => document.querySelector(".tabulator-row [tabulator-field=eligibility]")!.clientWidth > before,
    initialWidth,
  )
  assert((await cellWidth("eligibility")) > (await cellWidth("expected_project")))
  assert((await cellWidth("benefit")) > (await cellWidth("deadline_date")))
  assert((await cellWidth("previous_winners")) > (await cellWidth("expected_project")))
  const holder = (await page.locator(".tabulator-tableholder").boundingBox())!
  const winners = (await sampleRow.locator("[tabulator-field=previous_winners]").boundingBox())!
  assert(winners.x + winners.width <= holder.x + holder.width)
  const resizeColumn = async (field: string, delta: number) => {
    const before = await cellWidth(field)
    const grip = (await page
      .locator(`.tabulator-col[tabulator-field=${field}] + .tabulator-col-resize-handle`)
      .boundingBox())!
    const x = grip.x + grip.width / 2,
      y = grip.y + grip.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + delta, y)
    await page.mouse.up()
    assert.equal(await cellWidth(field), before + delta)
  }
  await resizeColumn("eligibility", 52)
  const comments = sampleRow.locator(".comment-text span")
  await comments.scrollIntoViewIfNeeded()
  assert.equal(await comments.textContent(), discussion)
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "comments.png") })
  const titleHeader = page.locator(".tabulator-col[tabulator-field=title]")
  assert.equal(
    await titleHeader.evaluate((el) => getComputedStyle(el).backgroundColor),
    await page.locator(".tabulator-header").evaluate((el) => getComputedStyle(el).backgroundColor),
    "Scrolling labels must be covered by the pinned header",
  )
  assert(initialComments >= initialWidth, `Comments only occupy ${initialComments}px`)
  assert((await cellWidth("comments")) > initialComments)
  assert((await cellWidth("comments")) > (await cellWidth("eligibility")))
  await resizeColumn("comments", -52)
  await checkEvidence()
  await page.locator(".tabulator-tableholder").evaluate((el) => (el.scrollLeft = 0))
  await page.setViewportSize({ width: 1440, height: 940 })
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "board.png") })
  await click('[data-view="urgent"]')
  await wait('#count:text("7 of 12")')
  await click('[data-view="all"]')
  await chooseFilter("status", "applying")
  await wait(`.tabulator-row:has([data-row="${fromProposal.id}"]) .badge.applying`)
  await click("#clear")
  await page.fill("#query", "no team member is enrolled")
  await wait('#count:text("1 of 12")')
  await wait(".tabulator-row .fit-warning")
  await page.fill("#query", "creative data")
  await wait('#count:text("1 of 12")')
  await click("#clear")
  await chooseFilter("status", "submitted")
  await wait('#count:text("2 of 12")')
  await chooseFilter("status", "applying")
  assert.equal(await page.locator("#status option:checked").count(), 2)
  await click('[data-view="saved"]')
  await click('[data-view="all"]')
  assert.deepEqual(
    await page
      .locator("#status option:checked")
      .evaluateAll((nodes) => nodes.map((n) => (n as HTMLOptionElement).value).sort()),
    ["applying", "submitted"],
  )
  await click("#clear")
  await wait('#count:text("12 of 12")')
  const header = (field: string) => `.tabulator-header [tabulator-field="${field}"]`
  const funnel = (field: string) => header(field) + " .column-filter"
  for (const [field, term] of [
    ["eligibility", "maintainers"],
    ["expected_project", "usability"],
    ["previous_winners", "atlas collective"],
  ]) {
    await click(funnel(field))
    await page.fill(".table-popover [name=" + field + "]", term)
    await wait('#count:text("1 of 12")')
    await page.keyboard.press("Enter")
    await click("#clear")
  }
  for (const field of [...factKeys, "next_action"])
    assert.equal(await page.locator(header(field)).isVisible(), true, field)
  await wait(header("mechanism"))
  assert.equal(await sampleRow.locator("[tabulator-field=mechanism]").innerText(), sample.mechanism)
  await page.keyboard.press("Escape")
  for (const width of [390, 1280, 360, 1440]) {
    await page.setViewportSize({ width, height: 940 })
    await wait(width < 760 ? ".mobile-facts" : header("mechanism"))
    await checkEvidence()
  }
  await click("#columns")
  await page.uncheck('.column-picker [value="mechanism"]')
  await page.keyboard.press("Escape")
  await page.reload()
  await wait(".tabulator-row")
  assert.equal(await page.locator(header("mechanism")).isVisible(), false)
  await click("#columns")
  await page.check('.column-picker [value="mechanism"]')
  await page.keyboard.press("Escape")
  await page.reload()
  await wait(".tabulator-row")
  await wait(header("mechanism"))
  await click('[data-view="all"]')
  await wait('#count:text("12 of 12")')
  await checkEvidence()
  await click(header("title") + " .tabulator-col-sorter")
  await wait(header("title") + '[aria-sort="ascending"]')
  await click(funnel("priority"))
  await click('.filter-choices [data-value="0"]')
  await wait('#count:text("1 of 12")')
  await click('.filter-choices [data-value="1"]')
  assert.equal(await page.locator(".filter-choices [aria-pressed=true]").count(), 2)
  await click('.filter-choices [data-value="1"]')
  await click(".filter-choices .done")
  assert.equal(await page.inputValue("#filters [name=priority]"), "0")
  await wait(funnel("priority") + ".active")
  await wait(header("priority") + '[aria-sort="none"]')
  await wait(header("title") + '[aria-sort="ascending"]')
  await click(funnel("call_status"))
  await click('.filter-choices [data-value="new"]')
  await wait('#count:text("0 of 12")')
  assert.equal(await page.inputValue("#status"), "new")
  await click(funnel("priority"))
  await click('.filter-choices [data-value=""]')
  await wait('#count:text("5 of 12")')
  await click("#clear")
  await click(funnel("rubrics"))
  await click('.filter-choices [data-value="software"]')
  await wait('#count:text("2 of 12")')
  await click(funnel("title"))
  await page.fill(".table-popover [name=title]", "civic")
  await wait('#count:text("1 of 12")')
  await page.keyboard.press("Enter")
  await click(funnel("benefit"))
  await page.fill(".table-popover [name=benefit]", "equipment")
  await wait('#count:text("0 of 12")')
  await click('.table-popover button:text("Clear")')
  await wait('#count:text("1 of 12")')
  await click("#clear")
  await click(funnel("applicants"))
  await page.selectOption(".table-popover [name=kind]", "consortium")
  await wait('#count:text("1 of 12")')
  await page.keyboard.press("Escape")
  await click("#clear")
  assert.equal(await page.locator(".column-filter.active").count(), 0)
  await page.reload()
  const rank = '[data-row="demo-0"][data-tracking="priority"]'
  const state = '[data-row="demo-0"][data-tracking="status"]'
  await page.selectOption(rank, "3")
  await wait('#notice:text("Priority saved")')
  await page.selectOption(state, "conditional")
  await wait('#notice:text("Status saved")')
  await click(".tabulator-row .quick-people")
  await page.selectOption(".assign-panel .picker-buttons select", { label: "Team member · Livia" })
  await click(".assign-panel .primary")
  await wait('.tabulator-row .quick-people:has-text("Livia")')
  assert.equal(await page.locator("dialog[open]").count(), 0)
  await page.reload()
  await wait(rank)
  assert.equal(await page.inputValue(rank), "3")
  assert.equal(await page.inputValue(state), "conditional")
  await wait('.tabulator-row .quick-people:has-text("Livia")')
  assert.equal(
    core.board("local").find((r) => r.id === "demo-0")?.next_action,
    "Confirm the project budget and request a letter of support.",
  )
  await click(".tabulator-row .quick-people")
  await click(".assign-panel .input-row:last-child button")
  await click(".assign-panel .primary")
  await page.waitForFunction(
    () => document.querySelector(".tabulator-row .quick-people b")?.textContent === "Open Tools Lab",
  )
  await page.selectOption(rank, "1")
  await wait('#notice:text("Priority saved")')
  await page.selectOption(state, "applying")
  await wait('#notice:text("Status saved")')
  await click('button[aria-label="Save New Perspectives in Health"]')
  await wait('button[aria-label="Unsave New Perspectives in Health"]')
  const saved = core.board("local").filter((r) => r.saved)
  const savedIds = async () =>
    page
      .locator('.tabulator-row [data-tracking="priority"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-row")).sort())
  const high = saved.filter((r) => r.priority === 1)
  assert.equal(saved.length, 4)
  assert.equal(high.length, 1)
  await click(funnel("priority"))
  await click('.filter-choices [data-value="1"]')
  await click('[data-view="saved"]')
  assert.deepEqual(await savedIds(), saved.map((r) => r.id).sort())
  assert.equal(await page.inputValue("#filters [name=priority]"), "")
  await click(funnel("priority"))
  await click('.filter-choices [data-value="1"]')
  assert.deepEqual(await savedIds(), high.map((r) => r.id).sort())
  assert.equal(await page.innerText('[data-view="saved"] span'), high.length + " of " + saved.length)
  await click("#clear")
  assert.deepEqual(await savedIds(), saved.map((r) => r.id).sort())
  await click('[data-view="open"]')
  assert.equal(await page.inputValue("#filters [name=priority]"), "1")
  await page.fill("#query", sample.title)
  await chooseFilter("status", "applying")
  await chooseFilter("rubric", sample.rubrics[0])
  await click('[data-view="saved"]')
  assert.deepEqual(await savedIds(), saved.map((r) => r.id).sort())
  await page.fill("#query", "no such saved opportunity")
  await click("#refresh")
  await wait('#notice:text("Workspace refreshed")')
  assert.equal(await page.innerText('[data-view="saved"] span'), "0 of " + saved.length)
  await click('[data-view="open"]')
  assert.equal(await page.inputValue("#query"), sample.title)
  assert.equal(await page.inputValue("#rubric"), sample.rubrics[0])
  assert.equal(await page.inputValue("#status"), "applying")
  assert.equal(await page.inputValue("#filters [name=priority]"), "1")
  await click("#clear")
  await click(".tabulator-row [tabulator-field=title] b")
  await wait('#drawer .fact:has-text("' + research.previous_winners_source + '")')
  await page.selectOption("#track [name=status]", "submitted")
  await click("#track .primary")
  await wait("#drawer .badge.submitted")
  await page.fill("#comment textarea", "Stakeholder review <b>Monday</b>")
  await click("#comment button")
  await wait('.note p:text("Stakeholder review")')
  assert.equal(await page.locator(".note p b").count(), 0)
  await page.reload()
  await click(".tabulator-row .comments")
  await wait('.note p:text("Stakeholder review")')
  // Exclude a call not yet applied for, with a reason, then restore it.
  await page.keyboard.press("Escape")
  await click('.tabulator-row [tabulator-field=title] b:has-text("Creative Data Residency")')
  page.once("dialog", (d) => d.accept("Not our field"))
  await click("#exclude")
  await wait('#notice:text("Moved to Removed")')
  await wait('.excluded-why:has-text("Not our field")')
  await click("#restore")
  await wait('#notice:text("Restored")')
  // A research prompt for the call, copied for a chat assistant.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: cfg.origin })
  await click("#copy-prompt")
  await wait('#notice:text("Prompt copied")')
  const prompt = await page.evaluate(() => navigator.clipboard.readText())
  assert.match(prompt, /approximate EUR/)
  assert.match(prompt, /blank application form/)
  assert.match(prompt, /Expected project.*Application materials.*PDF.*video/)
  assert.match(prompt, /what the product does and which services the credits cover/)
  assert.ok(
    prompt.includes('"Creative Data Residency"') && prompt.includes("Who exactly may apply"),
    prompt.slice(0, 200),
  )
  await page.keyboard.press("Escape")
  await click("#add")
  await page.fill("#new-form [name=title]", "New grant")
  await page.fill("#new-form [name=link]", "https://example.org/new")
  await click("#new-form .primary")
  await wait('#drawer h2:text("New grant")')
  await page.keyboard.press("Escape")
  await click('[data-page="questions"]')
  assert.deepEqual(
    (await page.locator(".entry h3").allTextContents()).sort(),
    decisions.map((q) => q.body).sort(),
  )
  await page.locator(".entry input").first().fill("Confirmed")
  await click(".entry form button")
  await wait('#question-count:text("1")')
  await click('[data-page="sources"]')
  await wait('#searches:has-text("WhatsApp")')
  await wait('#searches:has-text("2 unverified")')
  await click("#searches .search-batch summary")
  await wait('#searches .search-problem:has-text("The check timed out")')
  const attempts = await page
    .locator("#searches .search-problem small")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
  assert.equal(attempts.length, 4)
  assert(
    attempts.every((top, index) => !index || top > attempts[index - 1]),
    "Retry times must be on separate lines",
  )
  assert.equal(
    await page.locator("#searches .search-problem a").first().getAttribute("href"),
    failedSource.url,
  )
  assert.equal(await page.locator("#searches .search-problem a").first().getAttribute("target"), "_blank")
  await click("#failed-only")
  assert.deepEqual(
    await page
      .locator(".source-row:visible [data-source]")
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute("data-source"))),
    [failedSource.id],
  )
  await page.getByRole("searchbox", { name: "Find a source" }).fill("no matching sources")
  assert.equal(await page.locator(".source-row:visible").count(), 0)
  await page.getByRole("searchbox", { name: "Find a source" }).fill("")
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "searches.png") })
  await click(".source-row:visible [data-queue]")
  await wait('#notice:text("Source check queued")')
  assert.equal(core.health().find((h) => h.source_id === failedSource.id)?.status, "open")
  assert.ok((await page.locator(".source-row:visible").count()) > 1)
  await wait(".entry h3")
  await click('[data-page="board"]')
  await page.setViewportSize({ width: 390, height: 844 })
  await wait(".tabulator-row [tabulator-field=deadline_date]")
  await page.waitForFunction(() => document.querySelectorAll(".tabulator-header .tabulator-col").length === 3)
  await wait(".mobile-facts")
  await click("#lead-launch")
  await wait('#lead-chat a[href="https://example.org/calendar"]')
  const bounds = await page.locator("#lead-chat").boundingBox()
  assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390)
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "mobile-chat.png") })
  await click("#lead-chat header button")
  await checkEvidence()
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "board-phone.png") })
  assert(
    (await page.locator(".tabulator-row [tabulator-field=deadline_date]").first().boundingBox())!.x < 270,
  )
  await click(funnel("deadline_date"))
  await page.selectOption(".table-popover [name=due]", "unknown")
  await wait('#count:text("1 of 13")')
  await click(".table-popover .primary")
  await click("#clear")
  await page.selectOption(rank, "2")
  await wait('#notice:text("Priority saved")')
  assert.equal(await page.locator("dialog[open]").count(), 0)
  await page.selectOption(rank, "1")
  await page.waitForFunction(() => document.querySelector(".tabulator-row .rank-1"))
  await click(".tabulator-row [tabulator-field=title] b")
  await wait("#drawer .badge.submitted")
  await page.keyboard.press("Escape")
  await page.setViewportSize({ width: 1400, height: 940 })
  await click("#advanced")
  await chooseFilter("priority", "0")
  await wait(funnel("priority") + ".active")
  await wait('#count:text("1 of 13")')
  await page.selectOption("#filters [name=kind]", "consortium")
  await wait('#count:text("0 of 13")')
  await click("#clear")
  await page.selectOption("#filters [name=policy]", "prohibited")
  await click("#compare")
  await wait('.compare-fields:has-text("generated images")')
  await click("#clear")
  await wait('.compare-entry:has-text("' + research.previous_winners_source + '")')
  assert.equal(
    await page
      .locator(".compare-entry")
      .filter({ hasText: sample.title })
      .locator("a.organiser")
      .getAttribute("href"),
    sample.link,
  )
  await click("#compare")
  await click("[data-page=directory]")
  await click('[data-person=""]')
  await page.selectOption("#editor [name=kind]", "consortium")
  await page.fill("#editor [name=name]", "Example consortium")
  await click("#editor .primary")
  await wait('.directory h3:text("Example consortium")')
  await click('[data-person=""]')
  await page.fill("#editor [name=name]", "Example person")
  await page.locator("#editor [name=groups]").first().check()
  await page.locator("#editor [name=rubrics][value=research]").check()
  await click("#editor .primary")
  await wait('.directory h3:text("Example person")')
  await click("[data-page=board]")
  await click(".tabulator-row [tabulator-field=title] b")
  await click("#edit-details")
  await page.fill("#editor [name=ai_policy]", "Authorship disclosure only")
  await click("#editor .primary")
  await wait('#drawer .fact:has-text("Authorship disclosure only")')
  await page.selectOption("#track [name=priority]", "0")
  await page.selectOption("#track .picker-buttons select", { label: "Consortium · Example consortium" })
  await click("#track .primary")
  await wait('#notice:text("Team tracking saved")')
  await click("#add-proposal")
  await page.fill("#editor [name=title]", "Third application")
  await page.fill("#editor [data-url]", "https://docs.google.com/document/d/fixture/edit")
  await click("#more-drafts")
  await page.locator("#editor [data-label]").last().fill("Budget")
  await page.locator("#editor [data-url]").last().fill("https://example.org/budget")
  await click("#editor .primary")
  await wait('.proposal h3:text("Third application")')
  await page.keyboard.press("Escape")
  await click("[data-page=proposals]")
  await wait('.proposal a:text("Budget")')
  await click("[data-page=sources]")
  await click("#new-source")
  await page.fill("#editor [name=title]", "Grant notices")
  await page.fill("#editor [name=id]", "grant-mail")
  await page.selectOption("#editor [name=kind]", "connector")
  await page.fill("#editor [name=url]", "gmail:label:grants")
  await page.fill("#editor [name=connector]", "gmail")
  await page.fill("#editor [name=query]", "label:grants")
  await page.locator("#editor [name=rubrics]").first().check()
  await click("#editor .primary")
  await wait('.source-row h3:text("Grant notices")')
  await click("[data-queue=grant-mail]")
  await wait('#notice:text("Source check queued")')
  await page.reload()
  await click("[data-page=proposals]")
  await wait('.proposal a:text("Budget")')
  await wait('#page-title:text("Applications")')
  // One group at a time, search inside it, and calls the team refused with the reason.
  const shown = () => page.locator(".application-group:visible h2").allTextContents()
  const all = await shown()
  assert(all.length > 1 && all.includes("In preparation"), all.join())
  await click('[data-group="In preparation"]')
  assert.deepEqual(await shown(), ["In preparation"])
  await page.fill('[aria-label="Find an application"]', "third application")
  assert.equal(await page.locator(".application-group .proposal:visible").count(), 1)
  await click('.proposal:has-text("Third application") [data-proposal]')
  await page.fill("#editor [name=notes]", "Third application needs the budget form")
  await click("#editor .primary")
  await wait('.proposal p:text("needs the budget form")')
  assert.deepEqual(await shown(), ["In preparation"])
  await page.fill('[aria-label="Find an application"]', "")
  await click('[data-group=""]')
  assert.deepEqual(await shown(), all)
  const refused = core.board("local").find((r) => r.call_status === "new")!
  core.change("local", {
    type: "track",
    id: refused.id,
    revision: refused.revision,
    status: "passed",
    declined_reason: "Needs relocation",
  })
  await page.reload()
  await click("[data-page=proposals]")
  await wait('.application-group[data-title="Turned down by us"] p:text("Needs relocation")')
  // The Team page groups its entries and opens a name's applications.
  await click("[data-page=directory]")
  const teams = await page.locator(".team-group h2").allTextContents()
  assert.deepEqual(teams, ["People", "Teams and projects", "Partners"])
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "team.png"), fullPage: true })
  const name = await page.locator("[data-applied]").first().getAttribute("data-applied")
  await click("[data-applied]")
  await wait('#page-title:text("Applications")')
  assert.equal(await page.inputValue('[aria-label="Find an application"]'), name)
  assert((await page.locator(".application-group .proposal:visible").count()) > 0)
  await page.fill('[aria-label="Find an application"]', "")
  // Directions: a new one is linked, and an idea finds it with the words they share.
  await click("[data-page=directions]")
  await click('[data-kind="direction"]')
  await page.fill("#editor [name=title]", "Wearable forecasts")
  await page.fill("#editor [name=summary]", "Jewellery that shows sensor predictions")
  await page.locator("#editor [name=person]").first().check()
  await click("#editor .primary")
  await wait('.directory h3:text("Wearable forecasts")')
  await click('[data-kind="project"]')
  await page.fill("#editor [name=title]", "Pulse bracelet")
  await page.locator("#editor [name=topic]").first().check()
  await click("#editor .primary")
  await wait('.directory .entry:has(h3:text("Wearable forecasts")) button:text("Pulse bracelet")')
  await page.fill(".idea textarea", "a jewel with predictions")
  await wait('.connection:has-text("Directions") li:has-text("Wearable forecasts") small:text("jewel")')
  if (process.env.SHOTS)
    await page.screenshot({ path: join(process.env.SHOTS, "directions.png"), fullPage: true })
  await page.fill(".idea textarea", "zzqx")
  await wait('#connections:has-text("new direction")')
  assert.deepEqual(errors, [])
  await click("[data-page=proposals]")
  if (process.env.SHOTS) {
    await page.screenshot({ path: join(process.env.SHOTS, "applications.png") })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: join(process.env.SHOTS, "applications-phone.png") })
  }
  await page.setViewportSize({ width: 1440, height: 940 })
  await page.reload()
  await wait(".tabulator-row")
  const incoming = "Collaborative review fund"
  await page.fill("#query", incoming)
  const other = await browser.newPage()
  await other.goto(cfg.origin)
  await other.click("#add")
  await other.fill("#new-form [name=title]", incoming)
  await other.fill("#new-form [name=link]", "https://example.org/collaborative")
  await other.click("#new-form .primary")
  await other.locator("#drawer[open]").waitFor({ timeout: 8000 })
  const incomingRow = page.locator(".tabulator-row").filter({ hasText: incoming })
  // Both tabs share a login. Opening on either clears the marker everywhere.
  await incomingRow.waitFor({ timeout: 10000 })
  await incomingRow.locator(".unread-call").waitFor({ state: "detached", timeout: 10000 })
  assert.equal(await page.inputValue("#query"), incoming)
  await other.close()
  core.change("Colleague", {
    type: "add",
    title: incoming + " II",
    link: "https://example.org/next",
    rubric: sample.rubrics[0],
  })
  await page
    .locator('.tabulator-row:has-text("Collaborative review fund II") .unread-call[data-kind="new"]')
    .waitFor({ timeout: 10000 })
  assert.equal(await page.inputValue("#query"), incoming)
  assert.deepEqual(errors, [])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator(".pick-row").first().check()
  await page.locator(".pick-row").nth(1).check()
  await click('[data-bulk="submit"]')
  await wait('#editor [data-target-index]:has-text("fund II")')
  await click('#editor button:text("Cancel")')
  await click("#save-selected")
  await wait('#notice:text("2 opportunities updated")')
  assert.deepEqual(
    core
      .board("local")
      .filter((r) => r.title.startsWith(incoming) && r.saved)
      .map((r) => r.title)
      .sort(),
    [incoming, incoming + " II"],
  )
  const recorded = await page.locator(".tabulator-row [tabulator-field=title] b").first().innerText()
  assert(recorded.startsWith(incoming))
  const target = core.board("local").find((r) => r.title === recorded)!
  const applications = () =>
    core
      .proposals()
      .filter((p) => p.opportunity_id === target.id)
      .map((p) => [p.applicants.map((a: { name: string }) => a.name).join(), p.status, p.submitted])
      .sort()
  await page.locator(".submit-call").first().click()
  await click("#editor .primary")
  await wait('#editor [role=alert]:has-text("Choose who submitted")')
  await page.fill('#submitters [aria-label="Applicant name"]', "Ada Example")
  await page.fill("#editor [name=submitted]", core.today())
  await click("#editor summary")
  await page.fill('#planners [aria-label="Applicant name"]', "Ben Example")
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "submit.png") })
  await click("#editor .primary")
  await wait('#notice:text("Submission recorded")')
  await page.locator("#editor[open]").waitFor({ state: "detached" })
  assert.deepEqual(applications(), [
    ["Ada Example", "submitted", core.today()],
    ["Ben Example", "draft", null],
  ])
  assert(core.board("local").find((r) => r.id === target.id)?.awaiting_decision)
  // Ben still plans to apply, so the call stays in Open and the icon records the second application.
  assert.equal(await page.locator(".tabulator-row").count(), 2)
  const again = page.locator(".tabulator-row").filter({ hasText: recorded }).first().locator(".submit-call")
  await again.click()
  await wait('#recorded:has-text("Ada Example")')
  assert.equal(await page.inputValue('#submitters [aria-label="Applicant name"]'), "Ben Example")
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "submit2.png") })
  await click("#editor .primary")
  await page.locator("#editor[open]").waitFor({ state: "detached" })
  assert.deepEqual(applications(), [
    ["Ada Example", "submitted", core.today()],
    ["Ben Example", "submitted", null],
  ])
  assert.equal(await page.locator(".tabulator-row").count(), 1)
  // The icon stays on a submitted call, and one person is not recorded twice by accident.
  await click('[data-view="submitted"]')
  await page.locator(".submit-call").first().click()
  await page.fill('#submitters [aria-label="Applicant name"]', "ada example")
  await click("#editor .primary")
  await wait('#editor [role=alert]:has-text("already has a recorded application")')
  await page.fill("#editor [name=title]", "Second project")
  await click("#editor .primary")
  await page.locator("#editor[open]").waitFor({ state: "detached" })
  assert.equal(applications().length, 3)
  await page.goto("about:blank")
  // A phone with real touch: swiping must move through the calls, and nothing may jump back to the top.
  const phone = await browser.newContext({
    viewport: { width: 412, height: 839 },
    hasTouch: true,
    isMobile: true,
  })
  const touch = await phone.newPage()
  const phoneErrors: string[] = []
  touch.on("pageerror", (e) => phoneErrors.push(e.message))
  touch.setDefaultTimeout(5000)
  await touch.goto(cfg.origin)
  await touch.locator(".tabulator-row").first().waitFor()
  const finger = await phone.newCDPSession(touch)
  const swipe = async () => {
    const at = (y: number) => [{ x: 200, y }]
    await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(750) })
    for (let y = 730; y >= 150; y -= 20)
      await finger.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(y) })
    await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    await touch.waitForTimeout(300)
  }
  const last = touch.locator(".tabulator-row").last()
  const inSight = () =>
    last.evaluate((e) => e.getBoundingClientRect().top < innerHeight && e.getBoundingClientRect().bottom > 0)
  for (let i = 0; i < 40 && !(await inSight()); i++) await swipe()
  assert(await inSight(), "Swiping never reached the last call")
  const stuck = await touch.locator("#table .tabulator-header").boundingBox()
  assert(Math.abs(stuck!.y) < 2, "The column header left the screen")
  const position = () => touch.evaluate(() => scrollY)
  const before = await position()
  assert(before > 0)
  const closedHeight = (await last.boundingBox())!.height
  // Tap where it is on screen: a locator's own tap would scroll first and hide a jump.
  const button = await last
    .locator(".expand-row")
    .evaluate((e) => (e.scrollIntoView({ block: "center" }), e.getBoundingClientRect().toJSON()))
  const start = await position()
  await touch.touchscreen.tap(button.x + 15, button.y + 12)
  await touch.waitForTimeout(300)
  assert.equal(await position(), start, "Opening a call moved the page")
  assert((await last.boundingBox())!.height > closedHeight)
  core.change("Colleague", { type: "comment", id: sample.id, body: "Seen on a phone" })
  const live = await touch.waitForResponse((r) => r.url().includes("/ui/board"), { timeout: 10000 })
  assert(live.ok())
  await touch.waitForTimeout(500)
  assert.equal(await position(), start, "A live update moved the page")
  assert.equal(await touch.locator(".tabulator-row.expanded").count(), 1)
  // "Desktop site" on a phone is a narrow, very tall page. On any screen the list fills what is left, with
  // nothing sticking out sideways, and going back to the phone layout works without a reload.
  for (const [width, height] of [
    [980, 2100],
    [1440, 1000],
    [2560, 1440],
    [412, 839],
  ]) {
    await touch.setViewportSize({ width, height })
    await touch
      .locator(width < 760 ? ".mobile-facts" : ".tabulator-col[tabulator-field=eligibility]")
      .first()
      .waitFor()
    await touch.waitForTimeout(500)
    const gap = await touch.evaluate(
      () =>
        document.documentElement.scrollHeight -
        scrollY -
        document.querySelector("#board footer")!.getBoundingClientRect().bottom,
    )
    assert(gap < 40, `${gap}px blank under the list at ${width}x${height}`)
    const wide = await touch.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert(wide <= 0, `${wide}px wider than a ${width}x${height} screen`)
  }
  assert.deepEqual(phoneErrors, [])
  await phone.close()
  // Exercise late reporting after the other checks, since advancing the clock also triggers reminders.
  const baseline = now
  now += 90 * 86400000
  const late = await browser.newPage()
  late.setDefaultTimeout(5000)
  await late.goto(cfg.origin)
  const closed = core.board("local").find((r) => r.expired && r.call_status === "new")!
  assert(closed)
  await late.locator('[data-view="open"][aria-pressed="true"]').waitFor()
  for (const call of [sample, fromProposal]) {
    await late.fill("#query", call.title)
    await late.locator(".tabulator-row").filter({ hasText: call.title }).first().waitFor()
  }
  await late.locator(".pick-row").first().check()
  const fits = await late.locator("#selected-priority").evaluate((e) => {
    const s = getComputedStyle(e)
    return (
      e.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) >= parseFloat(s.fontSize) * 1.3
    )
  })
  assert(fits, "Selection priority label is clipped")
  assert.equal(await late.locator(".tabulator-row .application-state").count(), 0)
  const pilot = core.proposals().find((p) => p.opportunity_id === fromProposal.id)!
  await late.click('[data-bulk="submit"]')
  await late.fill('#submitters [aria-label="Applicant name"]', "Ada Example")
  await late.click("#editor .primary")
  await late.locator('#notice:text("Submission recorded")').waitFor()
  assert.equal(await late.locator(".tabulator-row").count(), 0)
  await late.click('[data-view="submitted"]')
  await late.fill("#query", fromProposal.title)
  await late.locator(".tabulator-row .badge.submitted").first().waitFor()
  assert.equal(
    await late
      .locator(".tabulator-row .application-state[aria-label='Submitted · Awaiting results']")
      .count(),
    1,
  )
  assert.equal(await late.locator(".tabulator-row [data-until], .tabulator-row .rank-0").count(), 0)
  const after = core.proposals().filter((p) => p.opportunity_id === fromProposal.id)
  assert.deepEqual(
    after.map((p) => [p.id, p.title, p.status]),
    [[pilot.id, pilot.title, "submitted"]],
  )
  assert.deepEqual(after[0].drafts, pilot.drafts)
  assert.equal(after[0].notes, pilot.notes)
  await late.click('[data-page="proposals"]')
  await late.locator('.proposal:has-text("Pilot application") .application-state').waitFor()
  await late.click('.proposal:has-text("Pilot application") [data-proposal]')
  await late.selectOption("#editor [name=status]", "rejected")
  await late.click("#editor .primary")
  await late
    .locator('.proposal:has-text("Pilot application") .application-state[aria-label="Rejected"]')
    .waitFor()
  await late.click('[data-page="board"]')
  await late.click('[data-view="open"]')
  await late.fill("#query", closed.title)
  await late.click("#past-matches")
  assert.equal(await late.inputValue("#query"), closed.title)
  await late.getByText(closed.title, { exact: true }).first().click()
  await late.click("#add-proposal")
  await late.locator("#editor[open] [name=status]").waitFor()
  await late.close()
  now = baseline
  // Two isolated sessions and a synthetic GitHub identity provider.
  const oauth = settings({
    PORT: String(server.port),
    TRACKER_DASHBOARD: "1",
    GITHUB_CLIENT_ID: "test",
    GITHUB_CLIENT_SECRET: "test",
    GITHUB_USER_IDS: "53",
  })
  let identity = 53
  server.reload({
    fetch: handler(
      core,
      new Auth(oauth, async (url) =>
        url.includes("access_token")
          ? Response.json({ access_token: "test" })
          : url.includes("/users/")
            ? Response.json({ login: "reader", id: 202, type: "User" })
            : Response.json({ login: identity === 53 ? "owner" : "reader", id: identity }),
      ),
    ),
  })
  const adminPage = await browser.newPage()
  const startLogin = await adminPage.request.get(cfg.origin + "/auth/github", { maxRedirects: 0 })
  const loginState = new URL(startLogin.headers().location).searchParams.get("state")
  await adminPage.goto(cfg.origin + "/auth/callback?code=ok&state=" + loginState)
  await adminPage.locator(".tabulator-row").first().waitFor()
  assert.equal(await adminPage.locator("#invite").count(), 1)
  await adminPage.click("#invite")
  await adminPage.fill("#invite-login", "reader")
  await adminPage.selectOption("#invite-role", "commenter")
  await adminPage.click("#invite-form .primary")
  await adminPage.locator("#invite-url").waitFor()
  const guestPage = await browser.newPage()
  const guestErrors: string[] = []
  guestPage.on("pageerror", (e) => guestErrors.push(e.message))
  guestPage.setDefaultTimeout(5000)
  identity = 202
  await guestPage.route("https://github.com/login/oauth/authorize**", (route) => {
    const state = new URL(route.request().url()).searchParams.get("state")
    return route.fulfill({
      status: 302,
      headers: { location: cfg.origin + "/auth/callback?code=ok&state=" + state },
    })
  })
  await guestPage.goto(await adminPage.inputValue("#invite-url"))
  await guestPage.click("#accept-invite")
  await guestPage.locator(".tabulator-row [tabulator-field=title] b").first().click()
  assert.equal(
    await guestPage.locator("#invite:visible,#add:visible,#track:visible,#edit-details:visible").count(),
    0,
  )
  assert.equal(await guestPage.locator(".submit-call").count(), 0)
  await guestPage.fill("#comment textarea", "Shared review")
  await guestPage.click("#comment button")
  await guestPage.locator('.note p:text("Shared review")').waitFor()
  await adminPage.click("[data-revoke]")
  await adminPage.click("[data-revoke][data-confirm]")
  await adminPage.locator("[data-revoke]").waitFor({ state: "detached" })
  assert.equal((await guestPage.request.get(cfg.origin + "/ui/board")).status(), 401)
  assert.deepEqual(errors, [])
  assert.deepEqual(guestErrors, [])
  console.log("Chrome passed desktop and mobile dashboard checks")
} catch (e) {
  console.error(
    "Visible editor errors",
    await browser.contexts()[0]?.pages()[0]?.locator("dialog[open] [role=alert], #notice").allTextContents(),
  )
  throw e
} finally {
  await browser.close()
  await server.stop(true)
  core.close()
  rmSync(folder, { recursive: true, force: true })
}

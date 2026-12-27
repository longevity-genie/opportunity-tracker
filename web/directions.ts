import { connect, type Entry } from "./ideas"
import { cap, editTopic, esc, type Data, type Row } from "./forms"

const linkedIds = (t: Row, kind: string): string[] =>
  t.links.filter((l: Row) => l.kind === kind).map((l: Row) => l.id)

// Everything a direction or project touches. A link between two topics counts from either side, and a direction also
// carries the applications of its projects.
export function around(topic: Row, data: Pick<Data, "topics" | "directory" | "proposals" | "rows">) {
  const near = data.topics.filter(
    (t) =>
      t.id !== topic.id &&
      (linkedIds(topic, "topic").includes(t.id) || linkedIds(t, "topic").includes(topic.id)),
  )
  const reach = topic.kind === "direction" ? [topic, ...near.filter((t) => t.kind === "project")] : [topic]
  const ids = (kind: string) => new Set(reach.flatMap((t) => linkedIds(t, kind)))
  const people = ids("person"),
    proposals = ids("proposal"),
    calls = ids("opportunity")
  return {
    topics: near,
    people: data.directory.filter((p) => people.has(p.id)),
    proposals: data.proposals.filter((p) => proposals.has(p.id)),
    calls: data.rows.filter((r) => calls.has(r.id)),
  }
}

type Found = Entry & { button: string }
// Everything an idea can meet, in the order it is shown.
export function ideaGroups(data: Data): { title: string; entries: Found[] }[] {
  const call = (id: string) => `data-detail="${esc(id)}"`
  const topic = (kind: string) =>
    data.topics
      .filter((t) => t.kind === kind)
      .map((t) => ({
        id: t.id,
        title: t.title,
        text: t.summary ?? "",
        button: `data-topic-card="${esc(t.id)}"`,
      }))
  return [
    { title: "Directions", entries: topic("direction") },
    { title: "Past projects", entries: topic("project") },
    {
      title: "People and partners",
      entries: data.directory.map((p) => ({
        id: p.id,
        title: p.name,
        text: [p.expertise, p.notes].filter(Boolean).join(" "),
        button: 'data-page="directory"',
      })),
    },
    {
      title: "Earlier applications",
      entries: data.proposals.map((p) => ({
        id: p.id,
        title: p.title,
        text: [data.rows.find((r) => r.id === p.opportunity_id)?.title, p.notes].filter(Boolean).join(" "),
        button: call(p.opportunity_id),
      })),
    },
    {
      title: "Open calls",
      entries: data.rows
        .filter((r) => r.actionable)
        .map((r) => ({
          id: r.id,
          title: r.title,
          text: [r.focus, r.scope, r.expected_project].filter(Boolean).join(" "),
          button: call(r.id),
        })),
    },
  ]
}

function card(t: Row, data: Data) {
  const a = around(t, data)
  const projects = a.topics.filter((x) => x.kind !== t.kind)
  const related = a.topics.filter((x) => x.kind === t.kind)
  const list = (label: string, items: Row[], button: (x: Row) => string) =>
    items.length
      ? `<p class="muted"><b>${label}</b></p><div class="docs">${items.map((x) => `<button class="link" ${button(x)}>${esc(x.title ?? x.name)}${x.status && x.opportunity_id ? " · " + cap(x.status) : ""}</button>`).join("")}</div>`
      : ""
  const go = (x: Row) => `data-topic-card="${esc(x.id)}"`
  return `<section class="entry" id="topic-${esc(t.id)}" tabindex="-1"><div class="line"><small>${esc(t.period ?? (t.kind === "direction" ? "Direction" : "Project"))}</small><button data-topic="${esc(t.id)}">Edit</button></div><h3>${esc(t.title)}</h3>
  ${t.summary ? `<p>${esc(t.summary)}</p>` : ""}
  ${t.url ? `<div class="docs"><a href="${esc(t.url)}" rel="noreferrer" target="_blank">${esc(t.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))} ↗</a></div>` : ""}
  ${a.people.length ? `<small>With: ${esc(a.people.map((p) => p.name).join(", "))}</small>` : ""}
  ${list(t.kind === "direction" ? "Projects" : "Part of", projects, go)}
  ${list("Related", related, go)}
  ${list("Applications", a.proposals, (x) => `data-detail="${esc(x.opportunity_id)}"`)}
  ${list("Calls", a.calls, (x) => `data-detail="${esc(x.id)}"`)}
  </section>`
}

let idea = ""
export function directionsPage(root: HTMLElement, data: Data, save: (v: Row) => Promise<unknown>) {
  const of = (kind: string) => data.topics.filter((t) => t.kind === kind)
  const block = (title: string, items: Row[]) =>
    items.length
      ? `<section class="team-group"><h2>${title}</h2><div class="directory">${items.map((t) => card(t, data)).join("")}</div></section>`
      : ""
  root.innerHTML = `<div class="entry idea"><label>Have an idea? Describe it to see what it connects to<textarea rows="2" maxlength="1000" placeholder="For example: a bracelet that shows glucose forecasts as a changing pattern">${esc(idea)}</textarea></label><div id="connections" aria-live="polite"></div></div>
  <div class="line"><p>${data.topics.length ? "What we work on, what we have done, and how they connect." : "Add the directions you work in and the projects you have done."}</p><div class="actions"><button data-topic="" data-kind="project">+ Add project</button><button class="primary" data-topic="" data-kind="direction">+ Add direction</button></div></div>
  ${block("Directions", of("direction"))}${block("Past and current projects", of("project"))}`
  const box = root.querySelector("textarea")!,
    out = root.querySelector<HTMLElement>("#connections")!
  const groups = ideaGroups(data)
  const show = () => {
    idea = box.value
    if (!idea.trim()) return (out.innerHTML = "")
    const found = groups
      .map((g) => ({ title: g.title, hits: connect(idea, g.entries) }))
      .filter((g) => g.hits.length)
    out.innerHTML = found.length
      ? found
          .map(
            (g) =>
              `<div class="connection"><b>${g.title}</b><ul>${g.hits.map((h) => `<li><button class="link" ${h.entry.button}>${esc(h.entry.title)}</button> <small>${esc(h.words.join(", "))}</small></li>`).join("")}</ul></div>`,
          )
          .join("") + "<small>Found by shared words, shown beside each one.</small>"
      : "<p>Nothing here shares its words. It may be a new direction.</p>"
  }
  box.oninput = show
  show()
  root.onclick = (e) => {
    const id = (e.target as Element).closest<HTMLElement>("[data-topic-card]")?.dataset.topicCard
    if (!id) return
    const target = document.getElementById("topic-" + id)
    target?.scrollIntoView({ behavior: "smooth", block: "center" })
    target?.focus({ preventScroll: true })
  }
  for (const b of root.querySelectorAll<HTMLButtonElement>("[data-topic]"))
    b.onclick = () =>
      editTopic(
        data,
        save,
        b.dataset.kind,
        data.topics.find((t) => t.id === b.dataset.topic),
      )
}

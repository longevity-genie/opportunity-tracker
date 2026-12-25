import { hash, type Store } from "./store"
import { utc, type Update, type Actor } from "./model"

// Imports and scans share the same identity rules. References are opaque provenance,
// never a URL to fetch or a path to open on the server.
export function applyUpdates(
  core: Store,
  actor: Actor,
  updates: Update[],
  dryRun = false,
  source?: { id: string; rubrics: string[] },
) {
  return core.atomic(() => {
    const results = []
    for (const u of updates) {
      const { id, link, fields, reference, title } = u
      const ref = (source?.id ?? "list") + " · " + reference
      const fingerprint = hash(JSON.stringify([ref, id, link, fields]))
      const receipt = core.get("SELECT opportunity_id FROM update_receipt WHERE fingerprint=?", fingerprint)
      if (receipt) {
        results.push({ id: receipt.opportunity_id, reference, status: "already_applied" })
        continue
      }
      const matches = id
        ? core.all("SELECT * FROM opportunity WHERE id=?", id)
        : core.all("SELECT * FROM opportunity WHERE link=?", link)
      const prev = matches[0]
      const key = prev?.id ?? id ?? "list-" + hash(JSON.stringify([link, title])).slice(0, 32)
      const rubrics = prev
        ? core
            .all("SELECT rubric_id FROM opportunity_rubric WHERE opportunity_id=?", key)
            .map((x) => x.rubric_id)
        : (u.rubrics ?? [])
      const last = core.get(
        "SELECT * FROM opportunity_version WHERE opportunity_id=? ORDER BY id DESC LIMIT 1",
        key,
      )
      let reason = ""
      if (matches.length > 1) reason = "Multiple rounds use this link. Supply the round id."
      else if (
        prev &&
        (prev.state !== "confirmed" || (link && link !== prev.link) || (title && title !== prev.title))
      )
        reason = "Round identity or state needs review."
      else if (!prev && (!u.create_if_missing || !link || !title || !rubrics.length))
        reason = "No matching round. To create one include the title, link and categories."
      else if (!prev && core.get("SELECT id FROM opportunity WHERE link=? OR id=?", link, key))
        reason = "Check existing rounds before adding this edition."
      else if (u.expected_version !== undefined && u.expected_version !== last?.id)
        reason = "The version changed. Read the current facts first."
      else if (
        (source && !rubrics.some((r) => source.rubrics.includes(r))) ||
        (!prev &&
          rubrics.some(
            (r) => !core.config.rubrics.some((x) => x.id === r) || (source && !source.rubrics.includes(r)),
          ))
      )
        reason = "Category outside the configured scope."
      if (reason) {
        if (source && !dryRun) core.question("Review update from " + ref, "other", actor.name, reason)
        results.push({ reference, status: "review", reason })
        continue
      }
      const changed = Object.entries(fields)
        .filter(
          ([k, v]) =>
            !last ||
            (k === "deadline_date" && last.deadline_utc) ||
            last[k] !== (k === "deadline_utc" ? utc(String(v)) : v),
        )
        .map(([k]) => k)
      const status = !prev ? "created" : changed.length ? "updated" : "unchanged"
      results.push({ id: key, reference, status, changed })
      if (dryRun) continue
      if (changed.length) {
        const run = core.run(
          "INSERT INTO run(actor,started,finished) VALUES(?,?,?)",
          actor.name,
          core.now(),
          core.now(),
        )
        const ev = core.evidence(
          ref,
          "connector",
          JSON.stringify({ reference, source: source?.id, id: key, fields }),
        )
        if (prev) core.appendFacts(key, fields, run, ev)
        else
          core.version(
            { id: key, title: title!, link: link!, rubrics, fields, state: "confirmed" },
            run,
            ev,
            source?.id,
          )
      }
      core.run("INSERT INTO update_receipt VALUES(?,?,?,?)", fingerprint, key, ref, core.now())
    }
    return { dry_run: dryRun, results }
  })
}

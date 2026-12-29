import { z } from "zod"
import { check, id } from "./model"
import type { Tracker } from "./coordinator"

const selection = z.strictObject({
  items: z.array(z.strictObject({ id, activity: z.int().nonnegative() })).min(1),
  action: z.enum(["save", "unsave", "remove", "restore", "priority"]),
  priority: z.int().min(0).max(3).nullable().optional(),
  reason: z.string().trim().max(2000).optional(),
})

export function changeSelection(core: Tracker, user: string, guest: boolean, body: unknown) {
  const parsed = selection.safeParse(body)
  check(parsed.success, "Invalid selection")
  const { items, action, priority, reason } = parsed.data
  const personal = action === "save" || action === "unsave"
  check(personal || !guest, "Editor access required", 403)
  check(new Set(items.map((item) => item.id)).size === items.length, "Duplicate selection")
  check(action !== "priority" || priority !== undefined, "Choose a priority")
  return core.atomic(() => {
    const current = new Map(core.dashboardRows(user).map((row) => [row.id, row]))
    for (const item of items) {
      const r = current.get(item.id)
      check(
        r && (personal || r.activity === item.activity),
        "Selection changed. Refresh and reselect the changed rows.",
        409,
      )
      if (action === "remove")
        check(
          ["new", "conditional", "applying"].includes(r.call_status) &&
            ["new", "conditional", "applying"].includes(r.status),
          "Only active calls can be removed.",
          409,
        )
      if (action === "restore")
        check(["passed", "excluded"].includes(r.status), "Only removed calls can be restored.", 409)
      if (personal) core.change(user, { type: "bookmark", id: item.id, saved: action === "save" })
      else
        core.change(user, {
          type: "track",
          id: item.id,
          revision: r.revision,
          status: action === "restore" ? "new" : action === "remove" ? "excluded" : r.status,
          ...(action === "priority"
            ? { priority }
            : action === "remove"
              ? { declined_reason: reason || null }
              : {}),
        })
    }
    if (!personal) core.tick()
    return { count: items.length }
  })
}

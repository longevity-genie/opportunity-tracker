#!/usr/bin/env -S bun --no-env-file
// Dependency-free stdio bridge. The one server owns the database in both modes.
import { createInterface } from "node:readline"
import { activeClient, send } from "./client"

// Keep a session pinned to its original target, including in-flight leases.
const client = await activeClient()
const emit = (v: unknown) => process.stdout.write(JSON.stringify(v) + "\n")
const input = createInterface({ input: process.stdin, crlfDelay: Infinity })
for await (const line of input) {
  let msg
  try {
    msg = JSON.parse(line)
    const response = await send(client, line)
    if (response.status === 202 || msg.id === undefined) continue
    const body = (await response.json()) as { id: unknown }
    if (body.id !== msg.id) throw new Error("Unexpected tracker response")
    emit(body)
  } catch (e) {
    if (msg?.id !== undefined)
      emit({
        jsonrpc: "2.0",
        id: msg.id,
        error: {
          code: -32000,
          message:
            e instanceof Error && e.message.startsWith("Tracker returned HTTP")
              ? e.message
              : "Tracker unavailable. Check your client configuration and start the core.",
        },
      })
  }
}

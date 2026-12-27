import { homedir } from "node:os"
import { join } from "node:path"

export const directory = join(homedir(), ".config/opportunity-tracker")
export const defaultClient = join(directory, "client.json")
export const targetFile = join(directory, "target.json")
export const localOrigin = "http://127.0.0.1:4317"

export type Target = { origin: string; clientFile?: string }
export type Client = { origin: string; token?: string }

export function originOf(value: string) {
  const url = URL.parse(value)
  if (
    !url ||
    url.href !== url.origin + "/" ||
    !(url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "127.0.0.1"))
  )
    throw new Error("Use an HTTPS origin or the local loopback address, without credentials or a path.")
  return url.origin
}

async function readFile(file: string) {
  try {
    return await Bun.file(file).json()
  } catch {
    throw new Error("Cannot read the tracker configuration. Check the file path and JSON.")
  }
}

export async function pairedClient(file: string): Promise<Client> {
  const config = await readFile(file)
  const origin = originOf(config?.origin)
  if (origin.startsWith("http:")) {
    if (config.token) throw new Error("Only HTTPS connections accept a token.")
    return { origin }
  }
  if (typeof config.token !== "string" || !/^\S{32,}$/.test(config.token))
    throw new Error("A paired client file is required for a shared server.")
  return { origin, token: config.token }
}

export async function resolveTarget(target: Target): Promise<Client> {
  const origin = originOf(target?.origin)
  if (origin.startsWith("http:")) return { origin }
  const client = await pairedClient(target.clientFile ?? defaultClient)
  if (client.origin !== origin)
    throw new Error("The paired file belongs to a different server. Nothing was sent.")
  return client
}

export async function activeClient(): Promise<Client> {
  if (process.env.OPPORTUNITY_CLIENT) return pairedClient(process.env.OPPORTUNITY_CLIENT)
  if (await Bun.file(targetFile).exists()) return resolveTarget(await readFile(targetFile))
  if (await Bun.file(defaultClient).exists()) return pairedClient(defaultClient)
  return { origin: localOrigin }
}

export async function send(client: Client, body: string) {
  const response = await fetch(new URL("/mcp", client.origin), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(client.token ? { authorization: "Bearer " + client.token } : {}),
    },
    redirect: "error",
    body,
    signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw new Error("Tracker returned HTTP " + response.status)
  return response
}

import { mkdirSync, copyFileSync } from "node:fs"
import { join } from "node:path"
const base = join(import.meta.dir, "..")
export async function build() {
  const outdir = join(base, "dist")
  mkdirSync(outdir, { recursive: true })
  const r = await Bun.build({
    entrypoints: [join(base, "web/app.ts")],
    outdir,
    minify: true,
    target: "browser",
  })
  if (!r.success) throw new AggregateError(r.logs)
  for (const name of ["index.html", "brand.svg"]) copyFileSync(join(base, "web", name), join(outdir, name))
  copyFileSync(
    join(base, "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"),
    join(outdir, "inter.woff2"),
  )
  const css = await Bun.file(join(base, "node_modules/tabulator-tables/dist/css/tabulator.min.css")).text()
  await Bun.write(join(outdir, "app.css"), css + "\n" + (await Bun.file(join(base, "web/app.css")).text()))
}
if (import.meta.main) await build()

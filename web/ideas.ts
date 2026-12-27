// Finds what an idea in plain words connects to, by the words it shares with each entry. Rare words count more than
// common ones, and a title more than its description. It compares words, not meaning, so the page shows which words met.
export type Entry = { id: string; title: string; text: string }
const common = new Set(
  (
    "a an and are as at be but by can could do for from has have how if in into is it its of on or our so such that " +
    "the their them then there these they this to use used using was we were what when where which who will with would you your " +
    "new make made more most other also about not no only over than up out project projects research work idea based open call"
  ).split(" "),
)
// Endings differ (jewel, jewellery; genome, genomics), so longer words meet on their first letters.
const stem = (w: string) => (w.length > 5 ? w.slice(0, 5) : w)
export function words(text: string) {
  const found = new Map<string, string>()
  for (const w of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    if (w.length > 1 && !common.has(w) && !found.has(stem(w))) found.set(stem(w), w)
  return found
}
export function connect<T extends Entry>(idea: string, entries: T[], limit = 6) {
  const asked = words(idea)
  const indexed = entries.map((e) => ({ e, title: words(e.title), text: words(e.text) }))
  const weight = new Map(
    [...asked.keys()].map((k) => {
      const seen = indexed.filter((x) => x.title.has(k) || x.text.has(k)).length
      return [k, Math.log(1 + entries.length / Math.max(seen, 1))]
    }),
  )
  return indexed
    .map(({ e, title, text }) => {
      const met = [...asked.keys()].filter((k) => title.has(k) || text.has(k))
      return {
        entry: e,
        words: met.map((k) => asked.get(k)!),
        score: met.reduce((n, k) => n + weight.get(k)! * (title.has(k) ? 2 : 1), 0),
      }
    })
    .filter((x) => x.words.length)
    .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title))
    .slice(0, limit)
}

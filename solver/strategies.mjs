import { graph, enumerate } from './cycles.mjs'
const sum = (v) => v.reduce((a, b) => a + b, 0n)
const start = ({ remaining, caps }) => ({ remaining, caps, score: 0n, cycles: [] })
function maximum(s, c) {
  let d = s.caps[c.vertices[0]]
  for (let i = 0; i < c.slots.length; i++) {
    const v = s.caps[c.vertices[i]],
      w = s.remaining[c.slots[i]]
    if (v < d) d = v
    if (w < d) d = w
  }
  return d
}
function apply(s, c, delta) {
  const caps = s.caps.slice(),
    remaining = s.remaining.slice()
  for (const i of c.vertices) caps[i] -= delta
  for (const i of c.slots) remaining[i] -= delta
  return {
    caps,
    remaining,
    score: s.score + delta * BigInt(c.slots.length),
    cycles: [...s.cycles, { vertices: c.vertices, delta }],
  }
}
function result(s, stats) {
  return {
    cycles: s.cycles,
    score: s.score,
    gross_after: sum(s.remaining),
    residual_by_edge: s.remaining,
    remaining_cap: s.caps,
    stats,
  }
}
function first(init, list) {
  let s = init,
    evaluations = 0
  for (let i = 0; i < 3; i++) {
    let winner = null,
      top = 0n
    for (const c of list) {
      evaluations++
      const d = maximum(s, c)
      // DFS is lexicographic so the first equal-length tie survives.
      if (d > top || (d > 0n && d === top && c.vertices.length < winner.vertices.length)) {
        winner = c
        top = d
      }
    }
    if (!winner) break
    s = apply(s, winner, top)
  }
  return { s, evaluations }
}
export function greedy(book) {
  const g = graph(book),
    list = enumerate(g.matrix),
    { s, evaluations } = first(start(g), list)
  return result(s, { evaluations, truncated: false, cycleCount: list.length })
}
function earlier(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    // Indices 0..7 encode uniquely as single digits. Shorter prefixes sort first.
    const x = a[i].vertices.join(''),
      y = b[i].vertices.join('')
    if (x !== y) return x < y
  }
  return a.length < b.length
}
export function lookahead(book, { prefixLimit = 10000, evaluationLimit = 1000000 } = {}) {
  const g = graph(book),
    list = enumerate(g.matrix),
    init = start(g),
    base = first(init, list)
  if (
    !Number.isInteger(prefixLimit) ||
    prefixLimit < 1 ||
    prefixLimit > 10000 ||
    !Number.isInteger(evaluationLimit) ||
    evaluationLimit < base.evaluations ||
    evaluationLimit > 1000000
  )
    throw Error('invalid search budget')
  const stats = { prefixes: 0, evaluations: base.evaluations, truncated: false, cycleCount: list.length }
  let best = base.s
  function search(s) {
    if (stats.prefixes >= prefixLimit) {
      stats.truncated = true
      return
    }
    stats.prefixes++
    if (s.score > best.score || (s.score === best.score && earlier(s.cycles, best.cycles))) best = s
    if (s.cycles.length === 3) return
    for (const c of list) {
      if (stats.evaluations >= evaluationLimit) {
        stats.truncated = true
        return
      }
      stats.evaluations++
      const d = maximum(s, c)
      if (d > 0n) search(apply(s, c, d))
      if (stats.truncated) return
    }
  }
  search(init)
  return result(best, stats)
}
export const json = (obj, spaces = 2) =>
  JSON.stringify(obj, (_, x) => (typeof x === 'bigint' ? x.toString() : x), spaces)

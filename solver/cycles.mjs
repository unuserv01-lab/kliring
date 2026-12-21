// Browser-compatible. Amounts are never coerced through Number.
export function amount(v) {
  if (typeof v !== 'bigint' && (typeof v !== 'string' || !/^[1-9][0-9]{0,12}$/.test(v)))
    throw Error('invalid amount')
  const n = BigInt(v)
  if (n < 1n || n > 1000000000000n) throw Error('amount out of range')
  return n
}
export function graph({ members, edges, cap_by_member, unit }) {
  const n = members.length
  if (
    n < 3 ||
    n > 8 ||
    new Set(members).size !== n ||
    edges.length < 3 ||
    edges.length > 15 ||
    unit !== 'DEMO' ||
    cap_by_member.length !== n
  )
    throw Error('bad book')
  const matrix = Array.from({ length: n }, () => Array(n).fill(-1))
  const remaining = edges.map(({ from: a, to: b, amount: v }, i) => {
    if (![a, b].every((x) => Number.isInteger(x) && x >= 0 && x < n) || a === b || matrix[a][b] !== -1)
      throw Error('invalid directed edge')
    matrix[a][b] = i
    return amount(v)
  })
  return { matrix, remaining, caps: cap_by_member.map(amount) }
}
export function enumerate(matrix) {
  const output = []
  // Only the smallest vertex may start a cycle. Reverse orientation is distinct.
  function visit(path) {
    const a = path[0],
      b = path.at(-1)
    if (path.length >= 3 && matrix[b][a] >= 0) {
      output.push({ vertices: path, slots: path.map((v, j) => matrix[v][path[(j + 1) % path.length]]) })
    }
    if (path.length === 5) return
    for (let c = a + 1; c < matrix.length; c++)
      if (matrix[b][c] >= 0 && !path.includes(c)) visit([...path, c])
  }
  for (let a = 0; a < matrix.length; a++) visit([a])
  return output
}
export const cycles = (book) => enumerate(graph(book).matrix).map((c) => c.vertices)

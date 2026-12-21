import { test } from 'node:test'
import assert from 'node:assert/strict'
import book from '../fixtures/book.json' with { type: 'json' }
import oracle from '../fixtures/oracle.json' with { type: 'json' }
import { cycles } from './cycles.mjs'
import { greedy, lookahead, json } from './strategies.mjs'
test('16 directed simple cycles, no rotations', () => {
  const list = cycles(book)
  assert.equal(list.length, 16)
  assert.equal(new Set(list.map((x) => x.join(','))).size, 16)
  for (const v of list) {
    assert.equal(v[0], Math.min(...v))
    assert.equal(v.length, new Set(v).size)
  }
})
for (const solve of [greedy, lookahead])
  test(solve.name + ' matches the independent oracle', () => {
    const copy = structuredClone(book)
    Object.defineProperty(copy, 'expected', {
      get() {
        throw Error('oracle leak')
      },
    })
    const { stats, ...plan } = solve(copy)
    assert.deepEqual(JSON.parse(json(plan)), oracle.plans[solve.name])
    assert(!stats.truncated)
    if (solve === lookahead) assert.equal(stats.prefixes, 1277)
  })
test('budget stops without losing greedy incumbent', () => {
  let b = lookahead(book, { prefixLimit: 1 })
  assert.equal(b.score, 220n)
  assert(b.stats.truncated)
  assert(lookahead(book, { evaluationLimit: 50 }).stats.truncated)
})
test('rejects invalid graphs and floating point inputs', () => {
  for (const v of [0, 1.2, '-1', '0', '1000000000001'])
    assert.throws(() => greedy({ ...book, cap_by_member: [v, ...book.cap_by_member.slice(1)] }))
  assert.throws(() => greedy({ ...book, edges: [book.edges[1], ...book.edges.slice(1)] }))
})

// Audit does not import a solver or the oracle. Recompute all quantities from
// directed rows, then independently replay each signed cycle on a second copy.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Keypair, Networks, TransactionBuilder, xdr } from '@stellar/stellar-sdk'
import { budget } from './rpc.mjs'
import {
  bookHash,
  bidId,
  normalize,
  native,
  hex,
  call,
  encodeBook,
  encodePlan,
  hashArg,
  u32,
  i128,
  addr,
} from './wire.mjs'
const LIMIT = 1000000000000n
function value(v, zero = false) {
  assert(typeof v === 'string' && /^(0|[1-9][0-9]*)$/.test(v), 'noncanonical amount')
  const a = BigInt(v)
  assert(a <= LIMIT && (zero ? a >= 0n : a > 0n), 'amount range')
  return a
}
const sum = (v) => v.reduce((s, n) => s + n, 0n)
const zeros = (n) => Array(n).fill(0n)
function graph(book) {
  const { members, edges, unit } = book,
    n = members.length
  assert.equal(unit, 'DEMO')
  assert(n >= 3 && n <= 8 && new Set(members).size === n)
  assert(edges.length >= 3 && edges.length <= 15)
  const rows = new Set()
  for (const e of edges) {
    assert([e.from, e.to].every((i) => Number.isInteger(i) && i >= 0 && i < n) && e.from !== e.to)
    const k = e.from * 8 + e.to
    assert(!rows.has(k))
    rows.add(k)
  }
  return { n, edges, original: edges.map((e) => value(e.amount)) }
}
function net(n, edges, amounts) {
  return Array.from({ length: n }, (_, i) =>
    edges.reduce((s, e, j) => s + (e.to === i ? amounts[j] : 0n) - (e.from === i ? amounts[j] : 0n), 0n),
  )
}
export function verify(book, caps, cycles, residual) {
  const { n, edges, original } = graph(book)
  assert.equal(caps.length, n)
  assert.equal(residual.length, edges.length)
  const limits = caps.map((v) => value(v)),
    after = residual.map((v) => value(v, true)),
    used = zeros(n)
  const rebuilt = original.slice()
  assert(cycles.length >= 1 && cycles.length <= 3)
  for (const { vertices: v, delta } of cycles) {
    assert(v.length >= 3 && v.length <= 5 && new Set(v).size === v.length, 'cycle shape')
    const d = value(delta)
    v.forEach((a, i) => {
      const b = v[(i + 1) % v.length]
      const k = edges.findIndex((e) => e.from === a && e.to === b)
      assert(k >= 0 && rebuilt[k] >= d, 'missing or overspent edge')
      rebuilt[k] -= d
      used[a] += d
      assert(used[a] <= limits[a], 'cap exceeded')
    })
  }
  assert.deepEqual(rebuilt, after, 'residual does not match plan')
  const beforeNet = net(n, edges, original),
    afterNet = net(n, edges, after)
  assert.deepEqual(afterNet, beforeNet, 'member net changed')
  const score = sum(original) - sum(after)
  assert.equal(sum(used), score)
  // Offline witness. Give each net debtor just its deficit and pay all
  // positive residual rows in a feasible order. No external transfer occurs.
  const opening = beforeNet.map((x) => (x < 0n ? -x : 0n)),
    cash = opening.slice()
  const outstanding = after.slice(),
    payments = []
  while (outstanding.some((x) => x > 0n)) {
    const i = edges.findIndex((e, k) => outstanding[k] > 0n && cash[e.from] >= outstanding[k])
    if (i < 0) break
    const { from, to } = edges[i],
      amount = outstanding[i]
    cash[from] -= amount
    cash[to] += amount
    outstanding[i] = 0n
    payments.push({ row: i, from, to, amount })
  }
  const settled = sum(outstanding) === 0n
  if (settled)
    assert.deepEqual(
      cash.map((v, i) => v - opening[i]),
      beforeNet,
    )
  return normalize({
    grossBefore: sum(original),
    grossAfter: sum(after),
    score,
    beforeNet,
    afterNet,
    used,
    difference: afterNet.map((v, i) => v - beforeNet[i]),
    residual: after,
    settlement: {
      kind: 'offline residual witness',
      opening,
      cash,
      payments,
      settled,
      outstanding,
      principalMovedOnChain: '0',
    },
  })
}
export function auditRound({ before, after, bids, receipt, contractId }) {
  assert.deepEqual(before.book, after.book)
  const b = before.book,
    h = bookHash(contractId, b)
  assert.equal(before.book_hash, h)
  assert.equal(after.book_hash, h)
  assert.deepEqual(before.terminal, ['Open'])
  assert.deepEqual(after.terminal, ['Applied'])
  assert.deepEqual(
    before.remaining,
    b.edges.map((e) => e.amount),
  )
  const caps = before.consents.map((m) => {
    assert.deepEqual(m.status, ['Active'])
    assert.equal(m.used, '0')
    return m.cap
  })
  assert.equal(bids.length, 2)
  let best
  for (const b0 of bids) {
    const a = verify(b, caps, b0.cycles, b0.residual_by_edge)
    assert.equal(a.score, b0.score)
    assert.equal(bidId(h, b0.solver, b0.cycles), b0.id)
    if (!best || BigInt(a.score) > BigInt(best.score)) best = b0
  }
  assert.deepEqual(before.best, after.best)
  const { id, score, cycles, solver } = best
  assert.deepEqual(after.best, [{ id, score, cycles, solver }])
  const a = verify(b, caps, cycles, after.remaining)
  assert.equal(a.score, score)
  assert.equal(after.consents.length, caps.length)
  after.consents.forEach((m, i) =>
    assert.deepEqual(m, { cap: caps[i], used: a.used[i], status: ['Consumed'] }),
  )
  assert.deepEqual(receipt, { winner: solver, bid_id: id, score, gross_after: a.grossAfter })
  return a
}
export function requireFixture(a) {
  assert.equal(a.grossBefore, '500')
  assert.equal(a.grossAfter, '50')
  assert.equal(a.score, '450')
  assert.deepEqual(a.beforeNet, ['15', '0', '0', '5', '0', '-15', '-10', '5'])
  assert.deepEqual(a.residual, '0 0 0 0 0 0 15 10 10 5 0 0 0 0 10'.split(' '))
  assert.deepEqual(a.used, '90 70 60 70 60 30 20 50'.split(' '))
  assert(a.settlement.settled)
  assert.equal(a.settlement.payments.length, 5)
}
// Bind the public archive to the actual signed Testnet operation bytes.
export function verifyEnvelope(t, op, source) {
  const tx = TransactionBuilder.fromXdr(t.envelope, Networks.TESTNET)
  assert.equal(hex(tx.hash()), t.hash)
  assert.equal(tx.source, source)
  assert.equal(t.source, source)
  assert.equal(tx.operations.length, 1)
  assert.equal(tx.operations[0].type, 'invokeHostFunction')
  assert.equal(tx.operations[0].source ?? source, source)
  assert.equal(tx.signatures.length, 1)
  assert(Keypair.fromPublicKey(source).verify(tx.hash(), tx.signatures[0].signature.value))
  if (op) assert.equal(tx.operations[0].func.toXdr('base64'), op.body.value.hostFunction.toXdr('base64'))
  return tx
}
function verifyArchive(manifest, before, bids, receipt, transactions) {
  const id = manifest.contractId,
    h = hashArg(before.book_hash),
    members = before.book.members
  assert.equal(new Set([...members, ...bids.map((b) => b.solver)]).size, 10)
  const expected = new Map([
    ['hello', [call(manifest.helloId, 'hello'), members[0]]],
    ['register', [call(id, 'register_book', encodeBook(before.book)), members[0]]],
    ['apply', [call(id, 'apply_cycle', h, hashArg(receipt.bid_id)), members[0]]],
  ])
  before.consents.forEach((m, i) =>
    expected.set('grant' + i, [call(id, 'grant', u32(i), h, i128(m.cap)), members[i]]),
  )
  bids.forEach((b, i) =>
    expected.set(i ? 'lookahead' : 'greedy', [
      call(id, 'offer', addr(b.solver), h, encodePlan(b.cycles)),
      b.solver,
    ]),
  )
  for (const t of transactions) {
    const [op, source] = expected.get(t.op) ?? [null, members[0]]
    const tx = verifyEnvelope(t, op, source)
    assert.equal(xdr.TransactionResult.fromXdr(t.result, 'base64').result.type, 'txSuccess')
    const meta = xdr.TransactionMeta.fromXdr(t.meta, 'base64').value
    const rv = meta.sorobanMeta?.returnValue
    assert.equal(rv?.toXdr('base64') ?? null, t.returnXdr)
    if (t.op === 'apply') assert.deepEqual(native(rv), receipt)
    if (t.op === 'register') assert.equal(native(rv), before.book_hash)
    if (t.op === 'greedy' || t.op === 'lookahead')
      assert.equal(native(rv), bids[t.op === 'greedy' ? 0 : 1].score)
    if (t.op === 'deploy' || t.op === 'helloDeploy')
      assert.equal(native(rv), t.op === 'deploy' ? id : manifest.helloId)
    if (t.op === 'upload' || t.op === 'helloUpload')
      assert.equal(
        native(rv),
        t.op === 'upload' ? manifest.local.wasmSha256 : manifest.local.helloSha256,
      )
    if (t.op === 'hello') assert.equal(native(rv), 'hello')
    assert.equal(t.envelopeBytes, Buffer.from(t.envelope, 'base64').length)
    assert.equal(tx.operations.length, t.operationCount)
  }
}

export async function loadEvidence(dir) {
  const get = async (name) => JSON.parse(await readFile(join(dir, name + '.json'), 'utf8'))
  const [manifest, before, after, bids, receipt, transactions, negative, resources] = await Promise.all(
    ['manifest', 'before', 'after', 'bids', 'receipt', 'transactions', 'negative', 'resources'].map(get),
  )
  const audit = auditRound({ before, after, bids, receipt, contractId: manifest.contractId })
  requireFixture(audit)
  assert.deepEqual(
    bids.map((b) => b.score),
    ['220', '450'],
  )
  assert.equal(negative.replay.contractError, 23)
  const labels = [
    'helloUpload',
    'helloDeploy',
    'hello',
    'upload',
    'deploy',
    'register',
    ...Array.from({ length: 8 }, (_, i) => 'grant' + i),
    'greedy',
    'lookahead',
    'apply',
  ]
  assert.deepEqual(
    transactions.map((t) => t.op),
    labels,
  )
  const apply = transactions.at(-1)
  assert.equal(apply.hash, manifest.applyHash)
  assert.equal(apply.operationCount, 1)
  assert.equal(new Set(transactions.map((t) => t.hash)).size, labels.length)
  for (const t of transactions) {
    assert.match(t.hash, /^[a-f0-9]{64}$/)
    assert.equal(t.status, 'SUCCESS')
  }
  assert.equal(manifest.network, 'TESTNET')
  assert.equal(negative.stale.contractError, 19)
  verifyArchive(manifest, before, bids, receipt, transactions)
  assert.deepEqual(
    resources,
    budget(resources.settings, transactions, manifest.local.meters, manifest.local.wasmBytes),
  )
  return { manifest, before, after, bids, receipt, transactions, negative, resources, audit }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv[2] === '--local') {
    const probe = JSON.parse(await readFile('evidence/local/round.json', 'utf8'))
    const a = auditRound(probe)
    requireFixture(a)
    console.log('LOCAL WASM (offline)', a)
  } else {
    const dir = resolve(process.argv[2] || 'evidence/live')
    const { audit, resources } = await loadEvidence(dir)
    await writeFile(join(dir, 'audit.json'), JSON.stringify(audit, null, 2) + '\n')
    console.log(JSON.stringify(audit, null, 2))
    console.log('Resource gate:', resources.pass ? 'PASS' : 'HOLD')
    if (!resources.pass) process.exitCode = 1
  }
}

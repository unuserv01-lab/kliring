import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Account,
  Keypair,
  Contract,
  StrKey,
  Operation,
  SorobanDataBuilder,
  xdr,
  Networks,
  TransactionBuilder,
} from '@stellar/stellar-sdk'
import input from '../fixtures/book.json' with { type: 'json' }
import { json, lookahead, greedy } from '../solver/strategies.mjs'
import { verify, requireFixture, auditRound, verifyEnvelope } from './audit.mjs'
import { build, signed, declaration, settingKeys, network, rejected, budget, limits } from './rpc.mjs'
import {
  hex,
  addr,
  call,
  bookHash,
  bidId,
  createOp,
  encodeBook,
  encodePlan,
  native,
  hashArg,
  u32,
  i128,
} from './wire.mjs'
const k = Keypair.random(),
  a = k.publicKey(),
  id = StrKey.encodeContract(Buffer.alloc(32, 12))
const book = {
  members: input.members.map(() => Keypair.random().publicKey()),
  edges: input.edges.map(({ from, to, amount }) => ({ from, to, amount })),
  unit: 'DEMO',
  grant_end: '10',
  bid_end: '20',
  apply_end: '30',
}
const h = bookHash(id, book),
  H = hashArg(h)
const bids = [greedy, lookahead].map((fn) => {
  let p = JSON.parse(json(fn(input)))
  return { ...p, id: bidId(h, a, p.cycles), solver: a }
})
const p = bids[1]
test('independent net and residual settlement witness', () => {
  const t = verify(input, input.cap_by_member, p.cycles, p.residual_by_edge)
  requireFixture(t)
  assert.deepEqual(t.settlement.outstanding, Array(15).fill('0'))
  for (const i of [0, 6, 13]) {
    const residual = p.residual_by_edge.slice()
    residual[i] = '1'
    assert.throws(() => verify(input, input.cap_by_member, p.cycles, residual))
  }
  assert.throws(() =>
    verify(input, input.cap_by_member, [...p.cycles.slice(1), p.cycles[1]], p.residual_by_edge),
  )
})
test('post-state cannot silently disagree with mandate or winner', () => {
  const best = [{ solver: a, id: p.id, score: p.score, cycles: p.cycles }]
  const before = {
    book,
    book_hash: h,
    best,
    remaining: book.edges.map((e) => e.amount),
    terminal: ['Open'],
    consents: input.cap_by_member.map((cap) => ({ cap, status: ['Active'], used: '0' })),
  }
  const after = {
    ...before,
    remaining: p.residual_by_edge,
    terminal: ['Applied'],
    consents: input.cap_by_member.map((cap) => ({ cap, status: ['Consumed'], used: cap })),
  }
  const receipt = { winner: a, score: p.score, bid_id: p.id, gross_after: '50' }
  const run = () => auditRound({ before, after, receipt, bids, contractId: id })
  requireFixture(run())
  after.consents[0].used = '89'
  assert.throws(run)
  after.consents[0].used = '90'
  receipt.bid_id = bids[0].id
  assert.throws(run)
})
test('SDK 17 typed XDR, constructor, authorization and signed envelopes offline', () => {
  assert.deepEqual(native(encodeBook(book)), book)
  assert.deepEqual(native(encodePlan(p.cycles)), p.cycles)
  assert.notEqual(h, bookHash(id, { ...book, bid_end: '21' }))
  const data = new SorobanDataBuilder()
    .setResources(4321, 0, 123)
    .setFootprint([], [new Contract(id).getFootprint()])
  assert.equal(declaration(data.build()).writes, 1)
  const sim = {
    _parsed: true,
    minResourceFee: '888',
    transactionData: data,
    result: { auth: [], retval: xdr.ScVal.scvVoid() },
  }
  for (const o of [
    Operation.uploadContractWasm({ wasm: Buffer.from('test') }),
    createOp(a, Buffer.alloc(32), [addr(a)]),
    call(id, 'register_book', encodeBook(book)),
    call(id, 'grant', u32(1), H, i128(70)),
    call(id, 'offer', addr(a), H, encodePlan(p.cycles)),
    call(id, 'apply_cycle', H, hashArg(p.id)),
  ]) {
    const tx = build(new Account(a, '0'), o),
      s = signed(tx, sim, k)
    const roundtrip = TransactionBuilder.fromXdr(s.toXdr(), Networks.TESTNET)
    assert.deepEqual(s.hash(), roundtrip.hash())
    verifyEnvelope({ envelope: s.toXdr(), hash: hex(s.hash()), source: a }, o, a)
    assert.equal(roundtrip.operations.length, 1)
    assert.equal(roundtrip.signatures.length, 1)
  }
  assert.throws(() =>
    signed(
      null,
      { ...sim, result: { auth: [{ credentials: { type: 'sorobanCredentialsAddress' } }] } },
      k,
    ),
  )
})
test('fail closed on mainnet, unknown protocol and unrelated RPC errors', async () => {
  for (const n of [
    { passphrase: Networks.PUBLIC, protocolVersion: '30' },
    { passphrase: Networks.TESTNET, protocolVersion: '31' },
  ]) {
    await assert.rejects(network({ getNetwork: async () => n }))
  }
  const r = (error) =>
    rejected(
      { getAccount: async () => new Account(a, '0'), simulateTransaction: async () => ({ error }) },
      k,
      call(id, 'phase'),
      23,
    )
  await assert.rejects(r('network failure'))
  assert.equal((await r('HostError: Error(Contract, #23)')).contractError, 23)
  assert.equal(settingKeys().length, 8)
  await assert.rejects(limits({ getLedgerEntries: async () => ({ entries: [] }) }))
})
test('30 percent headroom is inclusive and missing metrics cannot pass', () => {
  const meters = ['register', 'grant7', 'greedy', 'lookahead', 'apply'].map((op) => ({
    op,
    events: 1,
    instructions: 70,
    memory: 4,
    diskEntries: 0,
    memoryEntries: 2,
    diskBytes: 0,
    writeBytes: 2,
    writes: 1,
  }))
  const txs = meters.map(({ op }) => ({
    op,
    status: 'SUCCESS',
    measured: { eventsReturn: 1, entryBytes: 3, eventCount: 1 },
    declared: { instructions: 3, footprint: 2, diskBytes: 0, writeBytes: 2, writes: 1, keyBytes: 1 },
    envelopeBytes: 8,
  }))
  const values = Object.fromEntries(
    'instructions memory diskEntries diskBytes writes writeBytes eventsReturn entryBytes keyBytes envelopeBytes footprint wasmBytes'
      .split(' ')
      .map((v) => [v, 100]),
  )
  assert(budget({ values }, txs, meters, 60).pass)
  assert(!budget({ values }, txs, meters, 71).pass)
  txs[4].measured.entryBytes = 0
  assert(!budget({ values }, txs, meters, 60).pass)
})

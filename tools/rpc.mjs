import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import {
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  rpc,
  xdr,
} from '@stellar/stellar-sdk'
import { addr, call, createOp, hex, native, sha } from './wire.mjs'

export const TESTNET = 'https://soroban-testnet.stellar.org'
const FRIEND = 'https://friendbot.stellar.org'
export const connect = () => new rpc.Server(TESTNET, { timeout: 30000 })
export async function network(server) {
  const n = await server.getNetwork()
  assert.equal(n.passphrase, Networks.TESTNET, 'network mismatch')
  assert.equal(Number(n.protocolVersion), 30, 'review network settings after protocol upgrade')
  return { network: 'TESTNET', protocol: Number(n.protocolVersion) }
}
export async function clock(server) {
  const l = await server.getLatestLedger()
  const t = Number(l.closeTime ?? l.headerXdr.scpValue.closeTime)
  assert(Number.isSafeInteger(t) && t > 0, 'no ledger time')
  return t
}
export async function waitBid(server, bidEnd, applyEnd) {
  const until = Date.now() + Math.max(120000, (bidEnd - (await clock(server)) + 120) * 1000)
  while (Date.now() < until) {
    const now = await clock(server)
    if (now >= applyEnd) throw Error('apply window closed')
    if (now >= bidEnd) return now
    await sleep(4000)
  }
  throw Error('ledger clock timeout')
}
export async function actors(server) {
  const keys = Array.from({ length: 10 }, () => Keypair.random())
  for (const [i, k] of keys.entries()) {
    const a = k.publicKey()
    let ready = false
    for (let attempt = 0; attempt < 4 && !ready; attempt++) {
      try {
        await fetch(FRIEND + '/?addr=' + a, { signal: AbortSignal.timeout(30000), redirect: 'error' })
      } catch {}
      for (let j = 0; j < 6; j++) {
        try {
          await server.getAccount(a)
          ready = true
          break
        } catch {
          await sleep(1700)
        }
      }
    }
    if (!ready) throw Error('Friendbot unavailable for actor ' + i)
    console.log('Testnet account ready', i + 1, '/ 10')
  }
  return keys
}
export function build(source, op) {
  return new TransactionBuilder(source, { fee: '1000', networkPassphrase: Networks.TESTNET })
    .addOperation(op)
    .setTimeout(100)
    .build()
}
async function simulate(server, k, op) {
  const tx = build(await server.getAccount(k.publicKey()), op)
  const sim = await server.simulateTransaction(tx)
  return { tx, sim }
}
function ensure(sim) {
  if (rpc.Api.isSimulationError(sim)) throw Error('Simulation rejected: ' + sim.error.slice(0, 350))
  if (rpc.Api.isSimulationRestore(sim) || !sim.result) throw Error('restore required or result missing')
  for (const a of sim.result.auth || [])
    assert.equal(a.credentials.type, 'sorobanCredentialsSourceAccount', 'unexpected additional signer')
}
export async function read(server, source, id, method = 'snapshot') {
  const { sim } = await simulate(server, source, call(id, method))
  ensure(sim)
  return native(sim.result.retval)
}
export async function rejected(server, k, op, expected) {
  const { sim } = await simulate(server, k, op)
  assert(rpc.Api.isSimulationError(sim), 'negative simulation unexpectedly passed')
  const match = sim.error.match(/Error\(Contract,\s*#(\d+)\)/i)
  const diag = (sim.events || [])
    .flatMap((d) => d.event.body.value.topics)
    .find((t) => t.type === 'scvError' && t.error.type === 'sceContract')
  const code = match ? Number(match[1]) : diag?.error.contractCode
  assert.equal(
    code,
    expected,
    'must prove the expected contract rejection, never count transport errors',
  )
  return {
    type: 'simulation',
    contractError: code,
    ledger: sim.latestLedger,
    message: sim.error.slice(0, 220),
  }
}
export function signed(tx, sim, k) {
  ensure(sim)
  const ready = rpc.assembleTransaction(tx, sim).build()
  assert.equal(ready.operations.length, 1)
  ready.sign(k)
  return ready
}
export function declaration(data) {
  const r = data.resources,
    fp = r.footprint,
    keys = [...fp.readOnly, ...fp.readWrite]
  return {
    instructions: Number(r.instructions),
    diskBytes: Number(r.diskReadBytes),
    writeBytes: Number(r.writeBytes),
    footprint: keys.length,
    writes: fp.readWrite.length,
    keyBytes: Math.max(0, ...keys.filter((k) => k.type === 'contractData').map((k) => k.toXdr().length)),
  }
}
function measured(result) {
  const ops = result.resultMetaXdr.value.operations
  const fromMeta = ops.flatMap((o) => o.events || [])
  const events = fromMeta.length ? fromMeta : (result.events?.contractEventsXdr || []).flat()
  const sizes = ops
    .flatMap((o) => o.changes)
    .filter((c) => ['ledgerEntryUpdated', 'ledgerEntryCreated'].includes(c.type))
    .map((c) => c.value)
    .filter((e) => e.data.type === 'contractData')
    .map((e) => e.toXdr().length)
  return {
    entryBytes: Math.max(...sizes, 0),
    eventsReturn:
      events.reduce((n, x) => n + x.toXdr().length, 0) + (result.returnValue?.toXdr().length || 0),
    eventCount: events.length,
  }
}
export async function submit(server, key, op, label, record) {
  const { tx, sim } = await simulate(server, key, op)
  const ready = signed(tx, sim, key)
  const hash = hex(ready.hash())
  const sent = await server.sendTransaction(ready)
  if (!['PENDING', 'DUPLICATE'].includes(sent.status))
    throw Error(label + ' submit ' + sent.status + ' ' + (sent.errorResult?.toXdr('base64') || ''))
  assert.equal(sent.hash, hash)
  console.log(label, hash)
  const limit = Date.now() + 130000
  while (Date.now() < limit) {
    await sleep(2200)
    let r
    try {
      r = await server.getTransaction(hash)
    } catch {
      continue
    }
    if (r.status === 'NOT_FOUND') continue
    const row = {
      op: label,
      hash,
      status: r.status,
      source: key.publicKey(),
      ledger: r.ledger,
      operationCount: ready.operations.length,
      envelope: ready.toXdr(),
      result: r.resultXdr.toXdr('base64'),
      meta: r.resultMetaXdr.toXdr('base64'),
      simulatedLedger: sim.latestLedger,
      resourceFee: String(sim.minResourceFee),
      declared: declaration(sim.transactionData.build()),
      envelopeBytes: Buffer.from(ready.toXdr(), 'base64').length,
      measured: measured(r),
      returnXdr: r.returnValue?.toXdr('base64') ?? null,
    }
    await record(row)
    assert.equal(r.status, 'SUCCESS', label + ' failed on ledger')
    return r.returnValue ? native(r.returnValue) : null
  }
  throw Error(label + ' outcome unresolved, inspect hash ' + hash)
}
export async function deploy(server, k, wasm, hello, record) {
  const tx = (op, label) => submit(server, k, op, label, record)
  const hash = await tx(Operation.uploadContractWasm({ wasm }), hello ? 'helloUpload' : 'upload')
  assert.equal(hash, hex(sha(wasm)))
  const id = await tx(
    createOp(k.publicKey(), Buffer.from(hash, 'hex'), hello ? [] : [addr(k.publicKey())]),
    hello ? 'helloDeploy' : 'deploy',
  )
  return new Contract(id).contractId()
}
const settings = [
  'MaxSizeBytes',
  'ComputeV0',
  'LedgerCostV0',
  'EventsV0',
  'BandwidthV0',
  'DataKeySizeBytes',
  'DataEntrySizeBytes',
  'LedgerCostExtV0',
]
export function settingKeys() {
  return settings.map((s) =>
    xdr.LedgerKey.configSetting(
      new xdr.LedgerKeyConfigSetting({
        configSettingId: xdr.ConfigSettingId['configSettingContract' + s],
      }),
    ),
  )
}
export async function limits(server) {
  const { latestLedger, entries } = await server.getLedgerEntries(...settingKeys())
  assert.equal(entries.length, settings.length, 'incomplete network configuration')
  const lookup = Object.fromEntries(
    entries.map(({ val }) => [val.configSetting.type, val.configSetting.value]),
  )
  const [wasmBytes, c, l, ev, b, keyBytes, entryBytes, ext] = settings.map(
    (s) => lookup['configSettingContract' + s],
  )
  const values = {
    instructions: Number(c.txMaxInstructions),
    memory: c.txMemoryLimit,
    footprint: ext.txMaxFootprintEntries,
    diskEntries: l.txMaxDiskReadEntries,
    diskBytes: l.txMaxDiskReadBytes,
    writes: l.txMaxWriteLedgerEntries,
    writeBytes: l.txMaxWriteBytes,
    envelopeBytes: b.txMaxSizeBytes,
    eventsReturn: ev.txMaxContractEventsSizeBytes,
    keyBytes,
    entryBytes,
    wasmBytes,
  }
  for (const v of Object.values(values))
    assert(Number.isSafeInteger(v) && v > 0, 'unexpected RPC settings')
  return { latestLedger, values, raw: entries.map((t) => t.val.toXdr('base64')) }
}
// Compare the most conservative observation for each dimension. The local
// model is explicit; no exact validator memory number is inferred from RPC.
export function budget(settings, txs, meters, wasmBytes) {
  const rows = meters.map((m) => {
    const t = txs.find((v) => v.op === m.op)
    assert(t && t.status === 'SUCCESS')
    const d = t.declared,
      r = t.measured
    const used = {
      instructions: Math.max(m.instructions, d.instructions),
      memory: m.memory,
      footprint: Math.max(m.diskEntries + m.memoryEntries, d.footprint),
      diskEntries: Math.max(m.diskEntries, d.footprint),
      diskBytes: Math.max(m.diskBytes, d.diskBytes),
      writes: Math.max(m.writes, d.writes),
      writeBytes: Math.max(m.writeBytes, d.writeBytes),
      envelopeBytes: t.envelopeBytes,
      eventsReturn: Math.max(m.events, r.eventsReturn),
      keyBytes: d.keyBytes,
      entryBytes: r.entryBytes,
      wasmBytes,
    }
    const checks = Object.entries(settings.values).map(([name, limit]) => {
      const n = used[name]
      assert(
        Number.isSafeInteger(n) && n >= 0 && Number.isSafeInteger(limit) && limit > 0,
        'missing ' + name,
      )
      return {
        name,
        used: n,
        limit,
        headroomPct: Math.floor(((limit - n) * 10000) / limit) / 100,
        pass: n * 10 <= limit * 7,
      }
    })
    const complete =
      r.entryBytes > 0 &&
      d.keyBytes > 0 &&
      r.eventCount > 0 &&
      m.memory > 0 &&
      d.instructions > 0 &&
      Object.keys(used).length === checks.length
    return { op: m.op, complete, pass: complete && checks.every((c) => c.pass), checks }
  })
  assert.deepEqual(
    rows.map((x) => x.op),
    ['register', 'grant7', 'greedy', 'lookahead', 'apply'],
  )
  return {
    scope:
      'Declared limits + final XDR + local Wasm estimates. Disk entries upper-bounded by footprint.',
    settings,
    meters,
    rows,
    pass: rows.every((t) => t.pass),
  }
}

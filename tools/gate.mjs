import { execFileSync } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { xdr } from '@stellar/stellar-sdk'
import fixture from '../fixtures/book.json' with { type: 'json' }
import { greedy, lookahead, json } from '../solver/strategies.mjs'
import { auditRound, verify, requireFixture, loadEvidence } from './audit.mjs'
import {
  native,
  hex,
  sha,
  encodeBook,
  encodePlan,
  bookHash,
  bidId,
  addr,
  call,
  hashArg,
  u32,
  i128,
} from './wire.mjs'
import {
  actors,
  clock,
  connect,
  network,
  limits,
  read,
  rejected,
  deploy,
  submit,
  budget,
  waitBid,
} from './rpc.mjs'

const args = process.argv.slice(2)
assert(args.length === 0 || (args.length === 1 && args[0] === '--live'))
const live = args[0] === '--live'
const local = 'evidence/local',
  dir = 'evidence/live'
const wasmPath = 'target/wasm32v1-none/release/kliring.wasm'
const smokePath = 'tools/hello/target/wasm32v1-none/release/hello_smoke.wasm'
const command = (file, ...args) =>
  execFileSync(file, args, {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
function run(file, ...args) {
  execFileSync(file, args, { stdio: 'inherit' })
}
async function write(d, name, obj) {
  const path = join(d, name + '.json'),
    content = json(obj) + '\n'
  if (/\bS[A-Z2-7]{55}\b/.test(content)) throw Error('possible secret in evidence')
  await writeFile(path + '.tmp', content, { mode: 0o600 })
  await rename(path + '.tmp', path)
}
async function localGate() {
  await mkdir(local, { recursive: true })
  const versions = {
    cli: command('stellar', '--version').trim().split('\n')[0],
    rust: command('rustc', '-V').trim(),
    node: process.version,
    sdk: JSON.parse(await readFile('node_modules/@stellar/stellar-sdk/package.json', 'utf8')).version,
  }
  assert.match(versions.cli, /stellar 30\.1\.0\b/)
  assert.match(versions.rust, /rustc 1\.95\.0\b/)
  assert.equal(versions.sdk, '17.4.0')
  const [major, minor] = process.versions.node.split('.').map(Number)
  assert(major > 22 || (major === 22 && minor >= 12))
  console.log(versions)
  run('npm', 'test')
  run('cargo', 'test', '--locked', '--workspace', '--', '--nocapture')
  command(
    'cargo',
    'metadata',
    '--locked',
    '--no-deps',
    '--format-version',
    '1',
    '--manifest-path',
    'tools/hello/Cargo.toml',
  )
  run('npm', 'run', 'build')
  const wasm = await readFile(wasmPath),
    hello = await readFile(smokePath)
  const out = command(
    'cargo',
    'test',
    '--locked',
    '-p',
    'kliring',
    'meter::wasm',
    '--',
    '--ignored',
    '--nocapture',
  )
  const meters = [...out.matchAll(/^METER (.+)$/gm)].map((m) => JSON.parse(m[1]))
  assert.equal(meters.length, 5)
  const wire = out.match(/^WIRE ([0-9a-f]+)$/m)?.[1]
  assert(wire, 'missing Wasm test result')
  const [contractId, before, after, receipt] = native(xdr.ScVal.fromXdr(wire, 'hex'))
  const bids = [greedy(fixture), lookahead(fixture)].map((p, i) => {
    const solver = i
      ? receipt.winner
      : native(xdr.ScVal.fromXdr(out.match(/^FIRST ([0-9a-f]+)$/m)[1], 'hex'))
    return { ...JSON.parse(json(p)), solver, id: bidId(before.book_hash, solver, p.cycles) }
  })
  const audit = auditRound({ contractId, before, after, bids, receipt })
  requireFixture(audit)
  const info = {
    source: 'LOCAL_WASM',
    versions,
    seed: 20261221,
    valid: 1024,
    negative: 1024,
    wasmSha256: hex(sha(wasm)),
    wasmBytes: wasm.length,
    helloSha256: hex(sha(hello)),
    meters,
    audit,
  }
  await write(local, 'report', info)
  await write(local, 'round', { source: 'LOCAL_WASM', contractId, before, after, bids, receipt })
  console.log('Local WASM + JS cross-check passed. Network and rules remain separate.', info.wasmSha256)
  return { info, wasm, hello }
}
async function liveGate({ info, wasm, hello }) {
  const server = connect()
  const attested = process.env.RULES_REVIEWED === 'yes'
  const manifest = {
    ...(await network(server)),
    started: new Date().toISOString(),
    rules: attested ? 'operator reviewed' : 'unconfirmed',
    local: info,
    gate: 'INCOMPLETE',
  }
  try {
    await rename(dir, 'evidence/archive-' + Date.now())
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  await mkdir(dir, { recursive: true })
  const save = (name, obj) => write(dir, name, obj)
  await save('manifest', manifest)
  const settings = await limits(server)
  await save('settings', settings)
  const keys = await actors(server),
    reg = keys[0],
    members = keys.slice(0, 8).map((k) => k.publicKey())
  const transactions = []
  const record = async (row) => {
    transactions.push(row)
    await save('transactions', transactions)
  }
  manifest.helloId = await deploy(server, reg, hello, true, record)
  assert.equal(await submit(server, reg, call(manifest.helloId, 'hello'), 'hello', record), 'hello')
  await save('manifest', manifest)
  const id = await deploy(server, reg, wasm, false, record)
  manifest.contractId = id
  const now = await clock(server)
  const book = {
    unit: fixture.unit,
    members,
    edges: fixture.edges.map(({ from, to, amount }) => ({ from, to, amount })),
    grant_end: String(now + 240),
    bid_end: String(now + 330),
    apply_end: String(now + 570),
  }
  const send = (k, label, name, ...args) => submit(server, k, call(id, name, ...args), label, record)
  const h = await send(reg, 'register', 'register_book', encodeBook(book))
  assert.equal(h, bookHash(id, book))
  manifest.bookHash = h
  await save('manifest', manifest)
  const H = hashArg(h)
  const consent = await read(server, reg, id)
  assert.deepEqual(consent.book, book)
  assert.equal(consent.book_hash, h)
  for (let i = 0; i < 8; i++) {
    assert.equal(keys[i].publicKey(), book.members[i])
    assert.equal(bookHash(id, consent.book), h)
    await send(keys[i], 'grant' + i, 'grant', u32(i), H, i128(fixture.cap_by_member[i]))
  }
  const initial = await read(server, reg, id)
  assert.deepEqual(initial.best, [])
  assert.deepEqual(
    initial.consents.map((x) => x.cap),
    fixture.cap_by_member,
  )
  assert.deepEqual(await read(server, reg, id, 'phase'), ['Bidding'])
  await save('initial', initial)
  const input = { ...initial.book, cap_by_member: initial.consents.map((c) => c.cap) }
  const bids = []
  for (const [i, solve] of [greedy, lookahead].entries()) {
    const k = keys[8 + i],
      solver = k.publicKey(),
      p = JSON.parse(json(solve(input)))
    assert(!p.stats.truncated)
    assert.equal(p.score, i ? '450' : '220')
    assert.equal(verify(book, input.cap_by_member, p.cycles, p.residual_by_edge).score, p.score)
    const score = await send(k, solve.name, 'offer', addr(solver), H, encodePlan(p.cycles))
    assert.equal(score, p.score)
    const slot = { solver, cycles: p.cycles, score, id: bidId(h, solver, p.cycles) }
    const s = await read(server, reg, id)
    assert.deepEqual(s.best, [slot])
    assert.deepEqual(s.remaining, initial.remaining)
    assert.deepEqual(s.consents, initial.consents)
    bids.push({ ...p, ...slot })
    await save('bids', bids)
  }
  const before = await read(server, reg, id)
  await save('before', before)
  const bid = hashArg(before.best[0].id)
  console.log('Waiting on ledger time for bid_end', book.bid_end)
  await waitBid(server, Number(book.bid_end), Number(book.apply_end))
  assert.deepEqual(await read(server, reg, id, 'phase'), ['Executable'])
  const negative = {
    stale: await rejected(server, reg, call(id, 'apply_cycle', H, hashArg(bids[0].id)), 19),
  }
  const receipt = await send(reg, 'apply', 'apply_cycle', H, bid)
  manifest.applyHash = transactions.at(-1).hash
  await save('manifest', manifest)
  await save('receipt', receipt)
  const after = await read(server, reg, id)
  await save('after', after)
  negative.replay = await rejected(server, reg, call(id, 'apply_cycle', H, bid), 23)
  await save('negative', negative)
  assert.deepEqual(await read(server, reg, id), after)
  const actual = await limits(server)
  assert.deepEqual(actual.values, settings.values, 'network limits changed during run')
  const resources = budget(actual, transactions, info.meters, wasm.length)
  await save('resources', resources)
  const { audit } = await loadEvidence(dir)
  await save('audit', audit)
  manifest.completed = new Date().toISOString()
  manifest.gate = resources.pass ? (attested ? 'PASS' : 'HOLD_RULES') : 'HOLD_RESOURCES'
  await save('manifest', manifest)
  console.log(manifest.gate, id, manifest.applyHash)
  if (manifest.gate !== 'PASS') process.exitCode = 1
}
try {
  const artifacts = await localGate()
  if (live) await liveGate(artifacts)
} catch (e) {
  // Never serialize the RPC client, secret key material or request headers.
  const msg = String(e.message).replace(/\bS[A-Z2-7]{55}\b/g, '[redacted]')
  console.error('Gate stopped:', msg.slice(0, 800))
  process.exitCode = 1
}

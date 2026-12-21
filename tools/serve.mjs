import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import fixture from '../fixtures/book.json' with { type: 'json' }
import { greedy, lookahead, json } from '../solver/strategies.mjs'
import { loadEvidence, requireFixture, verify } from './audit.mjs'
import { connect, network, read } from './rpc.mjs'
import { native } from './wire.mjs'

const routes = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/app.mjs', ['app.mjs', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
])
function replay() {
  const bids = [greedy, lookahead].map((f) => JSON.parse(json(f(fixture))))
  const audits = bids.map((b) => verify(fixture, fixture.cap_by_member, b.cycles, b.residual_by_edge))
  assert.deepEqual(
    audits.map((a) => a.score),
    ['220', '450'],
  )
  requireFixture(audits[1])
  return { mode: 'REPLAY', book: fixture, bids, audit: audits[1] }
}
async function live() {
  const { after, bids, manifest, receipt, audit, resources } = await loadEvidence(
    resolve(process.env.EVIDENCE_DIR || 'evidence/live'),
  )
  const s = connect()
  await network(s)
  const result = await s.getTransaction(manifest.applyHash)
  assert.equal(result.status, 'SUCCESS')
  assert.deepEqual(native(result.returnValue), receipt)
  const source = { publicKey: () => after.book.members[0] }
  const state = await read(s, source, manifest.contractId)
  assert.deepEqual(state, after)
  return {
    mode: 'LIVE',
    book: { ...state.book, cap_by_member: state.consents.map((c) => c.cap) },
    bids,
    audit,
    ledger: result.ledger,
    contractId: manifest.contractId,
    applyHash: manifest.applyHash,
    gate: manifest.gate,
    resourcesPass: resources.pass,
  }
}
let inFlight
const app = createServer(async (req, res) => {
  function send(status, type, data) {
    res.writeHead(status, {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    })
    res.end(data)
  }
  try {
    const path = new URL(req.url, 'http://localhost').pathname
    if (req.method !== 'GET') return send(405, 'text/plain', 'GET only')
    if (routes.has(path)) {
      const [file, type] = routes.get(path)
      return send(200, type, await readFile(new URL('../web/' + file, import.meta.url)))
    }
    if (path === '/api/replay') return send(200, 'application/json', json(replay()))
    if (path === '/api/live') {
      inFlight ??= live().finally(() => {
        inFlight = null
      })
      return send(200, 'application/json', json(await inFlight))
    }
    send(404, 'text/plain', 'Not found')
  } catch {
    send(503, 'application/json', json({ error: 'Evidence unavailable or RPC check failed.' }))
  }
})
app.listen(Number(process.env.PORT || 4173), '127.0.0.1', () =>
  console.log('KLIRING → http://127.0.0.1:' + app.address().port),
)

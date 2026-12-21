// Typed maps and ordered XDR tuples. All values cross the JSON boundary as
// decimal strings (amounts, times), u32 indices or lowercase hex (bytes).
import { createHash, randomBytes } from 'node:crypto'
import {
  Address,
  Contract,
  Networks,
  Operation,
  nativeToScVal as sc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk'
export const sha = (b) => createHash('sha256').update(b).digest()
export const hex = (b) => Buffer.from(b).toString('hex')
export const vec = (xs) => xdr.ScVal.scvVec(xs)
export const u32 = (x) => sc(x, { type: 'u32' })
export const i128 = (x) => sc(BigInt(x), { type: 'i128' })
const time = (x) => sc(BigInt(x), { type: 'u64' })
const sym = (s) => sc(s, { type: 'symbol' })
export const addr = (a) => new Address(a).toScVal()
export function hashArg(h) {
  if (!/^[a-f0-9]{64}$/.test(h)) throw Error('invalid digest')
  return sc(Buffer.from(h, 'hex'))
}
function map(obj) {
  return xdr.ScVal.scvMap(
    Object.keys(obj)
      .sort()
      .map((k) => new xdr.ScMapEntry({ key: sym(k), val: obj[k] })),
  )
}
export function encodeBook(b) {
  return map({
    members: vec(b.members.map(addr)),
    unit: sym(b.unit),
    edges: vec(b.edges.map((e) => map({ from: u32(e.from), to: u32(e.to), amount: i128(e.amount) }))),
    grant_end: time(b.grant_end),
    bid_end: time(b.bid_end),
    apply_end: time(b.apply_end),
  })
}
export const encodePlan = (cs) =>
  vec(cs.map((c) => map({ vertices: vec(c.vertices.map(u32)), delta: i128(c.delta) })))
const digest = (items) => hex(sha(vec(items).toXdr()))
export const bookHash = (id, b, network = sha(Networks.TESTNET)) =>
  digest([sym('KLIRING_V1'), sc(network), addr(id), encodeBook(b)])
export const bidId = (h, solver, p) =>
  digest([sym('KLIRING_BID_V1'), hashArg(h), addr(solver), encodePlan(p)])
export function normalize(v) {
  if (v instanceof Uint8Array) return hex(v)
  if (typeof v === 'bigint') return String(v)
  if (Array.isArray(v)) return v.map(normalize)
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, t]) => [k, normalize(t)]))
  return v
}
export const native = (v) => normalize(scValToNative(v))
export function createOp(source, wasmHash, constructorArgs) {
  return Operation.createCustomContract({
    address: new Address(source),
    salt: randomBytes(32),
    wasmHash,
    constructorArgs,
  })
}
export const call = (id, method, ...args) => new Contract(id).call(method, ...args)

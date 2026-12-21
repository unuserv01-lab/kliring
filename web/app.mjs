const $ = (id) => document.getElementById(id)
const text = (id, v) => {
  $(id).textContent = v
}
const node = (i) => 'ABCDEFGH'[i]
const sum = (amounts) => amounts.reduce((s, v) => s + BigInt(v), 0n)
let run,
  selected = 1,
  focus = -1,
  cleared = false,
  expanded = false,
  full = false,
  timer
const colors = ['#ffb284', '#cbff66', '#83d6ff', '#cfabff']
const pos = [0, 5, 3, 2, 1, 7, 4, 6].map((_, i) => {
  const a = (i * Math.PI) / 4 - Math.PI / 2
  return [Math.cos(a) * 145, Math.sin(a) * 142]
})
const point = (i) => pos[[0, 5, 3, 2, 1, 7, 4, 6].indexOf(i)]
function svg(tag, attrs, parent = $('graph'), content = '') {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.textContent = content
  parent.append(el)
  return el
}
function draw() {
  const el = $('graph'),
    b = run.bids[selected]
  el.replaceChildren()
  const defs = svg('defs', {})
  const palette = ['#56606f', ...colors]
  palette.forEach((color, i) => {
    const marker = svg(
      'marker',
      {
        id: 'tip' + i,
        markerWidth: 9,
        markerHeight: 9,
        refX: 7,
        refY: 4,
        orient: 'auto',
        markerUnits: 'userSpaceOnUse',
      },
      defs,
    )
    svg('path', { d: 'M0 0 L8 4 L0 8 Z', fill: color }, marker)
  })
  const lines = run.book.edges
    .map((e, j) => {
      const pathIndex = b.cycles.findIndex((c) =>
        c.vertices.some((a, i) => a === e.from && c.vertices[(i + 1) % c.vertices.length] === e.to),
      )
      const active = cleared
        ? BigInt(run.audit.residual[j]) > 0n
        : !full && pathIndex >= 0 && (focus === -1 || pathIndex === focus)
      return { ...e, active, shade: cleared ? 2 : !selected ? 1 : 2 + pathIndex, j }
    })
    .filter((l) => !cleared || l.active)
    .sort((a, b) => Number(a.active) - Number(b.active))
  for (const { from, to, active, shade, j } of lines) {
    const [x, y] = point(from),
      [u, v] = point(to)
    let cx = (x + u) / 2,
      cy = (y + v) / 2,
      mid = Math.hypot(cx, cy)
    if (mid < 1) {
      cx = -y
      cy = x
    } else if (mid < 97) {
      cx *= 155 / mid
      cy *= 155 / mid
    } else {
      cx *= 1.12
      cy *= 1.12
    }
    const ux = (a, b) => Math.hypot(cx - a, cy - b)
    const d =
      'M' +
      (x + ((cx - x) * 20) / ux(x, y)) +
      ' ' +
      (y + ((cy - y) * 20) / ux(x, y)) +
      ' Q' +
      cx +
      ' ' +
      cy +
      ' ' +
      (u + ((cx - u) * 24) / ux(u, v)) +
      ' ' +
      (v + ((cy - v) * 24) / ux(u, v))
    const edge = svg('path', {
      d,
      class: active ? 'flow' : 'edge',
      stroke: palette[active ? shade : 0],
      'marker-end': 'url(#tip' + (active ? shade : 0) + ')',
    })
    svg(
      'title',
      {},
      edge,
      node(from) +
        ' to ' +
        node(to) +
        ' · ' +
        (cleared ? run.audit.residual[j] : run.book.edges[j].amount),
    )
  }
  svg('circle', { r: 59, fill: '#10151b', stroke: '#39424e' })
  svg('text', { x: 0, y: -31, class: 'unit' }, el, cleared ? 'RESIDUAL' : 'GROSS')
  svg('text', { x: 0, y: 0, class: 'sum' }, el, cleared ? run.audit.grossAfter : run.audit.grossBefore)
  svg('text', { x: 0, y: 30, class: 'unit' }, el, 'DEMO')
  for (let i = 0; i < 8; i++) {
    const [x, y] = point(i),
      hot = focus >= 0 && b.cycles[focus].vertices.includes(i)
    svg('circle', { cx: x, cy: y, r: 18, class: hot ? 'vertex focus' : 'vertex' })
    svg('text', { x, y: y + 1, class: hot ? 'ink' : '' }, el, node(i))
  }
  const title = cleared
    ? '5 residual edges'
    : full
      ? '15 directed obligations'
      : focus < 0
        ? b.cycles.length + ' highlighted cycles'
        : 'Cycle ' + (focus + 1) + ' · Δ ' + b.cycles[focus].delta
  text('caption', title)
  $('all').hidden = cleared
  text('all', full ? 'Show cycles' : 'Show full book')
}
function build(parent, tag, content, cls) {
  const el = document.createElement(tag)
  el.textContent = content
  if (cls) el.className = cls
  parent.append(el)
  return el
}
function show() {
  const b = run.bids[selected],
    isLive = run.mode === 'LIVE'
  text('source', isLive ? 'LIVE · TESTNET' : 'REPLAY')
  text('phase', cleared ? 'Applied · 3 cycles' : '8/8 mandates')
  text('before', run.audit.grossBefore)
  text('after', b.gross_after)
  text('afterLabel', cleared ? 'Residual' : 'Proposed')
  for (const [i, id] of ['greedy', 'look'].entries()) {
    const c = $(id),
      p = run.bids[i]
    c.setAttribute('aria-pressed', String(i === selected))
    c.querySelector('strong').textContent = p.score
    c.querySelector('small').textContent = p.cycles.length + ' cycles · ' + p.gross_after + ' left'
  }
  $('cycles').replaceChildren()
  b.cycles.forEach((c, i) => {
    const r = build($('cycles'), 'button', '', 'cycle')
    r.setAttribute('aria-pressed', String(focus === i))
    r.disabled = cleared
    build(r, 'span', [...c.vertices, c.vertices[0]].map(node).join(' → '))
    build(r, 'span', c.vertices.length + ' × ' + c.delta)
    const qty = build(r, 'b', String(BigInt(c.vertices.length) * BigInt(c.delta)))
    qty.style.color = colors[selected ? i + 1 : 0]
    r.onclick = () => {
      focus = focus === i ? -1 : i
      full = false
      show()
    }
  })
  const label = cleared
    ? 'Reset comparison'
    : selected === 0
      ? 'Compare winning bid'
      : isLive
        ? 'Inspect verified result'
        : 'Replay atomic clearing'
  $('clear').replaceChildren(label)
  build($('clear'), 'span', cleared ? '↺' : '→')
  text(
    'note',
    isLive
      ? 'Read-only Testnet receipt · checked ' + new Date().toLocaleTimeString()
      : selected === 0
        ? 'The contract retains the highest verified bid.'
        : 'Local replay · synthetic DEMO units · no transactions.',
  )
  $('proof').hidden = !cleared
  draw()
}
function residual() {
  const rows = $('residue')
  rows.replaceChildren()
  run.book.edges.forEach(({ from, to, amount }, i) => {
    const left = run.audit.residual[i]
    if (!expanded && left === '0') return
    const tr = build(rows, 'tr', '')
    for (const cell of [
      node(from) + ' → ' + node(to),
      amount,
      String(BigInt(amount) - BigInt(left)),
      left,
    ])
      build(tr, 'td', cell)
  })
  text('rows', expanded ? 'Show residual only' : 'Show all 15 edges')
  text('resCount', String(sum(run.audit.residual)) + ' DEMO')
}
function proof() {
  const a = run.audit
  const clean = a.difference.filter((x) => x === '0').length
  text('verified', clean + '/8 unchanged')
  text(
    'outcome',
    a.score +
      ' DEMO cleared. Each member’s net position is incoming minus outgoing. The last column shows the change.',
  )
  $('net').replaceChildren()
  a.beforeNet.forEach((x, i) => {
    const r = build($('net'), 'div', '', 'netline')
    build(r, 'b', node(i))
    build(r, 'div', x + ' → ' + a.afterNet[i])
    build(r, 'span', 'Δ ' + a.difference[i])
  })
  residual()
  $('payments').replaceChildren()
  for (const e of a.settlement.payments)
    build($('payments'), 'li', node(e.from) + ' → ' + node(e.to) + ' · ' + e.amount + ' DEMO')
  text('evidenceType', run.mode)
  const st = run.bids[1].stats
  const lines = [
    'DFS · ' +
      st.cycleCount +
      ' cycles. Lookahead · ' +
      st.prefixes +
      ' prefixes. Truncated · ' +
      st.truncated +
      '.',
    'Member caps used (A–H) · ' + a.used.join(', ') + '.',
  ]
  const live = run.mode === 'LIVE'
  $('explorer').hidden = !live
  if (live) {
    lines.push(
      'Contract · ' + run.contractId,
      'Apply · ' + run.applyHash,
      'Ledger · ' + run.ledger,
      'Gate · ' + run.gate,
    )
    $('explorer').href = 'https://stellar.expert/explorer/testnet/tx/' + run.applyHash
  } else lines.push('Recomputed from local inputs. No contract ID, transaction or resource claim.')
  text('evidence', lines.join('\n'))
}
function choose(i) {
  selected = i
  focus = -1
  full = cleared = expanded = false
  show()
}
$('greedy').onclick = () => choose(0)
$('look').onclick = () => choose(1)
$('all').onclick = () => {
  full = !full
  focus = -1
  show()
}
$('rows').onclick = () => {
  expanded = !expanded
  residual()
}
$('clear').onclick = () => {
  if (!selected || cleared) {
    choose(1)
    return
  }
  cleared = true
  focus = -1
  show()
  proof()
  $('proof').focus({ preventScroll: true })
  $('proof').scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'nearest',
  })
}
async function load(live) {
  clearTimeout(timer)
  text(
    'status',
    live ? 'Checking the Testnet receipt and current contract state…' : 'Loading local replay…',
  )
  $('live').disabled = $('replay').disabled = true
  try {
    const r = await fetch(live ? '/api/live' : '/api/replay', { signal: AbortSignal.timeout(45000) })
    if (!r.ok) throw Error()
    const payload = await r.json()
    if (payload.mode !== (live ? 'LIVE' : 'REPLAY')) throw Error()
    run = payload
    choose(1)
    $('desk').hidden = false
    $('replay').setAttribute('aria-pressed', String(!live))
    $('live').setAttribute('aria-pressed', String(live))
    text('status', '')
    if (live) timer = setTimeout(() => load(false), 120000)
  } catch {
    if (live) {
      if (!run || run.mode === 'LIVE') await load(false)
      text(
        'status',
        'Live unavailable. No verified Testnet evidence or RPC response. Showing local replay.',
      )
    } else {
      $('desk').hidden = true
      text('status', 'Replay unavailable. Start the server with npm run demo.')
    }
  } finally {
    $('live').disabled = $('replay').disabled = false
  }
}
$('replay').onclick = () => load(false)
$('live').onclick = () => load(true)
load(false)

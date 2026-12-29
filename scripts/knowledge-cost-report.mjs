// Measured tokenizer counts and model usage have different scopes. Never add them.
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
const dir = process.env.K17_OPTIMIZED === '1' ? 'work/knowledge-k17.noindex/optimized/' : 'work/knowledge-k17.noindex/'
const read = (name) => JSON.parse(readFileSync(dir + name + '.json', 'utf8'))
const suites = [...(process.env.K17_ARMS || 'ABCDEF')].map((arm) => {
  assert.match(arm, /^[A-F]$/)
  const suite = read(arm)
  assert.equal(suite.arm, arm)
  assert.equal(suite.rows.length, 120)
  return suite
})
const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0)
const total = (rows) => sum(rows, 'input') + sum(rows, 'output')
const savings = (a, b) => Number((100 * (1 - b / a)).toFixed(2))
const quantile = (xs, q) => xs.slice().sort((a, b) => a - b)[Math.ceil(xs.length * q) - 1]
const groups = (rows) => Object.groupBy(rows, (r) => r.kind)
const table = (rows) =>
  Object.fromEntries(
    Object.entries(groups(rows)).map(([kind, v]) => [
      kind,
      { correct: v.filter((x) => x.initial ?? x.ok).length, total: v.length, tokens: total(v) },
    ]),
  )
function compare(sets) {
  const out = []
  for (const baseline of sets.filter((s) => ['A', 'C', 'D'].includes(s.arm))) {
    for (const test of sets.filter((s) => ['E', 'F'].includes(s.arm))) {
      const a = baseline.rows,
        b = test.rows
      assert.deepEqual(
        a.map((r) => r.i),
        b.map((r) => r.i),
      )
      const paired = (_, i) => a[i].ok && b[i].ok
      const left = total(a.filter(paired)),
        right = total(b.filter(paired))
      out.push({
        base: baseline.arm,
        new: test.arm,
        allPct: savings(total(a), total(b)),
        paired: a.filter(paired).length,
        left,
        right,
        pairedPct: left ? savings(left, right) : null,
      })
    }
  }
  return out
}
const mcp = suites.map(({ arm, rows, cold, workerHash, directory }) => {
  for (const [i, row] of rows.entries()) {
    const other = suites[0].rows[i]
    assert.equal(row.query, other.query)
    assert.deepEqual(row.expected, other.expected)
  }
  if (arm === 'E' || arm === 'F') {
    const g = groups(rows)
    assert.ok(g.multi.filter((r) => r.initial).length >= 18, 'Multi-source evidence regression')
    assert.ok(g.identifier.every((r) => r.initial) && g.absent.every((r) => r.initial), 'Exact lookup regression')
  }
  return {
    arm,
    workerHash,
    directory,
    tasks: rows.length,
    hits: rows.filter((r) => r.initial).length,
    calls: sum(rows, 'calls'),
    args: sum(rows, 'input'),
    results: sum(rows, 'output'),
    warm: total(rows),
    discovery: cold.input + cold.output,
    median: quantile(
      rows.map((r) => total([r])),
      0.5,
    ),
    p95: quantile(
      rows.map((r) => total([r])),
      0.95,
    ),
    byKind: table(rows),
    fallback: Object.fromEntries(
      Object.entries(Object.groupBy(rows, (r) => r.degraded ?? 'none')).map(([k, v]) => [k, v.length]),
    ),
  }
})
const result = {
  mcp,
  comparison: compare(suites.map((s) => ({ arm: s.arm, rows: s.rows.map((r, i) => ({ ...r, i, ok: r.initial })) }))),
}
if (existsSync(dir + 'usage.json') && !process.env.K17_SDK_ONLY) {
  const records = read('usage')
  const arms = Object.entries(Object.groupBy(records, (r) => r.arm)).map(([arm, values]) => {
    assert.equal(new Set(values.map((v) => v.i)).size, values.length)
    const rows = values.map((v) => ({ ...v, input: sum(v.usage, 'input'), output: sum(v.usage, 'output') }))
    const requests = rows.flatMap((r) => r.usage)
    assert.ok(rows.every((r) => r.usage.length === (r.called ? 2 : 1)))
    return {
      arm,
      rows,
      summary: {
        arm,
        called: rows.filter((r) => r.called).length,
        tasks: rows.length,
        correct: rows.filter((r) => r.ok).length,
        input: sum(rows, 'input'),
        output: sum(rows, 'output'),
        cached: requests.every((r) => r.cached != null) ? sum(requests, 'cached') : null,
        total: total(rows),
        byKind: table(rows),
      },
    }
  })
  result.model = arms.map((a) => a.summary)
  result.modelComparison = compare(arms)
}
if (process.env.K17_LIVE === '1') {
  const live = suites.map(({ arm, rows: tasks }) => {
    const values = read('live-' + arm)
    assert.equal(new Set(values.map((v) => v.i)).size, values.length)
    const rows = values.map((v) => {
      assert.equal(tasks[v.i].kind, v.kind)
      return { ...v, input: sum(v.usage, 'input'), output: sum(v.usage, 'output') }
    })
    const requests = rows.flatMap((r) => r.usage)
    return {
      arm,
      rows,
      summary: {
        arm,
        tasks: rows.length,
        correct: rows.filter((r) => r.ok).length,
        calls: sum(rows, 'calls'),
        input: sum(rows, 'input'),
        output: sum(rows, 'output'),
        cached: requests.every((r) => r.cached != null) ? sum(requests, 'cached') : null,
        total: total(rows),
        byKind: table(rows),
      },
    }
  })
  result.live = live.map((a) => a.summary)
  result.liveComparison = compare(live)
  result.liveReadComparison = compare(live.map((s) => ({ ...s, rows: s.rows.filter((r) => r.kind !== 'edit') })))
}
// Compare against the immediately preceding accepted build, not only
// against the pre-K17 Worker. Refuse to pair different tasks or subsets.
if (process.env.K17_BEFORE) {
  const before = (name) => JSON.parse(readFileSync(process.env.K17_BEFORE + '/' + name + '.json', 'utf8'))
  const meter = (rows) => rows.map((r) => ({ ...r, input: sum(r.usage, 'input'), output: sum(r.usage, 'output') }))
  const delta = (a, b) => {
    assert.deepEqual(
      a.map((r) => [r.i, r.kind]),
      b.map((r) => [r.i, r.kind]),
    )
    const both = (_, i) => a[i].ok && b[i].ok
    const old = total(a.filter(both)),
      current = total(b.filter(both))
    return {
      tasks: a.length,
      oldTotal: total(a),
      newTotal: total(b),
      oldSuccess: a.filter((r) => r.ok).length,
      newSuccess: b.filter((r) => r.ok).length,
      paired: a.filter(both).length,
      old,
      current,
      pairedPct: old ? savings(old, current) : null,
    }
  }
  result.previous = {}
  for (const { arm, rows } of suites.filter((s) => ['E', 'F'].includes(s.arm))) {
    const previous = before(arm).rows
    const questions = (v) => v.map(({ kind, query, terms, expected }) => ({ kind, query, terms, expected }))
    assert.deepEqual(questions(previous), questions(rows))
    const sdk = (v) => v.map((r, i) => ({ ...r, i, ok: r.initial }))
    const pair = {
      sdk: delta(sdk(previous), sdk(rows)),
      sdkEdits: delta(
        sdk(previous).filter((v) => v.kind === 'edit'),
        sdk(rows).filter((v) => v.kind === 'edit'),
      ),
    }
    if (result.model) {
      const select = (records) => meter(records.filter((r) => r.arm === arm))
      pair.model = delta(select(before('usage')), select(read('usage')))
    }
    if (result.live) {
      const a = meter(before('live-' + arm)),
        b = meter(read('live-' + arm))
      const edits = (v) => v.filter((x) => x.kind === 'edit')
      const reads = (v) => v.filter((x) => x.kind !== 'edit')
      pair.live = delta(a, b)
      pair.liveRead = delta(reads(a), reads(b))
      pair.liveEdit = delta(edits(a), edits(b))
    }
    result.previous[arm] = pair
  }
}
console.log(JSON.stringify(result, null, 2))

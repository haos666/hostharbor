import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
const cases = [
  ['密码重置', '忘记登录口令', '账号无法登入怎么办', 'password reset', 'forgot my login credentials'],
  ['文件上传', '发送本地文档', '如何把资料传到远端', 'file upload', 'send a document to the server'],
  ['数据库备份', '保存数据副本', '怎样保护数据免受丢失', 'database backup', 'save a copy of the database'],
  ['网络连接失败', '无法访问互联网', '断网了怎么处理', 'network failure', 'internet connection lost'],
  ['内存不足', '可用内存耗尽', '程序占用过多运行空间', 'memory exhaustion', 'running out of RAM'],
  ['磁盘容量', '剩余存储空间', '硬盘快满了', 'disk capacity', 'available storage space'],
  ['版本回退', '恢复早期版本', '升级出错怎么退回旧版', 'version rollback', 'restore an earlier release'],
  ['用户权限', '账号授权范围', '谁可以执行操作', 'user permissions', 'who has access'],
  ['日志检索', '查找运行记录', '怎样查询错误记录', 'log search', 'find error messages'],
  ['定时任务', '周期性作业', '每天自动执行', 'scheduled jobs', 'run tasks periodically'],
  ['服务重启', '重新启动应用', '怎么让进程重新运行', 'service restart', 'relaunch the application'],
  ['缓存清理', '删除临时数据', '怎样释放缓存', 'cache cleanup', 'remove temporary files'],
  ['证书过期', '数字证书失效', '证书有效时间已到', 'certificate expiry', 'expired certificate renewal'],
  ['代码审查', '检查源码变更', '如何审核合并请求', 'code review', 'inspect source changes'],
  ['单元测试', '验证函数行为', '独立测试一个组件', 'unit tests', 'test individual functions'],
  ['消息通知', '接收提醒', '有新消息如何告知用户', 'message notifications', 'receive alerts'],
  ['服务健康检查', '判断系统是否正常', '如何监测服务状态', 'health checks', 'monitor server status'],
  ['数据迁移', '搬迁数据库', '如何转移存量数据', 'data migration', 'move existing data'],
  ['请求超时', '等待响应太久', '长时间未收到回复', 'request timeout', 'waiting too long for a response'],
  ['应用安装', '部署软件包', '如何装上程序', 'application installation', 'install software packages'],
]
const docs = cases.flatMap(([cn, , , en], i) => [cn + ' EXAMPLE_' + i, en])
const queries = cases.flatMap(([cn, a, b, en, c], i) =>
  [cn, 'EXAMPLE_' + i, a, b, c].map((q, j) => ({ q, id: 2 * i + Number(j === 4), j })),
)
assert.equal(queries.length, 100)
function tokenize(s) {
  return (
    s
      .toLowerCase()
      .match(/[a-z0-9_]+|(?=(\p{Script=Han}{2}))/gu)
      ?.filter(Boolean)
      .concat([...s.matchAll(/(?=(\p{Script=Han}{2}))/gu)].map((m) => m[1])) ?? []
  )
}
{
  const started = performance.now()
  const res = spawnSync('work/knowledge-runtime/embed', {
    input: JSON.stringify({ model: 'word', texts: [...docs, ...queries.map((x) => x.q)] }),
    encoding: 'utf8',
    maxBuffer: 4000000,
  })
  assert.equal(res.status, 0)
  const { vectors, fingerprint } = JSON.parse(res.stdout)
  const v = vectors.map((x) => x && new Float32Array(Uint8Array.from(Buffer.from(x.slice(3), 'base64')).buffer))
  const scores = {}
  for (const [i, { q, id, j }] of queries.entries()) {
    const a = v[docs.length + i]
    const list = docs.map((d, k) => {
      const b = v[k]
      const vector =
        a && b && a.length === b.length && vectors[docs.length + i].slice(0, 2) === vectors[k].slice(0, 2)
          ? a.reduce((s, x, n) => s + x * b[n], 0)
          : -1
      const exact = Number(d.includes(q))
      const lexical = tokenize(q).filter((t) => tokenize(d).includes(t)).length
      return { k, vector, exact, lexical }
    })
    const rank = (prop, min) => list.filter((x) => x[prop] > min).sort((a, b) => b[prop] - a[prop])
    const l = rank('lexical', 0),
      r = rank('vector', 0.35)
    const rr = (a, x) => (a.includes(x) ? 1 / (10 + a.indexOf(x)) : 0)
    for (const x of list) {
      x.rrf = rr(l, x) + rr(r, x)
      x.bonus = x.rrf + x.exact
      x.fused = x.lexical / Math.max(1, tokenize(q).length) + x.vector
    }
    for (const method of ['exact', 'lexical', 'vector', 'rrf', 'bonus', 'fused']) {
      const counts = (scores[method] ??= [0, 0, 0, 0, 0])
      if (rank(method, method === 'vector' ? 0.35 : 0)[0]?.k === id) counts[j]++
    }
  }
  console.log({ fingerprint, ms: Math.round(performance.now() - started), scores })
}

// Exercise the shipped worker separately from rank-fusion experiments above.
import { Worker } from 'node:worker_threads'
import { resolve } from 'node:path'
import { once } from 'node:events'

const sources = docs.map((text, i) => {
  const id = String(i).padStart(6, '0')
  return {
    path: i + '.md',
    doc: {
      id,
      revision: 1,
      updatedAt: 1,
      title: '',
      filename: i + '.md',
      keywords: [],
      summary: '',
      markdown: '## ' + text + '\n' + text + '\n',
    },
  }
})
const worker = new Worker(resolve('work/knowledge-runtime/worker.cjs'), { env: {} })
try {
  for (const mode of ['lexical', 'auto', 'hybrid', 'deep']) {
    const model = mode === 'lexical' ? 'off' : 'word'
    const paths = { lexical: 0, hybrid: 0, deep: 0 }
    const times = [],
      correct = [0, 0, 0, 0, 0],
      first = [0, 0, 0, 0, 0]
    let rr = 0,
      bad = 0
    const empty = [
      'EXAMPLE_MISSING_ITEM',
      'FIXTURE_UNKNOWN_CODE',
      'UNKNOWN_NUMBER_404',
      'UNSEEN_KEY',
      'UNUSED_PARAMETER',
      '海洋潮汐',
      '咖啡豆的产地',
      '蔬菜种植',
      'musical instruments',
      'how to bake cookies',
    ]
    for (const { q, id, j } of [...queries, ...empty.map((q) => ({ q, id: -1, j: -1 }))]) {
      const start = performance.now()
      worker.postMessage({
        scope: mode,
        key: mode,
        input: { mode, query: q, maxChars: 4000, limit: 5 },
        options: { model, relations: false },
        sources: times.length ? undefined : sources,
      })
      let response
      do {
        ;[response] = await once(worker, 'message')
      } while (response.progress !== undefined)
      assert.ok(response.value)
      const { hits, modeUsed } = response.value.result
      paths[modeUsed]++
      times.push(performance.now() - start)
      if (process.env.VERBOSE && model === 'word' && hits[0]?.path !== id + '.md' && id >= 0)
        console.log(
          q,
          hits.slice(0, 2).map((h) => h.path),
        )
      if (j < 0) {
        bad += Number(hits.length > 0)
        continue
      }
      const rank = hits.findIndex((hit) => hit.path === id + '.md')
      if (rank >= 0) {
        correct[j]++
        rr += 1 / (1 + rank)
      }
      if (rank === 0) first[j]++
    }
    const cold = times.shift()
    times.sort((a, b) => a - b)
    console.log({
      model,
      mode,
      paths,
      correct,
      first,
      mrr: rr / 100,
      unansweredFalsePositives: bad,
      cold,
      p50: times[54],
      p95: times[103],
    })
    assert.equal(first[1], 20)
    if (mode === 'auto' || mode === 'deep') {
      assert.ok(paths.lexical > 0)
      if (process.env.HOSTHARBOR_REQUIRE_MODEL === '1') {
        assert.ok(paths[mode === 'deep' ? 'deep' : 'hybrid'] > 0)
        assert.ok(first[0] === 20 && first[2] + first[3] >= 34 && bad <= 1, 'retrieval regression')
      }
    }
  }
} finally {
  await worker.terminate()
}

// 199 ordinary documents plus the module's non-indexed entry. Use an unrelated
// filler section to compare bytes of a short evidence response vs a full read.
const hot = Array.from({ length: 199 }, (_, i) => {
  const filename = 'reference-' + i + '.md'
  const doc = {
    ...sources[i % docs.length].doc,
    id: 'doc-' + i,
    filename,
    markdown:
      '## Operation ' +
      i +
      '\nVerified example operation ' +
      i +
      ' completed successfully.\n## Appendix\n' +
      'Other fixture notes and history.\n'.repeat(100),
  }
  return { doc, path: filename }
})
for (const model of ['off', 'word']) {
  const hotWorker = new Worker(resolve('work/knowledge-runtime/worker.cjs'), { env: {} })
  const durations = [],
    sizes = []
  try {
    for (let i = 0; i <= 100; i++) {
      const start = performance.now()
      const query = 'Verified example operation ' + i + ' completed successfully'
      hotWorker.postMessage({
        scope: model,
        key: model,
        input: { mode: model === 'off' ? 'lexical' : 'hybrid', query, maxChars: 4000, limit: 5 },
        options: { model, relations: true },
        sources: i === 0 ? hot : undefined,
      })
      let response
      do {
        ;[response] = await once(hotWorker, 'message')
      } while (response.progress !== undefined)
      durations.push(performance.now() - start)
      const { result } = response.value
      assert.equal(result.hits[0]?.documentId, hot[i].doc.id)
      assert.equal(result.hits[0].matchLine, 2)
      assert.equal(result.modeUsed, model === 'off' ? 'lexical' : 'hybrid')
      sizes.push(Buffer.byteLength(JSON.stringify(result)) / Buffer.byteLength(hot[i].doc.markdown))
    }
    const cold = durations.shift()
    durations.sort((a, b) => a - b)
    console.log({
      model,
      documents: hot.length,
      hotColdMs: cold,
      warmP50: durations[49],
      warmP95: durations[94],
      medianResponseRatio: sizes.sort((a, b) => a - b)[50],
    })
  } finally {
    await hotWorker.terminate()
  }
}

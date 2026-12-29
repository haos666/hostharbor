// Opt in only. Real SDK transport and Worker, isolated database, no user data.
import { LocalTrial } from './knowledge-live'
import { expect, it } from 'vitest'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Store } from '../src/core/storage/database'
import { ServerService } from '../src/core/servers/service'
import { OperationService } from '../src/core/operations/service'
import { KnowledgeService } from '../src/core/knowledge/service'
import { AssetService } from '../src/core/assets/service'
import { LocalMcpServer } from '../src/core/mcp/server'

const root = resolve('work/knowledge-k17.noindex')
const optimized = process.env.K17_OPTIMIZED === '1'
const dir = optimized ? resolve(root, 'optimized') : root
const subjects = [
  ['文件上传', '上载文件', '固定接收目录并校验大小，完整传输后才发布。'],
  ['凭证锁定', '合盖后上锁', '清除解密材料，终止尚未派发的访问。'],
  ['日志检索', '搜索日志', '按关联编号取有限末尾样本，不读取整个大文件。'],
  ['数据库备份', '数据库副本', '先创建一致快照，再离线验证归档可读性。'],
  ['任务超时', '作业无响应', '记录最后进度。远端状态未知时禁止自动重试。'],
  ['磁盘容量', '硬盘可用空间', '查看挂载点和剩余空间，排除临时文件系统。'],
  ['应用安装', '应用装包', '验证签名，退出旧进程并保留可恢复的归档。'],
  ['版本回退', '版本回滚', '先检查数据格式兼容性，再恢复上一个安装包。'],
  ['权限变更', '授权改动', '修改接入范围后重新检查所有等待中的请求。'],
  ['连接中断', '联接断开', '区分临时网络问题和会话过期，禁止猜测结果。'],
  ['缓存清理', '清除缓存', '删除过期的内存条目，保留正在使用的版本。'],
  ['文件下载', '下载到本地', '由用户选择目标，使用临时文件并在完成后改名。'],
  ['定时任务', '周期性作业', '使用指定时区，跳过已经在运行的同一计划。'],
  ['日志加密', '日志加密存储', '每条事件独立加密，仅在用户解锁后显示。'],
  ['代码审查', '源码审核', '检查授权边界并验证回归用例，记录审阅结论。'],
  ['服务重启', '服务重新启动', '确认健康检查通过，再恢复接收新的连接。'],
  ['部署配置', '上线配置项', '核对目标环境，避免将本机参数带到其他环境。'],
  ['进程通信', '进程间通信', '校验消息类型和发送方，拒绝未知来源。'],
  ['密码恢复', '口令还原', '通过独立恢复材料验证身份，撤销旧会话。'],
  ['证书校验', '证书核验', '核对有效期与主机标识，变化时要求用户确认。'],
]
const name = (i: number) => subjects[i][0]
const ident = (i: number) => 'EX_RULE_' + (300 + i)
const code = (i: number, era = 'current') => {
  const offset = { current: 17, old: 203, dispute: 597 }[era]!
  return 'R' + (1000 + ((offset + i * 239) % 8939))
}
function corpus(i: number) {
  const [topic, , rule] = subjects[i]
  return [
    '## ' + topic + '当前规则',
    '- [decision] ' + topic + ': ' + code(i) + ' ' + rule + ' 关联标识 ' + ident(i) + '。verified: 2026-05-01',
    '适用范围为已完成初始化的桌面环境。接入端提交请求后，界面应显示当前阶段和最近一次反馈。遇到异常时保留原始记录，不在提示中泄露敏感字段。',
    '## ' + topic + '历史方案',
    '- [decision] ' + topic + ': ' + code(i, 'old') + ' 旧版依赖人工登记和定期复核。status: deprecated',
    '历史记录只用于解释迁移原因，升级后不应根据旧状态恢复操作。回放时按事件发生顺序核对当时的策略版本。',
    '## 验收步骤',
    '使用隔离的测试数据打开详情页，核对名称、范围和当前生效版本。切换账号后再次进入，检查上次选择能否安全恢复。覆盖成功、取消与失败三条路径，确认失败时不会出现成功提示。' +
      rule,
    ...(i % 2
      ? [
          '## 兼容性',
          '旧客户端不识别新增字段。升级前先保存工作区，完成后检查历史条目能否读取。如遇格式问题，暂停写入并使用同版本工具恢复，避免覆盖现有记录。',
        ]
      : []),
  ].join('\n')
}
function suite() {
  const tasks: { kind: string; query: string; terms: string[]; expected: string[] }[] = []
  for (let i = 0; i < 20; i++) {
    const topic = name(i),
      other = (i + 7) % 20
    const add = (kind: string, query: string, expected = [code(i)], terms = [topic]) =>
      tasks.push({ kind, query, terms, expected })
    add('simple', topic)
    if (i < 15) add('identifier', ident(i), [code(i)], [ident(i)])
    add('paraphrase', subjects[i][1] + '怎么处理')
    add('multi', topic + '和' + name(other) + '分别怎么处理', [code(i), code(other)], [topic, name(other)])
    if (i < 10) add('history', topic + '历史方案', [code(i, 'old')])
    if (i >= 10) add('conflict', topic + '当前规则有哪些冲突', [code(i), code(i, 'dispute')])
    if (i < 10) add('absent', 'MISSING_ACTION_' + (410 + i), [], ['MISSING_ACTION_' + (410 + i)])
  }
  for (let i = 0; i < 15; i++)
    tasks.push({ kind: 'edit', query: name(i) + '当前规则', terms: [name(i)], expected: [code(i)] })
  return tasks
}
const modes = { A: 'whole', B: 'lexical', C: 'auto', D: 'hybrid', E: 'deep', F: 'auto' }
type Arm = keyof typeof modes
type Hit = { documentId: string; revision: number; sectionId: string; headingPath: string[]; excerpt: string }
const live = process.env.K17_LIVE === '1'
const enabled = process.env.K17_ARMS || ''
it.runIf(!!enabled)(
  'measures the same 120 SDK tasks per retrieval strategy',
  async () => {
    mkdirSync(dir, { recursive: true })
    const tokenizer = createRequire(resolve(root, 'package.json'))('js-tiktoken').getEncoding('o200k_base')
    const tokens = (s: string) => tokenizer.encode(s).length
    const tasks = suite()
    expect(tasks).toHaveLength(120)
    for (const arm of enabled as Iterable<Arm>) {
      expect(Object.hasOwn(modes, arm)).toBe(true)
      const compact = optimized && (arm === 'E' || arm === 'F')
      const presentation = compact ? { compact: true } : {}
      const servers = new ServerService(new Store(':memory:'))
      servers.unlock(randomBytes(32))
      const operations = new OperationService(servers)
      const worker = resolve(arm === 'B' || arm === 'C' ? root + '/baseline' : 'work/knowledge-runtime', 'worker.cjs')
      const knowledge = new KnowledgeService(operations, worker)
      const mcp = new LocalMcpServer(
        operations,
        0,
        undefined,
        undefined,
        undefined,
        new AssetService(operations),
        knowledge,
      )
      const client = new Client({ name: 'synthetic-benchmark', version: '1' })
      try {
        const { id: moduleId } = knowledge.saveModule({
          name: 'Fixture',
          description: '',
          aliases: [],
          repository: '',
          workspace: '',
          assetIds: [],
          archived: false,
        })
        for (let i = 0; i < 20; i++) {
          const save = (title: string, filename: string, markdown: string) =>
            knowledge.saveDesktop({
              moduleId,
              title,
              filename,
              summary: title + '处理与验证',
              keywords: [name(i)],
              markdown,
              reason: 'Synthetic fixture',
              requestKey: randomUUID(),
            })
          save(name(i), 'topic-' + i + '.md', corpus(i))
          if (i >= 10)
            save(
              name(i) + '补充',
              'review-' + i + '.md',
              '## ' +
                name(i) +
                '当前规则复核\n- [decision] ' +
                name(i) +
                ': ' +
                code(i, 'dispute') +
                ' 另一份评审记录建议维持原流程。verified: 2026-05-02',
            )
        }
        const p = operations.createProfile({
          name: 'Synthetic',
          serverIds: [],
          moduleIds: [moduleId],
          moduleWriteIds: [moduleId],
          knowledgeWriteRequiresApproval: false,
          mode: 'policy',
          expiresAt: null,
        })
        await client.connect(
          new StreamableHTTPClientTransport(new URL((await mcp.start()).url!), {
            requestInit: { headers: { Authorization: 'Bearer ' + p.token } },
          }),
        )
        let input = 0,
          output = 0,
          calls = 0
        let trace: string[] = []
        const call = async (tool: string, args: Record<string, unknown>) => {
          const request = { name: tool, arguments: args }
          const result = await client.callTool(request)
          const raw = (result.content as { text: string }[])[0].text
          expect(result.isError, tool + ' failed').not.toBe(true)
          input += tokens(JSON.stringify(request))
          output += tokens(raw)
          calls++
          trace.push(raw)
          return JSON.parse(raw)
        }
        await call('list_modules', { query: 'Fixture' })
        const discovery = { input, output, calls }
        const index = await call('get_module_index', { moduleId, ...presentation })
        const cold = { input, output, calls }
        const directory = { discovery, initial: input + output - discovery.input - discovery.output, repeated: 0 }
        if (optimized && !live) {
          for (let n = 0; n < 9; n++) {
            const repeated = await call('get_module_index', {
              moduleId,
              ...presentation,
              ...(compact ? { ifNoneMatch: index.etag } : {}),
            })
            expect(Boolean(repeated.notModified)).toBe(compact)
          }
          directory.repeated = input + output - cold.input - cold.output
        }
        const rows: object[] = []
        // Evenly spaced within each group, selected before any live model calls.
        const selected = live
          ? tasks.filter((t) => {
              const same = tasks.filter((x) => x.kind === t.kind)
              const count = Math.min(same.length, Number(process.env.K17_SAMPLES ?? 2))
              return Array.from({ length: count }, (_, i) => Math.floor((i * same.length) / count)).includes(
                same.indexOf(t),
              )
            })
          : tasks
        for (const task of selected) {
          input = output = calls = 0
          trace = []
          const { kind, query, terms, expected } = task
          const trial = live ? new LocalTrial(kind, query) : undefined
          const finish = (ok: boolean) => {
            const usage = trial!.usage
            console.log(
              arm,
              kind,
              ok,
              calls,
              usage.reduce((s, t) => s + t.input + t.output, 0),
            )
            rows.push({ i: tasks.indexOf(task), kind, ok, usage, calls })
          }
          if (trial && (await trial.ask('现在只回复 SEARCH。', 'root ::= "SEARCH"')) !== 'SEARCH') {
            finish(false)
            continue
          }
          const read = async (hit: Hit, section: boolean) => {
            const { documentId, revision, sectionId } = hit
            const args = { moduleId, documentId, revision, ...(section ? { sectionId, ...presentation } : {}) }
            let page,
              markdown = ''
            do {
              page = await call(section ? 'get_module_section' : 'get_module_document', {
                ...args,
                ...(page ? { readSession: page.readSession, cursor: page.nextCursor } : {}),
              })
              markdown += page.markdown
            } while (!page.complete)
            return { ...page, markdown }
          }
          let hits: Hit[] = []
          let firstPage
          const start = performance.now()
          const recall = async (q: string) =>
            call('recall_memory', {
              moduleId,
              query: q,
              mode: modes[arm],
              ...presentation,
              ...(compact ? { preferPrimary: true } : {}),
            })
          let degraded = null
          if (arm === 'A') {
            for (const term of terms) {
              const found = await call('search_module', { moduleId, query: term })
              for (const h of found.results
                .sort(
                  (a: { title: string }, b: { title: string }) => Number(b.title === term) - Number(a.title === term),
                )
                .slice(0, kind === 'conflict' ? 2 : 1)) {
                const doc = await read(h, false)
                firstPage ??= doc
                hits.push({ ...h, excerpt: doc.markdown })
              }
            }
          } else {
            const result = await recall(query)
            hits = result.hits
            degraded = result.degradedReason
          }
          const milliseconds = performance.now() - start
          const covers = () =>
            expected.length ? expected.every((s) => hits.some((h) => h.excerpt.includes(s))) : !hits.length
          const initial = covers()
          if (trial && kind !== 'edit') {
            finish(
              await trial.answer(trace, expected, async (i) => {
                if (!hits[i]) return
                const before = trace.length
                await read(hits[i], false)
                return trace.slice(before).join('\n')
              }),
            )
            continue
          }
          if (!trial && (arm === 'E' || arm === 'F')) {
            if (kind === 'identifier') expect(hits[0]?.excerpt).toContain(query)
            if (kind === 'absent') expect(hits).toHaveLength(0)
            if (kind === 'conflict') expect(initial).toBe(true)
          }
          if (kind === 'edit') {
            const section = arm !== 'A'
            const hit = section ? hits.find((h) => h.headingPath.at(-1) === query) : hits[0]
            if (!hit) throw Error('Missing requested heading: ' + query)
            if (trial) {
              const selection = await trial.ask(
                trace.join('\n') + '\n选择与请求标题完全相同的主记录。仅答 READ n，n 是命中列表中的序号，从 1 开始。',
              )
              if (selection !== 'READ ' + (hits.indexOf(hit) + 1)) {
                finish(false)
                continue
              }
            }
            expect(hit.excerpt).toContain(expected[0])
            const page = section ? await read(hit, true) : firstPage
            const content = '补充验收记录。'
            if (
              trial &&
              (await trial.ask(
                (section ? trace.at(-1) : '完整正文已在上文。') +
                  '\n确认目标后只回复 APPEND 加空格及用户指定的追加原文，不带引号。',
              )) !==
                'APPEND ' + content
            ) {
              finish(false)
              continue
            }
            const startWrite = trace.length
            const args = {
              moduleId,
              documentId: hit.documentId,
              revision: hit.revision,
              requestKey: randomUUID(),
              reason: 'Synthetic update',
            }
            const saved = section
              ? await call('edit_module_document', {
                  ...args,
                  ...presentation,
                  sectionId: hit.sectionId,
                  sectionReceipt: page.sectionReceipt,
                  operation: 'append_body',
                  content,
                })
              : await call('save_module_document', {
                  ...args,
                  readReceipt: page.readReceipt,
                  markdown: page.markdown.replace('\n## ', '\n' + content + '\n## '),
                })
            expect(saved.state).toBe('succeeded')
            if (compact) expect(saved.sectionId).toMatch(/^[a-f0-9]{64}$/)
            const updated = compact
              ? saved
              : section
                ? (await recall(query)).hits.find((h: Hit) => h.documentId === hit.documentId)
                : { ...hit, revision: saved.revision }
            expect((await read(updated, section)).markdown).toContain(content)
            if (trial) {
              const answer = await trial.ask(
                trace.slice(startWrite).join('\n') + '\n根据写入和回读结果，确认已写入只答 DONE，否则只答 FAILED。',
              )
              finish(answer === 'DONE')
              continue
            }
          }
          rows.push({
            ...task,
            initial,
            input,
            output,
            calls,
            milliseconds,
            degraded,
            trace: kind === 'edit' ? [] : trace,
          })
        }
        if (live) {
          writeFileSync(resolve(dir, 'live-' + arm + '.json'), JSON.stringify(rows))
          continue
        }
        const result = {
          arm,
          directory,
          workerHash: createHash('sha256').update(readFileSync(worker)).digest('hex'),
          cold,
          rows,
        }
        writeFileSync(resolve(dir, arm + '.json'), JSON.stringify(result))
        console.log(arm, rows.length, cold)
      } finally {
        await client.close()
        await mcp.stop()
        knowledge.close()
        operations.close()
        servers.close()
      }
    }
  },
  600000,
)

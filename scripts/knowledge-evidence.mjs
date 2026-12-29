// Fixed synthetic corpus. Grade the actual cited section, not just the document.
// No queries or data from an installed profile are used.
import assert from 'node:assert/strict'
import { Worker } from 'node:worker_threads'
import { once } from 'node:events'
import { resolve } from 'node:path'

const projects = [
  [
    ['归档策略', '冷数据保留', '历史订单保存两年后转入离线介质。', '订单历史留多久', '历史订单多长时间后转到离线介质'],
    ['归档策略', '灾备演练', '每月从备份恢复样本并核对订单数量。', '恢复演练如何核对', '怎样检查副本能否还原'],
    ['存储监控', '空间告警', '监控磁盘容量以及卷的可用比例。', '卷的比例监控', '硬盘还有多少地方'],
    ['存储监控', '内存告警', '进程内存水位持续异常时采集堆快照。', '水位高了采集什么', '进程占用 RAM 过高时怎么办'],
    ['任务调度', '重试规则', '仅在请求超时后允许重试。', '什么时候允许重试', '接口一直没有响应'],
    ['任务调度', '批处理', '定时任务在凌晨汇总账目。', '账目汇总时间', '自动按时执行的作业'],
  ],
  [
    ['版本交付', '紧急处理', '发布失败后回滚到上一个稳定版本。', '稳定版本如何恢复', '上线出错了如何退回旧版'],
    ['版本交付', '安装要求', '首次安装客户端需要管理员确认。', '客户端谁确认', '第一次装软件需要什么权限'],
    ['接入控制', '身份校验', '账号登录前校验一次性验证码。', '登录校验用什么', '登入时如何验证身份'],
    ['接入控制', '权限撤销', '离职时立即撤销访问授权。', '离职时如何处理权限', '人员离开后取消访问权限'],
    ['开发协作', '变更审阅', '提交代码修改后由两位同事审查。', '代码提交需要几个人审查', '谁负责审核源码变更'],
    ['开发协作', '构建环境', '打包前核对编译器版本。', '如何确认编译器', '构建之前要检查什么'],
  ],
  [
    ['Transfer', 'Upload', 'File upload requires review of the destination.', 'review destination before sending', 'send local files'],
    ['Transfer', 'Download', 'Download remote documents into the inbox.', 'where is the inbox', 'fetch a remote file'],
    ['Operations', 'Rollback', 'Rollback restores the previous stable build.', 'previous stable build recovery', 'revert a release'],
    ['Operations', 'Restart', 'Restart the worker after a configuration change.', 'worker configuration changed', 'relaunch a process'],
    ['Credentials', 'Rotation', 'Rotate the signing key after ninety days.', 'how often to rotate', 'when should the signing key change'],
    ['Credentials', 'Recovery', 'Password reset requires a verified email.', 'email verification for reset', 'forgot login password'],
  ],
]
// Separate domains, written after ranking was frozen. Keep these out of tuning.
const holdout = [
  [
    ['工单', '分派', '新建工单交给值班组，紧急问题通知主管。', '碰到紧急问题通知谁', '新单默认分给哪组'],
    ['日历', '工作时段', '节假日暂停派单，工作日早九点恢复。', '过节还会派单吗', '工作日几点开始派单'],
    ['提醒', '邮件订阅', '取消订阅后仍保留站内消息。', '不订阅邮件还看得见消息吗', '关闭订阅会影响站内消息吗'],
    ['统计', '处理周期', '响应时长从受理开始计算，排除等待客户的时间。', '等待客户算进响应时长吗', '受理之前的时间如何计算'],
    ['归属', '合并条件', '同一客户的重复工单允许合并，保留最早受理编号。', '重复提交工单怎么处理', '合并后哪个编号留下'],
    ['排班', '交接', '轮班结束前将未结案件转交下班次。', '没办完的案件如何交接', '换班时未结案件交给谁'],
  ],
  [
    ['仓库', '盘点', '每周五盘点库存，冻结出库十分钟。', '库存多久盘一次', '清点期间出库暂停多长时间'],
    ['发货', '打单', '面单打印失败后可用原流水号补打。', '打印面单出错怎么办', '补打需要新流水号吗'],
    ['物流', '签收', '签收证明需保留九十天，超期自动归档。', '签收记录能查多少天', '过期的签收证明去了哪'],
    ['验收', '退货检查', '退回商品到仓后先核对序列号，再检查包装。', '退货先看包装还是序列号', '商品退回仓库怎么验'],
    ['结算', '对账', '月底导出运费明细，按承运商汇总。', '月末运费如何统计', '按哪种维度汇总运费'],
    ['收货', '异常处理', '到货数量不符时拍照并登记差异。', '到货少了需要什么证据', '实收数量不对如何记录'],
  ],
]
const negatives = ['观测火星需要哪种望远镜', '咖啡的冲泡温度', '海水盐度如何测量', 'UNKNOWN_CASE_784', 'tropical rainforest birds']
const worker = new Worker(resolve('work/knowledge-runtime/worker.cjs'), { env: {} })
try {
  for (const [suite, groups] of Object.entries({ projects, holdout })) {
    for (const mode of ['lexical', 'auto', 'deep']) {
      let top1 = 0, top5 = 0, total = 0, missed = 0, falseHits = 0, negativeCount = 0
      for (const [p, rows] of groups.entries()) {
        const scope = suite + mode + p
        const sources = [...new Set(rows.map(r => r[0]))].map((title, i) => ({
          path: i + '.md',
          doc: {
            id: scope + i, title, keywords: [], revision: 1, updatedAt: 1, summary: '', filename: i + '.md',
            markdown: rows.filter(r => r[0] === title).map(([, h, text]) => '## ' + h + '\n' + text + '\n').join(''),
          },
        }))
        let cold = true
        async function search(query) {
          worker.postMessage({
            scope, key: scope, input: { moduleId: scope, mode, query, limit: 5, maxChars: 4000 },
            options: { model: 'word', relations: false }, sources: cold ? sources : undefined,
          })
          cold = false
          let response
          do { [response] = await once(worker, 'message') } while (response.progress !== undefined)
          assert.ok(response.value)
          return response.value.result.hits
        }
        for (const [, section, evidence, ...questions] of rows) {
          for (const question of questions) {
            const hits = await search(question)
            const n = hits.findIndex(h => h.headingPath.at(-1) === section && h.excerpt.includes(evidence))
            total++
            if (n === 0) top1++
            if (n >= 0) top5++
            if (!hits.length) missed++
          }
        }
        for (const q of negatives) {
          negativeCount++
          if ((await search(q)).length) falseHits++
        }
      }
      console.log({suite, mode, total, top1, top5, missed, negativeCount, falseHits})
      if (suite === 'projects' && mode !== 'lexical' && process.env.HOSTHARBOR_REQUIRE_MODEL === '1') {
        assert.ok(top1 >= 32 && top5 >= 33 && falseHits <= 1, 'section evidence regression')
      }
    }
  }
} finally { await worker.terminate() }

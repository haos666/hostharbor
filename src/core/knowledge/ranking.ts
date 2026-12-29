// Split questions before taking Han bigrams. A pair spanning a filler word
// (e.g. the end of "怎么" and the next noun) is rarely useful evidence.
const filler =
  /(?:为什么|怎么办|怎么样|怎么|怎样|如何|在哪里|在哪儿?|哪里|哪儿|哪些|是否|能否|还有|之前|以后|这次|需要|直接|可以|只给|一部分|一个|什么|应该|[了吗呢的我])/gu
const stop = new Set('how why where what when which do does is are can could the for my to of and'.split(' '))
const segmenter = new Intl.Segmenter('zh', { granularity: 'word' })
const concepts = [
  ['休眠', '睡眠', '合盖', '锁屏', '锁定'],
  ['源码', '代码', '实现'],
  ['权限', '授权', 'permissions', 'permission'],
  ['检索', '搜索'],
  ['回退', '回滚', '退回', 'rollback', 'revert'],
  ['备份', '副本'],
  ['失败', '报错', '错误'],
  ['超时', '无响应', '没有响应', '未响应', '响应慢', 'timeout'],
  ['中断', '断开', '断线', '掉线'],
  ['重启', '重新启动', 'restart', 'relaunch'],
  ['输出', '回显'],
  ['翻页', '分页', '下一页', '续读'],
  ['冲突', '撞车', '版本不一致'],
  ['改动', '变更', '修改'],
  ['章节', '小节', '段落'],
  ['子标题', '子节'],
  ['文字', '正文'],
  ['前端', '界面', '渲染进程', 'renderer'],
  ['内核', '核心进程', 'core'],
  ['通信', '进程间通信', 'ipc'],
  ['构建', '打包', 'build'],
  ['测试', '验收', '验证'],
  ['磁盘', '硬盘', '磁碟', 'disk'],
  ['内存', 'ram', 'memory'],
  ['容量', '存储空间', '可用空间', '剩余空间', 'capacity'],
  ['断网', '网络中断', '网络故障', '网络连接失败'],
  ['定时', '定期', '周期性', '按时', 'scheduled', 'cron'],
  ['上传', '上载', 'upload'],
  ['下载', '下载到本地', 'download'],
  ['安装', '装软件', '装包', 'install', 'installation'],
  ['部署', '上线', '发布', 'deploy', 'deployment'],
  ['恢复', '还原', 'restore'],
  ['登录', '登陆', '登入', 'login'],
  ['口令', '密码', 'password'],
  ['校验', '核验', '校对'],
  ['审查', '审阅', '审核', 'review'],
  ['删除', '清除', '清理', 'cleanup', 'remove', 'delete'],
  ['配置', '配置项', 'config', 'configuration'],
  ['追踪', '跟踪', 'trace', 'tracing'],
  ['日志', '运行记录', '错误记录', 'log', 'logs'],
  ['迁移', '搬迁', '移植', '迁移数据', 'migration', 'migrate'],
  ['通知', '提醒', '告知', 'notification', 'notifications', 'alerts'],
  ['过期', '失效', '到期', 'expired', 'expiry'],
  ['文件', '文档', 'file', 'files', 'document', 'documents'],
  ['访问', '访问权限', 'access'],
  ['重置', '找回', 'reset'],
  ['运行内存', '运行空间', '内存', 'ram'],
  ['存储空间', '磁盘容量', 'storage space'],
  ['异常', '错误', 'error', 'errors'],
  ['加密', '加密存储', 'encryption'],
  ['密钥', '秘钥'],
  ['端口', 'port'],
  ['依赖', 'dependency', 'dependencies'],
  ['锁定', '上锁', 'lock'],
  ['连接', '联接', 'connection'],
  ['证书', 'certificate'],
  ['进程', 'process'],
  ['缓存', 'cache'],
  ['状态', 'status'],
  ['队列', 'queue'],
  ['任务', '作业', 'job', 'jobs'],
]
const contextual: [RegExp, RegExp, string][] = [
  [/数据|资料/, /防止丢失|保护|副本|备份|备灾/, '备份'],
  [/记录|日志/, /查找|检索|搜索|查询|翻查/, '日志'],
  [/进程|应用|服务|程序/, /重新|再次启动|重开/, '重启'],
  [/缓存|临时|暂存/, /删除|移除|清理|释放/, '清理'],
  [/代码|源码|合并请求|拉取请求/, /审核|检查|评审|审阅/, '审查'],
  [/硬盘|磁盘|分区/, /空间|不足|满|余量/, '容量'],
  [/数据库|存量|数据/, /转移|迁移|搬迁/, '迁移'],
  [/执行|操作|访问/, /谁|哪些人|允许|许可/, '权限'],
  [/任务|作业/, /周期|定时|每天|每周/, '定时'],
  [/\b(?:send|push)\b/i, /\b(?:files?|documents?)\b/i, 'upload'],
  [/\b(?:access|allowed)\b/i, /\b(?:who|grant|check)\b/i, 'permissions'],
  [/\b(?:inspect|review)\b/i, /\b(?:code|changes|source)\b/i, 'review'],
  [/\b(?:response|request)\b/i, /\b(?:long|slow|waiting)\b/i, 'timeout'],
  [/\b(?:jobs?|tasks?)\b/i, /\b(?:periodically|daily|recurring)\b/i, 'scheduled'],
]
export function queryTerms(query: string) {
  const weights = new Map<string, number>()
  const add = (word: string, weight: number) => {
    if ((weights.size < 32 || weights.has(word)) && word.length > 1 && !stop.has(word))
      weights.set(word, Math.max(weight, weights.get(word) ?? 0))
  }
  const text = query
    .toLowerCase()
    .replace(/第[一二三四五六七八九十百零两\d]+页/gu, ' 分页 ')
    .replace(/断了/gu, ' 断开 ')
    .replace(filler, ' ')
  for (const part of text.match(/\p{Script=Han}+|(?:(?!\p{Script=Han})[\p{L}\p{N}_])+/gu) ?? []) {
    if (/^\p{Script=Han}/u.test(part)) {
      for (const { segment } of segmenter.segment(part)) add(segment, 1)
      const chars = Array.from(part)
      for (let i = 1; i < chars.length; i++) add(chars[i - 1] + chars[i], chars.length === 2 ? 1 : 0.45)
    } else add(part, 1)
  }
  // Only expand terms present in the original query. Chaining aliases
  // turns a narrow request into a match on unrelated projects.
  const original = new Set(weights.keys())
  for (const group of concepts) {
    const present = (term: string) => (/^[a-z]+$/.test(term) ? original.has(term) : text.includes(term))
    if (group.some(present)) {
      for (const term of group) add(term, present(term) ? 1 : 0.42)
    }
  }
  // Ambiguous words need a second signal before expanding the concept.
  if (/等待|长时间|一直/u.test(query) && /响应|回复|返回/u.test(query)) add('超时', 0.7)
  if (/临时|暂存/u.test(query) && /清理|清除|删除/u.test(query)) add('缓存', 0.6)
  if (/软件包|安装包/u.test(query) && /部署|装上/u.test(query)) add('安装', 0.6)
  if (/服务|系统|应用/u.test(query) && /健康|正常|存活/u.test(query)) add('健康检查', 0.7)
  if (/\b(earlier|previous|older)\b/i.test(query) && /\b(release|version|build)\b/i.test(query)) add('rollback', 0.7)
  // Prefer the technical concept when the two parts together disambiguate
  // a generic verb or noun. Keep single words like “查看” out of this route.
  for (const [subject, action, concept] of contextual) {
    if (subject.test(query) && action.test(query)) add(concept, 1.65)
  }
  // Location questions about implementation typically look for a code
  // entry point. General usage questions should keep their original topic.
  if (/(?:哪|位置|路径|入口|怎么找)/u.test(query) && /实现|源码|代码|前端|后端/u.test(query)) {
    for (const term of ['源码', '代码', '实现']) add(term, 1.5)
  }
  // Reward contiguous matches longer than the individual CJK pairs.
  for (const [part] of text.matchAll(/\p{Script=Han}{4,}/gu)) {
    const chars = Array.from(part)
    for (let i = 3; i < chars.length; i++) add(chars.slice(i - 3, i + 1).join(''), 1)
  }
  return weights
}

// Reward independent evidence in a section and its topic, not repetitions
// within the same long body. Keep a body anchor for non-literal excerpts.
export function coverage(terms: Map<string, number>, body: string, heading: string, title: string, keywords: string) {
  let score = 0,
    at = -1,
    strongest = 0
  let grounded = false
  let bodyMatches = 0
  for (const [term, weight] of terms) {
    const position = body.indexOf(term)
    if (position >= 0 && weight >= 0.4) bodyMatches++
    if (position >= 0 && weight > strongest) {
      at = position
      strongest = weight
    }
    const inHeading = heading.includes(term)
    const inTopic = title.includes(term)
    if (position >= 0 || inHeading || inTopic) grounded = true
    if (position >= 0 || inHeading || inTopic || keywords.includes(term)) {
      const topic = inTopic ? 1.4 : keywords.includes(term) ? 0.45 : 0
      score += weight * (Number(position >= 0) + 0.55 * Number(inHeading) + topic)
    }
  }
  // Prefer a section with supporting prose over title-only hits elsewhere
  // in the same document. Repeating a term cannot accumulate this bonus.
  score += 0.55 * Math.min(bodyMatches, 3)
  return { score, at, grounded }
}

// Apple uses separate language models. The Chinese cutoff loses useful
// English paraphrases in the evaluation corpus.
export function vectorFloor(ranked: { score: number }[], query: string, lexical = false) {
  // Tiny collections provide little background for a semantic-only match.
  if (!lexical && ranked.length < 8) return 0.47
  if (!/\p{Script=Han}/u.test(query)) return 0.39
  const valid = ranked.filter((r) => r.score >= 0)
  const baseline = valid.length >= 8 ? valid[Math.floor(valid.length / 2)].score : 0
  // Require a clearer lead for weak clusters without a lexical match.
  return Math.max(0.39, baseline + (!lexical && baseline > 0.3 ? 0.13 : 0.055))
}

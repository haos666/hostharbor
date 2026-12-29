# 源码研究与复用边界

[方案首页](README.md) · [开发与验收清单](development-checklist.md)

2026-12-23，macOS arm64。按文件、函数、测试与调用链静态核对。两份 Git 浅克隆都取自官方 main，包含所列提交的完整受跟踪文件。保留工作树与 Git 对象，未安装依赖、运行上游程序、下载模型或移植源码。未对上游每个模块做审计。

| 对象 | 固定基线 | 范围 |
|---|---|---|
| [Basic Memory](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/README.md) | `27d302dff188059fa3d24861ebd40a2000a8eed2` | 2,023 个跟踪文件，Python ≥3.12。重点看 MCP、笔记写入、章节、图、混合检索、增量同步及测试 |
| [QMD](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/package.json) | `efce8a2f0e4a4e0a7de00757e1dd4c786691d779` | 329 个跟踪文件，`@tobilu/qmd` 2.9.0。重点看 TypeScript 检索管线、SDK、模型与索引 |
| HostHarbor | `haos-codex/knowledge-modules`，HEAD `ecf509313cf826425d65b5c5d3ee7fc7f48c6338` + 本地工作树 | 知识模块及接入任务含未提交文件，单独检出 HEAD 无法重现。下文链接以本地工作树为准 |

参考仓库位于已忽略的 `work/knowledge-references.noindex/review.sVM7FAsl/{basic-memory,qmd}`。两者已检查远端、分支、干净状态和 Git 对象连通性。其他机器用上表的完整 SHA 定位。行号基于固定提交，后续升级要重查。

## 1. Basic Memory 的读写与关联机制

### 一次只改一节时，谁决定能改多少

| 入口与证据 | 观察 | HostHarbor 取舍 |
|---|---|---|
| [bm_read](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/mcp/tools/read.py#L106) 和 [章节扫描](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/markdown/sections.py#L141) | 从当前原文解析标题层次，保留行、原始 UTF-8 字节偏移和换行差异。预算切分优先章节、段落和整行 | 共享纯解析器，按 JS UTF-16 原文偏移切片，另外保留行号。不能把 Python 字节数直接当 JS 下标 |
| [选择器](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/markdown/sections.py#L416) 和 [定位](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/markdown/sections.py#L545) | 区分含斜杠的标题、路径与同名序号。读与写对同名歧义有不同处理，写入更严 | 对外用标题数组展示、版本内唯一 ID 定位。禁止靠模糊标题或检索片段直接写 |
| [bm_edit](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/mcp/tools/edit.py#L70) 和 [编辑准备](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/services/note_preparation.py#L652) | 追加、前插、定位替换、插入同级章节、修改元数据等操作各有参数校验。正文与含子节的范围可以不同 | 首批开放本节正文替换与追加，子节默认保留。跨节结构变更走现有整篇授权和读取流程。任意文本替换延后 |
| [写入服务](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/services/note_content_writes.py#L1032) 和 [提交后任务](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/indexing/accepted_note_enqueue_runner.py#L76) | 可用预期校验值约束并发。笔记事务与后续文件物化任务有明确边界 | 复用 HostHarbor 的版本、读取凭据、审批与事务。先提交，再通知派生索引。禁用外部目录回写，避免双主 |

高价值测试参照 [章节扫描](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/tests/markdown/test_sections.py)、[局部编辑](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/tests/services/test_note_section_edits.py#L39) 和 [MCP 参数](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/tests/mcp/test_tool_bm_edit.py)。重点覆盖重复标题、标题自身含分隔符、Setext、前置元数据、子标题保留、插入边界。只提炼行为，用仓库自建的合成样本独立验证。

### 让智能体读到证据和关联方向

1. [解析插件](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/markdown/plugins.py#L60) 判断事实列表，区分任务标记和分类。[内联关系](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/markdown/plugins.py#L347) 处理转义和行内代码。[笔记准备](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/services/note_preparation.py#L72) 将章节、事实和关系作为可重建的结构。我们只索引明确标注的事实，不将每个列表项认作结论。
2. [链接解析](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/services/link_resolver.py#L321) 涉及相对路径、别名、项目范围和多种候选。[前向引用](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/indexing/forward_reference_resolution.py#L59) 允许目标稍后出现。我们仅做模块内唯一匹配，歧义展示为未解析。不得按相似度选一篇并把它当作依赖。
3. [上下文构建](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/services/context_service.py#L229) 分开主结果和关联结果，保留来源根节点。[遍历](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/services/context_service.py#L451) 限制深度、数量并表达关系尚未就绪。小模块可用内存邻接表完成，无需图数据库。相关内容不足以取代直接证据。
4. [检索工具](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/mcp/tools/ranked_search.py#L118) 将检索与匹配行展示分开。我们保留完整匹配路径和章节，避免标题或关键词命中时只把标题本身返回给智能体。

### 向量复用和融合

- [切片身份](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/repository/semantic_chunking.py#L100) 以来源类型、内容摘要和重复序号组合，避开每次重建都会变化的行 ID。[分块](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/repository/semantic_chunking.py#L186) 对标题、长段落和列表作不同处理。对我们最有用的地方是改变章节位置无需重新计算未变向量。
- [增量计划](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/repository/semantic_vector_sync.py#L976) 把过期片段、缺失向量、位置变化、模型变化区分开。生成式索引页可以跳过向量化。[提交向量](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/repository/search_repository_base.py#L640) 有独立持久化路径。我们采用按文档换代，提交前复查真实版本，失败时只放弃派生结果。
- [融合公式](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/repository/search_reader.py#L357) 规范化文本分数，保留已校准的向量相似度，通过较强信号加较弱信号的 0.3 倍奖励双路命中。[混合检索](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/src/basic_memory/repository/search_reader.py#L1611) 还处理候选窗口、重排和跟踪。这要求向量分数可比，因此列为对照组。首版选排名融合，降低换模型后的尺度差异。
- 测试参考 [向量增量](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/tests/repository/test_semantic_vector_sync.py)、[上下文](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/tests/services/test_context_service.py) 和 [延迟链接](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/tests/indexing/test_forward_reference_resolution.py)。

## 2. QMD 的检索链路

按一次查询从索引到结果追踪，以下取舍均为待实现方案。

| 位置 | 真实行为 | 复用决定 |
|---|---|---|
| [SDK](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/index.ts#L336)、[扫描接口](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/index.ts#L444) | 有高级访问入口，常规更新按 collection 的路径扫描文件。包公开入口、内部 Store 和单文件导出函数不是同一接口 | SDK 只用于合成对照。禁止导出真实模块到明文工作目录。产品内不依赖不稳定的内部 API |
| [索引表](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L1386)、[全文表](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L1090) | `content.doc` 保存文本，还有 FTS5、向量与模型结果缓存。默认磁盘索引会多一份内容 | 不移植表结构、同步触发器、结果缓存和服务端。选择内存全文索引与受保护的可删向量缓存 |
| [断点扫描](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L255)、[边界选择](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L326)、[切片](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L431) | 在窗口内按标题、段落与距离挑断点，考虑代码围栏、重叠、代理对保护和进度保证 | 可提取断点打分、边界调整纯函数，在本节内使用。真实章节由统一解析器确定，不能单靠正则决定可写范围 |
| [CJK](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L935) 和 [查询构造](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L5199) | 中日韩连续文本按字符隔开，用短语匹配。另处理复合标识符、保留字符等 | 候选复用 CJK 规范化。查询和入库使用相同规则，另建保留原样的技术标识符通道，处理错误码、路径、点号和下划线 |
| [全文查询](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L5325) | BM25 权重分别覆盖路径、标题、正文。受限检索先满足范围再截断，防止无关结果填满候选窗口 | 采用模块隔离、范围内取 Top-K。按节建行，字段增加摘要和关键词，权重在本项目语料上调试 |
| [向量指纹](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L187)、[批处理](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L2771)、[向量查询](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L5625) | 模型与输入格式、分块参数影响缓存。查询有向量和远程边界处理 | 借鉴指纹、批量、取消与可恢复策略。先用每模块 Float32 精确扫描，无需带入整套 sqlite-vec 迁移与打包 |
| [模型配置](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/llm.ts#L289)、[包依赖](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/package.json#L61) | 嵌入、扩展、重排对应不同模型，还涉及 better-sqlite3、sqlite-vec、node-llama-cpp | 保留 HostHarbor 的 node:sqlite。三种推理能力分开开关、按需加载，不自动下载、不默认出网 |
| [查询入口](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L6957)、[原查询权重](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L6940) | 强关键词命中可跳过扩展，但不保证跳过所有模型调用。原问题与扩展问题权重不同 | 高置信技术词可走无模型快路。先验证原问题双路，再评估扩展。扩展生成的假设不作为回答依据 |
| [RRF](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L6063)、[选块](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L7110)、[精排](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L7212) | 默认 k=60，包含头部额外奖励，以文件名聚合，再选每篇最佳片段，最后按名次混合精排结果 | 候选复用排名融合计算，改按模块、文档、版本与章节聚合。首版去掉固定头部奖励，与原策略做对照。同一文件能贡献多个不同章节 |
| [摘录](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/store.ts#L6754)、[评测](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/src/bench/score.ts#L12) | 从位置和问题挑片段，评测按路径判断命中 | 摘录回到已授权原文，不反向映射规范化文本偏移。评测精确到目标章节，单看文件命中会高估效果 |

源码验证线索包括 [代理对与分块](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/test/store.test.ts#L1097)、[中英文检索](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/test/store.test.ts#L1833)、[排序融合](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/test/store.test.ts#L2906)、[多集合范围](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/test/multi-collection-filter.test.ts)、[推理资源回收](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/test/llm-lifecycle.test.ts)。

**一个会改变默认排序的例子。** 在两个等权列表里，甲只在一路排第一，乙两路都排第二。纯 RRF 下甲为 1/61，乙为 2/62。加上该版 QMD 的头部奖励后，甲约 0.0664，乙约 0.0523，顺序翻转。故应独立测试精确词与口语查询，不能直接沿用奖励常数。以上是公式演算。

## 3. 引入边界和维护成本

- [Basic Memory 项目声明](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/pyproject.toml#L6) 与 [许可证](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188059fa3d24861ebd40a2000a8eed2/LICENSE) 为 AGPL 系列。按公开行为、输入输出和自写测试独立实现，方案不纳入其源码、模板、测试文件或 Python 服务。
- [QMD 许可证](https://github.com/tobi/qmd/blob/efce8a2f0e4a4e0a7de00757e1dd4c786691d779/LICENSE) 为 MIT。仅在开发阶段选取可隔离的纯函数，记录原始提交、函数、改动、版权和许可全文。在分发构建中检查相应声明。复制进仓库的源码不一定出现在 npm 依赖清单里，需要单独跟踪。
- 不使用上游品牌、插件安装器、CLI 命令处理器、遥测、独立 MCP、文件监控、模型自动下载或任意外部处理器。模型、词表、运行库及其二进制包逐项核对，未通过前只提供无模型检索。
- 复用评审以可隔离、可测试、无隐式文件或网络访问为条件。每个采用的函数都要有本地等价用例，升级按固定版本人工对比。仓库现有 LICENSE、NOTICE 和依赖保持原样。

## 4. 本地小实验

以下均为本轮一次性内存探针。未使用用户知识、上游软件或真实模型。运行环境为 Apple Silicon，项目现装 Electron 44.9.0 以 Node 模式运行，内置 Node 24.22.0、SQLite 3.53.4。另用系统 Node 24.15.0、SQLite 3.51.3 核对 FTS5。此处没有测量打包后 Core 的端到端性能。

**全文检索。** 使用 `:memory:`、`temp_store=MEMORY` 和 `fts5(title,body, tokenize='unicode61')`。正文 1 为「用户遇到应用内网连接失败」，正文 2 为同句逐字加空格，正文 3 为 `EHOSTUNREACH`。两个环境结果一致。

| FTS5 短语输入 | 命中记录 | 结论 |
|---|---|---|
| 内网连接 | 无 | 连续中文原文的短语子串会漏 |
| 内 网 连 接 | 2 | 文档与查询双侧规范化可恢复这一例 |
| EHOSTUNREACH | 3 | 英文技术词精确命中 |

这一例只验证分词行为，无法推断口语同义召回率。后续评测要区分字符检索与语义贡献。

**向量扫描。** 使用固定初始种子 17 的 32 位线性同余序列，乘数 1664525、增量 1013904223，映射到 [-1,1) 后逐行单位化。先生成 30,000 行，再生成 55 个不同查询。每组取矩阵前 N 行，768 维连续 Float32，单线程点积选 Top-1。预热 5 次，测 50 次，取中位数和最近秩 P95。仅计扫描。

| 行数 | 矩阵 MiB | 中位耗时 | P95 |
|---:|---:|---:|---:|
| 1,000 | 2.93 | 0.49 ms | 0.50 ms |
| 10,000 | 29.30 | 4.91 ms | 6.38 ms |
| 30,000 | 87.89 | 14.39 ms | 14.55 ms |

这足以把精确扫描作为首个候选实现。未计解密、模型加载、查询向量生成、复制、Top-K、重排、授权和 MCP 序列化。上线前必须测内存峰值、并发与取消、冷启动和 Intel 设备。若离线向量检索成为实际瓶颈，再以相同候选集比较 sqlite-vec 或近似索引。

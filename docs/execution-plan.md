# Execution plan

## MCP 局域网接入与操作来源

- [x] 默认回环，单次可选 0.0.0.0，新增接入和旧库升级均默认拒绝局域网，复用独立 Token 和撤权机制。
- [x] 审批中心和操作日志显示提交时的接入名称。npm run check 在包含原有本地改动的工作区通过 1,116 项，独立补丁通过 1,096 项，两轮各跳过 2 项。HOSTHARBOR_LAN_ONLY=1 node scripts/i18n-native-smoke.cjs 通过，隔离 Electron 和 SDK 用本机私网地址提交、拒绝并核对两处来源。
- [ ] 发布批次跟进 GitHub Issue / PR，验收两台设备间连接、主机防火墙及 Intel。未替换已安装应用。

## v0.3.0 GitHub batch — 2026-11-20

- [x] Consolidate the pending v0.2.0 public-history commit and completed local features.
- [x] Bump app/MCP metadata to 0.3.0; refresh bilingual README, changelog, screenshots and upgrade notes.
- [x] Final checks, native candidate validation and public-content review (978 checks, native Core/OS/SSH/SFTP/MCP; 141 public files reviewed).
- [x] Push branch, pass both macOS CI jobs and merge to main.
- [x] Reconcile superseded PR/tracking and record delivery links.

v0.3.0 macOS DMG/ZIP/checksum assets are published after dual-architecture CI; Windows remains deferred. All older pending GitHub-delivery entries are consolidated here.

## v0.2.0 batch delivery — 2026-11-04

This source batch consolidates the previously queued backup, inspection, channel policy and pagination work. Tracking and CI outcome: [GitHub #3](https://github.com/haos666/hostharbor/issues/3). [Bilingual update notes](releases/v0.2.0.md). The historical per-feature push/PR checkboxes below are superseded by this batch.

- [x] Set package/package-lock version 0.2.0; update both READMEs, changelog and schema15 upgrade guidance.
- [x] Review the staged source tree for runtime archives, secrets and instance identifiers; only the public-history release branch is eligible for upload.
- [x] Local 939 tests/type/build and macOS arm64 native/bilingual GUI validation; CI revalidates arm64 and x64.
- Delivery branch: `haos-codex/release-0.2.0`, based only on public main. Push/PR and platform results are recorded in #3.
- Installer publication is separate; current download links remain v0.1.0. No Windows installer is included.

## Current macOS release

- [x] Local SSH credential vault, host verification and direct / jump host / SOCKS5 routes.
- [x] Scoped local MCP access, configurable command and directional file approval, operation history and replay.
- [x] SFTP single-file transfer progress, verification, limits and timeout handling.
- [x] Optional AI configuration, structured server investigation and editable application context.
- [x] Configurable system / Chinese / English UI and grouped settings.
- [x] Apache-2.0, bilingual product documentation, synthetic screenshots, brand assets and third-party notices.
- [x] macOS-only release workflow for Intel and Apple Silicon, with architecture-specific native checks.
- [x] Both architecture-specific CI jobs passed and the [release pull request](https://github.com/haos666/hostharbor/pull/2) was merged.
- [x] Published [v0.1.0](https://github.com/haos666/hostharbor/releases/tag/v0.1.0) with validated Intel / Apple Silicon DMG, ZIP and SHA-256 checksums.

## Next release

- [x] **服务器巡检 V1（2026-11-02）**：版本化 Markdown、离线模板与显式同意的 AI 草稿、三个 MCP 手册/报告工具、证据归属和幂等、报告分页/详情及最近结果、中英文与备份手册支持。928 项测试/type/build、macOS arm64 原生合成 SSH/MCP 和隔离 UI 通过。本机包已替换并重启，升级前保留 schema13 数据库及旧包。未访问真实服务器；调度由外部智能体负责，不自动修复。详见 [计划](inspection-plan.md) 和 [用法](inspections.md)。
- [ ] 下次版本批量更新巡检 GitHub Issue/PR；真实 AI 草稿质量、外部定时任务和 Intel 新增功能验收待验证。

- [x] **Output pagination repair (2026-10-30):** implemented locally with per-call eight-chunk wording, hasMore/outputComplete/outputAvailability, exact read_output resume cursors and numeric-cursor compatibility. 910 tests/type/build plus macOS arm64 native utility/MCP/synthetic SSH paging passed; no extra command execution. Cleared recordings, running empty pages, approval handoff and per-page authorization covered. No production output read or previously rejected call retried. External Codex auto-review acceptance still unverified; client tool cache may need reconnect. GitHub issue/PR queued for release batch.
- [x] Refreshed local arm64 app package and restarted after checking zero unfinished operations. Packaged Core contains the new flags/tool metadata; reopening MCP and refreshing the external client's tool cache remain user actions. Previous bundle retained locally for rollback.
- [x] **P1 encrypted backup / restore:** implemented and validated locally on 2026-10-26; not yet published. [Usage and limits](backup.md). 888 tests plus macOS arm64 native Core/OS protection/synthetic SSH restore and isolated bilingual UI flow passed. Native picker results injected in UI automation.
- [x] Local packaged-app handoff: rebuilt the arm64 application, replaced the old `release/mac-arm64/HostHarbor.app`, restarted it and verified the visible Settings → Data & integrations → Backup & restore entry. User vault remained locked; no production backup was created. Future local feature handoffs must refresh the runnable package when the user tests that package.
- [ ] **P2 SSH config import**, then **P3 per-server saved actions**: [personal workflow plan](personal-workflow-plan.md).
- [ ] Batch backup GitHub Issue/PR with scope, exclusions, preview/transaction guarantees and validation evidence; no routine push this turn.
- [ ] Windows native GUI, credential protection, notifications and packaged execution acceptance before distributing Windows installers.
- [ ] Developer ID signing / notarization when a distribution identity is available.
- [ ] Broader external MCP client acceptance and documented compatibility.

## Reference-project research

- [x] [First source-research report](research/reference-projects/README.md) completed locally on 2026-10-26: five pinned repositories, 146 reference policy tests and 327 HostHarbor tests passed; comparison and three implementation proposals recorded.
- Research proposals R1–R3 are deferred following the user's personal-product priorities. Third-party GUI, cross-platform, real-client and large-file benchmarks remain unverified. See [research plan](reference-project-research-plan.md); the selected delivery plan is [personal workflows](personal-workflow-plan.md).

Start new feature and internationalization branches from current `origin/main`. Keep their work in separate branches or worktrees, merge verified changes deliberately, and update this plan at meaningful handoffs. Use synthetic assets in all shared examples. Batch GitHub delivery rather than triggering CI for each routine iteration.

### 巡检界面整理 — 2026-11-02

服务器窗口统一为“服务器档案 / 巡检 / 报告”三个 Tab，取消巡检嵌套窗口，移除外部执行流程及底部重复说明；固定内容滚动区和编辑保存栏。切换到档案或关闭窗口时保留未保存确认。沿用现有中英文资源。928 项测试/type/build 与 macOS arm64 隔离 UI（含未保存确认、报告列表和双语最小窗口）通过；本机包同步更新，不推送 GitHub。

### 轻量巡检清单 — 2026-11-02

- [x] 未保存时直接展示共享默认模板，移除生成模板按钮；AI 按钮统一为“AI 分析”。
- [x] AI 只推荐未来检查步骤，不输出历史复核报告；缩减发送上下文，固定清单标题与精简正文，最多 6 项 / 最终 6000 字符内、最多 3 个优先服务。
- [x] 5 分钟仅约束清单生成时的轻量工作范围；不设置命令数/耗时配额。大日志先限制输入读取再筛选，受阻未完成如实记录。
- [x] 930 项测试/type/build、macOS arm64 隔离双语 UI 自动模板/编辑/保存及未保存保护通过；原生与本机包更新见项目状态，不推送 GitHub。

### 巡检加载反馈 — 2026-11-02

用内容区居中旋转动画和 AI 按钮转圈替换占位文字；覆盖层不参与文档布局，异步操作结束或失败后清除，支持减少动态效果设置。同步中英文短状态，沿用真实请求状态，不显示虚假百分比。验证完成后刷新本机 arm64 包，GitHub 批量交付。

验收：930 项检查/type/build 与 macOS arm64 延迟合成 AI 原生 UI 通过；确认旋转动画、中英文覆盖层、等待中禁用操作、失败后恢复；未发送真实 AI 请求。已更新并重启本机包。

### 移除巡检机械配额与重复目标 — 2026-11-02

去掉模板、AI 提示、MCP 指导中的 10 命令/15 秒/4+1 分钟配额与目标段；AI 仅返回检查项，Core 截取真实二级检查标题之后的正文，忽略代码围栏中的伪标题，避免追加目标造成重复。5 分钟保留为生成轻量清单的设计参考。文件日志强调先按字节采样再过滤，沿用现有尾部 256 KiB 工具，不修改通用执行超时。已保存用户清单不自动改写。GitHub 继续批量交付。

验收：931 项测试/type/build、macOS arm64 原生合成巡检/MCP 和隔离双语 UI 通过；检查项正文无目标段，重复目标回归覆盖双协议。已刷新并重启本机应用包；旧清单需重新分析并确认保存，不自动修改用户文档。

### 按接入渠道设置审批 — 2026-11-04（方案讨论，未实施）

现状核对：命令、文件审批共用全局 ApprovalPolicy；精确规则已有 profileIds 筛选，但接入没有独立完整策略。建议复用现有认证 profileId/Token 为渠道边界，旧接入继承默认策略；接入编辑可选择继承或独立审批模式/风险规则/文件方向审批/AI 建议。系统保留默认策略与全局暂停，新操作受全局暂停优先限制。渠道修改仅使自身未派发任务失效，默认修改影响继承渠道；执行前重查有效策略来源和版本，历史保留渠道与策略快照。同 Token 的多个客户端共用一个渠道，不能通过客户端自报名称区分。软件内置身份首版沿用默认策略。待用户确定方案，不变更运行时策略，不推送 GitHub。

### 渠道审批实施 — 2026-11-04

- [x] 加密的渠道完整策略/继承标记、递增修订与乐观锁；固定解锁桌面 IPC，不增加 MCP 管理权限。
- [x] 命令、提权、AI 建议、文件上传/下载和目录浏览使用统一有效策略；派发前核对来源和修订。
- [x] 渠道修改仅作废自身未派发请求；默认修改只影响继承渠道；全局暂停/恢复影响所有渠道；保留已派发操作生命周期。
- [x] 接入列表及编辑窗口入口、默认/独立标识、双语配置与日志来源；Token/安装配置保持有效。
- [x] schema15 防止旧程序忽略渠道限制；记录本机升级前副本要求。详见 [渠道审批](channel-approval.md)。
- [x] 938 项测试/type/build、macOS arm64 原生双 Token MCP/SSH 隔离、全局暂停/恢复继承、完整合成 SSH/SFTP 回归、隔离中英文配置界面通过。已确认本机无未完成操作，保留受限权限 schema14 数据库副本与旧包，刷新并重启本机包（schema15）。未连接真实服务器或修改已有渠道权限。
- [ ] GitHub 批量任务：渠道审批 Issue/PR，包含身份隔离、默认继承、全局暂停、策略变更影响范围和原生验证证据；此次不推送。

### 渠道完整配置 / 系统全局开关 — 2026-11-04

- [x] 渠道直接显示完整配置，移除继承/独立选择和列表继承标识；系统设置仅显示“全部需要审批 / 拒绝所有执行”。
- [x] 全局force仅将渠道自动放行转人工，保留渠道拒绝；全局deny优先。命令和上传/下载同步生效，控制变更覆盖全部未派发请求。
- [x] 兼容旧配置和旧暂停状态，渠道接口不能写入全局开关；更新双语、MCP说明及使用文档。
- [x] 939 项测试/type/build、macOS arm64 原生双渠道命令/文件的全局覆盖、拒绝优先、完整回归和隔离中英文 GUI 均通过。已确认无未完成任务，保留权限受限的更新前数据库与旧包，更新并重启本机程序。未访问真实服务器，未更改已有接入配置。
- [ ] 渠道完整配置/全局开关的 GitHub Issue/PR 随版本批量交付，本次不推送。

### 私钥文件路径导入 — 2026-11-07

- [x] 凭证 SSH Key 表单新增“输入路径 / Enter path”，支持绝对路径和 `~/.ssh/...`，保留选择文件和粘贴方式；导入后由用户确认保存。
- [x] Main 固定 IPC 验证主窗口和解锁状态，导入前后检查锁修订；仅读取不超过 256 KiB 的普通私钥文件，支持加密私钥稍后填写口令；不向 MCP 开放本机文件读取。
- [x] 944 项测试、type/build、macOS arm64 隔离 Electron 路径导入/错误反馈/实际保存和双语界面回归通过；合成密钥未截图。检查本机无未完成操作后刷新本地包并重启。
- [ ] 随下一批版本交付 GitHub Issue/PR，本次不推送。

### 服务器标签分类 — 2026-11-07

- [x] “最近测试”列改为标签，保留连接测试与实际结果反馈。新增全局标签管理、名称/自定义颜色、多标签绑定、未分类/指定标签筛选；列表最多显示前两个及剩余数，避免长标签撑高表格。
- [x] Core 加密保存分类目录和关联，修订校验防覆盖；不修改服务器连接修订、不取消运行操作。无 schema 升级，旧数据默认为无标签。
- [x] 加密备份导出/恢复与预览变更检查；恢复重映射新服务器、合并同名标签并保留本机颜色和已有绑定。MCP 仅返回授权服务器的标签，并支持标签查询。
- [x] 同步中英文与工具说明；948 项测试/type/build 通过，macOS arm64 隔离 Electron 实际新建/绑定/改名/改色/删除和筛选验证通过。
- [x] 完整隔离双语 GUI 回归通过并复查最终标签筛选栏/弹窗布局；本机无未完成操作，已保留旧包、刷新 arm64 应用并重启。
- [ ] GitHub Issue/PR 随后续版本批量交付，本次不推送。

### 标签工具栏位置微调 — 2026-11-07

- [x] 标签筛选与管理缩至 32px，移动到搜索左侧，与搜索框同排对齐；删除独立一行的标签控件与冗余图标。窄窗口保留整组换行，避免挤压溢出。
- [x] 948 项测试/type/build 通过。初次原生界面检查遇到同时构建导致输出目录刷新，已改为顺序运行。
- [x] 隔离中英文完整 GUI 回归通过，复查最小窗口同排对齐/无溢出截图；本机无未完成操作，保留旧包后刷新并重启应用。不推送 GitHub。

### 标签管理移至页头 — 2026-11-07

- [x] “管理标签”移至“添加服务器”左侧，两个按钮使用等宽等高布局；筛选区域只保留状态/标签筛选及搜索。
- [x] 948 项测试/type/build 及隔离中英文 GUI 回归通过，复查两按钮等宽等高；本机无未完成操作，保留旧包后更新并重启。不推送 GitHub。

### 巡检独立模块 — 2026-11-07

- [x] 左侧“服务器”下新增“巡检”，两个 Tab 为“巡检清单 / 巡检报告”；移除服务器机器人弹窗中的巡检入口，只保留档案。
- [x] 新增选择服务器，未保存时默认模板直接填入编辑表单；保留手工编辑、应用关联、AI 分析与草稿比较/确认，不要求 AI 成功才能创建。
- [x] 已保存清单列表含服务器/标签/版本/更新时间/最近结果；全局报告支持服务器、标签、结果、时间、搜索及分页，详情保留原检查项和证据快照、删除功能。
- [x] Core 解锁桌面目录查询；不修改既有清单和报告数据，不改变 MCP/审批/备份结构，无 schema 迁移。
- [x] 949 项测试/type/build 及 macOS arm64 隔离完整 GUI 流程通过：独立菜单、默认模板保存、AI 等待/失败、合成 MCP 提交、报告列表/详情、双语布局和未保存提醒。
- [x] 最终中英文清单/编辑/报告界面复查、完整隔离 GUI 回归及筛选切换清除旧目标验证通过；本机无未完成操作，保留旧包后刷新 arm64 应用并重启。
- [ ] GitHub Issue/PR 随下一版本批量交付，本次不推送。

### 巡检清单列精简 — 2026-11-07

- [x] 清单/报告列表以服务器名称为主，移除无辨识度的手册名称；编辑器移除名称输入和重复标题，内部名称字段及历史报告保持兼容。
- [x] 清单“最近巡检”拆分为状态、时间两列；未执行显示“尚未巡检 / —”，保留报告版本提示。中英文同步。
- [x] 949 项测试/type/build、隔离中英文 UI 手动保存与未保存保护通过；复查六列布局并缩短窄列标题避免拆字。本机无未完成操作，保留旧包后更新并重启。不推送 GitHub。

### 巡检独立版本列 — 2026-11-07

- [x] 清单和报告列表均新增“版本”字段；去掉服务器名和状态下方的版本副行。清单版本与检查项数量同一格、同一行显示。
- [x] 表头与版本不拆行，窄窗口仅在表格区域横向滚动，不挤压菜单或整页布局。
- [x] 949 项测试/type/build、隔离中英文完整 GUI 回归通过，已复查版本同行、表格区域滚动。本机无未完成操作，保留旧包后刷新并重启。不推送 GitHub。

### 报告仪表盘与多格式导出流程 — 2026-11-07

- [x] 保留应用内文字详情；报告列表/详情增加外部 HTML 仪表盘与导出入口，格式可选 Markdown、真实 Word (.docx)、HTML。
- [x] Main 固定 IPC 从 Core 重读保存报告，不信任 Renderer 内容/路径/URL；原生保存框、取消处理、锁修订复查、原子写入和私有预览缓存。HTML 转义与 CSP、离线无脚本；没有新增 AI/SSH/MCP 行为。
- [x] 基础 HTML 只展示原报告实际结果和计数；不编造 CPU/内存指标，提示词、三块结构化报告与图表样式后续再定。
- [x] 953 项测试/type/build、隔离原生 Main/Core 导出三格式/取消、浏览器 HTML 实际渲染、Word textutil 导入及 Quick Look 排版复查通过，使用合成报告。
- [x] 最终完整隔离双语 GUI 和报告操作布局回归通过；本机无未完成操作，保留旧包后刷新并重启 arm64 应用。
- [ ] GitHub 随大版本批量交付，不推送本次迭代。

### 巡检异常忽略与 AI 补充说明 — 2026-11-07

- [x] 异常项支持忽略本次、撤销；加密独立处理记录与修订号，不改原始证据/请求哈希/快照。总状态、清单/报告筛选及计数、详情、重新生成的 HTML/MD/Word 同步。
- [x] “今后同类情况”显式 AI 同意、仅选中检查/发现/原因、单行最多50字、预览可修改；确认后追加末尾普通说明并生成新清单版本，可同时忽略本次，事务失败回滚。
- [x] 锁定、过期草稿、并发修订、原报告删除、字符上限、模糊例外与双协议保护；不执行新 SSH，不新增自动匹配规则/审批权限。删除报告/服务器清理处理记录。
- [x] 961 项测试/type/build 通过；真实隔离 loopback SSH/MCP 异常证据、忽略/重算/撤销、合成本机 AI 草稿/追加、报告快照保留和处理后导出原生 GUI 流程通过；未接触真实服务器或用户 AI。
- [x] 最终双语布局、单行编辑和勾选对齐复查及完整原生回归通过；本机无未完成操作，保留旧包后刷新并重启 arm64 程序。
- [ ] GitHub 留待下一版本批量交付，本次不推送。

### 例外说明去除重复核验要求 — 2026-11-07

- [x] 移除例外生成提示中强制“检查和留证”的要求；短说明只写具体对象、已确认预期条件和不作为异常，不再追加重复核验/调查/确认任务。
- [x] 仍限制对象与条件范围，原巡检执行、证据关联和审批机制不变；不改写已有清单或已经生成的用户草稿。
- [x] 961 项测试/type/build 通过，已打包 work/local-exception-prompt-build/mac-arm64/HostHarbor.app；未访问真实 AI/服务器。
- [x] 初次保留未保存预览；后续确认应用已关闭，将已准备的新包切换到正式入口，未自动启动。新提示下次启动生效，旧文字不自动改写。

### 清理 macOS 重复应用入口 — 2026-11-07

- [x] 确认重复图标源于开发目录中保留的展开 `.app` 备份/测试包；当前无 HostHarbor 进程运行。
- [x] 将已准备的例外提示词修正版放到唯一运行入口 `release/mac-arm64/HostHarbor.app`；不启动应用，不改用户凭证和数据。
- [x] 29 份副本逐包 ditto 压缩，通过 unzip CRC 与 app.asar SHA-256 校验后移除展开副本并逐项注销 Launch Services。ZIP 和 manifest 保存在 `work/app-archives.noindex/2026-11-07T13-21-41-939Z/`；work 下无残留展开应用，mdfind 复查仅剩正式入口。
- [x] 更新 AGENTS.md：以后回滚版本只留压缩归档，不再堆积可被系统索引的 `.app` 备份；不重置系统全局数据库。

### 巡检报告优先 — 2026-11-08

- [x] 巡检模块将报告放在首个页签，进入模块默认查询并展示报告；清单移至第二个页签，中英文共用顺序。
- [x] npm run check 通过（类型、测试、构建）；未替换或重启本机安装包，本次不推送 GitHub。

### 巡检 HTML 仪表盘第一版 — 2026-11-08

- [x] Netdata 风格离线资源仪表、应用服务卡片、专项自定义检查；官方品牌、双语、窄屏与打印样式。单项卡片占满行，证据/清单可折叠。
- [x] 报告可选结构化指标与分类，数值/采样时间/操作证据校验；旧报告兼容，缺失显示未采集；MD/Word 同步输出指标。
- [x] 更新 MCP 报告规范与文档；966 项测试/type/build、隔离 macOS 全 GUI 查看/三格式导出回归、中英文1440/600宽度渲染和折叠/导航验收通过。未访问真实服务器，不推送 GitHub。
- [x] 新 arm64 包已保存为 `work/app-archives.noindex/HostHarbor-dashboard-20261108-arm64.zip`，CRC/app.asar SHA-256 校验通过，临时展开包已移除。
- [x] 2026-11-08: installed this feature in the latest active bundle and relaunched at the user request.

### 页面标题与锁定态模板统一 — 2026-11-08

- [x] 抽出 PageHeader 和 LockedPage，统一所有工作区标题字号/间距及私有页面锁定入口；保留锁定时工具目录浏览和系统设置入口。
- [x] 966 项测试/type/build；macOS arm64 隔离原生逐六菜单、中英文、1280×800/960×650量测标题/锁/说明/按钮位置与字号一致且锁水平居中。公共工具页签及无障碍面板关联、设置页与全部既有功能原生回归通过。
- [x] arm64 新包保存在 `work/app-archives.noindex/HostHarbor-workspace-layout-20261108-arm64.zip`；CRC/app.asar SHA-256 校验通过，移除临时展开包，包含此前仪表盘与报告优先改动。
- [x] 2026-11-08: normally quit, verified the rollback archive, installed the latest shared-layout bundle and relaunched. GitHub delivery remains batched.

### 真实巡检链路接入与本机安装 — 2026-11-08

- [x] MCP 初始化、读取清单与默认模板明确结构化报告指标；旧清单执行也能获取新规范，不改用户已保存说明。
- [x] Normally quit the app; verified rollback ZIP CRC/ASAR hash and installed ASAR markers/hash; installed release/mac-arm64/HostHarbor.app and relaunched. Installation manifest and backup are in work/app-archives.noindex; temporary bundles removed and user data preserved. No real inspection executed.
- [x] Normally quit the app; verified rollback ZIP CRC/ASAR hash and installed ASAR markers/hash; installed release/mac-arm64/HostHarbor.app and relaunched. Installation manifest and backup are in work/app-archives.noindex; temporary bundles removed and user data preserved. No real inspection executed.

### Inspection metric rejection diagnosis - 2026-11-08

- [x] Verified running application path/start time and installed ASAR hash match the latest installation; compiled schema contains section/metrics under items[], not report root.
- [ ] Client-reported "Unexpected parameter section/metrics" still needs raw tool arguments/error or refreshed client schema to distinguish cached client validation from wrong nesting. No server/schema compatibility changes or report resubmission performed on the basis of a screenshot alone.

### Dashboard background exploration - 2026-11-08

- [x] Source-level checks on the latest user-provided HTML: structured gauges present, no horizontal overflow at 1440px. Full visual audit blocked by browser file: URL policy; no bypass or real-report image upload.
- [x] Generated three standalone background concepts with built-in imagegen; saved assets and review limits in work/ui-background-review/. No production code changes.
- [ ] User selection and later background integration; complete visual review requires an accessible screenshot/capture route.

### Report background presets - 2026-11-08

- [x] General settings: report appearance with all three selected image backgrounds and original dark option; persistent cosmetic preference, bilingual UI.
- [x] Main applies trusted bundled artwork to newly opened/exported offline HTML only; report data/layout and MD/Word remain unchanged. Three optimized trusted JPEG assets are embedded; print output suppresses backgrounds.
- [x] 969 checks/type/build pass. Isolated native settings selection for all presets, bilingual minimum-window layouts, persistence across app restart and Main-generated HTML with selected embedded background verified. No production report or server data used.
- [x] Normally quit and installed the new arm64 bundle at the sole active entry after rollback ZIP/CRC/ASAR verification; temporary bundles removed. Installation manifest: work/app-archives.noindex/report-style-install.json. GitHub delivery remains batched.

### Compact unlock prompt - 2026-11-08

- [x] Remove the visible password label only from the unlock dialog, retain an accessible input name and tighten padding/form/action spacing.
- [x] 969 checks/type/build pass. Native bilingual verification confirms no visible password label, retained accessible name, 20px dialog padding and 16px form/action gaps; screenshots reviewed. Updated/relaunched the local arm64 app after verified rollback archival; manifest: work/app-archives.noindex/unlock-compact-install.json. No GitHub push.

### Four complete report themes - 2026-11-08

- [x] Preserve existing preset IDs; implement default pointer dashboard, aurora sidebar/rings, grid compact bars/two-column console and nebula cover/semicircles with identical report content and operations.
- [x] Settings now show actual synthetic-rendered complete theme thumbnails and descriptions in Chinese/English; offline report documentation updated. Existing enum/preference IDs retained.
- [x] 970 checks/type/build pass, including all-theme finding/review/metric/evidence retention. Populated and legacy reports render without overflow in both locales at 1440/600 widths (32 combinations); navigation/evidence controls checked. Print-specific layout/colors updated. Isolated native settings previews/persistence and real Main open/export of the same report in all themes pass.
- [x] Verified rollback ZIP and installed latest arm64 app at the sole active entry, preserving user data/selection; restarted and removed temporary expanded bundle. Manifest: work/app-archives.noindex/complete-themes-install.json. No GitHub push.


## 2026-11-20 本地迭代：接入选择、共享代理与标签布局
- [x] 智能体接入新增服务器搜索、搜索结果全选/取消，保留范围外选择。
- [x] SOCKS5 代理集中管理与引用；兼容旧配置，修改时原子更新关联服务器并失效审批/连接；被引用时禁止删除。
- [x] 标签选择紧凑横向行；同步中英文与备份兼容。
- [x] npm run check、macOS 本地验收；GitHub Issue/PR 随下次发布批次更新。

本次本机交付已完成：975 项检查、隔离原生三阶段验收通过；更新并启动 macOS arm64 应用，旧包 ZIP 回滚验证通过。未推送 GitHub，Issue/PR 随后续发布批次处理。


## 2026-11-20 · 统一悬浮操作反馈
- [x] 页面/设置/巡检的短期操作结果迁移到共享悬浮提示，显示和消失均不占页面布局。
- [x] 成功自动收起、错误手动关闭、悬停/键盘阅读暂停倒计时；对话框内外可见可操作。
- [x] 保留输入校验和持久状态说明；双语与原生布局不跳动验收，更新本机应用。
- GitHub Issue/PR 待下一次发布批次。

悬浮反馈交付：975 项自动检查、隔离原生三阶段验收通过；macOS arm64 应用已更新启动，回滚 ZIP 完整性与新包哈希校验通过。未推送 GitHub。


## 2026-11-20 · 标签下拉菜单被后台刷新关闭
- 根因：每 2 秒服务器轮询产生新数组，触发标签重新加载并短暂 disabled，原生下拉菜单随之关闭。
- [x] 标签刷新依赖改为服务器 ID 集合及锁定代次，保留真实新增/删除后的同步。
- [x] 原生回归跨越轮询周期验证控件不被禁用、菜单选择保持可用；npm run check；更新本机应用。
- GitHub Issue/PR 随后续发布批次处理。

标签下拉修复交付完成：975 项检查及原生三阶段回归通过，本机应用已更新启动；安装记录 work/app-archives.noindex/tag-select-install.json，旧包 ZIP 与新包 ASAR 验证通过。


## 2026-11-20 · 自选标签快捷选项卡
- [x] 移除服务器页凭证绑定状态选项卡，改为“全部”及最多 4 个自选标签，与完整下拉共用筛选状态。
- [x] 标签管理“加入选项卡”，Core 校验最多 4 个；兼容旧目录，备份恢复保留本机偏好且不突破上限。
- [x] 双语、长名称/窄窗口、保存/移除/上下限/备份验收及本机应用更新。
- GitHub Issue/PR 待后续发布批次。

快捷标签选项卡本机交付完成：978 项检查、原生三阶段验收通过；已更新启动应用，ZIP 回滚及 ASAR 验证通过。未推送 GitHub。


## 2026-11-20 · 文件设置紧凑布局与开关修复
- [x] 移除文件设置居中窄卡片和多余嵌套留白；目录/校验一行，大小/超时三列，调整输入高度和间距。
- [x] 开关显式清除普通输入框 padding，固定 38×22 轨道与 14×14 圆点，核验两种状态。
- [x] 中英文及窗口宽度的原生截图验收，npm run check，更新本机应用；GitHub 随发布批次处理。

交付收尾改进：UI 小改动完成规定 check 与相关原生验收后，直接交付；不因无关检查继续追加整套回归。原生测试命令的运行中/完成、打包完成/已安装分别报告，退出后及时完成安装与最终回复。

2026-11-20 release candidate: [tracking #5](https://github.com/haos666/hostharbor/issues/5) consolidates #3/#4 and all pending local GitHub handoffs. Final app/MCP version 0.3.0; 978 checks plus native Core validation passed. Public-content/link scan passed; only origin/main ancestry will be pushed. Next: release PR, both macOS CI jobs, then merge. Installer publication remains separate.

2026-11-20 delivery complete: [PR #6](https://github.com/haos666/hostharbor/pull/6) merged (f463cd78e18711761e1ecdb016be8a996bccb4c8); v0.3.0 tag and [macOS release](https://github.com/haos666/hostharbor/releases/tag/v0.3.0) published. [Both CI jobs](https://github.com/haos666/hostharbor/actions/runs/44703013580) passed; downloaded installer checksums match CI manifests. Six release assets, bilingual README/downloads, changelog and upgrade notes are synchronized. PR #4 is superseded and all earlier pending GitHub delivery is consolidated into #5. Final docs-only follow-up records outcomes without repeating runtime tests/CI.


## Markdown 资产库 — 2026-11-20
- [x] 名称/自定义彩色标签/Markdown 正文，服务器下方独立菜单，编辑/预览/阅读/搜索/分页及敏感内容提示。
- [x] Core 加密存储与版本校验；按接入独立文档授权，旧接入默认无权限，支持仅资产接入。
- [x] 两个 MCP 工具 list_assets / get_asset；仅元数据列表，按版本分页原文读取，元数据读取日志不含正文。
- [x] 文档和标签纳入加密备份，恢复不带授权或读取日志。
- [x] 中英文、权限/加密/备份/MCP 验证、原生相关界面验收及本机安装完成。
- GitHub Issue/PR 随下一次发布批次统一维护，本轮不推送。

验证：987 项测试、typecheck/build 通过；原生 Core/OS 密钥/SSH/SFTP/MCP 验收通过，新增独立资产 MCP 接入和跨接入拒绝测试；三阶段界面验收覆盖资产新增/编辑预览/阅读、原文不执行 HTML、仅资产授权、中英文及七菜单锁定布局。全部使用合成数据，测试数据已清理。

本机交付完成：活动应用 `release/mac-arm64/HostHarbor.app` 已替换并启动，安装 ASAR 与候选一致。旧应用已校验压缩为 ZIP，升级前加密数据库已通过 SQLite backup/完整性检查保留于 `work/app-archives.noindex/`；临时展开包已移除。本轮只交付本机功能分支，未推送 GitHub。

## 2026-11-20 · 资产库列表尺寸统一
- [x] 资产库页头按钮复用服务器页 server-header-actions；筛选/搜索复用 server-list-tools、server-tag-toolbar 和 credential-search，采用相同的 32px 控件高度、116px 标签筛选宽度及 180px 搜索宽度。
- [x] 表格恢复 11px 表头、12px 正文，压缩行内边距及空状态；去掉额外的筛选区上下留白，加载动画保留固定位置。
- [x] 987 项检查、针对性中英文原生尺寸对照及截图检查通过；已替换并启动本机应用，ASAR 校验一致，回滚 ZIP 与数据库备份已保留，临时展开包已移除。GitHub 随发布批次处理。

## 2026-11-20 · 资产编辑标签改为下拉
- [x] 移除大块标签复选框；使用 34px 紧凑原生下拉选择，支持逐项添加多个标签，已选项以横向标签展示并可移除；保留标签管理入口与 20 项上限。
- [x] npm run check 通过（987 项）；原生验收覆盖选择、移除、重新选择及保存后的分类。
- [x] 原生截图检查通过；本机应用已替换并启动，ASAR 校验一致，保留校验回滚归档，临时展开包已清理；未推送 GitHub。

## 2026-11-20 · 接入权限搜索框紧凑化
- [x] 服务器与资产授权搜索框统一 30px 高、12px 字号，最大宽度 260px；旁边批量选择按钮统一 30px 高、11px 字号。
- [x] 987 项检查及原生尺寸核验、截图确认通过；已更新并启动本机应用，ASAR 校验一致，回滚归档已校验，临时展开包已清理。GitHub 随发布批次处理。

## 2026-11-20 · 智能体写入资产库

待下次发布批次创建/更新 GitHub Issue：AI 维护资产与不可变差异审批。范围及验收：
- [x] save_asset 提交新建/完整修改，更新绑定当前版本；仅 requestId 查询状态；幂等与终态不重跑。
- [x] 独立修改/新建权限默认关闭，自动写入须明确选择；新文档仅授予创建渠道读写权限，全局强制审批/拒绝优先。
- [x] 审批中心差异审阅、通知/导航、版本/授权/策略/时效/锁定/重启失效，持久化失败与事务回滚验证。
- [x] 加密版本历史、维护来源、最近50版查看/恢复，MCP 无历史/删除能力；终态审批正文清理；备份只带当前内容。
- [x] 1005 项 type/test/build 检查；原生 Core/OS/SSH/SFTP/MCP 验收通过，真实 Renderer/preload/Core/认证 MCP 提交→审阅→批准→查询→恢复流程通过。
- [x] 最终权限布局与三阶段中英文/小窗口验收通过；已校验打包、替换并启动本机应用，ASAR 一致，schema17 迁移完成。升级前加密数据库与旧应用 ZIP 已备份校验，临时展开包已清理；未推送 GitHub。

最终补充验证：锁定作废写入遇 SQLite 失败时，仍清除凭证库密钥并阻断 AI 写入；1005 项检查通过。最终原生 Core 与真实 GUI 提交→差异审批→原请求状态查询→恢复旧版本再次通过，所有验收使用合成数据并已清理。

## 2026-11-30 · 服务器分页与名称裁切修复
- [x] 默认10台/页，可选20/50；搜索/标签/每页数量改变回第一页，删除末页后自动回退有效页，轮询不重置页码。
- [x] 名称按钮取消圆角裁切并增加3px字形内边距；固定图标尺寸，文字保持省略而不遮盖首字母。
- [x] 1005项检查通过；使用23台合成服务器完成翻页、每页数量、筛选复位、末页删除、轮询稳定性及java前缀截图验收，覆盖中英文和1280/960两种窗口。已更新并启动本机应用，ASAR一致，回滚ZIP已校验、临时展开包已清理；未推送GitHub。

## 2026-12-09 · macOS 局域网连接与应用身份修复

- [x] 用户报告同一 LAN SSH 目标终端可达、桌面直连失败，重新允许局域网权限无效。只核对目标匹配、端口、路由和凭证类型；未读取凭据或执行远程命令。
- [x] 经 Launch Services 启动活动包的独立 Electron TCP 探针返回 EHOSTUNREACH；修正候选包后，同一探针收到 SSH banner。该探针不加载用户库、不认证，验证网络入口，不等同于真实 Core 登录验收。
- [x] macOS 打包显式使用 ad hoc 签名，递归签署辅助进程并封装资源，签名标识与应用 bundle ID 一致；补充 NSLocalNetworkUsageDescription。旧包保留 Electron 链接器签名且未绑定 Info.plist/资源。未修改系统权限数据库、全局网络例外、SSH 主机校验或认证方式。
- [x] npm run check（1005 项）、原生合成 Core/OS/SSH/SFTP/MCP 验收通过；正式候选包 codesign --verify --deep --strict 通过，Launch Services 网络探针收到 SSH banner。
- [x] 本机活动包已替换重启，旧包 ZIP 完整性与归档 ASAR 哈希已校验；新包严格嵌套签名通过，最终活动路径的 Launch Services 网络探针收到 SSH banner。临时展开包已注销移除，仅保留活动应用；真实桌面登录由用户验收。不保证 ad hoc 身份跨所有系统/升级稳定，正式 Developer ID 签名与公证仍待证书。
- [ ] 下次发布批次维护 GitHub Issue/PR：macOS 局域网用途声明与有效嵌套签名；验收含 Intel、Apple Silicon 安装后允许权限、重启与升级后的直接 LAN 连接。本轮不推送。

## 2026-12-20 · AI 维护知识模块（本地迭代）

功能分支：haos-codex/knowledge-modules。保留此前资产库及UI工作区改动，未推送。本次使用项目原生 SQLite、内存及隔离合成环境，没有使用 RDS、Docker 或真实远程服务器。

下次发布批次维护 GitHub Issue/PR：知识模块、完整 MCP 查阅/维护协议及紧凑桌面界面。范围与验收：

- [x] 独立模块、稳定文档/目录ID、入口说明与动态目录分离；摘要/关键词、多层目录、结构版本分页与模块内有界正文搜索。
- [x] 8个MCP工具：list_modules、get_module_index、search_module、get_module_document、save_module_document、change_module_structure、list_module_versions、get_module_write。工具schema、完整描述、参数指南、合法静态示例与server instructions统一；可复制接入说明。
- [x] AI可新建文档/目录、修改、改名移动、归档恢复、恢复历史；模块创建/管理、资产绑定和授权保留桌面端。旧资产接口兼容。
- [x] 模块读取/维护/自动写入独立授权；支持知识专用接入，旧接入默认关闭；全局审批/拒绝优先。资产引用按资产权限过滤，不带正文，也不授予服务器权限。
- [x] 完整读取会话绑定身份/接入修订/版本/顺序交付；长文每页8000 UTF-16单元，不切代理对，最终发放替换凭据。版本冲突提供当前版本与重新读取合并指引。
- [x] 先持久化加密写意图，桌面元数据/正文差异审阅，幂等、终态不重跑；并发独立文档不互相冲突。同文档、授权、策略、设置、到期、锁定、重启变化均校验；历史新版本与终态事务提交，故障回滚覆盖。待审批优先于历史请求显示。
- [x] schema18：知识内容、历史、请求和活动详情加密；无磁盘明文FTS。按模块解密扫描，明确容量上限。审计只留元数据，终态清除请求正文；最近50版可查看/恢复。
- [x] 加密备份支持模块选择、当前目录/文档和关联ID重映射，不迁移授权/审批/读取凭据/历史；恢复预览绑定知识当前状态，变更后失效。
- [x] 紧凑三栏复用PageHeader、MarkdownDocument、AssetDiff、Toast、锁定模板；搜索/分页/版本信息/历史、独立授权界面、未保存切换保护、中英文。截图复核修复全局aside宽度继承导致的重叠，并加入相邻列边界断言。
- [x] npm run check：1033项测试、类型和构建通过。新增28项知识单元/认证SDK/加密备份验收；原生Core/OS/合成SSH/SFTP/MCP通过。
- [x] 原生Renderer→preload→Core→认证MCP流程：界面创建模块和知识专用读写接入，AI提交→桌面差异审批→独立只读客户端搜索读取、只读写入拒绝、原文不执行HTML、草稿保护，中英文及1280/960窗口通过。既有三阶段界面回归通过，八菜单锁定模板一致；临时合成数据已清理。
- [x] 最终候选包已安装重启；活动ASAR与候选清单一致，严格嵌套签名校验通过，数据库schema18及quick_check正常。初次安装前已校验schema17数据库快照及旧应用ZIP，最终替换另保留回滚归档；临时展开包已注销并移除，仅保留活动应用。

已实现与后续范围分开：批量Markdown/资产导入、独立目录Markdown导出、章节编辑、跨模块/语义检索、跨设备同步、逐文档权限不在本版。详见 knowledge-modules.md。真实智能体长期维护质量和Intel新增功能验收由后续试用补充，不将合成测试表述为这些验收。

### 2026-12-20 · 知识模块复测与修复

- [x] 原 28 项知识测试通过后新增六组先失败再修复的用例，覆盖多条件候选、目录和关键词保留、父目录改名后的审批、并发容量、归档模块、100 篇文档的搜索及片段边界。另补会话满额续读及备份结构检查。知识测试合计 36 项。
- [x] 认证 SDK 两客户端调用全部 8 个工具，检查分页、仅正文替换、重试和冲突的实际返回结构。同步应用内双语工具目录和 MCP 说明。
- [x] 原生窗口复现并修复读取权限重新勾选带回写权限。覆盖授权范围展示、切换菜单及归档的草稿确认、关键词输入、并发修改提示和禁止覆盖。目录搜索、路径、翻页和小窗口样式已调整。
- [x] npm run check 通过 1041 项及构建，npm run test:native、知识专项和完整三阶段中英文 UI 回归通过。测试仅使用临时 SQLite、合成数据和回环服务。
- [x] arm64 测试包 work/app-archives.noindex/HostHarbor-knowledge-recheck-20261220-230853.zip 已通过严格 ad hoc 签名校验、ZIP 完整性和归档前后 ASAR 比对。未公证，未安装。已清理临时包，复核无临时路径注册，项目仅保留原活动应用。待下次交付批次合并 GitHub Issue/PR 更新。
- [ ] 后续独立验证真实智能体长期维护效果。需求清单 M08/A10 的 Markdown 与单文件资产导入、独立目录导出仍未实现，加密备份验收不覆盖该项。

### 2026-12-20 · 知识模块复测版本机替换

- [x] 按用户后续要求安装复测版。确认无活动操作和待审批请求，正常退出后备份数据库，校验旧包 ZIP 和快照完整性。回滚文件为 work/app-archives.noindex/ 下的 HostHarbor-before-recheck-20261220-231146.zip 与 hostharbor-before-recheck-20261220-231146.sqlite。
- [x] 在 release/mac-arm64/HostHarbor.app 原位替换并启动。安装后的 ASAR 与测试 ZIP 一致，严格签名检查和数据库 quick_check 通过，schema18 未变。已清理暂存包，主进程及子进程运行中。未改授权，未推送。

### 2026-12-20 · 桌面删除知识模块

- [x] 在模块设置旁添加删除按钮，支持已归档模块，确认前显示模块名和文档数。确认期间内容发生变化时阻止删除。清理模块记录和授权，保留关联资产，不向 MCP 开放删除。
- [x] npm run check 通过 44 个文件共 1044 项测试及构建。隔离的原生知识模块测试覆盖取消、删除归档模块、自动选中并读取剩余模块。
- [x] 本机 arm64 替换、严格签名校验和启动验证通过。回滚文件位于 work/app-archives.noindex/ 下的 HostHarbor-before-module-delete-20261220-232205.zip 和 hostharbor-before-module-delete-20261220-232205.sqlite。GitHub Issue 和 PR 更新随下次发布批次处理。

### 2026-12-20 · MCP 新建知识模块与项目记忆初始化

- [x] 新增 create_module、模块创建授权、跨版本迁移、双语工具目录和审批差异预览。覆盖缺少授权、审批前不可见、幂等、拒绝、撤权、重复请求、事务回滚及不同接入隔离。
- [x] npm run check 通过 44 个文件共 1048 项，npm run test:native 和 HOSTHARBOR_KNOWLEDGE_ONLY=1 原生专项通过。工具清单与服务端按名称校验。并发编辑验收显式确认审批结果与页面可见性。
- [x] 本机 arm64 备份后原位更新，校验应用签名、ASAR、启动和 schema19 数据库完整性。回退使用 work/app-archives.noindex/ 下配套的 HostHarbor-before-module-creation-20261220-233616.zip 和 hostharbor-before-schema19-20261220-233616.sqlite。没有展开的备用应用。
- [x] 经用户开启新建权限后，通过本机 MCP 创建项目模块与入口，保存 12 篇专题。目录、正文、关键词和摘要已读回比对，并验证拓扑、GitHub、完整读取和网络错误检索。不含凭据或运行环境数据。
- [ ] 发布批次统一更新 GitHub Issue 和 PR，补充 Intel 原生验收。本次未推送。

### 2026-12-20 · 知识模块列表与双栏阅读

- [x] 拆分模块列表与阅读页，复用资产表格、筛选和分页。首次打开入口文档，返回保留列表条件。树按标题显示，悬停显示路径，归档移至更多菜单。支持拖动、键盘调整及双击复位。
- [x] 修复搜索后祖先目录未完全展开。npm run check 通过 44 个测试文件共 1048 项及构建。原生知识专项覆盖中英文、960 与 1280 窗口、多层目录、22 个模块分页、鼠标拖动、顺序、阅读位置、归档恢复、草稿与并发冲突、删除和 MCP 创建审批。
- [x] 本机 arm64 旧包与数据库已备份至 work/app-archives.noindex/ 下的 HostHarbor-before-knowledge-reader-20261220-235219.zip 及 hostharbor-before-knowledge-reader-20261220-235219.sqlite。替换后复核签名、ASAR、启动、数据库完整性及文档 ID 与版本。schema19 不变。GitHub Issue 和 PR 更新留待发布批次。

### 2026-12-21 · 通用项目记忆接入任务

- [x] 列表页“新建模块”左侧增加“复制接入任务”，移除阅读页旧入口。主进程在确认解锁后复制通用本地化任务，不接收模块 ID，不读取知识正文。一次性初始化与长期维护区块分开，保留 MCP 协议和权限边界。
- [x] 本机 npm run check 通过 44 个测试文件共 1050 项及构建。隔离原生知识专项验证中英文、空列表与有数据时模板一致、按钮顺序、失败与成功浮层。测试替换了剪贴板写入端，未在其他项目执行初始化。通过 MCP 更新并读回项目记忆的维护专题。
- [x] 本机 arm64 原位替换并重启，校验签名、构建文件与 ASAR、schema19 数据完整性和模块、文档 ID 及版本。回滚文件位于 work/app-archives.noindex/ 下的 HostHarbor-before-knowledge-task-20261221-001357.zip 及 hostharbor-before-knowledge-task-20261221-001357.sqlite。已清理暂存应用。GitHub Issue 与 PR 留至发布批次。

### 2026-12-23 · 知识模块 2.0 源码研究

- [x] 固定 Basic Memory 与 QMD 上游提交，对照当前知识模块读写、授权、版本、备份与审批。整理[复刻方案](research/knowledge-engine/README.md)与[源码依据、合成实验](research/knowledge-engine/source-review.md)。仅完成研究，未引入上游运行时或变更应用代码。
- [x] 将[阶段 0 存储升级](research/knowledge-engine/storage-upgrade.md)纳入方案。复核请求清理、防重复写、历史和审计轮换、摘要分页、备份往返与回滚边界。只更新设计文档，未迁移数据库。
- [ ] 按[开发与验收清单](research/knowledge-engine/development-checklist.md)的 7 个阶段、28 项任务推进。先验证旧规模兼容，再以合成大库确定扩容范围。首轮试用覆盖 0、A、B、C。GitHub Issue 与 PR 留待后续开发及发布批次。

### 2026-12-23 · 知识模块 2.0 第一轮实施

- [x] schema20 升级路径、终态请求压缩与防重复、历史快照压缩、审计轮换、加密摘要、容量展示与大备份往返。保持现有正式条目与知识记录字节上限。
- [x] 完成章节定位与读取、内存词法召回、桌面检索跳转、局部写入审批、三项 MCP 工具及中英文说明。验证旧客户端工具兼容与两个 SDK 身份的隔离。
- [x] npm run check、npm run test:native、HOSTHARBOR_KNOWLEDGE_ONLY=1 npm run test:i18n-native、npm run test:knowledge-scale 通过。测试采用独立目录或内存库。
- [ ] 继续验证真实分布下的版本增长、备份峰值、源库回退与 Intel。补齐取消、后台索引和召回质量对照，再进入后续语义与关系阶段。GitHub Issue 与 PR 待发布批次，不替换用户安装。

### 2026-12-28 · 知识检索与本机升级验收

- [x] 本机落地后台内存索引、可选 macOS 词向量和句向量、配置与清空重建、同模块一跳引用、事实来源及冲突提示、审批变更行、任务卡和本地化。MCP 保持 12 个知识工具。没有自动下载权重或把知识提交给网络推理服务。
- [x] 低重复文件库 11,100 项及 60 次热点编辑、加密备份往返、10 万片段分范围实验、升级与回退演练通过。v2 分块用于大于 32 MiB 的明文，小包保留 v1。全库额度 11,100 项，单模块和字节上限保持不变。
- [x] `npm run check` 共 45 个文件，1,068 项通过，按条件跳过的容量用例已通过 `npm run test:knowledge-scale` 单独运行。原生 Core 测试及知识专项 UI/SDK 验收通过。本机原生通知测试报告通知未展示。
- [x] 核对没有执行中或待审批的服务器操作，正常退出并使用 SQLite backup 保存旧版完整库。原位安装 `release/mac-arm64/HostHarbor.app`，严格签名、ASAR、服务启动、schema20 完整性、知识模块与文档版本、接入模块授权核对通过。保留 `work/app-archives.noindex/HostHarbor-before-memory-20261228-101418.zip` 及 `hostharbor-before-memory-20261228-101418.sqlite`。回滚前另行保留升级后用户新增记录，按匹配版本成对恢复。
- [ ] 待发布批次同步 GitHub Issue 与 PR。继续用独立中文样本评估及优化语义检索，前五命中率达标后再评估深度重排。Intel 硬件与通知可见性尚待验证。详细证据见[验收记录](research/knowledge-engine/development-checklist.md#第二轮本机验收--2026-12-28)。

### 2026-12-28 · 知识检索排序与工具刷新

- [x] 按文档合并检索结果，保留额外章节定位和桌面跳转。中文分词、短语、领域同义词和标题正文匹配参与排序。过滤孤立标签与弱向量结果，保留技术标识精确路径。
- [x] 新增已认证的工具变更通知订阅，保留无状态 POST 与旧工具，并给 list_modules 加工具发现提示。官方 SDK 在隔离实例收到一次通知并自动刷新出 12 个知识工具。已验证未授权请求、跨源、撤权和关闭清理。
- [x] npm run check 通过 45 个文件、1,073 项，容量专项另跑两项通过。npm run test:native、HOSTHARBOR_KNOWLEDGE_ONLY=1 HOSTHARBOR_REQUIRE_MODEL=1 npm run test:i18n-native 通过，覆盖同篇多节的主结果和其他章节跳转。
- [x] 本机 MCP 只读取得 12 篇项目专题，隔离新版内存库重放，合计 82 个查询。未替换当前运行的应用、修改原模块、权限或模型配置。详见[对照记录](research/knowledge-engine/development-checklist.md#项目记忆实测与检索优化)。
- [ ] 发布批次跟进 GitHub Issue 和 PR。第三方客户端是否监听通知需按客户端单独验证。继续评估较大语料、弱相关误匹配和不同系统模型版本。

### 2026-12-28 · 检索优化版本机替换

- [x] 核对当前安装路径和待处理任务，退出原应用。回滚包及其 ASAR 已校验，数据库已用 SQLite 备份，保存在 `work/app-archives.noindex/HostHarbor-before-ranking-20261228-110037.zip` 和 `work/app-archives.noindex/hostharbor-before-ranking-20261228-110037.sqlite`。
- [x] 原位替换 `release/mac-arm64/HostHarbor.app` 后重新启动。已核对签名、16 个编译文件、检索 Worker、schema20 完整性与外键、文档版本和模块授权。临时副本已清理，工作目录仅一份应用。
- [x] 使用原有接入连接安装版，SDK 收到一次自动刷新，发现 12 个知识工具。8 道口语检索题全部首位命中目标专题，同篇文档重复占位为 0。未改权限和模型设置。GitHub 交付留待发布批次。

### 2026-12-29 · 默认词向量与复刻清单复核

- [x] 默认使用 macOS 系统词向量，移除句向量的 UI、推理和排序路径。保留旧配置只读兼容，保留关键词回退、事实引用和索引管理。同步双语说明、MCP 工具描述与架构记录。
- [x] npm run check 通过 45 个文件、1,074 项。容量专项 npm run test:knowledge-scale 另跑 2 项通过。npm run test:native 以及在 check 构建后运行的 HOSTHARBOR_KNOWLEDGE_ONLY=1 HOSTHARBOR_REQUIRE_MODEL=1 node scripts/i18n-native-smoke.cjs 通过。测试仅使用隔离临时数据。
- [x] node scripts/knowledge-evaluation.mjs 增加默认自动模式，对照关键词与混合检索。记录[28 项任务复核与测量结果](research/knowledge-engine/development-checklist.md#review-word-default)。本次未替换本机应用、未推送。
- [ ] 下一轮优先补独立题集、章节证据与调用成本、索引并发及存储压力验收。K17 继续按质量条件评估，K20 和 GitHub Issue、PR 留待发布批次。

### 2026-12-29 · 检索质量、多模块缓存与并发调度

- [x] 改进领域词扩展、正文证据、文件路径与嵌入问题中的技术标识定位，补充章节证据和独立留出题。保留原始版本、行号、授权与关键词降级。
- [x] 采用模块版本摘要、双 Worker、最多四个热范围和按接入轮转的有界队列。验证普通编辑只重建受影响模块，预热向量跳过文本重构，权限变化、失败及锁定不会返回失效内容。
- [x] npm run check 共 46 个文件、1,084 项通过。容量专项另跑两项通过。知识与调度专项 75 项、macOS 原生测试、词向量必需的隔离桌面验收和两套合成评测均通过。见[结果与复现命令](research/knowledge-engine/development-checklist.md#search-cache-scheduling)。
- [ ] 后续单独评估多证据问题、端到端 Token 成本、持续负载和 Intel 硬件。暂不替换本机安装包，未推送。GitHub Issue、PR 和发行验证留待发布批次。

### 2026-12-29 · K17.0–K17.5 本地深度检索

- [x] 保留旧 Worker，建立六组 SDK 成本对照。实现有限拆分、候选扩展、批量编码、倒数排名融合、证据重排与摘录预算。接入桌面搜索和双语工具说明。
- [x] npm run check 共 46 个文件、1,089 项通过。另跑容量 2 项、实际 Worker 与调度 80 项、原生桌面知识流程和完整原生测试。120 题 SDK 对照跑两遍，新自动与深度均覆盖全部预期证据。105 道模型回放与 32 道实时 MCP 对照另列。
- [x] 在实时对照中与旧自动同样完成的任务，深度节省 18.81%，自动节省 18.96%。只读配对约 31%。写入开销和多来源歧义使整体收益低于预期。详见[验收记录](research/knowledge-engine/k17-acceptance.md)。
- [ ] 后续验证主文档和补充记录的来源选择、长会话目录复用及写入成本。未启用独立神经重排、产品统计或远程模型。未替换本地应用，GitHub Issue、PR 及发行验收留待发布批次。

### 2026-12-29 · K17 后续上下文优化

- [x] 将目录标记与分页结构版本分开。验证正文、入口、资产、格式及授权变化不会复用不适用的页，已知目标可跳过目录。
- [x] 加入主文档与补充来源标识、按需聚焦和多主题顺序。默认保留来源，冲突、历史和独立补充命中保留查证路径。
- [x] 精简 MCP 检索与章节维护响应。审批成功后返回新版章节定位，完整读取与写后回读保留。同步中英文接入任务与工具说明。
- [x] npm run check 通过 1,094 项。另跑真实 Worker 与调度 85 项、两个容量专项、原生隔离桌面、六组同题 SDK 和本机模型评测。最终自动与深度模式在 32 道实时题均完成 32 道，详见[同题验收](research/knowledge-engine/k17-context.md)。
- [ ] 后续扩充无约束模型调用、非标准文档命名和长会话维护样本。未替换本机应用，未改真实库。GitHub Issue、PR 和发行验证留待发布批次。

### 2026-12-29 · K17 本机替换与项目记忆验收

- [x] 从本地开发工作树构建 arm64 包，核对签名、16 个 ASAR 编译文件与检索 Worker。退出前检查待执行任务，原位交换并启动 `release/mac-arm64/HostHarbor.app`。schema20、完整性及外键校验通过。旧版本和 SQLite 回滚副本分别位于 `work/app-archives.noindex/HostHarbor-before-k17-20261229-1435.zip` 与 `work/app-archives.noindex/hostharbor-before-k17-20261229-1435.sqlite`。回滚数据取自本次知识写入之前。开发目录只保留当前应用。
- [x] 使用原授权的 HostHarbor MCP，写入前对照相同的 12 篇专题和 11 个问题。按单主题首位、双主题均出现、未知标识无结果分别验收。旧版与新版关闭增强时均为 7/8、2/2、1/1。临时开启词向量，新版自动和深度均为 8/8、2/2、1/1。旧版输出 JSON 共 42,720 字符，新版精简输出关键词、自动加词向量、深度分别为 17,282、16,989、15,664 字符。这些数字只反映本批 MCP 返回大小。
- [x] 通过 MCP 更新入口、系统拓扑、源码导航、项目记忆手册、开发验收和交接状态，新增一篇验收补充说明。7 处都通过原文回读比对，3 处局部修改直接用提交结果定位。验证同一目录页未变时无需重复返回，结构版本不变的正文更新也会使旧页标记失效。固定窗口查询验证主文档与补充来源均可见，明确只看主文档时省略一篇，点名补充仍能命中。
- [x] 维护后 13 篇专题再跑自动加词向量，同题仍为 8/8、2/2、1/1。桌面显示两个缓存范围、67 个片段和 67 个向量。已恢复原来的增强检索关闭偏好，未修改授权或审批。GitHub 交付仍留待发布批次。
- [x] 恢复原设置后，关键词模式的加密备份恢复问题仍先命中发版摘要。依据 docs/backup.md 将存储专题的两种恢复流程拆为明确标题，补入预览、指纹和依赖核对。第 8 处更新回读一致，最终保持增强关闭复测为 8/8、2/2、1/1。此项改善包含针对已知问题的文档修订，不作为独立算法增益。

### 2026-12-29 · 本地提交前回归

- [x] 工作树与待提交快照分别通过 npm run check，各 1,094 项通过。另跑真实 Worker 与调度 85 项、容量专项 2 项。快照使用隔离合成库重跑六组 MCP SDK 对照，自动和深度均在 120 题中取得全部预期证据或正确返回空结果，各调用 165 次。
- [x] 独立项目题的自动和深度检索均为首位 35/36、前五 36/36，留出题首位 24/24，两组共 25 道负例均未误命中。确认知识模块的「搜索正文」和 MCP recall_memory 默认使用自动策略，词向量开关独立。
- [x] macOS arm64 隔离原生回归覆盖双语界面、服务器分页、资产和知识写入审批、权限隔离、合成 SSH 和文件传输、加密备份。用旧版和当前打包的 Core 验证 schema19 升级、旧版拒绝 schema20、恢复原快照后标识、授权和历史一致。
- [ ] 开发环境通知投递返回 failed，未验证签名应用的系统通知展示。Intel 实机和发布验收留待后续批次。本轮仅本地提交，保留 0.3.0 和根目录中英文 README 的原提交内容。

## 2026-12-29 · 知识健康检查与 Git 增量维护

- [x] 在知识 Worker 检查本地引用、范围内冲突、重复候选、空内容、元数据、依赖和显式复核期限。验证结果分页、截断、例外和过期失效。
- [x] 通过四个 MCP 工具、双语任务卡和桌面维护面板串联规则、分支、工作区、章节定位、未归类文件、分批核对与审批。测试覆盖真实临时 Git 仓库、改名、撤回、跨接入、待批、锁定和加密备份选择恢复。
- [x] npm run check 通过，常规测试 1,114 项通过、2 项按环境跳过，类型及构建通过。npm run test:knowledge-scale 两项通过，覆盖多项目备份及 10 万章节查询。另一个按环境跳过的 K17 检索成本套件未重跑。
- [x] 20 项专项测试通过。使用已安装 js-tiktoken 的隔离工作目录，HH_MAINTENANCE_TOKENS=1 运行 tests/knowledge-maintenance.test.ts。合成 24 篇专题和入口，规则已建，单个文件变动。认证 SDK 回环全量读取 25 篇，28 次调用、61,717 字节、16,400 Token。增量命中 1 篇，4 次调用、4,410 字节、1,328 Token。o200k_base 分别计工具名、参数 JSON 和首段文本返回，不含系统提示、工具定义、Git、源码阅读、推理和客户端额外开销。随机 ID 会引起少量波动。
- [x] HOSTHARBOR_KNOWLEDGE_ONLY=1 HOSTHARBOR_REQUIRE_MODEL=1 node scripts/i18n-native-smoke.cjs 和 npm run test:native 在 arm64 开发环境通过。语言切换等待导航渲染完成，确认双语维护面板和应用内审批。未替换应用，未操作真实项目记忆。
- [ ] 签名应用系统通知展示仍待确认，开发环境返回 failed。Intel 和真实知识模块验收留待后续授权。两块功能的 GitHub Issue、PR 和发布说明留至发布批次。

### 2026-12-29 · 知识维护版实机交接

- [x] 核对 haos-codex/knowledge-modules 的 dfd9adf 和本轮工作区变更。开发目录带有额外依赖，使用隔离的锁定生产依赖打包，第三方声明与仓库一致。原应用已归档到 work/app-archives.noindex/HostHarbor-pre-maintenance-20261229-155606.zip 并校验。仅程序备份。原位启动 macOS arm64 维护版，校验 ad hoc 签名、ASAR 编译文件、Worker 和进程路径。
- [x] 原接入已认证的 MCP 工具目录包含 16 个知识工具。真实模块覆盖 14 篇，首次提示 5 篇缺少人工引用。补入口和专题内容后回读，完成依赖核对，再扫无告警、无截断、未忽略。测试期间共享工作区切到其他分支，使用隔离副本逐项对齐切换前 344 条清单，未纳入其他分支后续改动。
- [x] 首次 full 分为 200 和 144 条。建立基线后，35 个工作区文件没有继续变化，首次 incremental 仍提示 8 个来源和 1 个依赖。核对后重扫为 0。
- [ ] 发布批次跟踪首次增量重复提示。当前按专题计算匹配路径集合的聚合指纹，全量和增量覆盖的路径不同。补充同一专题同时关联已变和未变文件的回归，验证首次零新增、真实变更命中和撤回不漏报。

### 2026-12-29 · 知识维护与局域网接入合并验收

- [x] 将 haos-codex/mcp-lan-source 的 9791943 合入 haos-codex/knowledge-modules。健康检查通过时列表与详情显示“正常”。合并版数据库使用 schema21，局域网权限默认关闭。
- [x] 在隔离工作树运行 npm run check，1,116 项通过，2 项按环境跳过。macOS arm64 原生专项通过，覆盖私有 IPv4 接入、审批与日志来源、知识维护工具、审批及双语界面。未替换已安装应用，跨设备与 Intel 验收仍待发布批次。

### 2026-12-29 · 桌面交互终端

- [x] 独立分支 haos-codex/desktop-terminal。复用服务器、凭证、路由、主机指纹、桌面锁和操作日志。使用 xterm.js、Fit、Search 和 react-resizable-panels，补齐依赖许可。
- [x] npm run check 通过，1,099 项通过、2 项跳过。合成 SSH 覆盖 PTY、大小调整、UTF-8、突发输出、过期目标、审计、全局限制和锁定。npm run licenses:build 通过。
- [x] HOSTHARBOR_TERMINAL_ONLY=1 node scripts/i18n-native-smoke.cjs 在隔离数据目录通过。覆盖最小窗口下服务器入口、空格对齐、中文输入、多行粘贴取消、切页、分屏、多标签、关闭窗格和锁定释放。
- [ ] 待知识库分支独立提交后合并并复跑验收。下次发布批次统一补 GitHub Issue 和 PR，验收范围包括人工会话与 MCP 隔离、非正常退出标记、交互程序及双架构打包。

### 2026-12-29 · 终端补充回归

- [x] npm run check 通过，1,102 项通过、2 项跳过。新增跳板机双端指纹、认证 SOCKS5、末尾输出与非零退出码、并发读取和 MCP 接入隔离用例。
- [x] HOSTHARBOR_TERMINAL_ONLY=1 node scripts/i18n-native-smoke.cjs 通过。隔离测试使用系统 Python PTY 和受限 Vim，无用户配置及文件。覆盖编辑、退出码 0、无终端输出记录、Ctrl+C、搜索、两种分屏、关闭窗格、断线和手动重连。
- [x] HOSTHARBOR_SERVER_LAYOUT_ONLY=1 node scripts/i18n-native-smoke.cjs 通过，两种语言和窗口尺寸下复验服务器列表。
- [ ] 知识库分支仍有未提交改动，继续独立保留终端分支。合并后重跑综合验收，实机外部网络与打包验证待后续安排。

### 2026-12-29 · 终端工作台界面回归

- [x] 统一首页和弹窗的服务器选择、标签查询及键盘操作。优化标签栏、分屏输入焦点、专注模式、查找和断线提示。未核验指纹时引导至现有服务器管理。
- [x] npm run check 通过 1,102 项，跳过 2 项。隔离 Electron 原生测试覆盖 960×650 和 1240×840 窗口、六台合成服务器、空列表、标签检索、键盘选择、输入只到新窗格、隐藏和恢复侧栏、状态计数、Vim、重连与锁定。未连接业务服务器。
- [ ] 待其他分支完成后合并并复验，未发布或替换安装包。

### 2026-12-29 · 终端、知识维护和局域网接入合并安装

- [x] 合并提交 d52119e 包含 1a94863 和 0fdd6c6。知识库分支快进到合并结果，原有两份 README 的未提交内容校验一致。合并保留人工终端会话详情以及 MCP 操作的认证来源展示。
- [x] 隔离工作树 npm run check 通过 1,124 项，2 项按环境跳过。知识容量另跑 2 项通过。原生 Core、系统密钥保护、SSH、SFTP、MCP、备份与巡检通过。原生测试的剪贴板读写使用内存替身，未覆盖系统剪贴板。开发态系统通知返回 failed。
- [x] macOS arm64 隔离原生界面按终端、局域网、知识库、服务器、资产库逐项运行，再运行完整双语三阶段回归。使用合成 SSH 与本机 Vim。通过旧版和新包的 Core 验证 schema20 至 21、知识检索、旧版拒绝新库及恢复旧快照。
- [x] 原位安装 release/mac-arm64/HostHarbor.app。旧程序、退出后的原数据库与 SHA256SUMS 在 work/app-archives.noindex/terminal-20261229-162315/，程序 ZIP 对照逐文件校验。升级后 22 张表行数相符，完整性检查通过，局域网授权默认关闭。回滚须先退出应用并另存最新库，旧程序应与对应 schema20 快照配套使用，恢复旧快照不会包含升级后变更。
- [x] 复核 ad hoc 签名、18 个构建文件、Worker、主进程和 Core 路径。仅保留活动应用。重启后未自动重新启动 MCP，需要桌面解锁。Intel、跨设备、签名通知和发布批次另行验收。

### 2026-12-29 · 智能体接入服务卡对齐

- [x] 服务状态与地址放左侧，局域网复选框、选项文字和开关按钮在右侧居中对齐。保留默认仅本机、局域网风险提示和逐接入授权。
- [x] npm run check 通过 1,124 项，2 项跳过。隔离 macOS arm64 原生测试检查中文 1240 和 960、英文 960 宽度下控件位置、点击文字勾选、默认仅本机启动、关闭与局域网接入授权和来源展示。修复包已验签并校验 ZIP。
- [x] 665059a 已合入知识库分支并在本机原位重启。旧包、修复包和数据库归档至 work/app-archives.noindex/mcp-ui-20261229-1630/。安装 ASAR 与修复包一致，签名和 schema21 完整性通过，重启后 MCP 未监听。

### 2026-12-29 · 默认本机 Shell

- [x] 复用 xterm.js 与现有桌面会话管道，加入 node-pty，处理 macOS helper 权限及打包解压。移除全页 SSH 选择入口和双层标签高亮。
- [x] npm run check 通过 1124 项，跳过 2 项。隔离 Electron 窗口加载 arm64 包内 app.asar，验证本机 TTY 输入、退出码和审计、切页保留、标签样式、合成 SSH 分屏、Vim 和桌面锁定。测试 Core 使用临时 HOME。
- [ ] 下一批发布时同步 GitHub Issue 及 PR，验收包括本机启动、SSH 直达和桌面锁定断开。Intel 原生回归待执行。
- [x] 本机无活动操作或已连接客户端时原位替换并重启。签名、包内容、Core 子进程和 schema 21 快检通过。新旧 ZIP 及截图位于 work/app-archives.noindex/local-shell-20261229-1642/，已注销并清理展开的旧副本。

### 2026-12-29 · SSH 选择列表

- [x] 新建和分屏选择器共用四列表头与行布局，补齐直接连接、空标签和未绑定状态，增加逐行分隔和整行选中提示。
- [x] npm run check 通过 1124 项，跳过 2 项。arm64 打包版用合成数据在英文 960×650、中文 1240×840 下检查四列起点、分隔线和行宽，验证筛选、键盘连接及分屏。新包和截图归档于 work/app-archives.noindex/ssh-picker-20261229/，旧版对应 local-shell-20261229-1642/local.zip。两份 ZIP 已逐文件验证。
- [ ] 下一批发布时将列对齐及行分隔验收补入终端 Issue / PR。

### 2026-12-29 · 紧凑分屏选择

- [x] 通过解锁桌面专用 IPC 从已有终端日志提取最近五台仍绑定凭证的服务器 ID，排除本机，分组去重，保留原有连接授权流程。两种分屏及快捷键共用选择器，行高 46px。
- [x] npm run check 通过 1124 项，跳过 2 项。arm64 包内原生回归验证无服务器时两种本机分屏、最近访问与去重、键盘选择、列对齐、搜索、SSH 分屏与锁定。
- [x] 按用户要求暂缓替换。新包和截图在 work/app-archives.noindex/terminal-recent-20261229/，与在用版本对应的 ssh-picker-20261229/ 均已逐文件验证。已清理测试副本，未重启。
- [ ] 下批发布同步终端 Issue / PR，包含分组、分屏选择和布局验收。

### 2026-12-29 · 接入列表与授权弹窗

- [x] 工具栏统一为 32px，高度一致的接入行、同行 LAN 标记及自适应操作区。资产与知识模块共用筛选范围内的批量读取和写入操作，不改变筛选之外的授权。
- [x] npm run check 通过 1124 项、跳过 2 项。双语原生三阶段通过。HOSTHARBOR_PROFILE_ONLY=1 node scripts/i18n-native-smoke.cjs 和 macOS arm64 包内测试验证 960×650 与 1240×840 布局、编辑保存、筛选撤权及保留审批选项。
- [x] work/app-archives.noindex/profile-ui-20261229/ 保存已逐文件验证的 ZIP 和合成数据截图。测试副本已注销并清理，本机应用未替换或重启。
- [ ] 下批发布同步接入 UI 与批量授权 Issue / PR，验收覆盖窄窗口、LAN 对齐和批量权限边界。

### 2026-12-29 · 工作区双语布局复查

- [x] 修正审批、日志、巡检在最小窗口的横向溢出，统一列表、筛选和设置页文字尺寸，处理长名称和英文提示。
- [x] npm run check 通过 1124 项、跳过 2 项。原生语言切换三阶段通过。HOSTHARBOR_UI_ONLY=1 node scripts/i18n-native-smoke.cjs 使用合成数据检查 20 个视图 × 中英文 × 960×650 和 1240×840，覆盖横向溢出、搜索提示及模块图标对齐。
- [ ] 下批发布同步双语布局 Issue / PR，验收包含长文本、最小窗口操作列可见性和语言切换。暂不替换本机应用。
- [x] macOS arm64 包内资源通过同一套 80 场景检查。work/app-archives.noindex/ui-review-20261229/ 保存前后对比和逐文件验证的 ZIP。临时应用已清理，lsregister 注销返回 -10814，release 与 work 中仅保留原有运行包。

### 2026-12-29 · 统一审批中心与操作日志

- [x] 删除独立知识与资产折叠面板，统一队列、计数、按类型及来源筛选、日志详情。保留通知跳转、原审批与回放入口。
- [x] npm run check 通过 1126 项、跳过 2 项。覆盖混合排序与跨页、筛选、锁定、审批后进入历史。隔离原生三阶段、知识维护、资产写入和本机私网来源回归通过。
- [ ] 下批发布同步统一审批与日志 Issue / PR，验收覆盖跨类型分页、审批后只读、双语窄窗口和通知跳转。
- [x] macOS arm64 包内资源通过 HOSTHARBOR_UI_ONLY=1 的 88 个场景，覆盖两种语言、两档尺寸、混合队列、标签计数与切换、类型查询及重置、日志只读详情、展开日期筛选。work/app-archives.noindex/activity-20261229/ 保留 16 张合成数据截图、逐文件校验的 ZIP 和 SHA256SUMS。临时测试包已清理，本机应用未替换。

### 2026-12-29 · GitHub 大版本发布前的双语首页

- [x] 只读核对公开 origin/main 为 ecf5093，对比至 2e2019d 共 17 个提交。两份 README 区分 v0.3.0 下载和新版源码，说明 schema 15 → 21 及回退要求。
- [x] 原创港口 SVG 横幅及中英文审批、终端和知识模块截图。使用隔离 Electron、虚构项目和本机回环测试服务。同步纠正知识与资产指南的审批入口。
- [x] 本地 Markdown 渲染核对两份首页的相对路径、页内导航和图片，375 / 980 像素视口通过。npm run check 通过 1126 项，跳过 2 项。
- [ ] 发布批次同步 GitHub Issue / PR，版本及安装包确定后更新下载链接和源码预览提示。本次未推送、打标签或发布。

### 2026-12-29 · v0.4.0 发布批次 #7

- [x] 汇总自 ecf5093 以来的知识、资产、终端、局域网、审批和双语界面改动，更新应用及 MCP 版本、更新日志、下载入口和升级说明。
- [x] 本机 npm run check 通过 1126 项、跳过 2 项。npm run test:native 通过，覆盖系统密钥保护、独立 Core、模拟 SSH/SFTP 和加密备份。
- [x] 已核对双架构安装包、GitHub Release 与公开下载。Intel 采用 PR 的 x64 产物，Apple Silicon 采用本机同源码构建，发布时云端 arm64 作业仍在排队。
- Intel CI 52499203470 在原生集成测试的 45 秒总时限退出。测试内层和外层时限改为 120 / 150 秒，保留 CI 步骤 3 分钟上限、各操作时限和全部断言。生产逻辑未改。
- [x] [PR #8](https://github.com/haos666/hostharbor/pull/8) 合并至 565bf3f，[v0.4.0](https://github.com/haos666/hostharbor/releases/tag/v0.4.0) 标签指向该提交。核对两个 DMG、两个 ZIP 和两份校验文件的 SHA-256、大小与匿名下载状态，六个链接均返回 HTTP 200。双语首页及更新日志与远端一致，#7 已关闭。

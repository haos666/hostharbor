# Project status

## MCP 局域网接入与操作来源（本地开发分支）

已实现按次启用全 IPv4 网卡监听、逐接入局域网授权及来源列。默认回环。schema 21 升级前请备份数据，旧程序不能直接打开升级后的数据库。macOS 本机私网地址的隔离 SDK 与界面验收通过，未验证其他设备或防火墙。仍使用明文 HTTP。

## v0.3.0 release batch — 2026-11-20

Current source version: 0.3.0. This consolidates the pending v0.2.0 PR and inspection dashboards/review, tags/quick filters, shared proxies, key-path import and UI work. English/Chinese README and [upgrade notes](releases/v0.3.0.md) document the published v0.3.0 downloads and supported upgrade/distribution scope. Historical local handoffs remain as evidence; pending GitHub checkboxes are superseded by this batch. Final validation and delivery are recorded below.

## v0.2.0 source batch — 2026-11-04

Version metadata is 0.2.0. This batch includes encrypted asset backups, server inspection plans/reports, channel approval/global controls and output pagination repairs. [Bilingual update and upgrade notes](releases/v0.2.0.md). [Delivery tracking #3](https://github.com/haos666/hostharbor/issues/3).

Local source review covers 79 changed files with no detected credential/instance-identifier matches; 939 checks and macOS arm64 native/bilingual GUI validation are recorded below. Release CI verifies both macOS architectures. Published downloads remain v0.1.0 until a separate installer release; Windows remains deferred. The historical entries below record individual local handoffs, whose queued GitHub work is consolidated into #3.

## macOS 0.1.0

HostHarbor provides local SSH credential management, controlled MCP access, command approval, encrypted operation recording/replay, SFTP single-file transfers, optional AI server dossiers and an editable application context.

The interface supports Follow system, Simplified Chinese and English. Settings are grouped into General, Security, and Data & integrations. The application is licensed under Apache-2.0.

### Release scope

- macOS Apple Silicon (arm64) and Intel (x64).
- Unsigned, non-notarized DMG and ZIP archives, with SHA-256 checksums.
- Windows distribution is deferred; existing source support is not release certification.
- Local checks currently cover 870 tests plus native macOS utility-process, OS protection and synthetic SSH/SFTP tests.
- [Intel and Apple Silicon CI](https://github.com/haos666/hostharbor/actions/runs/40220223437) passed unit, type, build, native utility-process / OS protection / synthetic SSH-SFTP checks and architecture-specific packaging.
- The [release pull request](https://github.com/haos666/hostharbor/pull/2) is merged; [v0.1.0 downloads](https://github.com/haos666/hostharbor/releases/tag/v0.1.0) are published.

### Reference-project research

The first [source-research report](research/reference-projects/README.md) compares five pinned repositories and records three proposed improvements: approval explanations / optional exact temporary grants, policy property tests, and optional activity budgets. Local validation passed 146 reference policy tests and 327 HostHarbor tests. No product code or runtime dependency was changed. Third-party GUI, cross-platform and real-client validation remain separate follow-ups.

### Limits

No automatic updater, resumable file transfers or recursive directory synchronization. Local activity records are not tamper-proof audit records. Arbitrary shell commands are not guaranteed read-only. See [SECURITY.md](../SECURITY.md).

### Selected next work

The user selected [encrypted asset backup / restore, SSH configuration import, and per-server saved actions](personal-workflow-plan.md), in that order. Encrypted backup / restore is implemented locally on `haos-codex/encrypted-backup` (not published in v0.1.0). Settings provide password-encrypted `.hhbackup` export, bounded selection/conflict preview and transactional restore under a new master key. No MCP grants, history or global secrets are exported. [Scope and instructions](backup.md). SSH configuration import and saved actions remain planned. Earlier research proposals about approval options and activity budgets are deferred.

See [CHANGELOG.md](../CHANGELOG.md) for user-facing changes and [execution-plan.md](execution-plan.md) for next steps.

### Backup validation — 2026-10-26

888 tests, type checks and production build passed. macOS arm64 native utility IPC, independent OS-protected restore and restored synthetic SSH authentication/pin passed. Isolated real renderer/preload/Core UI flow covers short passwords, mismatch, wrong-password retry, selected import, duplicate skip and bilingual minimum-window layout; file-dialog selections are test adapters. Physical native picker interaction, Intel and Windows acceptance remain separate. No production credentials were read/exported and no real server was accessed. GitHub Issue/PR updates remain queued for the next release batch.

### Output pagination repair — 2026-10-30

Implemented locally: each read_output response returns at most eight fragments; hasMore reports a saved successor page, outputComplete reports local retained-output exhaustion, and outputAvailability distinguishes cleared recordings. Exact cursor resumes and terminal stop/inspect guidance replace conflicting instructions. Existing numeric cursors remain compatible; original recording limits and per-page authorization remain unchanged. 910 tests, type/build and macOS arm64 native utility/MCP/synthetic SSH multi-page output passed without a second command execution. No production operation output was read, and no previously rejected client call was retried. External Codex auto-review decisions are not verified or guaranteed; clients may need to refresh/reconnect tool metadata. Local package update follows validation; no GitHub push this iteration.

### Server inspections V1 — 2026-11-02

Implemented locally, not in v0.1.0 downloads: versioned editable Markdown per server, offline templates, explicitly consented AI drafts from saved context, and scoped MCP list/get/submit tools. Agent-authored reports freeze the handbook version and authenticated operation evidence, with pagination, latest-result counts and deletion. Current plans join encrypted asset backups; report history is excluded. Existing authorization and approval remain mandatory. Scheduling stays with the external agent; no automatic repair. [Usage](inspections.md).

928 tests, type/build, macOS arm64 native utility/MCP/synthetic SSH evidence flow and isolated bilingual GUI passed. AI protocols use synthetic providers; no real assets or servers were used. Refreshed and restarted the local arm64 package after confirming no unfinished operations; retained a protected pre-upgrade schema13 snapshot and old bundle. Storage is now schema14; rollback requires the matching database snapshot. Intel/Windows acceptance and real provider/client scheduling remain unverified. GitHub Issue/PR updates are queued for the next release batch.

Inspection UI follow-up (2026-11-02): dossier, inspection plan and reports share one tabbed server window. Removed redundant workflow prose; bounded content scrolling and fixed save actions remain. Unsaved changes are guarded when leaving the inspection. 928 checks and isolated macOS bilingual UI flow passed; local arm64 package refreshed.

Lightweight inspection follow-up (2026-11-02): unsaved servers automatically preview a shared default checklist; no template-generation button. AI analysis now recommends future steps, using OS/service/path context without old metrics or evidence. Checklist titles are fixed and AI introductions are removed to prevent duplicated goals; suggestions exceeding six checks are rejected and total text is bounded below 6,000 characters. Five minutes is only a planning scope; mechanical command/time quotas and budget prefaces were removed. Large log input must be bounded before filtering. Existing saved plans are preserved. 930 tests/type/build, macOS arm64 synthetic native inspection/MCP and isolated bilingual UI passed; real provider output quality remains unverified. Local arm64 package refreshed; no GitHub push.

Inspection loading feedback (2026-11-02): centered animated spinner overlay and AI-button spinner replace layout-shifting text. Localized status uses actual request state; no fabricated percentages. 930 checks and delayed synthetic AI native GUI validation passed, including animation, bilingual state and failure cleanup. Updated/restarted the local arm64 package; no real provider request or GitHub push.

Inspection checklist correction (2026-11-02): removed mechanically invented command counts, per-command timeout recommendations, minute splits and goal/budget paragraphs from templates and MCP guidance. Five minutes is a generation-time scope preference only. AI drafts are normalized to actual check sections, dropping duplicated preambles and ignoring fenced fake headings. Log guidance bounds input before filtering; existing byte-bounded file-log tools remain unchanged. 931 tests/type/build passed; native/GUI evidence and local package handoff are tracked in the execution plan. Saved user documents are preserved and require review/replacement if they contain an older generated preface.

### Channel approval policies — 2026-11-04

Implemented locally: each MCP access may inherit the default policy or configure an independent full policy, including modes, risk/exact rules, AI advice and directional file approval. Global pause overrides all channels. Commands, sudo, file metadata/transfers, pre-dispatch rechecks and history share authenticated scope/revision resolution. Changes invalidate only relevant undispatched work; existing Tokens/configuration remain valid. Built-in operations inherit defaults. Existing profiles remain inherited, with no automatic permission changes. [Usage](channel-approval.md).

938 tests/type/build, complete macOS arm64 native Core/SSH/SFTP regressions, two authenticated MCP Tokens with distinct execution outcomes/global pause/reset, and isolated bilingual minimum-window UI passed. No production servers were accessed. Refreshed/restarted the local arm64 package after checking no unfinished work and retaining a protected schema14 database snapshot plus old bundle. Schema15 prevents older binaries from ignoring independent restrictions. Intel/Windows native acceptance for this change remains unverified; GitHub Issue/PR queued for the next release batch.

### Channel detail / global controls correction — 2026-11-04

The channel policy page now shows the full policy immediately, without an inheritance/custom selector. System settings show only require-all-approval and deny-all-execution switches. Global approval covers commands and both file directions while preserving channel denials; global denial has priority. Legacy settings remain as a compatibility seed, with no automatic permission changes. Channel configuration rejects global fields; global override changes invalidate all undispatched scopes and bind a control epoch. 939 tests/type/build and native dual-Token MCP command/file override checks passed; bilingual GUI verifies both channel details and the two-switch system page. No production server access or GitHub push. Final layout verified with switches aligned beside descriptions. Local arm64 package updated and restarted after checking zero unfinished operations and retaining a protected schema15 snapshot/old bundle. Existing access permissions were preserved; Intel/Windows acceptance for this change remains unverified.

### 2026-11-07 · 私钥路径导入

凭证编辑可通过“输入路径”导入隐藏目录内的私钥，支持绝对路径与 `~/`。导入后仍需保存，不长期关联来源文件。Main 检查解锁状态、文件类型/大小与私钥格式；没有新增 MCP 文件读取能力。944 项测试/type/build 与 macOS arm64 隔离 Electron 实际导入保存通过，已刷新本机包；GitHub 留待版本批次。

### 2026-11-07 · Server classification

Implemented reusable server tags with custom names/colors, multiple assignments and tag/untagged filtering. The server list replaces the “Latest test” column while retaining connection testing and real feedback. Tag metadata is encrypted, revision-checked and separate from execution/authorization. Encrypted backups restore remapped assignments and merge same-name tags without overwriting local colors or existing server assignments. MCP exposes tags only for authorized servers. Bilingual UI/docs and 948 tests/type/build pass; isolated macOS arm64 GUI create/assign/rename/recolor/delete/filter flow passes. Full isolated bilingual GUI regression and final screenshot review passed; local arm64 package refreshed and restarted with the prior bundle retained after checking no unfinished operations. No GitHub push.

### 2026-11-07 · Standalone inspections

Inspections is now a sidebar module beneath Servers, with saved Checklists and global Reports tabs. The server robot entry only opens its dossier. New inspections select a server and open a prefilled, editable template; manual saving, optional AI analysis and draft review remain available. Desktop catalog queries add server/tag/result/time/search filters and pagination without changing the existing encrypted plans/report snapshots, MCP approval, or backup data. 949 tests/type/build and isolated macOS arm64 GUI manual-template/AI/MCP-report/detail/unsaved-guard flows passed; final bilingual layout and selection-reset acceptance passed. The local arm64 package was refreshed/restarted after checking no unfinished operations, with the prior bundle retained. No GitHub push.

### 2026-11-07 · Inspection list clarity

Inspection lists identify each checklist by server name; redundant handbook names and the editable name field are hidden while stored names/history remain compatible. Latest result and inspection time occupy separate columns. Bilingual UI/manual-save regression and 949 checks passed; local package handoff recorded in the execution plan. No GitHub push.

### 2026-11-07 · Report preview/export workflow

Saved report text viewing is retained. List/details now offer generated static HTML previews and native-save Markdown, real OOXML Word and HTML exports. Main re-fetches Core data and guards desktop lock revisions; no renderer paths/content/URLs, no AI/SSH calls or report schema changes. HTML is escaped/offline with no scripts or remote resources; preview files and exports remain readable outside the vault. 953 checks plus isolated native three-format/cancel flow, HTML rendering and macOS Word import/Quick Look verification passed with synthetic data. Resource chart/report-V2 work remains planned. Final bilingual GUI acceptance passed; the local arm64 package was refreshed/restarted after checking no unfinished operations, with the previous bundle retained. No GitHub push.

### 2026-11-07 · Inspection finding review

Per-finding desktop ignore/undo stores an encrypted revisioned overlay, preserving original report/evidence and immutable plan snapshots. Effective status/counts propagate to catalogs, details and newly generated dashboard/exports; incomplete checks remain incomplete. Optional AI-reviewed one-line exceptions (50 Unicode characters) append to the current checklist as a new version with atomic optional ignore; no new SSH or authorization changes. Stale/locked/deleted inputs and ambiguous AI results fail without a save. 961 checks plus real isolated loopback SSH/MCP anomaly evidence, local synthetic AI and native UI review/undo/append/export acceptance passed. Final bilingual/single-line/checkbox layout and native regression passed. The local arm64 package was refreshed/restarted after checking no unfinished operations, with the prior bundle retained. No GitHub push.

### 2026-11-07 · Local application duplicates

Archived 29 expanded rollback/test application bundles as ZIP files after CRC and app.asar SHA-256 verification, then removed their expanded copies and individually unregistered obsolete Launch Services entries. Archives and manifest remain under work/app-archives.noindex/. Spotlight now returns only release/mac-arm64/HostHarbor.app; no global application database reset or user data changes. Installed the previously validated exception-prompt fix at this active entry after confirming the app was closed, without launching it. AGENTS.md now requires compressed backups to prevent recurrence. No source-code change or GitHub push.

### 2026-11-08 · Inspection dashboard v1

Implemented a Netdata-inspired offline HTML dashboard with trusted inline brand/SVG gauges, CPU/memory/disk point samples, all-filesystem capacity bars, application/service cards and specialized/custom checks. Legacy reports retain unclassified checks and show missing metrics without inference. Optional per-item section/subject/metrics extend the report contract without defaults or changing old idempotency inputs; Core validates bounded numeric capacities, unique metric identities, sampling times and successful same-item command references. Agent values remain unverified interpretations of evidence. MCP descriptions/get-plan guidance and bilingual catalogs document the extension. Markdown/Word retain resource samples and references; ignores preserve findings and recompute counts. 966 checks/type/build, isolated native UI/browser/export regression and bilingual wide/narrow screenshots pass with synthetic data. Current user app is running, so the active bundle remains untouched; the prepared arm64 build is CRC/ASAR-hash verified in work/app-archives.noindex/HostHarbor-dashboard-20261108-arm64.zip, with its temporary expanded bundle removed. The next closed-app handoff remains pending. No GitHub push or real server access.

### 2026-11-08 · Consistent workspace headings and locked pages

All workspace/settings headings now use PageHeader with common typography and spacing. Private screens render one LockedPage frame instead of inheriting feature-specific sizing, margins or tab height; primary main panes share locked-state sizing/scroll ownership. Agent access retains locked public-tool browsing and accessible tab-panel references. No authentication/MCP/policy changes. 966 checks/type/build pass; isolated native macOS arm64 regression measures identical heading/lock/copy/button geometry across six primary routes in both languages at 1280×800 and 960×650, verifies horizontal centering and tab accessibility, and covers existing settings/form flows. Final screenshots reviewed. The verified prepared ZIP is work/app-archives.noindex/HostHarbor-workspace-layout-20261108-arm64.zip; temporary expanded bundle removed. Current user app was not forcibly restarted or replaced; closed-app handoff and GitHub release batch remain pending.

### 2026-11-08 - Live inspection dashboard installed

Reporting guidance is now returned by MCP initialize, get_inspection_plan (including existing saved plans) and default resource templates. Existing saved plans remain unchanged. A loopback SSH -> authenticated MCP command/output -> report submission -> encrypted persisted report -> production HTML test verifies actual returned measurements; 967 checks/type/build pass. Per user request, normally quit the app, CRC/ASAR-hash verify its rollback ZIP, verify/install the latest bundle at release/mac-arm64/HostHarbor.app and relaunch. Main/renderer/helper processes confirmed running. Installation manifest: work/app-archives.noindex/live-dashboard-install.json. Includes report-first navigation, shared locked layout and dashboard. Temporary expanded bundles removed; user data unchanged, no real server inspection or GitHub push. Reconnect MCP to refresh schemas/instructions and test a new report; historical missing metrics remain missing.

### 2026-11-08 - Report background appearance presets

Added General -> Report appearance with Default dark plus all three generated backgrounds (Mint aurora, Tech grid, Blue nebula), thumbnail selection and automatic persistence. Main owns the strict cosmetic enum store, available while locked; no custom URL/CSS/path or new MCP permissions. Three bundled JPEGs are 75-119 KiB each and embed as data URIs in newly opened/exported HTML with a dark overlay. Content/layout, report storage, metrics, Markdown/Word and previously generated files are unchanged; no fresh inspection is needed to restyle an existing saved report. Printing removes decoration. 969 checks/type/build and isolated macOS native bilingual settings/selection/restart persistence/real HTML-export integration passed. Latest arm64 app installed and restarted after normally quitting and verifying the rollback archive and new ASAR; temporary bundles removed. Manifest: work/app-archives.noindex/report-style-install.json. User data preserved; no real server access or GitHub push.

### 2026-11-08 - Compact unlock dialog

Removed the visible password label from the unlock dialog while retaining the input accessible name. Scoped styles reduce padding to 20px and form/action gaps to 16px; other security forms are unchanged. 969 checks/type/build and native bilingual dialog geometry/accessibility/cancel regression passed; screenshots reviewed. Updated and relaunched the sole local arm64 application entry after verified rollback ZIP/ASAR archival; temporary bundles removed and user data preserved. Manifest: work/app-archives.noindex/unlock-compact-install.json. No GitHub push.

### 2026-11-08 - Four complete report themes installed

Preset IDs now select full report presentations: Default pointer dashboard, Mint aurora side rail/rings, Tech grid compact bars/two work columns, and Blue nebula cover/semicircles/paired sections. All share escaped report fragments and retain facts, counts, ignore reasons, references and plan snapshots. Reports without application classification use a full-width custom section rather than a narrow empty-column layout. Narrow/print styles and missing-data behavior remain explicit. Settings display actual synthetic theme thumbnails in the current UI language, with layout descriptions. Existing saved preference IDs/data are retained; no report schema, MCP, authorization, Markdown or Word changes.

970 checks/type/build and 32 populated/legacy x locale x theme x width render combinations pass with no overflow or missing checks; native settings, thumbnail loading, persisted selection and real Main opening/exporting the same report under all four themes pass. Final screenshots reviewed. Latest arm64 app installed/relaunched after verified compressed rollback; expanded staging removed. Manifest: work/app-archives.noindex/complete-themes-install.json. Reopen an existing report after switching themes; no fresh inspection required. No user server access or GitHub push.


### 2026-11-20 · 接入搜索与共享代理

已实现接入创建/编辑的服务器搜索及当前结果全选/取消；范围外选择保留。服务器页新增“管理代理”（管理标签左侧），支持 SOCKS5 创建/编辑/删除及服务器引用，旧内联配置自动迁移。代理修改原子更新关联服务器配置/版本并失效未完成请求；在用代理禁止删除。凭证种类/使用保护、加密备份及恢复引用重映射同步完成。标签分配使用与管理标签一致的横向紧凑行，中英文同步。

验证：npm run check 975 项通过；原生隔离 Electron 验收通过接入新建/编辑、筛选批选保存、共享代理创建/选择/修改联动、双语界面及标签对齐；回环 SOCKS5/SSH 验证代理更换端口后走新路径。未访问真实服务器。GitHub 更新留待下一次发布批次，追踪见 docs/shared-proxies.md。

本机交付：已更新并启动 release/mac-arm64/HostHarbor.app，旧包 ZIP 完整性与 ASAR 哈希已校验；安装记录 work/app-archives.noindex/shared-proxies-install.json。开发目录仅保留当前可运行应用包。


### 2026-11-20 · 操作提醒不再挤动页面

新增共享 ToastProvider/Toast，统一替换服务器/凭证保存、连接测试、智能体页面错误、巡检保存与导出、通知/安全/自动锁定/AI/备份/日志存储/报告主题等短期操作反馈。巡检列表与文件浏览的页面级操作错误也使用悬浮反馈。右下角顶层提示不占页面布局；成功自动收起，错误需手动关闭；悬停/键盘聚焦暂停计时。活动对话框内可见可操作，源组件卸载清理消息。保留表单校验、任务进度、来源说明等持久信息。

验证：npm run check 975 项通过；隔离 macOS 原生验收验证出现/消失前后表格和工具栏坐标不变、成功自动关闭、错误持续保留、键盘暂停及模态顶层关闭，并回归中英文与应用重启。合成测试数据，无真实服务器访问。GitHub Issue/PR 待下次发布批次，验收范围记录于本段及 execution-plan。

本机交付已完成：安装并启动统一悬浮反馈版本，安装记录 work/app-archives.noindex/floating-feedback-install.json；旧包 ZIP 和 ASAR 哈希验证通过，开发目录仅保留当前应用包。


### 2026-11-20 · 修复标签下拉菜单自动关闭

服务器页面曾依赖每 2 秒更新的 servers 数组重新读取标签，读取期间切换 disabled 导致 macOS 原生下拉菜单关闭。现改为依赖排序后的服务器 ID 集合及解锁代次：后台相同目标轮询不再重新加载标签，真实新增/删除服务器仍刷新分类，标签编辑保存继续立即更新本地列表。未改动授权或执行策略。

回归用例跨两个实际服务器轮询周期检查下拉控件不被禁用、节点和选项不替换、选中值不丢失，并确认服务器轮询继续运行。GitHub Issue/PR 留待下次发布批次。

验收与本机交付：975 项检查通过，原生回归确认两次实时轮询无 disabled 变化、选项/值/节点保持，三阶段验收完成。已安装并启动修复版，安装记录 work/app-archives.noindex/tag-select-install.json；只保留当前展开应用，旧包 ZIP 已校验。


### 2026-11-20 · 自选标签快捷选项卡

服务器页移除“已绑定凭证 / 未绑定”筛选选项卡，保留“全部”并按标签管理中的“加入选项卡”生成最多 4 个标签快捷项（全部不占名额）。完整标签下拉保留，与快捷项共用一个筛选状态，可叠加搜索。管理器展示 0–4 名额，满额后未选项禁用、已选项可取消；改名、换色保留快捷偏好，删除标签同步移除快捷项。长名称省略并提供完整标题，双语与窄窗布局同步处理。

标签元数据新增可选 pinned 字段，旧目录无需迁移；Core schema 校验最多 4 个。加密备份包含偏好，同名标签恢复优先保留本机偏好，新标签只占用剩余快捷名额，分类目录和关联不丢弃。该偏好不影响权限、连接配置或 MCP 返回范围。GitHub Issue/PR 留待发布批次，范围与验收见 execution-plan 及 server-tags.md。

交付验收：978 项检查及隔离原生三阶段回归通过；验证四个上限、第五个禁用、下拉同步、改名偏好保留、跨页面持久化、替换名额、删除以及中英文长名称布局。本机已安装并启动，记录 work/app-archives.noindex/tag-tabs-install.json；旧包 ZIP 与新包 ASAR 校验通过，开发目录仅保留当前展开应用。


### 2026-11-20 · 文件设置紧凑布局与开关几何

文件设置移除 max-width 860px 的居中内卡片，使用文件窗口内容宽度；去除嵌套卡片留白，标题/开关/字段/底部操作统一收紧。目录和校验方式同排，大小与两个超时同排；窄屏自适应。控件高度统一为 36px。上传开关显式清除普通 input 的 padding/margin，固定 38×22 轨道、14×14 圆形滑块及两端对称位置，避免默认 padding 撑高轨道。仅调整展示，传输配置与策略不变。GitHub Issue/PR 随后续发布批次处理。

File settings handoff: 978 checks and isolated bilingual geometry acceptance passed; installed ASAR and rollback ZIP were verified. The layout-only settings fixture supplies synthetic IPC data and performs no transfer/settings save; production host verification remains intact.

### v0.3.0 release candidate validation — 2026-11-20

Tracking: [#5](https://github.com/haos666/hostharbor/issues/5), including the pending v0.2.0 work in #3/#4. Final package/MCP version is 0.3.0. Required check passed 978 tests/types/build; native Core/OS protection/synthetic SSH/SFTP/MCP passed after the version change. Existing isolated bilingual GUI acceptance covers the same implementation; no extra GUI rerun solely for documentation/version metadata. Reviewed 141 public candidate files: no runtime archives, matched credential/instance/local-user-path patterns or broken relative links. This is a scoped pattern review, not a guarantee of detecting every secret. Only public-main ancestry is included. Final arm64/x64 CI and merge links are maintained in #5; published installers remain v0.1.0 until a separate distribution release.


### v0.3.0 GitHub delivery completed — 2026-11-20

[PR #6](https://github.com/haos666/hostharbor/pull/6) merged to public main at f463cd78e18711761e1ecdb016be8a996bccb4c8; version tag v0.3.0 targets that merge. [CI run](https://github.com/haos666/hostharbor/actions/runs/44703013580) passed both macOS arm64/x64 jobs: checks, native protection/Core/synthetic SSH/SFTP/MCP, DMG/ZIP packaging, architecture verification and checksums. Downloaded all four installer files and verified them against the CI SHA-256 manifests before uploading; no expanded app copies were created. [v0.3.0 release](https://github.com/haos666/hostharbor/releases/tag/v0.3.0) provides six assets: arm64/x64 DMG, ZIP and checksum manifests. English/Chinese README download links and release notes now match the published files. Old PR #4 is closed as superseded; #3/#5 track the completed batch. Windows distribution remains deferred; binaries are unsigned/non-notarized.

This final follow-up changes documentation only; runtime code and dependencies match the tested release candidate. No extra Actions runs or local application restart are required for these documentation changes.

## 2026-11-20 · Markdown 资产库（本地迭代）

已实现服务器下方独立资产库、名称/彩色标签/Markdown 的维护与安全预览、元数据搜索和分类分页。接入新增独立文档授权，旧接入默认无权限，支持仅文档接入。两个 MCP 工具 list_assets/get_asset 分别返回元数据和按版本分页的原文；编辑与授权区明确提示敏感信息输出。Core 加密名称/正文/标签，读取记录仅含元数据；备份可选择恢复文档及标签，不带授权或读取记录。数据库 schema16；回退需对应升级前数据。使用说明见 [asset-library.md](asset-library.md)。

验证和本机安装结果在 execution-plan.md 本轮条目记录。GitHub Issue/PR 随下次发布批次统一维护，本轮不推送，不改变公开发布版本。

资产库列表 UI 本地修正：复用服务器页现有页头按钮、标签筛选与搜索容器样式，统一紧凑控件/表格字号和间距。原生验收增加与服务器控件尺寸的直接比较及列表截图；最终结果见 execution-plan.md。

资产编辑标签已改为紧凑原生下拉，已选标签横向显示且可单独移除；标签管理入口及多标签分类保持不变。本机验证与安装结果见 execution-plan.md。

## 2026-11-20 · 智能体维护资产（本地迭代）

已实现 save_asset 新建/修改与原请求状态查询；接入独立配置文档修改、新建及每次审批/自动写入。审批中心新增资产写入差异审阅，全局强制审批和拒绝生效，通知计数与导航已接入。请求意图、版本和授权绑定，变化/到期/锁定/重启作废；文档、创建者权限、历史和成功状态原子提交。终态记录仅保留元数据，历史正文加密且桌面专用，最近50版可恢复为新版本。数据库升级 schema17；旧权限默认关闭，不向 MCP 开放删除或历史正文。备份继续仅导出当前内容。

完整流程、界面与存储验收结果及本机安装记录见 execution-plan.md。GitHub Issue/PR 随发布批次统一维护，本轮不推送。使用说明见 asset-library.md。

## 2026-11-30 · 服务器分页与字形裁切

服务器列表新增10/20/50台分页，搜索/标签筛选复位、删除末页回退及轮询保留页码已验证。名称按钮取消圆角裁切并增加字形内边距，java等首字母和下伸笔画完整显示。1005项检查及23台合成服务器的中英文/大小窗口原生验收通过；本机应用已更新启动，回滚ZIP已校验，未推送GitHub。

## 2026-12-09 · macOS 局域网连接（本地修复）

修正打包产物仅保留 Electron 链接器签名、未绑定应用资源的问题：显式 ad hoc 签署主应用与嵌套辅助进程，补充局域网用途声明。旧包经 Launch Services 启动的无认证 TCP 探针报 EHOSTUNREACH；正式候选包同一探针收到 SSH banner。1005 项检查与原生合成验收通过，候选包深度严格签名校验通过。真实 Core 登录及 Intel 本轮修复验收待验证；Developer ID 签名/公证仍待证书。本机安装与回滚记录见 execution-plan.md；未推送 GitHub。

## 2026-12-20 · AI 维护知识模块（本地功能分支）

已实现独立知识模块、入口与动态目录、关键词搜索、8个完整MCP查阅/维护工具、独立模块权限、完整读取凭据、差异审批、幂等/版本冲突、AI目录整理及归档恢复、历史和加密备份。桌面复用现有紧凑模板，知识专用接入可用；模块授权不扩大资产或服务器权限。schema18，旧接入默认无知识权限。28项新增验收及全项目1033项检查通过，原生Core和真实界面/MCP闭环、既有三阶段UI回归通过。本机应用已更新重启，ASAR/签名/schema18完整性复核通过，升级前数据库与旧包归档已校验，临时展开包已清理；安装/回滚记录见execution-plan.md；未推送GitHub。[使用与限制](knowledge-modules.md)。

## 2026-12-20 · 知识模块二次验收

本地修复了组合提示误匹配、仅更新正文导致的元数据丢失、审批路径漂移及容量竞争、撤销读取再勾选时维护权限回弹、跨页面草稿丢失、外部更新未提示等问题。补充了知识工具分组及中英文说明。全项目 44 个测试文件共 1041 项通过，含 36 项知识测试。两个独立 SDK 客户端覆盖 8 个工具，macOS 原生及三阶段界面回归通过。修复版已归档为 arm64 测试 ZIP，未替换正在使用的应用，未推送 GitHub。当前原生验收使用隔离的合成数据，不包含真实项目长期使用效果。

### 2026-12-20 · 复测版已在本机生效

按后续要求完成 macOS arm64 本地替换与重启。应用签名、ASAR、数据库完整性和进程状态复核通过。旧应用和数据库快照已归档，仍使用 schema18。

### 2026-12-20 · 知识模块删除

桌面端支持确认删除使用中及已归档的知识模块，保留独立资产。新增并发变更检查、授权清理和事务回滚测试。1044 项测试及原生知识模块专项通过，已更新本机 arm64 应用并验证启动。实际删除测试使用隔离数据。

### 2026-12-20 · 智能体创建项目记忆

本地开发版新增第 9 个知识工具 create_module。接入编辑页单独控制新建权限，升级至 schema19 的旧接入默认关闭。新建、入口和创建接入的读写授权一起提交，保留桌面审批和全局控制。已通过 1048 项测试、macOS 原生内核及知识专项，本机 arm64 应用已替换。通过同一认证 MCP 接入完成项目记忆初始化及逐篇回读。旧客户端需重连以刷新工具列表。尚未发布到 GitHub。

### 2026-12-20 · 知识模块列表与双栏阅读

首页采用资产列表模板，搜索、状态筛选及每页 20 个模块。打开项目后显示标题目录树与阅读区。支持调整宽度、折叠多层目录、文件名自然排序、归档菜单、返回时恢复阅读位置。阅读位置仅保留当前解锁会话中的文档 ID 和滚动偏移。未修改存储结构、MCP 合约或接入授权。已在本机 arm64 安装并重启。

### 2026-12-21 · 复制接入任务

知识模块列表提供通用中英文任务卡，空列表可用，移除阅读页旧入口。任务卡指导智能体查重、初始化项目记忆并将持续维护区块合并到当前项目指令。按钮只复制文本，不自动运行任务或调整权限。详见[接入流程](knowledge-modules.md)。本机 arm64 已替换重启。目标智能体对实际项目指令的执行效果仍需在接入时核对。

### 2026-12-23 · 知识模块检索与局部维护研究

已整理 [Basic Memory 与 QMD 源码研究及原生复刻方案](research/knowledge-engine/README.md)。当前仍使用 schema19 与原有 9 个知识工具。章节编辑、混合召回、关系和模型均处于方案阶段。本轮仅以合成数据验证中文分词与内存向量扫描，尚未做模型或应用端到端验证。

[阶段 0 存储升级](research/knowledge-engine/storage-upgrade.md)已列入开发计划。100 个模块、1 万篇正文与 10 万个切片均为后续压测目标。现有容量限制、备份格式和应用行为保持不变，迁移、恢复及规模测试均待实施。

### 2026-12-23 · 知识模块 2.0 首批本地实现

开发工作树更新至 schema20。原 9 个知识工具保留，新增 recall_memory、get_module_section、edit_module_document。桌面可查看用量、检索正文和跳转命中行。加密备份沿用 v1，文件上限由 32 MiB 提至 64 MiB。仅以隔离合成数据验证，未替换安装包，未迁移用户库。

npm run check 通过 45 个测试文件共 1,062 项。macOS arm64 的 test:native 与知识专项 test:i18n-native 通过。原生通知测试报告系统通知未显示，未验证签名应用的通知可见性。独立容量实验与未完成项见[开发清单](research/knowledge-engine/development-checklist.md)。主库仍限制 2,000 项和 128 MiB，未发布。

### 2026-12-28 · 知识检索本机验收版

本机 arm64 已安装并重启，schema20 升级与完整性校验通过。已交付分范围的 Worker 检索、可选 Apple Natural Language 离线向量、模块内事实与引用、章节审批定位、容量与备份升级。默认关键词，设置中可切换模型。新建引用和事实写法见[知识模块指南](knowledge-modules.md#本地检索设置与引用)。v0.3.0 下载仍为既有版本。

完整检查 1,068 项通过，容量专项两项通过，隔离 Electron、MCP SDK、签名包迁移与回退演练通过。中文合成改写前五命中率从 30% 提至 72.5%，暂未达到默认启用及实验深度重排的门槛。Intel 转译只验证辅助程序，完整硬件与系统通知仍有待验收。见[测试记录](research/knowledge-engine/development-checklist.md#第二轮本机验收--2026-12-28)。

### 2026-12-28 · 项目记忆检索与工具刷新

开发分支支持按文档合并命中、附加章节跳转、中文问句排序和弱相关过滤。MCP 增加工具目录提示与可选变更通知。实测 54 道项目问题，默认模式首位目标文档从 39 篇次提升至 45 篇次，前五命中从 51 提升至 54。20 道无关问题中仍有 1 道误命中。见[评估范围](research/knowledge-engine/development-checklist.md#项目记忆实测与检索优化)。已验证新版隔离进程与 macOS 原生界面，当前运行包仍为上一版。

### 2026-12-28 · 检索优化版已安装

本机 arm64 应用已原位更新并重启，数据库和文档版本核对通过。已安装的 MCP 服务通过 SDK 工具刷新及 8 道项目检索回归。未发布 GitHub。回滚位置见[执行记录](execution-plan.md#2026-12-28--检索优化版本机替换)。

### 2026-12-29 · 默认词向量检索（仅开发分支）

「增强语义检索」默认开启，原有关键词偏好保留，旧句向量偏好按词向量读取。未修改本机安装包、实际配置或项目库。隔离桌面验证默认 MCP 自动检索、关闭后降级、重新开启及索引重建通过。同一批合成题中中文改写前五命中从 16/40 升至 30/40，仍低于 34/40 的目标。下一步优先验证跨项目检索质量和多接入排队，见[复刻方案复核](research/knowledge-engine/development-checklist.md#review-word-default)。

### 2026-12-29 · 知识检索、缓存与调度（开发分支）

完成技术词与正文证据排序、最多四范围内存缓存、按模块失效、增量词向量复用和双 Worker 轮转调度。系统设置显示缓存、运行与排队数量。固定中文改写题前五命中 39/40，新增两个合成项目留出题首条证据命中 23/24。macOS arm64 开发环境隔离回归通过，未替换本机安装包。详见[验收记录](research/knowledge-engine/development-checklist.md#search-cache-scheduling)。

### 2026-12-29 · 深度检索与 Token 对照（开发分支）

知识检索已支持自动精简与显式深度模式，共用本地索引、授权与版本校验。120 道合成 MCP 题新自动和深度均返回所需证据。实时本地模型 32 题两组均完成 31 道，旧自动完成 25 道。只比较共同成功任务，新自动比旧自动总用量少 18.96%，其中读取少 30.83%。全流程降幅仍低于 20% 目标。主文档和补充意见同时命中时仍可能多答。未替换本地应用或修改实际知识库。见[验收数据与局限](research/knowledge-engine/k17-acceptance.md)。

### 2026-12-29 · 知识目录复用与局部维护（开发分支）

目录支持按页校验，检索可区分主文档和补充来源，成功修改章节后可直接按新版定位回读。自动和深度均覆盖 120/120 道合成 MCP 题，最终实时读写均由 31/32 提高至 32/32。与上轮共同完成的 31 题相比，自动模型用量降低 21.19%，深度降低 21.25%。其中四道章节维护题分别降低 37.54% 和 37.93%。调用端需使用新参数。数据只代表本地受控样本，未替换安装包。见[测试范围与结果](research/knowledge-engine/k17-context.md)。

### 2026-12-29 · K17 本机安装与 MCP 回归

本机 macOS arm64 已更新并启动。原接入在 HostHarbor 项目记忆上完成 11 题对照，临时开启词向量后自动和深度模式均命中 8 道单主题首位和两道双主题的目标文档，未知标识返回空。共维护 8 处内容并回读通过。恢复本机原先关闭增强检索的设置后，细化恢复手册的章节标题和核对步骤，最终关键词回归同样通过 11 题。详情及回滚位置见[执行记录](execution-plan.md#2026-12-29--k17-本机替换与项目记忆验收)。本次未公开发布。

### 2026-12-29 · 本地开发批次回归

待提交快照通过类型检查、1,094 项常规测试和构建。容量、MCP SDK、macOS arm64 原生界面与权限、跨版本迁移及快照恢复专项通过。开发环境系统通知投递返回 failed，弹窗可见性仍待验收。详见[回归记录](execution-plan.md#2026-12-29--本地提交前回归)。版本保持 0.3.0，GitHub 交付留待发布批次。

### 2026-12-29 · 知识维护本地开发版

已实现健康检查、按分支的增量维护、四个 MCP 工具、双语任务卡及审批详情。见[使用说明](knowledge-modules.md#健康检查与-git-增量维护)。变更由项目智能体提交，桌面端按需检查和展示已保存进度，不会后台扫描仓库。隔离 SDK、Git、macOS arm64 原生界面和容量验收通过。开发环境系统通知投递仍返回 failed。未替换本地应用，未写入真实模块，未发布。

### 2026-12-29 · 知识维护版已在本机验证

本机 arm64 已替换为知识维护版，沿用 schema20。通过原授权的 MCP 在 HostHarbor 项目记忆上完成健康检查、来源绑定、分支核对与回读。首次由全量转增量存在重复提示，见[实机交接](execution-plan.md#2026-12-29--知识维护版实机交接)。本次仅覆盖知识维护分支打包时的工作区，未发布。

### 2026-12-29 · 桌面 SSH 终端（独立分支，未发布）

服务器行和终端页支持直接打开已核验的 SSH 连接，支持多标签、每页双窗格、搜索、字号调整、多行粘贴确认和手动重连。切页保留会话。应用锁定后清理。没有新增 MCP 工具。快照检查通过 1,099 项，跳过 2 项。macOS arm64 原生开发窗口在隔离回环 SSH 环境通过交互验收。未替换本机安装包，尚未覆盖真实远端全屏程序、Intel 实机及打包验收。

### 2026-12-29 · 终端补充验证

交互 SSH 长连接已启用保活，正常退出显示 Shell 退出码，粘贴含控制字符的文本需要确认。macOS arm64 隔离 Electron 窗口通过回环 SSH 运行本机 Vim，完成全屏编辑、退出、状态核对和重连。合成跳板机、带认证的 SOCKS5、MCP 接入隔离和服务器双语布局均通过。未访问外部服务器，未替换安装包。

### 2026-12-29 · 终端工作台界面

终端首页按名称、地址、账号、标签多词筛选，方向键选择并用回车连接。新建和分屏共用选择器。标签和窗格显示对应编号，活动窗格高亮，支持隐藏导航栏、前后查找、返回服务器页核对配置。底栏按实际连接数计数。macOS arm64 隔离原生窗口通过中英文交互回归。仅独立开发分支。

### 2026-12-29 · 合并版已在本机安装

本机 macOS arm64 当前应用为 d52119e，包含交互式终端、知识维护和按接入授权的局域网 MCP。已通过全量检查、原生分项和双语回归，数据库已从 schema20 升至 21，既有接入未自动启用局域网。旧版应用和升级前数据库已验证归档。重启后需解锁并手动开启本机 MCP。开发环境系统通知可见性仍待确认。版本保持 0.3.0，未公开发布，详见执行记录。

### 2026-12-29 · 本机终端和标签栏

从侧栏首次进入即打开本机登录 Shell。＋ 和 ⌘T 新开本机标签，SSH 按钮打开已有服务器选择器。从服务器页启动直接连接对应主机。标签栏取消编号与嵌套高亮，单窗格本机终端省去重复标题栏。关闭最后一个标签返回服务器页。macOS arm64 已通过隔离应用包原生交互回归，Intel 未实机验证。

### 2026-12-29 · 终端分屏选择（已验证，暂未安装）

左右、上下分屏及对应快捷键统一先选目标。选择器按最近访问、其余服务器、本机终端排列，最多展示五台最近使用的服务器，按 ID 去重。本机入口固定在服务器列表下方，支持搜索及方向键。首次打开、＋ 与 ⌘T 保持本机直达。

### 2026-12-29 · 智能体接入与批量授权（已验证，暂未安装）

接入列表沿用服务器页的紧凑搜索、筛选与分页尺寸，LAN 标记与名称同行，窄窗口使用带提示的操作图标。资产、知识模块可对当前筛选结果分别批量授权读取或读写。取消修改或维护保留读取，取消读取同步移除对应修改权限。新建权限和审批策略独立设置。

### 2026-12-29 · 工作区双语布局复查

审批与日志表格合并状态和审批结果，日期与时间分行，最小窗口可直接访问操作列。调整巡检筛选及表格、资产操作列、知识模块长名称、服务器与凭证提示、备份说明和英文计数。新增隔离 Electron 布局回归，覆盖中英文、两档窗口和 20 个视图。原生日期输入框沿用系统区域格式。本机应用未替换。

### 2026-12-29 · 统一审批中心与操作日志

审批中心用同一张表展示知识维护、资产写入、SSH 命令、文件操作和终端。待审批优先，全部、待审批、执行中可直接切换。日志展示已结束的记录，沿用各类记录的保留和清理规则。两个页面共用类型、来源、关键词、服务器、时间筛选及分页，日志另有结果筛选。写入审批保留变更对比，已结束的写入仅能查看详情。未更改现有授权、审批策略和数据库结构，未替换本机应用。

### 2026-12-29 · 发布前文档

中英文 README 已按公开 main 的 ecf5093 至本地 2e2019d 的差异更新，以模拟发布检查展示统一审批、交互终端和项目知识。插图与双语截图见 docs/images/workspace。公开下载仍指向 v0.3.0，新功能标为源码预览。

### 2026-12-29 · v0.4.0 发布候选

发布跟踪见 GitHub #7。应用、锁文件和 MCP 版本统一为 0.4.0。数据库 schema 21，升级前须保存对应旧版数据。中英文说明见 [v0.4.0](releases/v0.4.0.md)。

### 2026-12-29 · v0.4.0 已发布

[GitHub Release](https://github.com/haos666/hostharbor/releases/tag/v0.4.0) 已设为最新版。Intel 取自 [x64 构建](https://github.com/haos666/hostharbor/actions/runs/52500113494/job/162419564664)。Apple Silicon 取自同一源码树的本机 arm64 构建，本机完整检查和原生集成通过，两个额外容量测试通过。发布时 GitHub arm64 作业仍在排队。已确认磁盘映像、ZIP 完整性、版本号、主程序和终端组件架构以及公开文件摘要。安装包未使用 Developer ID 签名，未公证。

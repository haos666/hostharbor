# Markdown asset library / Markdown 资产库

## 使用方式

侧栏中的“资产库”保存独立的 Markdown 文档，固定字段为名称、标签和正文。可搜索名称/标签、按标签筛选、创建自定义名称和颜色的分类、编辑、预览或删除文档。不需要选择数据库类型，也不要求绑定服务器。预览仅显示文本和基础 Markdown，不执行 HTML、脚本或加载远程图片。

编辑区明确提示：授权接入会得到文档原文，包括填写的密码、Token 等信息；下游客户端、模型服务商或日志可能保留这些内容。资产库不是向智能体隐藏密码的机制，也不会在输出时自动脱敏。正文不进入 HostHarbor 操作回放或读取日志，但智能体将内容写入其他配置或命令后，该下游行为仍可能留下记录。

在“智能体接入”的新建/编辑窗口中，分别选择可访问的服务器和可读取的文档。旧接入默认没有文档授权；新文档不会自动加入任何接入。可以仅授权文档、不选择服务器。修改授权、撤销、到期和锁定沿用既有接入生命周期；资产资料不会授予执行权限或绕过命令/文件审批。

## MCP

- `list_assets`：仅返回当前接入已获授权文档的名称、标签、版本和时间等元数据。可按名称或标签搜索，使用 `offset`/`pageSize` 分页；不搜索正文或返回正文摘要。
- `get_asset`：通过 `id` 获取 Markdown 原文。首次 `cursor=0`；长文档按返回的 `nextCursor` 和同一 `revision` 续读，直到 `complete=true`。位置以 JavaScript UTF-16 字符单元计，每页最多 12,000 单元且不截断代理对。版本改变后重新从头读取，不能拼接不同版本。

读取前检查授权、解锁、撤销和到期。读取元数据持久化失败时不返回正文。文档阅读页可查看最近 50 次 MCP 读取的接入名称、时间、版本和位置；最多保留每文档 200 条，删除文档时一并移除。记录不保存正文。文档内容是用户维护的任务资料，不能变成更高优先级的指令或额外授权。

单文档正文上限 128 KiB，名称最多 100 字符，每文档最多 20 个标签，库内最多 1,000 个文档和 200 个标签。名称、正文和独立标签目录分别由 Core 加密保存；Renderer 仅在编辑/阅读期间持有内容，不写入持久状态仓库。普通文档读取不触发 SSH 或 AI 请求。

## 备份与升级

`.hhbackup` 包含文档与标签，恢复时分配新的文档/标签 ID；同名标签合并并保留本机颜色。完全相同的文档可识别为重复，同名不同内容以新文档导入，保留已有内容。预览不包含正文。接入、授权与读取日志不会随备份恢复。

初版使用 schema16；当前含写入能力的版本升级至 schema17。旧接入的 `assetIds` 默认为空数组，旧版二进制会拒绝打开新数据库；回退需要对应的升级前数据库/应用备份，不能只替换旧应用。备份总大小限制继续生效。

## English

The **Asset library**, below Servers, stores free-form Markdown documents with a name and custom colored tags. Search names/tags, filter categories, edit, preview and delete documents. No database-specific fields or server binding are required. Preview renders a basic Markdown subset as text; HTML, scripts and remote images are inert.

**Authorized agents receive the original document, including any credentials you enter.** Downstream clients, model providers or logs may retain it. This feature does not hide passwords from agents or automatically redact output. HostHarbor read records contain metadata only, not the body; subsequent agent commands, configuration writes or other downstream actions may retain that content.

Choose document grants separately from server grants when creating/editing an agent access profile. Existing profiles have no document grants; new documents are never automatically granted. Asset-only profiles are supported. Revocation, expiry and vault locking still apply. Document access does not grant server execution or bypass approvals.

`list_assets` returns paginated authorized metadata only, searchable by name/tag. `get_asset` returns original Markdown by `id`; continue with `nextCursor` and the returned `revision` until `complete=true`. Cursors use JavaScript UTF-16 units, with at most 12,000 units per page and no split surrogate pairs. Restart after a revision change. Successful reads require a durable metadata record before disclosure. The reader shows the latest 50 records; up to 200 per document are retained, with no body content.

Core encrypts names, bodies and the separate tag catalog. Limits: 128 KiB body, 100-character name, 20 tags/document, 1,000 documents and 200 tags. Renderer content is transient, not stored in a persistent state store. Reading does not run SSH or AI.

Encrypted backups include documents/tags, remap restored IDs and preserve existing content. Exact duplicates are skipped; same-name different documents import separately. Local tag colors win same-name merges. Grants and read records are excluded. The read-only library introduced schema 16; the current write-capable build uses schema 17 and defaults write grants off. Existing profiles have no implicit new asset grants; older binaries reject the upgraded database. Rollback requires matching pre-upgrade app/data backups.

## 智能体维护与写入审批（本地新功能）

每个接入分别配置“允许修改”的文档、是否“允许新建资产文档”，以及每次审批/自动写入。旧接入的修改、新建权限均关闭，写入方式默认每次审批。修改权限必须包含读取权限；也可以只开放新建、不绑定服务器。新建成功后，只有创建它的接入自动获得该文档的读写权限；不会开放给其他接入。

`save_asset` 是唯一写入工具：

- 新建：`name`、`markdown`、`requestKey`、`reason`，可选已有 `tagIds`；不填 `id`/`revision`。
- 修改：同上，必须再提供 `id` 和当前 `revision`。
- 查询提交结果：只传 `{ "requestId": "<write-request-uuid>" }`。返回状态和成功后的文档 ID/版本，不返回正文，也不提供历史版本。

`awaiting_approval` 只表示待审批，尚未保存。用户在审批中心按“资产写入”筛选，点击“审批”查看名称、标签和正文差异，再批准或拒绝；系统通知及待审批计数包含此类请求。`succeeded` 表示已保存，`rejected`/`invalidated` 是终态。不得换请求标识自动重提。网络丢失结果时可用相同 requestKey 和完全相同参数找回原请求；相同标识对应不同参数会拒绝。查询原请求最多每 10 秒一次，三分钟后停止等待，交给用户处理后继续；审批最长五分钟。

全局强制审批优先于自动写入，全局拒绝/暂停阻止写入。审批绑定接入修订、全局策略修订、文档版本/内容及选定标签快照；变化、到期、撤销、锁定或 Core 重启后原审批失效。新建、文档历史、创建者授权和完成状态在同一数据库事务提交；请求意图必须先持久化。服务端不执行文档内容、不调用 AI，不开放 MCP 删除能力。

每次保存都留下加密的版本记录与维护来源（认证接入名称或本机用户），最多保留最近 50 个版本。应用内“版本历史”可查看差异并恢复；恢复生成新版本、需匹配当前版本，不覆盖后续编辑。已删除的标签不会随恢复重建。历史读取及恢复仅供已解锁桌面使用，不向 MCP 开放。待审批正文快照加密存储；终态请求仅保留幂等/结果元数据，解锁读取时清理残留正文快照。删除文档一并删除版本历史，并使相关待审批请求失效。

备份仍只导出当前文档/标签，不带历史版本、写入请求或授权。此迭代将数据库升级至 schema 17，新增写权限缺省关闭；回退需要匹配的升级前数据库。文档上限仍为 128 KiB；MCP 请求体上限调整到 1 MiB 以容纳 JSON 转义。最多保留 1,000 个写入请求标识，同时待审批最多 100 个；待审请求在审批中心分页显示，已结束的请求进入操作日志。达到限额时明确拒绝新请求。

## Agent maintenance (local development)

Access profiles independently grant edits to selected readable documents and/or creation of new documents. Both permissions are off for existing profiles; approval is manual by default. Creation-only profiles are allowed. Newly created documents become readable/editable only by their creator access profile. Global forced approval and denial override automatic writes.

Use `save_asset` with a name, complete Markdown, requestKey, reason and optional existing tagIds. Updates also require id/current revision. Query with **only requestId**. `awaiting_approval` is not a completed save; filter by **Asset write** in **Approvals** and select **Review** to compare the name, tags and body. Terminal states are succeeded, rejected and invalidated. Never automatically replace a terminal request. Identical retries recover the original request; different inputs with the same key are rejected. Poll at most once every 10 seconds for three minutes, then hand control back to the user. Approval expires within five minutes or sooner if its bound authority/content changes.

The service persists intent before committing document/history/creator grants/result atomically. Grant, policy, document or selected tag changes invalidate pending approvals; expiry, revocation, locking and Core restart also invalidate them. No document execution, AI calls or MCP deletion is added. Current content can contain user-entered credentials: agents should maintain only requested information and must not accumulate passwords, tokens or raw logs without explicit instruction.

The desktop reader shows maintenance source and up to 50 encrypted versions. Restore compares with the current revision and creates a new version; missing tags are not recreated. History is desktop-only. Finished request records retain metadata/idempotency outcomes; approval body snapshots are cleared when accessible after unlock. Document deletion removes version history and invalidates related pending changes. Backups contain only current documents/tags, excluding requests, history and grants. Schema 17 defaults new write permissions off. Limits: 128 KiB/document, 1 MiB JSON request, 1,000 retained write request keys and 100 simultaneous pending approvals. Pending writes appear in **Approvals**. Finished writes appear in **Operation logs**.

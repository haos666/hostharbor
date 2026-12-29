![HostHarbor](docs/images/workspace/harbor.svg)

<div align="center">

**让 AI 智能体访问指定服务器，SSH 私钥留在自己的 Mac 上。**

[English](README.md) · [下载 macOS 版](#下载-macos-版) · [接入智能体](#接入智能体) · [安全说明](SECURITY.md) · [更新记录](CHANGELOG.md)

</div>

HostHarbor 是一款面向个人服务器管理的桌面应用。通过 MCP，你可以给每个智能体分配独立的访问令牌，指定它能用哪些服务器、能读写哪些文档，以及哪些操作需要你确认。需要亲自核实时，打开终端就能连到同一台服务器。

> **新版源码预览** · 以下截图来自当前源码，使用虚构项目和模拟数据。[v0.3.0 安装包](https://github.com/haos666/hostharbor/releases/tag/v0.3.0)尚未包含交互终端、知识模块、资产库、统一审批队列和局域网接入。想体验这些功能，请[从源码运行](#从源码运行)。

## 让智能体做一次发布前检查

假设你准备发布新版本。给智能体授权预发布服务器和项目发布手册，生产服务器留在授权范围之外。接着，可以把这段任务交给它。

> 先读发布手册，再核对预发布环境的版本。按检查项列出通过、失败和无法确认的结果，每项附上依据。手册有过时的地方就提交修改建议。这次不要部署或重启服务。

任务描述告诉智能体要做什么。实际能访问哪些资源、哪些动作必须由你确认，取决于接入授权和审批策略。

### 在一张表里处理审批

**审批中心**把等你确认的请求排在执行中的任务前面。可以按类型或接入来源筛选。点开命令，核对执行目标和参数。点开知识维护或资产写入，逐行查看修改前后的差异。结束的请求进入**操作日志**，已保留的命令输出可以回放。

![审批中心将两条文档变更请求排在两个运行中的 SSH 会话之前](docs/images/workspace/zh-CN-queue.png)

### 打开终端，自己核对现场

点开**终端**就能使用本机登录 Shell。点 **SSH** 选择已保存的服务器，左右或上下分屏时也可以分别选择最近访问的主机。图中左侧核对版本和服务状态，右侧同步观察 API 请求日志。

![分屏终端左侧显示模拟的发布检查结果，右侧显示 API 日志](docs/images/workspace/zh-CN-terminal.png)

交互终端仅供桌面用户操作。MCP 客户端无法向你的会话输入内容。HostHarbor 只记录会话元数据，Shell 本身可能保留命令历史。

### 让下次会话接着用这次的结论

把发布流程放进**知识模块**。智能体可以检索相关章节、沿引用核对依据，再提交局部修改。代码有变化时，它还可以在获授权的项目目录里核对 Git 变更，找出需要复查的文档。检索默认使用 macOS 本地词向量增强匹配，模型不可用时回退到关键词。

![知识模块中的项目目录和发布手册，包含就绪检查、延迟观察与结果记录](docs/images/workspace/zh-CN-memory.png)

| 想让智能体使用什么 | 放在哪里 | 如何授权 |
| --- | --- | --- |
| 项目决策、操作手册、相互引用的依据 | [知识模块](docs/knowledge-modules.md) | 分别设置读取、维护和新建权限。使用「复制接入任务」把已有项目接入知识模块。 |
| 多个项目通用的检查清单或参考资料 | [资产库](docs/asset-library.md) | 按 Markdown 文档授予读写权限，审阅差异，必要时恢复历史版本。 |
| 一台或一组服务器 | [智能体接入](docs/mcp.md) | 为每个接入指定服务器、有效期和[审批策略](docs/channel-approval.md)。 |

只需要查资料时，可以不给智能体授权任何服务器。**智能体能读到已授权资产的完整原文**，包括写在里面的敏感信息。SSH 密码和私钥请放在「凭证」中。

## 下载 macOS 版

| Mac 类型 | v0.3.0 安装包 |
| --- | --- |
| Apple Silicon（M 系列） | [下载 arm64 DMG](https://github.com/haos666/hostharbor/releases/download/v0.3.0/HostHarbor-0.3.0-mac-arm64.dmg) |
| Intel | [下载 x64 DMG](https://github.com/haos666/hostharbor/releases/download/v0.3.0/HostHarbor-0.3.0-mac-x64.dmg) |

[发布页](https://github.com/haos666/hostharbor/releases/tag/v0.3.0)同时提供 ZIP 和 SHA-256 校验文件。安装包尚未完成 Developer ID 签名和公证，请先核对来源与校验值，保持 Gatekeeper 开启。Windows 版暂未发布。内置诊断主要面向 Linux 服务器。

**从 v0.3.0 升级前**，请退出应用，妥善保存完整的应用数据目录副本。当前源码会将数据库从 schema 15 升至 21，回退旧版时需要与之匹配的升级前数据。[加密备份 `.hhbackup`](docs/backup.md)不含接入授权、令牌和操作历史，无法用于完整回退。升级后请重新连接 MCP 客户端以刷新工具列表。

## 接入智能体

1. 设置解锁密码和恢复码，将恢复码单独保存。
2. 添加凭证和服务器，测试连接。首次信任主机前，通过独立渠道核对主机指纹。
3. 打开「智能体接入 → 创建接入」，只选择任务需要的资源，设置有效期以及命令和文件传输的审批策略。
4. 开启本地 MCP 服务，将安装配置复制到支持 **Streamable HTTP** 和自定义请求头的客户端。配置包含访问令牌，请妥善保管。
5. 先让智能体列出它能访问的服务器，核对范围后再交给它执行任务。

默认仅监听本机。新版源码支持局域网接入，需要在启动服务时开启监听，并为指定接入单独授权。HTTP 会明文传输令牌和内容，仅适用于可信的私有 IPv4 网络。[查看 MCP 配置与权限说明](docs/mcp.md)

## 日常服务器管理

- **管理连接。** 用[标签](docs/server-tags.md)筛选服务器，最多固定四个快捷分类。支持直连、[SSH 跳板](docs/ssh-routing.md)和[共享 SOCKS5 代理](docs/shared-proxies.md)，也可以单独配置 [sudo 提权](docs/sudo-elevation.md)。
- **传输文件。** 通过 [SFTP](docs/file-transfers.md) 浏览远端目录元数据、上传或下载单个文件，支持大小限制、进度显示和可选的读回校验。
- **执行巡检。** 按版本化清单检查服务器，查看异常项的操作依据，导出 Markdown、Word 或离线 HTML 报告。[巡检指南](docs/inspections.md)

<details>
<summary>预览离线巡检仪表盘</summary>

![使用模拟服务器指标的离线巡检仪表盘](resources/report-previews/aurora.jpg)

</details>

## 隐私与使用边界

SSH 凭证和 API Key 在本机加密保存，部分元数据仍为明文。智能体能看到已授权的操作输出，其中可能包含敏感信息。内置 [AI 服务](docs/ai-settings.md)按需配置。启动 [AI 服务器调查](docs/server-dossier.md)会将筛选和过滤后的数据发往你配置的服务，过滤可能遗漏敏感内容。

命令拥有远端账号的权限。审批规则和 AI 建议无法保证任意命令只读，宽松策略可能允许命令直接执行。断开 SSH 无法证明远端进程已停止，重试前请先确认状态。本地记录可能被修改，加密也无法防御所有以同一用户身份运行的恶意程序。[安全说明](SECURITY.md)

## 从源码运行

需要 macOS、npm 和 Node.js `^24.15.0 || >=26.0.0`。在要体验的源码版本根目录运行以下命令。

```sh
npm ci
npm run dev
```

运行 `npm run check` 完成类型检查、测试和构建，再用 `npm run test:native` 验证桌面集成。在 Apple Silicon 上运行 `npm run dist:mac:arm64` 打包，Intel 上使用 `npm run dist:mac:x64`。

[贡献指南](CONTRIBUTING.md) · [架构说明](docs/architecture.md) · [v0.3.0 发布说明](docs/releases/v0.3.0.md)

## 致谢与开源协议

感谢 Electron 和 React 社区提供桌面与界面基础，感谢 xterm.js、node-pty 和 ssh2 的维护者让本机与远端终端共用一套操作体验。智能体接入使用 MCP TypeScript SDK。

采用 [Apache-2.0](LICENSE)。依赖组件保留各自许可证，详见[第三方声明](THIRD_PARTY_NOTICES.md)。许可证不授予 HostHarbor 商标权利。

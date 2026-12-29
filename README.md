![HostHarbor](docs/images/workspace/harbor.svg)

<div align="center">

**Give AI agents access to the servers they need. Keep SSH keys on your Mac.**

[简体中文](README.zh-CN.md) · [Download for macOS](#download-for-macos) · [Connect an agent](#connect-an-agent) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

</div>

HostHarbor is a desktop app for managing your own servers with AI agents over MCP. Give each agent a separate token, choose which servers and documents it can use, and decide which actions need your approval. You can open a terminal alongside the agent’s work and review the results in one place.

> **Source preview** · The screenshots below show the current source with fictional project data. The [v0.3.0 downloads](https://github.com/haos666/hostharbor/releases/tag/v0.3.0) predate the interactive terminal, project memory, asset library, unified queue and LAN access. [Build from source](#build-from-source) to try them.

## A release check, from request to review

Suppose a release is ready for staging. Give the agent access to the staging server and the project’s release guide. Leave production out of its profile. Here’s a first task you can give it.

> Read the release guide. Check the staging build and report which checks passed, failed or could not be verified. Cite the evidence for each result. If the guide is outdated, propose a correction. Do not deploy or restart anything.

The profile and approval policy enforce the access limits. The prompt describes the task.

### Review requests in one queue

**Approvals** puts requests waiting for you above work already in progress. Filter by type or source to find a particular agent. Open a command to inspect its target and arguments, or a proposed document edit to compare the changes. Finished requests move to **Operation logs**, where you can replay retained command output.

![Two document changes awaiting review above two running SSH sessions in Approvals](docs/images/workspace/en-queue.png)

### Check the same server yourself

**Terminal** opens your local login shell. Choose **SSH** to use a saved server, or split the view and pick a recent host for each pane. Here, the left pane shows a release check while the right follows the API log.

![Two panes in the desktop terminal showing sample release checks and API traffic](docs/images/workspace/en-terminal.png)

The interactive terminal is for desktop users. MCP clients cannot type into your sessions. HostHarbor records session metadata only. Your shell may keep its own history.

### Give the next session a starting point

Keep the release process in **Knowledge**. An agent can retrieve a relevant section, follow references and propose an edit. When code changes, the agent can use Git changes from its authorized workspace to identify documents worth reviewing. Search uses local macOS word vectors when available and falls back to keywords.

![Project directory and a release guide covering readiness, latency and evidence](docs/images/workspace/en-memory.png)

| What you want to share | Where it belongs | What you control |
| --- | --- | --- |
| Project decisions, runbooks and linked evidence | [Knowledge modules](docs/knowledge-modules.md) | Read, maintain and create modules independently. Use **Copy setup task** to connect an existing project. |
| A checklist or reference shared across projects | [Asset library](docs/asset-library.md) | Grant access to individual Markdown documents, review edits and restore previous versions. |
| A server or a group of hosts | [Agent access](docs/mcp.md) | Choose hosts, expiry and [approval rules](docs/channel-approval.md) per profile. |

A document-only profile works without a server. **Agents receive the full text of authorized assets**, including any secrets you put there. Keep SSH passwords and private keys in Credentials.

## Download for macOS

| Mac | v0.3.0 installer |
| --- | --- |
| Apple Silicon (M series) | [Download arm64 DMG](https://github.com/haos666/hostharbor/releases/download/v0.3.0/HostHarbor-0.3.0-mac-arm64.dmg) |
| Intel | [Download x64 DMG](https://github.com/haos666/hostharbor/releases/download/v0.3.0/HostHarbor-0.3.0-mac-x64.dmg) |

The [release page](https://github.com/haos666/hostharbor/releases/tag/v0.3.0) includes ZIP files and SHA-256 checksums. These builds lack Developer ID signing and notarization. Verify the source and checksum before opening. Keep Gatekeeper enabled. Windows packages are pending. Built-in diagnostics primarily target Linux hosts.

**Upgrading from v0.3.0?** Quit the app and keep a protected copy of the entire application data directory before running this source. The database migrates from schema 15 to 21. Rolling back requires the matching pre-upgrade data. A [password-encrypted `.hhbackup`](docs/backup.md) omits access grants, tokens and activity history. Reconnect MCP clients to load the updated tools.

## Connect an agent

1. Set an unlock password and a recovery code. Store the code separately.
2. Add a credential and a server. Test the connection and verify the host fingerprint through an independent channel before trusting it.
3. Open **Agent access → Create access**. Select just the resources the agent needs, set an expiry and choose when commands and transfers require approval.
4. Start the local MCP service. Copy the installation configuration into a client that supports **Streamable HTTP** and custom headers. The configuration contains a bearer token. Keep it private.
5. Ask the agent to list its authorized servers. Check the result against the profile before requesting a command.

The listener defaults to loopback. In the source preview, LAN access requires both a startup option and permission on each profile. HTTP carries tokens and content in cleartext. Use this only on a trusted private IPv4 network. [MCP setup and permissions](docs/mcp.md)

## More ways to work

- **Organize servers.** Filter by [tags](docs/server-tags.md), pin up to four shortcuts, and connect directly, through a [jump host](docs/ssh-routing.md) or a [shared SOCKS5 proxy](docs/shared-proxies.md). Configure [sudo](docs/sudo-elevation.md) separately.
- **Move files.** Browse remote metadata and transfer individual files over [SFTP](docs/file-transfers.md) with size limits, progress and optional read-back verification.
- **Run inspections.** Review a versioned checklist, inspect the evidence behind a finding and export a report to Markdown, Word or offline HTML. [Inspection guide](docs/inspections.md)

<details>
<summary>Preview an offline inspection dashboard</summary>

![Offline inspection dashboard with synthetic host metrics](resources/report-previews/aurora-en.jpg)

</details>

## Privacy and limits

SSH credentials and API keys are encrypted locally. Some metadata remains in plaintext. Agents can see authorized output, which may contain sensitive data. The built-in [AI provider](docs/ai-settings.md) is optional. AI-assisted [server discovery](docs/server-dossier.md) sends selected, filtered data to your configured provider. Filtering can miss secrets.

Commands run with the remote account’s privileges. Approval rules and AI suggestions cannot guarantee a command is read-only. Permissive policies may allow execution without a prompt. Disconnecting SSH does not confirm a remote process stopped. Check its state before retrying. Local records can be altered, and encryption cannot prevent every attack by a process running as your user. [Security model](SECURITY.md)

## Build from source

Use macOS, npm and Node.js `^24.15.0 || >=26.0.0`. Run from a checkout of the source you want to try.

```sh
npm ci
npm run dev
```

Run `npm run check` for type checking, tests and a build, then `npm run test:native` for desktop integration tests. Build locally with `npm run dist:mac:arm64` on Apple Silicon or `npm run dist:mac:x64` on Intel.

[Contributing](CONTRIBUTING.md) · [Architecture](docs/architecture.md) · [v0.3.0 release notes](docs/releases/v0.3.0.md)

## Acknowledgments and license

Thanks to the maintainers of Electron and React for the desktop foundation, to xterm.js, node-pty and ssh2 for the local and remote terminal experience, and to the MCP TypeScript SDK contributors for agent connectivity.

[Apache-2.0](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md). Dependencies retain their own licenses. The license grants no rights to HostHarbor trademarks.

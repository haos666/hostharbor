# Public product images

Screenshots are captured from isolated macOS test instances using synthetic servers and disposable data, never from a production credential vault.

- `servers.png`: v0.3.0 synthetic server management view with configurable quick tag filters.
- `approvals.png`: v0.3.0 per-access policy view with no production grants.
- `tag-settings.zh-CN.png`: synthetic Chinese tag manager showing the four-tab limit.
- `social-preview.svg` / `.png`: generated from the existing HostHarbor vector brand assets by `scripts/build-social-preview.mjs`.

Source assets remain in `resources/branding/`. Screenshots show the interface, not proof of a real connection or a security guarantee.

## Current source preview

- `workspace/harbor.svg` is original vector artwork using the repository lockup. Regenerate it with `node scripts/build-readme-banner.mjs`.
- `workspace/{en,zh-CN}-queue.png` shows two pending document changes and two desktop sessions in the unified queue.
- `workspace/{en,zh-CN}-terminal.png` shows a local, disposable SSH test server streaming scripted release checks and log lines. The output is illustrative.
- `workspace/{en,zh-CN}-memory.png` shows a fictional release guide in the knowledge reader.

All six desktop captures use the UI from 2e2019d, an isolated application data directory and the same fictional Atlas project. The agent and SSH fixtures ran on loopback. No production vault was used.

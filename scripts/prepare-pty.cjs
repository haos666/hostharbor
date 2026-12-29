// npm ships the macOS prebuilt helper without its executable bit.
if (process.platform === 'darwin') {
  const fs = require('node:fs')
  const root = require('node:path').dirname(require.resolve('node-pty/package.json'))
  for (const arch of ['arm64', 'x64']) {
    const file = root + '/prebuilds/darwin-' + arch + '/spawn-helper'
    if (fs.existsSync(file)) fs.chmodSync(file, 0o755)
  }
}

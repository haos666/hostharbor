// Runs inside the isolated i18n smoke harness. Never use saved connections.
module.exports = async function verifyTerminal({ window, evaluate, wait, click, screenshot, pause }) {
  const { Server, utils } = require('ssh2')
  const assert = require('node:assert/strict')
  const connections = new Set()
  let shells = 0, vim, interrupted = false
  const password = require('node:crypto').randomBytes(24).toString('hex')
  const key = (keyCode, modifiers = []) => {
    for (const type of ['keyDown', 'keyUp']) window.webContents.sendInputEvent({ type, keyCode, modifiers })
  }
  const server = new Server({ hostKeys: [utils.generateKeyPairSync('ecdsa', { bits: 256 }).private] }, client => {
    connections.add(client)
    client.on('error', () => {})
    client.on('close', () => connections.delete(client))
    client.on('authentication', ctx => ctx.method === 'password' && ctx.password === password ? ctx.accept() : ctx.reject())
    client.on('session', accept => {
      const session = accept()
      session.on('pty', ok => ok())
      session.on('shell', ok => {
        const stream = ok()
        shells++
        stream.on('error', () => {})
        if (shells === 4) {
          // A real alternate-screen application with no user config, files or shell.
          vim = require('node:child_process').spawn('/usr/bin/python3', [
            '-I', '-c', `import os, pty, select, sys
pid, fd = pty.fork()
if not pid:
    os.execv(sys.argv[1], sys.argv[1:])
while True:
    done, status = os.waitpid(pid, os.WNOHANG)
    if done:
        sys.exit(os.waitstatus_to_exitcode(status))
    for source in select.select([0, fd], [], [], 0.1)[0]:
        data = os.read(source, 4096)
        if data:
            os.write(fd if source == 0 else 1, data)
        elif source == 0:
            sys.exit(1)`,
            '/usr/bin/vim', '-Z', '-Nu', 'NONE', '-i', 'NONE', '-n', '-X',
            '-c', 'set noswapfile', '-c', 'call setline(1, "fixture-vim")'
          ], { env: { PATH: '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8', LINES: '24', COLUMNS: '80' } })
          vim.stdin.on('error', () => {})
          stream.pipe(vim.stdin)
          vim.stdout.pipe(stream, { end: false })
          vim.once('close', code => { if (!stream.destroyed) { stream.exit(code ?? 1); stream.end(); stream.close() } })
          return
        }
        stream.write('synthetic-' + shells + ' $ ')
        stream.on('data', data => {
          if (data.includes(3)) interrupted = true
          stream.write(data)
        })
      })
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    window.setContentSize(960, 650)
    await evaluate(`(async () => {
      const api = window.hostharbor
      const credential = await api.saveCredential({ name: 'Fixture', kind: 'password', password: ${JSON.stringify(password)} })
      const saved = await api.saveServer({ name: 'Synthetic SSH', host: '127.0.0.1', username: 'fixture', port: ${server.address().port}, credentialId: credential.value.id })
      const test = await api.testConnection(saved.value.id)
      await api.trustHost(test.value.challengeId)
    })()`)
    await wait(`!!document.querySelector('.server-row-actions button[title="New SSH terminal"]')`)
    await screenshot('terminal-server')
    await evaluate(`document.querySelector('.server-row-actions button[title="New SSH terminal"]').click()`)
    await wait(`document.querySelector('.xterm-rows')?.textContent.includes('synthetic-1')`)
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.xterm-rows span')).whiteSpace`), 'pre')
    await window.webContents.insertText('echo 你好')
    await wait(`document.querySelector('.xterm-rows')?.textContent.includes('你好')`)
    await evaluate(`(() => {
      const data = new DataTransfer()
      data.setData('text/plain', 'synthetic-one\\nsynthetic-two')
      document.querySelector('.xterm-helper-textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })()`)
    await wait(`!!document.querySelector('.pty-notice')`)
    await click('Cancel', '.pty-notice button')
    assert.equal(await evaluate(`document.querySelector('.xterm-rows').textContent.includes('synthetic-one')`), false)
    await click('Servers', 'aside nav button')
    await click('Terminal', 'aside nav button')
    await wait(`document.querySelector('.xterm-rows')?.textContent.includes('你好')`)
    await evaluate(`document.querySelector('button[title="Split left and right"]').click()`)
    await wait(`!!document.querySelector('.pty-servers button')`)
    await evaluate(`document.querySelector('.pty-servers button').click()`)
    await wait(`document.querySelectorAll('.pty-bar .connected').length===2`)
    assert.equal(shells, 2)
    await screenshot('terminal-split')
    await evaluate(`document.querySelector('.pty-toolbar button[title="New SSH terminal"]').click()`)
    await wait(`!!document.querySelector('.pty-servers button')`)
    await evaluate(`document.querySelector('.pty-servers button').click()`)
    await wait(`document.querySelectorAll('.pty-bar .connected').length===3`)
    await evaluate(`document.querySelector('.pty-body:not([hidden]) .pty-bar button[title="Close"]').click()`)
    await wait(`document.querySelectorAll('.pty-bar .connected').length===2`)
    await evaluate(`document.querySelector('.pty-pane .pty-bar button[title="Close"]').click()`)
    await wait(`document.querySelectorAll('.pty-bar .connected').length===1`)
    await pause(200)
    assert.equal(shells, 3)
    window.focus()
    await wait(`document.activeElement?.classList.contains('xterm-helper-textarea')`)
    key('C', ['control'])
    await pause(200)
    assert.equal(interrupted, true)
    key('F', ['meta'])
    await wait(`!!document.querySelector('.pty-find input')`)
    key('Escape')
    await wait(`!document.querySelector('.pty-find')`)
    for (const client of connections) client.end()
    await wait(`!!document.querySelector('.pty-bar .closed')`)
    await pause(400)
    assert.equal(shells, 3)
    await click('Reconnect', '.pty-notice button')
    await wait(`document.querySelector('.xterm-rows')?.textContent.includes('fixture-vim')`).catch(async error => {
      await screenshot('terminal-vim-failure')
      throw error
    })
    await window.webContents.insertText('iVIM-EDIT')
    await wait(`document.querySelector('.xterm-rows')?.textContent.includes('VIM-EDITfixture-vim')`)
    await screenshot('terminal-vim')
    key('Escape')
    await pause(150)
    await window.webContents.insertText(':q!')
    await wait(`document.querySelector('.xterm-rows').textContent.includes(':q!')`)
    key('Return')
    await wait(`!!document.querySelector('.pty-bar .closed')`).catch(error => {
      console.log('Vim exit', vim.exitCode)
      throw error
    })
    assert.equal(vim.exitCode, 0)
    await wait(`document.querySelector('.pty-notice').textContent.includes('Shell exited with code 0')`)
    await wait(`window.hostharbor.queryHistory({}).then(r => r.value.operations.some(op =>
      op.desktopTerminal && op.state === 'succeeded' && op.exitCode === 0 && op.outputBytes === 0))`)
    await click('Reconnect', '.pty-notice button')
    await wait(`document.querySelector('.xterm-rows')?.textContent.includes('synthetic-5')`)
    assert.equal(await evaluate(`document.querySelector('.xterm-rows').textContent.includes('VIM-EDIT')`), false)
    key('D', ['meta', 'shift'])
    await wait(`document.querySelectorAll('.pty-bar .connected').length===2`)
    await wait(`document.querySelectorAll('.pty-pane')[1].getBoundingClientRect().top > document.querySelector('.pty-pane').getBoundingClientRect().top`)
    key('W', ['meta'])
    await wait(`document.querySelectorAll('.pty-bar .connected').length===1`)
    await evaluate(`window.hostharbor.lockVault()`)
    await wait(`!document.querySelector('.xterm') && !!document.querySelector('.locked-page')`)
    await pause(250)
    assert.equal(connections.size, 0)
    console.log('PASS: isolated SSH PTY, Unicode input, Vim editing and exit, shortcuts, reconnect, navigation, split, tabs, desktop lock')
  } finally {
    for (const client of connections) client.end()
    if (vim && vim.exitCode === null) vim.kill()
    server.close()
  }
}

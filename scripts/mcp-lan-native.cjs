const assert = require('node:assert/strict')

module.exports = async function verifyLan({ evaluate, wait, click, window, screenshot }) {
  const ssh = require('ssh2')
  const server = new ssh.Server({hostKeys: [ssh.utils.generateKeyPairSync('ecdsa', {bits: 256}).private]}, client => {
    client.on('error', () => {}).on('authentication', context => context.accept())
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const serverId = await evaluate(`(async () => {
    const api = window.hostharbor
    const credential = await api.saveCredential({ name: 'Synthetic fixture', kind: 'password', password: 'synthetic-only' })
    const server = await api.saveServer({ name: 'Synthetic target', host: '127.0.0.1', username: 'fixture', port: ${server.address().port}, credentialId: credential.value.id })
    const challenge = await api.testConnection(server.value.id)
    if (challenge.value.status !== 'host-key-required' || !(await api.trustHost(challenge.value.challengeId)).ok) throw Error('Synthetic verification failed')
    return server.value.id
  })()`).finally(() => server.close())
  await click('Agent access', 'aside nav button')
  await wait(`!!document.querySelector('.mcp-bind input')`)
  assert.equal(await evaluate(`document.querySelector('.mcp-bind input').checked`), false)
  async function aligned(stopped) {
    const result = await evaluate(`(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect()
      const center = rect => rect.y + rect.height / 2
      const card = box('.mcp-service'), info = box('.mcp-service-info'), button = box('.mcp-service-actions button')
      if (card.height > 90 || Math.abs(center(info) - center(button)) > 1 || info.right >= button.left) return 'service alignment'
      if (${stopped}) {
        const input = box('.mcp-bind input'), label = box('.mcp-bind span')
        if (input.width > 18 || input.right >= label.left || label.right >= button.left || input.left <= info.right ||
            Math.abs(center(input) - center(label)) > 1 || Math.abs(center(label) - center(button)) > 1) return 'LAN option alignment'
      }
      return 'ok'
    })()`)
    assert.equal(result, 'ok')
  }
  for (const [width, height, lang] of [[1240, 840, 'zh-CN'], [960, 650, 'zh-CN'], [960, 650, 'en']]) {
    window.setContentSize(width, height)
    await evaluate(`window.hostharbor.saveLanguage('${lang}')`)
    await wait(`document.documentElement.lang === '${lang}' && window.innerWidth === ${width}`)
    await aligned(true)
    await screenshot('mcp-stopped-' + lang + '-' + width)
  }
  await click('Start service', '.mcp-service button')
  await wait(`!!document.querySelector('.mcp-dot.on')`)
  await aligned(false)
  assert.equal(await evaluate(`window.hostharbor.mcpStatus().then(r => !!r.value.lanUrls)`), false)
  await screenshot('mcp-local-running')
  await click('Stop service', '.mcp-service button')
  await wait(`!!document.querySelector('.mcp-bind input')`)
  await evaluate(`document.querySelector('.mcp-bind span').click()`)
  await wait(`document.querySelector('.mcp-bind input').checked && !!document.querySelector('.asset-exposure-warning')`)
  await aligned(true)
  await screenshot('mcp-lan-selected')
  await click('Start service', '.mcp-service button')
  await wait(`document.querySelector('.mcp-service').innerText.includes('LAN service running')`)
  await click('Create access')
  await wait(`!!document.querySelector('.profile-server-results input')`)
  assert.equal(await evaluate(`document.querySelector('[name=allowLan]').checked`), false)
  await evaluate(`document.querySelector('.profile-editor [name=name]').value='Synthetic origin';
    document.querySelector('[name=allowLan]').click(); document.querySelector('.profile-server-results input').click()`)
  await click('Create access', '.profile-editor button')
  await wait(`!!document.querySelector('#token-title')`)
  const token = await evaluate(`document.querySelector('dialog[aria-labelledby=token-title] input').value`)
  await click('Saved')
  assert.equal(await evaluate(`window.hostharbor.listProfiles().then(r => r.value[0].allowLan)`), true)
  const { url, lanUrls } = await evaluate(`window.hostharbor.mcpStatus().then(r => r.value)`)
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js')
  const client = new Client({ name: 'Untrusted name', version: '1' })
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(lanUrls[0] ?? url), { requestInit: { headers: { Authorization: 'Bearer ' + token } } }))
    const result = await client.callTool({ name: 'start_command', arguments: { serverId, requestKey: 'synthetic-lan-source', command: 'pwd', cwd: '/' } })
    const operation = JSON.parse(result.content[0].text)
    assert.equal(operation.state, 'awaiting_approval')
    for (const page of ['Approvals', 'Operation logs']) {
      await click(page, 'aside nav button')
      await wait(`document.querySelector('.operation-query-table th:nth-child(4)')?.textContent === 'Source' &&
        document.querySelector('.operation-query-table td:nth-child(4)')?.innerText === 'Synthetic origin'`)
      if (page === 'Approvals') {
        assert.equal(await evaluate(`window.hostharbor.decideOperation({id:${JSON.stringify(operation.id)},approve:false}).then(r=>r.ok)`), true)
      }
    }
    console.log('PASS: per-profile LAN grant and authenticated source in approvals and logs via', lanUrls.length ? 'private IPv4' : 'loopback')
  } finally {
    await client.close()
    await evaluate(`window.hostharbor.stopMcp()`)
  }
}

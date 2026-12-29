const assert = require('node:assert/strict')

// Runs against the native harness's isolated vault. No real profiles or servers.
module.exports = async function verifyProfile({ evaluate, wait, click, window, screenshot }) {
  await evaluate(`(async () => {
    const api = window.hostharbor
    const ok = r => { if (!r.ok) throw Error(r.error.code); return r.value }
    const ids = []
    for (const key of ['Alpha','Beta','Gamma']) {
      ok(await api.saveAsset({ name: 'Fixture ' + key, markdown: 'Test', tagIds: [] }))
      ok(await api.knowledge({ action: 'saveModule', payload: {
        name: 'Module ' + key, description: 'Test', aliases: [], assetIds: [], workspace: '', repository: '', archived: false
      }}))
    }
    const assets = ok(await api.queryAssets({})).documents
    for (const [i,name] of ['Studio','Review','Automation with a very long name'].entries()) {
      ok(await api.createProfile({name, allowLan:i!==1, serverIds:[], assetIds:[assets[i].id], mode:'policy', expiresAt:null}))
    }
  })()`)
  await click('Agent access', 'aside nav button')
  await wait(`document.querySelectorAll('.profile-table tbody tr').length===3`)
  for (const [width, height, lang] of [[1240,840,'en'],[960,650,'en'],[960,650,'zh-CN'],[1240,840,'zh-CN']]) {
    window.setContentSize(width,height)
    await evaluate(`window.hostharbor.saveLanguage('${lang}')`)
    await wait(`document.documentElement.lang === '${lang}' && window.innerWidth === ${width}`)
    await screenshot('profiles-' + lang + '-' + width)
    const layout = await evaluate(`(() => {
      const all = s => [...document.querySelectorAll(s)]
      const fits = el => el.scrollWidth <= el.clientWidth + 1
      return {
        controls: all('.profile-list-filters .credential-search,.profile-list-filters select,.profile-pagination select').map(e => e.offsetHeight),
        rows: all('.profile-table tbody tr').map(e => e.offsetHeight),
        fits: all('.profile-list-actions,.profile-table-scroll,.profile-name').every(fits),
        badges: all('.profile-lan').length
      }
    })()`)
    assert.deepEqual(layout.controls,[32,32,32])
    assert.equal(new Set(layout.rows).size,1)
    assert.equal(layout.badges,2)
    assert.ok(layout.fits,lang + ' ' + width + ' profile overflow')
  }
  await evaluate(`document.querySelector('.profile-list-actions button').click()`)
  await wait(`document.querySelectorAll('.asset-grant-row').length===6`)
  for (const scope of ['.asset-grants','.knowledge-grants']) {
    const press = cls => evaluate(`document.querySelector('${scope} .${cls}').click()`)
    const counts = () => evaluate(`['.asset-grant-row label:first-child input:checked','.asset-edit-grant input:checked','.asset-create-grant input:checked']
      .map(selector=>document.querySelector('${scope}').querySelectorAll(selector).length)`)
    const filter = value => evaluate(`(() => {
      const el = document.querySelector('${scope} input[type=search]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'${value}')
      el.dispatchEvent(new Event('input',{bubbles:true}))
    })()`)
    await press('grant-reads')
    assert.deepEqual(await counts(),[3,0,0])
    await press('grant-writes')
    assert.deepEqual(await counts(),[3,3,0])
    await filter('Beta')
    await press('grant-writes')
    assert.deepEqual(await counts(),[1,0,0])
    await press('grant-reads')
    assert.deepEqual(await counts(),[0,0,0])
    await filter('')
    assert.deepEqual(await counts(),[2,2,0])
    await press('grant-writes')
    assert.deepEqual(await counts(),[3,3,0])
    await evaluate(`document.querySelector('${scope}').scrollIntoView({block:'center'})`)
    await screenshot('profile' + scope)
  }
  await evaluate(`window.hostharbor.saveLanguage('en')`)
  await wait(`document.documentElement.lang==='en'`)
  await click('Save changes','.profile-editor button')
  await wait(`!document.querySelector('.profile-editor')`)
  assert.equal(await evaluate(`window.hostharbor.listProfiles().then(r=>r.value.some(p=>
    p.assetWriteIds.length===3 && p.moduleWriteIds.length===3 &&
    !p.assetCanCreate && !p.moduleCanCreate && p.assetWriteRequiresApproval && p.knowledgeWriteRequiresApproval))`),true)
  console.log('PASS: compact profiles, LAN alignment, scoped read/write selection and saved grants')
}

// Isolated native layout sweep. Only synthetic records and a temporary shell home.
const assert = require('node:assert/strict')
module.exports = async function verifyUi({ evaluate, wait, window, screenshot, pause }) {
  const fixture = await evaluate(`(async()=>{
    const api=window.hostharbor
    const ok=r=>{if(!r.ok)throw Error(r.error.code);return r.value}
    const cred=ok(await api.saveCredential({name:'Fixture integration deployment credential',kind:'password',password:'fixture-only'}))
    let moduleId
    for (const [i,name] of ['Staging','Production analytics reporting service with a long name','DataWarehouseEnvironmentInternational'].entries()) {
      const server=ok(await api.saveServer({name,host:'test-service-'+i+'.example.invalid',username:'deployment-service',port:22,credentialId:cred.id}))
      ok(await api.createProfile({name,allowLan:i===1,serverIds:[server.id],mode:'policy',expiresAt:null}))
      ok(await api.saveAsset({name,markdown:'Fixture',tagIds:[]}))
      moduleId=ok(await api.knowledge({action:'saveModule',payload:{name,description:'Synthetic sample module',aliases:[],assetIds:[],workspace:'',repository:'',archived:false}})).id
    }
    const access=ok(await api.createProfile({name:'Synthetic automated maintenance',serverIds:[],moduleIds:[moduleId],moduleWriteIds:[moduleId],assetCanCreate:true,mode:'policy',expiresAt:null}))
    return {moduleId,token:access.token,url:ok(await api.startMcp()).url}
  })()`)
  const {Client}=await import('@modelcontextprotocol/sdk/client/index.js')
  const {StreamableHTTPClientTransport}=await import('@modelcontextprotocol/sdk/client/streamableHttp.js')
  const client=new Client({name:'synthetic-activity',version:'1'})
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(fixture.url),{requestInit:{headers:{Authorization:'Bearer '+fixture.token}}}))
    const submit = async (name,args) => {
      const response=await client.callTool({name,arguments:args})
      assert.ok(!response.isError, name)
      const result=JSON.parse(response.content[0].text)
      assert.equal(result.state,'awaiting_approval')
      return result
    }
    for(const n of [1,2]){
      const asset=await submit('save_asset',{name:'Synthetic release checklist '+n,markdown:'Test only',reason:'Add release checklist',requestKey:'asset-fixture-'+n})
      const doc=await submit('save_module_document',{moduleId:fixture.moduleId,title:'Synthetic guide '+n,filename:'guide-'+n+'.md',summary:'Synthetic release guide',keywords:['fixture'],markdown:'# Test only',reason:'Record review steps',requestKey:'knowledge-fixture-'+n})
      if(n===1){
        assert.ok(await evaluate(`window.hostharbor.decideAssetWrite({id:'${asset.id}',approve:false}).then(r=>r.ok)`))
        assert.ok(await evaluate(`window.hostharbor.knowledge({action:'decide',payload:{requestId:'${doc.requestId}',approve:true}}).then(r=>r.ok)`))
      }
    }
  } finally {await client.close()}
  await pause(2100)
  const problems = []
  async function capture(page, prefix) {
    await screenshot(prefix + '-' + page)
    const bounds = await evaluate(`(() => {
      const issues=[]
      const ctx = document.createElement('canvas').getContext('2d')
      for (const e of document.querySelectorAll('main,aside,main *,aside *')) {
        const r = e.getBoundingClientRect()
        if (!r.width || !r.height || !e.clientWidth || e.closest('.xterm,.sr-only')) continue
        const s = getComputedStyle(e)
        if(e.matches('.credential-search input,.inspection-module-search input,.operation-search input,.mcp-tool-search input')) {
          ctx.font = s.font
          const width = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)
          if(ctx.measureText(e.placeholder).width > width + 1) issues.push(['placeholder',e.parentElement.className])
        }
        if(e.matches('.knowledge-open') && e.querySelector('svg').getBoundingClientRect().right > e.querySelector('span').getBoundingClientRect().left)
          issues.push(['module icon overlaps name'])
        if(e.scrollWidth>e.clientWidth+2 && !['INPUT','TEXTAREA','SELECT'].includes(e.tagName) &&
           s.textOverflow!=='ellipsis' && !e.matches('pre,code')) {
          issues.push([e.tagName+'.'+e.className, e.scrollWidth-e.clientWidth, s.overflowX])
        }
      }
      return [...new Set(issues.map(x=>x.join(' ')))]
    })()`)
    if(bounds.length) console.log(prefix, page, bounds.join(', '))
    if(bounds.length) problems.push([prefix,page,bounds])
  }
  const press = async (selector, index) => {
    await wait(`!!document.querySelectorAll('${selector}')[${index}]`)
    await evaluate(`document.querySelectorAll('${selector}')[${index}].click()`)
    await pause(100)
  }
  for(const [width,height,lang] of [[960,650,'en'],[960,650,'zh-CN'],[1240,840,'en'],[1240,840,'zh-CN']]) {
    window.setContentSize(width,height)
    await evaluate(`window.hostharbor.saveLanguage('${lang}')`)
    await wait(`document.documentElement.lang==='${lang}' && window.innerWidth===${width}`)
    const prefix = lang+'-'+width
    for(const [i,page] of ['servers','terminal','knowledge','assets','inspections','credentials','access','approvals','logs'].entries()) {
      await press('aside nav:not(.sidebar-footer) button',i)
      await evaluate(`document.querySelector('.approval-reminder button:last-child')?.click()`)
      if(page==='terminal') await wait(`document.querySelector('.pty-footer b')?.textContent==='1'`)
      if(page==='access') await press('.mcp-tabs button',0)
      if(page==='inspections') await press('.inspection-module-tabs button',0)
      if(page==='approvals'||page==='logs'){
        await wait(`!!document.querySelector('tr[data-kind=knowledge]') && !!document.querySelector('tr[data-kind=asset]')`)
        assert.equal(await evaluate(`document.querySelectorAll('.operation-query-table tbody tr').length`),page==='approvals'?3:2)
      }
      await capture(page,prefix)
      if(page==='approvals'){
        assert.equal(await evaluate(`document.querySelector('.operation-query-table tbody tr:last-child').dataset.kind`),'terminal')
        await press('.activity-tabs button',1)
        await wait(`document.querySelectorAll('.operation-query-table tbody tr').length===2`)
        await press('.activity-tabs button',2)
        await wait(`document.querySelectorAll('.operation-query-table tbody tr').length===1 && !!document.querySelector('tr[data-kind=terminal]')`)
        await press('.activity-tabs button',0)
      }
      if(page==='approvals'||page==='logs'){
        await press('.operation-filter-actions button',0)
        await capture(page+'-filters',prefix)
        assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.operation-filters input[type=datetime-local]'),e=>e.offsetTop).map((y,i,a)=>y-a[0])`),[0,0])
        await evaluate(`(()=>{const select=document.querySelector('.operation-filters select');select.value='asset';select.dispatchEvent(new Event('change',{bubbles:true}))})()`)
        await press('.operation-filter-actions button',1)
        await wait(`document.querySelectorAll('.operation-query-table tbody tr').length===1 && !!document.querySelector('tr[data-kind=asset]')`)
        await press('.operation-filter-actions button',2)
        await wait(`!!document.querySelector('tr[data-kind=knowledge]')`)
      }
      if(page==='logs'){
        for(const kind of ['asset','knowledge']){
          await press('tr[data-kind='+kind+'] button',0)
          await wait(`!!document.querySelector('.asset-document-dialog')`)
          assert.equal(await evaluate(`document.querySelectorAll('.asset-document-dialog .credential-primary').length`),0)
          await press('.asset-document-dialog .icon-button',0)
        }
      }
      if(page==='inspections') { await press('.inspection-module-tabs button',1); await capture('plans',prefix) }
      if(page==='access') { await press('.mcp-tabs button',1); await capture('tools',prefix) }
    }
    await press('.sidebar-footer button',0)
    for(const [i,page] of ['language','notifications','appearance','security','policy','memory','backup','storage','ai'].entries()) {
      await press('.settings-navigation button',i)
      await capture(page,prefix)
    }
  }
  assert.deepEqual(problems,[])
}

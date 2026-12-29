import {afterEach,describe,it,expect,vi} from 'vitest'
import {randomBytes,randomUUID} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {Store} from '../src/core/storage/database'
import {ServerService} from '../src/core/servers/service'
import {OperationService} from '../src/core/operations/service'
import {AssetService} from '../src/core/assets/service'
import {LocalMcpServer} from '../src/core/mcp/server'
const cleanup:(()=>unknown|Promise<unknown>)[]=[]
afterEach(async()=>{vi.restoreAllMocks();for(const c of cleanup.splice(0).reverse())await c()})
function fixture(){const servers=new ServerService(new Store(':memory:')),key=randomBytes(32);servers.unlock(key);const ops=new OperationService(servers),assets=new AssetService(ops);assets.startLifecycle();cleanup.push(()=>{ops.close();servers.close()});const doc=assets.save({name:'Synthetic write document',markdown:'# Synthetic baseline',tagIds:[]});const profile=(extra:Record<string,unknown>={})=>ops.createProfile({name:'Synthetic writer',serverIds:[],assetIds:[doc.id],mode:'policy',expiresAt:null,...extra});const draft=(extra:Record<string,unknown>={})=>({id:doc.id,revision:doc.revision,name:doc.name,markdown:'# Synthetic changed\nsynthetic-write-secret',tagIds:[],reason:'Synthetic maintenance',requestKey:randomUUID(),...extra});return {servers,ops,assets,key,doc,profile,draft}}
describe('asset write grants, approvals and versions',()=>{
 it('keeps reading independent, rejects writing without explicit grants, and permits create-only profiles',()=>{
  const f=fixture(),reader=f.profile();expect(()=>f.assets.writeForProfile(reader.profile.id,f.draft())).toThrow();expect(()=>f.profile({assetWriteIds:[randomUUID()]})).toThrow()
  const creator=f.profile({assetIds:[],assetCanCreate:true});expect(f.ops.assetScope(creator.profile.id).assetCanCreate).toBe(true)
  const pending=f.assets.writeForProfile(creator.profile.id,{name:'Synthetic new',markdown:'Synthetic new body',requestKey:'synthetic-create',reason:'Synthetic new document'});expect(pending.state).toBe('awaiting_approval');expect(f.assets.query({}).total).toBe(1)
  const done=f.assets.decideWrite({id:pending.id,approve:true});expect(done.state).toBe('succeeded');expect(f.ops.assetScope(creator.profile.id).assetIds).toEqual([done.assetId]);expect(f.ops.assetScope(creator.profile.id).assetWriteIds).toEqual([done.assetId]);expect(f.ops.assetScope(reader.profile.id).assetIds).toEqual([f.doc.id])
 })
 it('binds a pending change, requires manual approval and never reruns an idempotent request',()=>{
  const f=fixture(),writer=f.profile({assetWriteIds:[f.doc.id]}),input=f.draft(),r=f.assets.writeForProfile(writer.profile.id,input)
  expect(r.state).toBe('awaiting_approval');expect(f.assets.pendingWrites()).toBe(1);expect(f.assets.get(f.doc.id).revision).toBe(1)
  expect(f.assets.reviewWrite(r.id)).toMatchObject({before:{markdown:f.doc.markdown},after:{markdown:input.markdown}})
  expect(f.assets.decideWrite({id:r.id,approve:true})).toMatchObject({state:'succeeded',assetId:f.doc.id,revision:2});expect(f.assets.get(f.doc.id).updatedBy).toBe('agent:Synthetic writer');expect(f.assets.reviewWrite(r.id).contentAvailable).toBe(false);expect(f.assets.reviewWrite(r.id).after.markdown).toBe('')
  expect(f.assets.writeForProfile(writer.profile.id,input).id).toBe(r.id);expect(f.assets.writeForProfile(writer.profile.id,{requestId:r.id}).state).toBe('succeeded');expect(f.assets.decideWrite({id:r.id,approve:true}).revision).toBe(2);expect(f.assets.get(f.doc.id).revision).toBe(2)
  expect(()=>f.assets.writeForProfile(writer.profile.id,{...input,markdown:'Different synthetic input'})).toThrow();expect(()=>f.assets.writeForProfile(f.profile().profile.id,{requestId:r.id})).toThrow()
 })
 it.each(['document','permission','expiry','policy','lock','restart','tag'] as const)('invalidates immutable pending approval on %s changes',kind=>{
  const f=fixture(),tag={id:randomUUID(),name:'Synthetic tag',color:'#80cbb4'};f.assets.saveTags({...f.assets.getTags(),tags:[tag]})
  const writer=f.profile({assetWriteIds:[f.doc.id]}),r=f.assets.writeForProfile(writer.profile.id,f.draft({tagIds:[tag.id]}))
  if(kind==='document')f.assets.save({id:f.doc.id,revision:1,name:f.doc.name,markdown:'Synthetic local edit',tagIds:[]})
  if(kind==='permission')f.ops.updateProfile({assetWriteIds:[],id:writer.profile.id,revision:writer.profile.revision,name:writer.profile.name,serverIds:[],assetIds:[f.doc.id],expiresAt:null} as any)
  if(kind==='expiry')vi.spyOn(Date,'now').mockReturnValue(Date.now()+300001)
  if(kind==='policy')f.ops.policy.save({...f.ops.policy.get(),forceApproval:true})
  if(kind==='lock'){f.servers.lock();f.servers.unlock(f.key)}
  if(kind==='restart')f.assets.interruptPending()
  if(kind==='tag'){const t=f.assets.getTags();f.assets.saveTags({...t,tags:[{...tag,name:'Renamed synthetic tag'}]})}
  expect(f.assets.decideWrite({id:r.id,approve:true}).state).toBe('invalidated');expect(f.assets.get(f.doc.id).markdown).not.toContain('synthetic-write-secret')
 })
 it('lets automatic writes proceed only while global approval and denial allow them',()=>{
  const f=fixture(),writer=f.profile({assetWriteIds:[f.doc.id],assetWriteRequiresApproval:false});expect(f.assets.writeForProfile(writer.profile.id,f.draft()).state).toBe('succeeded')
  f.ops.policy.save({...f.ops.policy.get(),forceApproval:true});expect(f.assets.writeForProfile(writer.profile.id,f.draft({revision:2})).state).toBe('awaiting_approval')
  f.ops.policy.save({...f.ops.policy.get(),denyExecution:true});expect(()=>f.assets.writeForProfile(writer.profile.id,f.draft({revision:2}))).toThrow();expect(f.assets.pendingWrites()).toBe(0)
 })
 it('rejects revoked, expired and cross-document scopes and preserves rejected terminal requests',()=>{
  const f=fixture(),p=f.profile({assetWriteIds:[f.doc.id]}),input=f.draft(),r=f.assets.writeForProfile(p.profile.id,input);expect(f.assets.decideWrite({id:r.id,approve:false}).state).toBe('rejected');expect(f.assets.writeForProfile(p.profile.id,input).state).toBe('rejected')
  expect(()=>f.assets.writeForProfile(p.profile.id,f.draft({id:randomUUID()}))).toThrow();f.ops.revokeProfile(p.profile.id);expect(()=>f.assets.writeForProfile(p.profile.id,{requestId:r.id})).toThrow()
 })
 it('keeps names/body/version/draft encrypted and does not create operation output records',()=>{
  const f=fixture(),p=f.profile({assetWriteIds:[f.doc.id]}),r=f.assets.writeForProfile(p.profile.id,f.draft());f.assets.decideWrite({id:r.id,approve:true})
  for(const table of ['asset_writes','asset_versions'])for(const row of f.servers.store.db.prepare(`SELECT detail FROM ${table}`).all())expect(Buffer.from(row.detail as Uint8Array).includes(Buffer.from('synthetic-write-secret'))).toBe(false)
  expect(f.servers.store.db.prepare('SELECT COUNT(*) AS n FROM operations').get()!.n).toBe(0)
  expect(JSON.stringify(f.assets.listWrites())).not.toContain('synthetic-write-secret');expect(JSON.stringify(f.assets.listForProfile(p.profile.id,{}))).not.toContain('synthetic-write-secret')
  expect(f.assets.versions(f.doc.id).map(v=>v.revision)).toEqual([2,1]);const restored=f.assets.restoreVersion({id:f.doc.id,revision:2,fromRevision:1});expect(restored.markdown).toBe(f.doc.markdown);expect(restored.revision).toBe(3);expect(f.assets.versions(f.doc.id).map(v=>v.revision)).toEqual([3,2,1]);expect(()=>f.assets.restoreVersion({id:f.doc.id,revision:2,fromRevision:1})).toThrow()
 })
 it('rolls back document and grants if durable write completion fails',()=>{
  const f=fixture(),p=f.profile({assetCanCreate:true,assetWriteRequiresApproval:false});f.servers.store.db.exec("CREATE TRIGGER synthetic_write_commit_failure BEFORE UPDATE OF state ON asset_writes WHEN NEW.state='succeeded' BEGIN SELECT RAISE(ABORT, 'synthetic persist failure'); END")
  expect(()=>f.assets.writeForProfile(p.profile.id,{name:'Synthetic rollback',markdown:'Synthetic body',reason:'Synthetic rollback test',requestKey:'rollback'})).toThrow();expect(f.assets.query({}).total).toBe(1);expect(f.ops.assetScope(p.profile.id).assetIds).toEqual([f.doc.id])
 })
 it('fails before modification if request or history intent persistence fails',()=>{
  const f=fixture(),p=f.profile({assetWriteIds:[f.doc.id],assetWriteRequiresApproval:false});f.servers.store.db.exec("CREATE TRIGGER synthetic_write_start_failure BEFORE INSERT ON asset_writes BEGIN SELECT RAISE(ABORT, 'synthetic start failure'); END")
  expect(()=>f.assets.writeForProfile(p.profile.id,f.draft())).toThrow();expect(f.assets.get(f.doc.id).revision).toBe(1);f.servers.store.db.exec('DROP TRIGGER synthetic_write_start_failure');f.servers.store.db.exec("CREATE TRIGGER synthetic_version_failure BEFORE INSERT ON asset_versions BEGIN SELECT RAISE(ABORT, 'synthetic history failure'); END")
  expect(()=>f.assets.writeForProfile(p.profile.id,f.draft())).toThrow();expect(f.assets.get(f.doc.id).revision).toBe(1)
 })
 it('locks desktop history and clears deleted-document pending request payloads',()=>{
  const f=fixture(),p=f.profile({assetWriteIds:[f.doc.id]}),r=f.assets.writeForProfile(p.profile.id,f.draft());f.assets.remove({id:f.doc.id,revision:f.doc.revision});const review=f.assets.reviewWrite(r.id);expect(review.request.state).toBe('invalidated');expect(review.contentAvailable).toBe(false);expect(JSON.stringify(review)).not.toContain('synthetic-write-secret');f.servers.lock();expect(()=>f.assets.versions(f.doc.id)).toThrow();expect(()=>f.assets.reviewWrite(r.id)).toThrow()
 })
 it('erases keys and keeps writes halted when durable lock invalidation fails',()=>{
  const f=fixture(),p=f.profile({assetWriteIds:[f.doc.id]}),r=f.assets.writeForProfile(p.profile.id,f.draft());f.servers.store.db.exec("CREATE TRIGGER synthetic_invalidation_failure BEFORE UPDATE OF state ON asset_writes WHEN NEW.state='invalidated' BEGIN SELECT RAISE(ABORT, 'synthetic invalidation failure'); END")
  expect(()=>f.servers.lock()).not.toThrow();expect(f.servers.vaultState).toBe('locked');f.servers.store.db.exec('DROP TRIGGER synthetic_invalidation_failure');f.servers.unlock(f.key);expect(()=>f.assets.writeForProfile(p.profile.id,f.draft())).toThrow();expect(f.assets.decideWrite({id:r.id,approve:true}).state).toBe('invalidated');expect(f.assets.get(f.doc.id).revision).toBe(1)
 })
 it('bounds retained history to 50 versions and deletes it with the document',()=>{
  const f=fixture();let current=f.doc;for(let i=0;i<52;i++)current=f.assets.save({id:current.id,revision:current.revision,name:current.name,tagIds:[],markdown:`Synthetic ${i}`});expect(f.assets.versions(current.id)).toHaveLength(50);f.assets.remove({id:current.id,revision:current.revision});expect(f.servers.store.db.prepare('SELECT COUNT(*) AS n FROM asset_versions').get()!.n).toBe(0)
 })
 it('accepts large bounded Markdown over authenticated MCP and queries status without resubmission',async()=>{
  const f=fixture(),p=f.profile({assetWriteIds:[f.doc.id]}),mcp=new LocalMcpServer(f.ops,0,undefined,undefined,undefined,f.assets),endpoint=(await mcp.start()).url!;cleanup.push(()=>mcp.stop());const client=new Client({name:'Synthetic untrusted reader',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL(endpoint),{requestInit:{headers:{Authorization:`Bearer ${p.token}`}}}));cleanup.push(()=>client.close());const unpack=(v:any)=>JSON.parse(v.content[0].text)
  const r=unpack(await client.callTool({name:'save_asset',arguments:f.draft({markdown:'x'.repeat(100000)})}));expect(r.state).toBe('awaiting_approval');expect(unpack(await client.callTool({name:'save_asset',arguments:{requestId:r.id}})).state).toBe('awaiting_approval');f.assets.decideWrite({id:r.id,approve:true});expect(unpack(await client.callTool({name:'save_asset',arguments:{requestId:r.id}}))).toMatchObject({state:'succeeded',revision:2})
 })
})

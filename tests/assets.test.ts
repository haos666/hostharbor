import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Store } from '../src/core/storage/database'
import { ServerService } from '../src/core/servers/service'
import { OperationService } from '../src/core/operations/service'
import { AssetService } from '../src/core/assets/service'
import { BackupService } from '../src/core/backup/service'
import { LocalMcpServer } from '../src/core/mcp/server'
const cleanup:(()=>unknown|Promise<unknown>)[]=[]
afterEach(async()=>{vi.restoreAllMocks();for(const close of cleanup.splice(0).reverse())await close()})
function fixture(){const dir=mkdtempSync(join(tmpdir(),'hostharbor-assets-'));cleanup.push(()=>rmSync(dir,{force:true,recursive:true}));const servers=new ServerService(new Store(join(dir,'data.sqlite')));servers.unlock(randomBytes(32));const operations=new OperationService(servers),assets=new AssetService(operations),backup=new BackupService(servers,operations);cleanup.push(()=>{backup.close();operations.close();servers.close()});return {dir,servers,operations,assets,backup}}
const body='# Synthetic database\nuser: fixture\npassword: synthetic-asset-secret\n<script>never execute</script>'
function doc(f:ReturnType<typeof fixture>,markdown=body){return f.assets.save({name:'Synthetic document',markdown,tagIds:[]})}
function profile(f:ReturnType<typeof fixture>,assetIds:string[]){return f.operations.createProfile({name:'Synthetic asset access',serverIds:[],assetIds,mode:'policy',expiresAt:null})}

describe('encrypted Markdown asset library',()=>{
 it('migrates schema 15 with no implicit asset grants and rejects future schema versions',()=>{
  const dir=mkdtempSync(join(tmpdir(),'hostharbor-assets-migration-'));cleanup.push(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'legacy.sqlite'),store=new Store(path)
  const id=randomUUID();store.db.prepare("INSERT INTO profiles(id,name,tokenHash,serverIds,mode,expiresAt,createdAt) VALUES(?,?,?,?,?,?,?)").run(id,'Synthetic legacy','synthetic-hash','[]','policy',null,Date.now())
  store.db.exec('ALTER TABLE profiles DROP COLUMN allowLan; DROP TABLE knowledge_records; ALTER TABLE profiles DROP COLUMN moduleIds; ALTER TABLE profiles DROP COLUMN moduleWriteIds; ALTER TABLE profiles DROP COLUMN knowledgeWriteRequiresApproval; DROP TABLE asset_read_events; DROP TABLE asset_documents; ALTER TABLE profiles DROP COLUMN assetIds; PRAGMA user_version=15');store.close()
  const migrated=new Store(path);expect(migrated.db.prepare('SELECT assetIds FROM profiles WHERE id=?').get(id)!.assetIds).toBe('[]');expect(migrated.db.prepare('SELECT assetWriteIds,assetCanCreate,assetWriteRequiresApproval FROM profiles WHERE id=?').get(id)).toMatchObject({assetWriteIds:'[]',assetCanCreate:0,assetWriteRequiresApproval:1});expect(migrated.db.prepare('SELECT moduleCanCreate FROM profiles WHERE id=?').get(id)!.moduleCanCreate).toBe(0);expect(migrated.db.prepare('PRAGMA user_version').get()!.user_version).toBe(21);migrated.db.exec('PRAGMA user_version=22');migrated.close();expect(()=>new Store(path)).toThrow()
 })
 it('encrypts names, bodies and tags; lists metadata without body search or previews',()=>{
  const f=fixture(),tag={id:randomUUID(),name:'Synthetic category',color:'#80cbb4'};f.assets.saveTags({revision:0,tags:[tag],assignments:{}})
  const a=f.assets.save({name:'Synthetic confidential title',markdown:body,tagIds:[tag.id]})
  expect(f.assets.query({query:'category'}).documents[0]).toMatchObject({id:a.id,tags:[tag]});expect(f.assets.query({query:'synthetic-asset-secret'}).total).toBe(0)
  expect(JSON.stringify(f.assets.query({}))).not.toContain('password');expect(f.assets.get(a.id).markdown).toBe(body)
  const rows=f.servers.store.db.prepare('SELECT metadata,body FROM asset_documents').get()!
  expect(Buffer.from(rows.metadata as Uint8Array).includes(Buffer.from(a.name))).toBe(false);expect(Buffer.from(rows.body as Uint8Array).includes(Buffer.from('synthetic-asset-secret'))).toBe(false)
  expect(readFileSync(join(f.dir,'data.sqlite')).includes(Buffer.from('synthetic-asset-secret'))).toBe(false)
  const next=f.assets.save({id:a.id,revision:a.revision,tagIds:a.tagIds,markdown:a.markdown,name:'Renamed synthetic'});expect(next.revision).toBe(2)
  expect(()=>f.assets.save({id:a.id,revision:a.revision,tagIds:a.tagIds,markdown:a.markdown,name:'Stale'})).toThrow();expect(()=>f.assets.remove({id:a.id,revision:1})).toThrow()
  f.assets.remove({id:a.id,revision:2});expect(f.assets.query({}).total).toBe(0);expect(f.assets.getTags().assignments[a.id]).toBeUndefined()
 })
 it('separates asset grants, supports asset-only profiles and denies lost authorization',()=>{
  const f=fixture(),a=doc(f),b=doc(f,'Other synthetic'),access=profile(f,[a.id]),other=profile(f,[b.id]);expect(f.operations.authenticate(access.token)).toBe(access.profile.id)
  expect(f.assets.listForProfile(access.profile.id,{}).documents.map(d=>d.id)).toEqual([a.id]);expect(()=>f.assets.readForProfile(access.profile.id,{id:b.id})).toThrow();expect(()=>f.assets.readForProfile(other.profile.id,{id:a.id})).toThrow()
  expect(f.assets.readForProfile(access.profile.id,{id:a.id}).markdown).toBe(body)
  const update=f.operations.updateProfile({id:access.profile.id,revision:access.profile.revision,name:'Changed synthetic',serverIds:[],assetIds:[b.id],expiresAt:null});expect(update.assetIds).toEqual([b.id]);expect(()=>f.assets.readForProfile(access.profile.id,{id:a.id})).toThrow()
  f.operations.revokeProfile(other.profile.id);expect(()=>f.assets.readForProfile(other.profile.id,{id:b.id})).toThrow()
  f.servers.lock();expect(()=>f.assets.get(a.id)).toThrow();expect(()=>f.assets.listForProfile(access.profile.id,{})).toThrow()
 })
 it('keeps raw content intact across version-bound UTF-16 pagination and records metadata only',()=>{
  const f=fixture(),text='x'.repeat(11999)+'😀'+body.repeat(140),a=doc(f,text),access=profile(f,[a.id]);let page=f.assets.readForProfile(access.profile.id,{id:a.id}),actual=page.markdown
  expect(page.nextCursor).toBe(11999);expect(()=>f.assets.readForProfile(access.profile.id,{id:a.id,cursor:page.nextCursor})).toThrow()
  while(page.nextCursor!==null){page=f.assets.readForProfile(access.profile.id,{id:a.id,cursor:page.nextCursor,revision:page.revision});actual+=page.markdown}expect(actual).toBe(text)
  const events=f.assets.reads(a.id);expect(events.length).toBeGreaterThan(1);expect(JSON.stringify(events)).not.toContain('synthetic-asset-secret');expect(events[0].profileName).toBe(access.profile.name)
  expect(f.servers.store.db.prepare('SELECT COUNT(*) AS n FROM operations').get()!.n).toBe(0)
  f.assets.save({id:a.id,revision:a.revision,name:a.name,tagIds:a.tagIds,markdown:'Changed synthetic'});expect(()=>f.assets.readForProfile(access.profile.id,{id:a.id,revision:a.revision})).toThrow()
 })
 it('fails closed before disclosure if the read audit cannot persist',()=>{
  const f=fixture(),a=doc(f),access=profile(f,[a.id]);f.servers.store.db.exec("CREATE TRIGGER synthetic_asset_read_failure BEFORE INSERT ON asset_read_events BEGIN SELECT RAISE(ABORT, 'synthetic audit failure'); END")
  expect(()=>f.assets.readForProfile(access.profile.id,{id:a.id})).toThrow();expect(f.assets.reads(a.id)).toEqual([])
 })
 it('expires access and validates document size, tags and empty scopes',()=>{
  const f=fixture(),a=doc(f);expect(()=>profile(f,[])).toThrow();expect(()=>profile(f,[randomUUID()])).toThrow();expect(()=>doc(f,'中'.repeat(50000))).toThrow()
  expect(()=>f.assets.save({name:'Synthetic',markdown:'',tagIds:[randomUUID()]})).toThrow()
  const p=f.operations.createProfile({name:'Synthetic expiring',serverIds:[],assetIds:[a.id],expiresAt:Date.now()+60000,mode:'policy'});vi.spyOn(Date,'now').mockReturnValue(Date.now()+120000);expect(()=>f.assets.readForProfile(p.profile.id,{id:a.id})).toThrow()
 })
 it('restores encrypted docs with remapped tags and new IDs, excludes grants and read events',async()=>{
  const f=fixture(),tag={id:randomUUID(),name:'Synthetic backup tag',color:'#6ba9ef'};f.assets.saveTags({revision:0,tags:[tag],assignments:{}});const a=f.assets.save({name:'Synthetic backup asset',markdown:body,tagIds:[tag.id]}),p=profile(f,[a.id]);f.assets.readForProfile(p.profile.id,{id:a.id})
  const file=join(f.dir,'backup.hhbackup');await f.backup.export(file,'synthetic-backup-password',()=>{});expect(readFileSync(file).includes(Buffer.from('synthetic-asset-secret'))).toBe(false)
  const target=fixture(),preview=await target.backup.preview(file,'synthetic-backup-password',()=>{});expect(preview.items).toMatchObject([{kind:'asset',name:a.name,status:'new'}]);expect(JSON.stringify(preview)).not.toContain('synthetic-asset-secret')
  const result=await target.backup.commit({sessionId:preview.sessionId,servers:[],credentials:[],assets:[a.id]},()=>{});expect(result.assets).toBe(1)
  const restored=target.assets.query({}).documents[0];expect(restored.id).not.toBe(a.id);expect(restored.tags[0].id).not.toBe(tag.id);expect(restored.tags[0].name).toBe(tag.name);expect(target.assets.get(restored.id).markdown).toBe(body);expect(target.assets.reads(restored.id)).toEqual([]);expect(target.operations.listProfiles()).toEqual([])
  const again=await target.backup.preview(file,'synthetic-backup-password',()=>{});expect(again.items[0].status).toBe('duplicate')
 })
 it('invalidates backup previews on document edits and rolls back failed asset restores',async()=>{
  const f=fixture(),a=doc(f),file=join(f.dir,'backup.hhbackup');await f.backup.export(file,'1',()=>{});const target=fixture(),preview=await target.backup.preview(file,'1',()=>{});doc(target,'Changed synthetic');await expect(target.backup.commit({sessionId:preview.sessionId,servers:[],credentials:[],assets:[a.id]},()=>{})).rejects.toMatchObject({code:'BACKUP_CHANGED'})
  const next=await target.backup.preview(file,'1',()=>{});target.servers.store.db.exec("CREATE TRIGGER synthetic_asset_save_failure BEFORE INSERT ON asset_documents BEGIN SELECT RAISE(ABORT, 'synthetic save failure'); END");await expect(target.backup.commit({sessionId:next.sessionId,servers:[],credentials:[],assets:[a.id]},()=>{})).rejects.toThrow();expect(target.assets.query({}).total).toBe(1)
 })
 it('serves raw documents only to authenticated granted MCP profiles',async()=>{
  const f=fixture(),a=doc(f),b=doc(f,'Other synthetic'),access=profile(f,[a.id]),other=profile(f,[b.id]),mcp=new LocalMcpServer(f.operations,0);const endpoint=(await mcp.start()).url!;cleanup.push(()=>mcp.stop());
  const client=new Client({name:'Synthetic asset reader',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL(endpoint),{requestInit:{headers:{Authorization:`Bearer ${access.token}`}}}));cleanup.push(()=>client.close())
  const tools=await client.listTools();expect(tools.tools.map(t=>t.name)).toContain('get_asset');const list=await client.callTool({name:'list_assets',arguments:{}});expect(JSON.stringify(list)).toContain(a.name);expect(JSON.stringify(list)).not.toContain('synthetic-asset-secret');const read=await client.callTool({name:'get_asset',arguments:{id:a.id}});expect(read.isError).not.toBe(true);expect(JSON.stringify(read)).toContain('synthetic-asset-secret');expect((await client.callTool({name:'get_asset',arguments:{id:b.id}})).isError).toBe(true)
  expect(other.profile.assetIds).toEqual([b.id])
 })
})

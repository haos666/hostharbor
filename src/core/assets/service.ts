import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { assetDocumentSchema, assetListSchema, assetReadSchema, assetSaveSchema, type AssetDocument, type AssetListInput, type AssetPage, type AssetReadEvent } from '../../shared/assets'
import { emptyServerTags, serverTagsSchema, type ServerTags } from '../../shared/server-tags'
import { assetWriteDraftSchema,assetWriteToolSchema,type AssetWriteDraft,type AssetWriteRequest,type AssetWriteReview,type AssetVersion } from '../../shared/assets'
import { AppError } from '../../shared/errors'
import { idSchema, parse } from '../validation'
import type { OperationService } from '../operations/service'

export const assetTagsKey = 'asset-tags:v1'
export class AssetService {
  private writeEpoch=0
  private writeHalted=false
  constructor(private readonly operations:OperationService) {}
  private get servers(){return this.operations.servers}
  private get db(){return this.servers.store.db}
  private encode(context:string,value:unknown){const plain=Buffer.from(JSON.stringify(value));try{return this.servers.protect(context,plain)}finally{plain.fill(0)}}
  private decode(context:string,value:Uint8Array):unknown{const plain=this.servers.reveal(context,value);try{return JSON.parse(plain.toString())}catch{throw new AppError('STORAGE_FAILED')}finally{plain.fill(0)}}
  getTags():ServerTags {
    this.servers.assertUnlocked()
    const row=this.db.prepare('SELECT value FROM metadata WHERE key=?').get(assetTagsKey)
    if(!row)return emptyServerTags()
    const state=parse(serverTagsSchema,this.decode(assetTagsKey,row.value as Uint8Array))
    const ids=new Set(this.db.prepare('SELECT id FROM asset_documents').all().map(row=>String(row.id)))
    return {...state,assignments:Object.fromEntries(Object.entries(state.assignments).filter(([id])=>ids.has(id)))}
  }
  saveTags(raw:unknown):ServerTags {
    this.servers.assertUnlocked()
    const state=parse(serverTagsSchema,raw),current=this.getTags()
    if(state.revision!==current.revision)throw new AppError('TAGS_CHANGED')
    if(Object.keys(state.assignments).some(id=>!this.db.prepare('SELECT id FROM asset_documents WHERE id=?').get(id)))throw new AppError('NOT_FOUND')
    const next={...state,revision:current.revision+1}
    this.db.prepare('INSERT INTO metadata(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(assetTagsKey,this.encode(assetTagsKey,next))
    return next
  }
  private metadata():Omit<AssetDocument,'markdown'|'tagIds'>[]{
    this.servers.assertUnlocked()
    return this.db.prepare('SELECT id,revision,createdAt,updatedAt,metadata FROM asset_documents ORDER BY updatedAt DESC,id').all().map(row=>{
      const meta=parse(z.object({name:z.string().min(1).max(100),updatedBy:z.string().max(200).optional(),changeReason:z.string().max(200).optional()}).strict(),this.decode(`asset:${row.id}:metadata`,row.metadata as Uint8Array))
      return {id:String(row.id),revision:Number(row.revision),createdAt:Number(row.createdAt),updatedAt:Number(row.updatedAt),...meta}
    })
  }
  private list(raw:unknown,allowed?:Set<string>):AssetPage {
    const input=parse(assetListSchema,raw),tags=this.getTags(),query=input.query.toLocaleLowerCase()
    const documents=this.metadata().filter(doc=>!allowed||allowed.has(doc.id)).map(doc=>({...doc,tags:tags.tags.filter(tag=>tags.assignments[doc.id]?.includes(tag.id))})).filter(doc=>(!query||doc.name.toLocaleLowerCase().includes(query)||doc.tags.some(tag=>tag.name.toLocaleLowerCase().includes(query)))&&(!input.tagId||(input.tagId==='untagged'?!doc.tags.length:doc.tags.some(tag=>tag.id===input.tagId))))
    const offset=Math.min(input.offset,Math.max(0,Math.ceil(documents.length/input.pageSize)-1)*input.pageSize)
    return {documents:documents.slice(offset,offset+input.pageSize),total:documents.length,offset,pageSize:input.pageSize}
  }
  query(raw:AssetListInput):AssetPage{return this.list(raw)}
  summaries(){return this.metadata().map(doc=>({...doc,tags:[]}))}
  get(raw:unknown):AssetDocument {
    this.servers.assertUnlocked();const id=parse(idSchema,raw),row=this.db.prepare('SELECT * FROM asset_documents WHERE id=?').get(id)
    if(!row)throw new AppError('NOT_FOUND')
    const meta=parse(z.object({name:z.string().min(1).max(100),updatedBy:z.string().max(200).optional(),changeReason:z.string().max(200).optional()}).strict(),this.decode(`asset:${id}:metadata`,row.metadata as Uint8Array))
    const markdown=this.decode(`asset:${id}:body:${row.revision}`,row.body as Uint8Array)
    return parse(assetDocumentSchema,{id,revision:row.revision,createdAt:row.createdAt,updatedAt:row.updatedAt,...meta,markdown,tagIds:this.getTags().assignments[id]??[]})
  }
  save(raw:unknown,updatedBy='desktop',changeReason=''):AssetDocument {
    this.servers.assertUnlocked();const input=parse(assetSaveSchema,raw),existing=input.id?this.db.prepare('SELECT revision,createdAt FROM asset_documents WHERE id=?').get(input.id):undefined
    if(input.id&&(!existing||input.revision!==existing.revision))throw new AppError('ASSET_CHANGED')
    if(!input.id&&this.metadata().length>=1000)throw new AppError('ASSET_LIMIT')
    const tags=this.getTags();if(input.tagIds.some(id=>!tags.tags.some(tag=>tag.id===id)))throw new AppError('TAGS_CHANGED')
    const now=Date.now(),id=input.id??randomUUID(),revision=Number(existing?.revision??0)+1
    const previous=input.id?this.get(input.id):null
    this.db.exec('SAVEPOINT asset_save')
    try{
      if(previous)this.recordVersion(previous)
      this.db.prepare('INSERT INTO asset_documents(id,revision,createdAt,updatedAt,metadata,body) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,updatedAt=excluded.updatedAt,metadata=excluded.metadata,body=excluded.body').run(id,revision,existing?.createdAt??now,now,this.encode(`asset:${id}:metadata`,{name:input.name,updatedBy,changeReason}),this.encode(`asset:${id}:body:${revision}`,input.markdown))
      this.saveTags({...tags,assignments:{...tags.assignments,[id]:input.tagIds}})
      this.recordVersion(this.get(id))
      this.db.prepare('DELETE FROM asset_versions WHERE assetId=? AND revision NOT IN (SELECT revision FROM asset_versions WHERE assetId=? ORDER BY revision DESC LIMIT 50)').run(id,id)
      this.db.exec('RELEASE asset_save')
    }catch(error){this.db.exec('ROLLBACK TO asset_save');this.db.exec('RELEASE asset_save');throw error}
    return this.get(id)
  }
  remove(raw:unknown):void {
    this.servers.assertUnlocked();const input=parse(z.object({id:idSchema,revision:z.number().int().positive()}).strict(),raw)
    const doc=this.get(input.id);if(doc.revision!==input.revision)throw new AppError('ASSET_CHANGED')
    const tags=this.getTags();delete tags.assignments[input.id]
    this.db.exec('SAVEPOINT asset_delete')
    try{this.db.prepare('DELETE FROM asset_versions WHERE assetId=?').run(input.id);for(const row of this.db.prepare('SELECT * FROM asset_writes').all()){const data=this.writeData(row);if(data.input.id===input.id||data.assetId===input.id){if(row.state==='awaiting_approval'){this.db.prepare("UPDATE asset_writes SET state='invalidated' WHERE id=?").run(String(row.id));row.state='invalidated'}this.clearWriteBody(row)}}this.db.prepare('DELETE FROM asset_read_events WHERE assetId=?').run(input.id);this.db.prepare('DELETE FROM asset_documents WHERE id=?').run(input.id);this.saveTags(tags);this.db.exec('RELEASE asset_delete')}
    catch(error){this.db.exec('ROLLBACK TO asset_delete');this.db.exec('RELEASE asset_delete');throw error}
  }
  listForProfile(profileId:string,raw:unknown){const scope=this.operations.assetScope(profileId);return this.list(raw,new Set(scope.assetIds))}
  readForProfile(profileId:string,raw:unknown){
    const input=parse(assetReadSchema,raw),scope=this.operations.assetScope(profileId)
    if(!scope.assetIds.includes(input.id))throw new AppError('ACCESS_DENIED')
    const doc=this.get(input.id)
    if(input.revision!==undefined&&input.revision!==doc.revision)throw new AppError('ASSET_CHANGED')
    if(input.cursor>doc.markdown.length||input.cursor>0&&/[\uDC00-\uDFFF]/.test(doc.markdown[input.cursor]??''))throw new AppError('INVALID_INPUT')
    let end=Math.min(input.cursor+12000,doc.markdown.length)
    if(end<doc.markdown.length&&/[\uD800-\uDBFF]/.test(doc.markdown[end-1]))end--
    const markdown=doc.markdown.slice(input.cursor,end),event:AssetReadEvent={id:randomUUID(),profileName:scope.name,createdAt:Date.now(),revision:doc.revision,cursor:input.cursor,characters:markdown.length}
    this.operations.assetScope(profileId) // Recheck before durable audit and disclosure.
    this.db.prepare('INSERT INTO asset_read_events(id,assetId,profileId,createdAt,detail) VALUES(?,?,?,?,?)').run(event.id,doc.id,profileId,event.createdAt,this.encode(`asset-read:${event.id}`,event))
    // Bound metadata-only audit growth; document content never enters operation recordings.
    this.db.prepare('DELETE FROM asset_read_events WHERE assetId=? AND id NOT IN (SELECT id FROM asset_read_events WHERE assetId=? ORDER BY createdAt DESC,id DESC LIMIT 200)').run(doc.id,doc.id)
    const {markdown:_body,...meta}=doc,tags=this.getTags()
    return {...meta,markdown,tags:tags.tags.filter(tag=>doc.tagIds.includes(tag.id)),cursor:input.cursor,nextCursor:end<doc.markdown.length?end:null,complete:end===doc.markdown.length}
  }
  reads(raw:unknown):AssetReadEvent[]{
    this.servers.assertUnlocked();const id=parse(idSchema,raw);this.get(id)
    return this.db.prepare('SELECT id,detail FROM asset_read_events WHERE assetId=? ORDER BY createdAt DESC,id DESC LIMIT 50').all(id).map(row=>this.decode(`asset-read:${row.id}`,row.detail as Uint8Array) as AssetReadEvent)
  }
  private recordVersion(document:AssetDocument){const version:AssetVersion={revision:document.revision,updatedAt:document.updatedAt,updatedBy:document.updatedBy??'desktop',changeReason:document.changeReason??'',document};this.db.prepare('INSERT OR IGNORE INTO asset_versions(assetId,revision,detail) VALUES(?,?,?)').run(document.id,document.revision,this.encode(`asset-version:${document.id}:${document.revision}`,version))}
  versions(raw:unknown):AssetVersion[]{const id=parse(idSchema,raw);this.get(id);return this.db.prepare('SELECT revision,detail FROM asset_versions WHERE assetId=? ORDER BY revision DESC LIMIT 50').all(id).map(r=>this.decode(`asset-version:${id}:${r.revision}`,r.detail as Uint8Array) as AssetVersion)}
  restoreVersion(raw:unknown){const input=parse(z.object({id:idSchema,revision:z.number().int().positive(),fromRevision:z.number().int().positive()}).strict(),raw),current=this.get(input.id);if(current.revision!==input.revision)throw new AppError('ASSET_CHANGED');const version=this.versions(input.id).find(v=>v.revision===input.fromRevision);if(!version)throw new AppError('NOT_FOUND');return this.save({id:current.id,revision:current.revision,name:version.document.name,markdown:version.document.markdown,tagIds:version.document.tagIds.filter(id=>this.getTags().tags.some(t=>t.id===id))},'desktop',`restore:v${input.fromRevision}`)}
  startLifecycle(){this.interruptPending();this.servers.invalidated.add(code=>{if(code==='VAULT_LOCKED'){try{this.interruptPending()}catch{/* Key erasure and unrelated cancellations must still finish. */}}})}
  interruptPending(){this.writeEpoch++;try{this.db.prepare("UPDATE asset_writes SET state='invalidated' WHERE state='awaiting_approval'").run()}catch{this.writeHalted=true;throw new AppError('STORAGE_FAILED')}}
  private writeRow(id:string){const row=this.db.prepare('SELECT * FROM asset_writes WHERE id=?').get(id);if(!row)throw new AppError('NOT_FOUND');return row}
  private writeData(row:Record<string,unknown>){return this.decode(`asset-write:${row.id}`,row.detail as Uint8Array) as {input:AssetWriteDraft;digest:string;profileName:string;profileRevision:number;policyRevision:number;writeEpoch:number;before:AssetDocument|null;beforeTags:import('../../shared/server-tags').ServerTag[];afterTags:import('../../shared/server-tags').ServerTag[];assetId?:string;revision?:number;contentAvailable?:boolean}}
  private checkWrite(profileId:string,input:AssetWriteDraft){if(this.writeHalted)throw new AppError('STORAGE_FAILED');const scope=this.operations.assetScope(profileId),policy=this.operations.policy.get();if(policy.denyExecution||policy.mode==='paused')throw new AppError('ACCESS_DENIED');if(input.id?!scope.assetIds.includes(input.id)||!scope.assetWriteIds.includes(input.id):!scope.assetCanCreate)throw new AppError('ACCESS_DENIED');if(input.id&&this.get(input.id).revision!==input.revision)throw new AppError('ASSET_CHANGED');if(input.tagIds.some(id=>!this.getTags().tags.some(t=>t.id===id)))throw new AppError('TAGS_CHANGED');return {scope,policy}}
  private validatePending(row:Record<string,unknown>){if(row.state!=='awaiting_approval')return;try{const data=this.writeData(row),{scope,policy}=this.checkWrite(String(row.profileId),data.input);if(Number(row.expiresAt)<=Date.now()||data.writeEpoch!==this.writeEpoch||scope.revision!==data.profileRevision||policy.revision!==data.policyRevision)throw Error('Changed');const current=data.input.id?this.get(data.input.id):null;if(JSON.stringify(current)!==JSON.stringify(data.before))throw Error('Changed');const tags=this.getTags().tags.filter(t=>data.input.tagIds.includes(t.id));if(JSON.stringify(tags)!==JSON.stringify(data.afterTags))throw Error('Changed')}catch{this.db.prepare("UPDATE asset_writes SET state='invalidated' WHERE id=? AND state='awaiting_approval'").run(String(row.id));row.state='invalidated'}}
  private clearWriteBody(row:Record<string,unknown>){const data=this.writeData(row);if(row.state==='awaiting_approval'||data.contentAvailable===false)return;this.db.prepare('UPDATE asset_writes SET detail=? WHERE id=?').run(this.encode(`asset-write:${row.id}`,{...data,input:{...data.input,markdown:''},before:null,beforeTags:[],afterTags:[],contentAvailable:false}),String(row.id));row.detail=this.db.prepare('SELECT detail FROM asset_writes WHERE id=?').get(String(row.id))!.detail}
  private writeSummary(row:Record<string,unknown>):AssetWriteRequest{this.validatePending(row);this.clearWriteBody(row);const data=this.writeData(row);return {id:String(row.id),profileId:String(row.profileId),profileName:data.profileName,name:data.input.name,reason:data.input.reason,createdAt:Number(row.createdAt),expiresAt:Number(row.expiresAt),state:row.state as AssetWriteRequest['state'],...(data.assetId?{assetId:data.assetId,revision:data.revision}:{})}}
  activityWrites(active: boolean) {
    this.servers.assertUnlocked()
    this.pendingWrites()
    const sql = active ? "SELECT * FROM asset_writes WHERE state='awaiting_approval'" : "SELECT * FROM asset_writes WHERE state!='awaiting_approval'"
    return this.db.prepare(sql).all().map(row => this.writeSummary(row))
  }
  listWrites(){this.servers.assertUnlocked();return this.db.prepare("SELECT * FROM asset_writes ORDER BY (state='awaiting_approval') DESC,createdAt DESC,id DESC LIMIT 100").all().map(r=>this.writeSummary(r))}
  pendingWrites(){if(this.servers.vaultState!=='unlocked')return 0;for(const row of this.db.prepare("SELECT * FROM asset_writes WHERE state='awaiting_approval'").all())this.validatePending(row);return Number(this.db.prepare("SELECT COUNT(*) AS n FROM asset_writes WHERE state='awaiting_approval'").get()!.n)}
  pendingWriteIds(){if(this.servers.vaultState!=='unlocked')return [];this.pendingWrites();return this.db.prepare("SELECT id FROM asset_writes WHERE state='awaiting_approval' ORDER BY createdAt,id").all().map(r=>String(r.id))}
  reviewWrite(raw:unknown):AssetWriteReview{this.servers.assertUnlocked();const row=this.writeRow(parse(idSchema,raw)),request=this.writeSummary(row),data=this.writeData(row),{requestKey:_key,reason:_reason,...after}=data.input;return {contentAvailable:data.contentAvailable!==false,request,before:data.before,after,beforeTags:data.beforeTags,afterTags:data.afterTags}}
  writeForProfile(profileId:string,raw:unknown):AssetWriteRequest{
    this.servers.assertUnlocked();const parsed=parse(assetWriteToolSchema,raw),input=parsed.requestId?{requestId:parsed.requestId}:parse(assetWriteDraftSchema,parsed);this.operations.assetScope(profileId)
    if('requestId' in input){const row=this.writeRow(input.requestId);if(row.profileId!==profileId)throw new AppError('ACCESS_DENIED');return this.writeSummary(row)}
    const digest=createHash('sha256').update(JSON.stringify(input)).digest('hex'),requestKeyHash=createHash('sha256').update(input.requestKey).digest('hex'),old=this.db.prepare('SELECT * FROM asset_writes WHERE profileId=? AND requestKeyHash=?').get(profileId,requestKeyHash)
    if(old){if(this.writeData(old).digest!==digest)throw new AppError('INVALID_INPUT');return this.writeSummary(old)}
    const {scope,policy}=this.checkWrite(profileId,input)
    if(Number(this.db.prepare('SELECT COUNT(*) AS n FROM asset_writes').get()!.n)>=1000||Number(this.db.prepare("SELECT COUNT(*) AS n FROM asset_writes WHERE state='awaiting_approval'").get()!.n)>=100)throw new AppError('OPERATION_LIMIT')
    const id=randomUUID(),now=Date.now(),before=input.id?this.get(input.id):null,tags=this.getTags(),data={input,digest,profileName:scope.name,profileRevision:scope.revision,policyRevision:policy.revision,writeEpoch:this.writeEpoch,before,beforeTags:tags.tags.filter(t=>before?.tagIds.includes(t.id)),afterTags:tags.tags.filter(t=>input.tagIds.includes(t.id))}
    this.db.prepare("INSERT INTO asset_writes(id,profileId,requestKeyHash,state,createdAt,expiresAt,detail) VALUES(?,?,?,'awaiting_approval',?,?,?)").run(id,profileId,requestKeyHash,now,Math.min(now+300000,this.operations.listProfiles().find(p=>p.id===profileId)?.expiresAt??Infinity),this.encode(`asset-write:${id}`,data))
    if(!scope.assetWriteRequiresApproval&&!policy.forceApproval)return this.decideWrite({id,approve:true})
    return this.writeSummary(this.writeRow(id))
  }
  decideWrite(raw:unknown):AssetWriteRequest{
    this.servers.assertUnlocked();const input=parse(z.object({id:idSchema,approve:z.boolean()}).strict(),raw),row=this.writeRow(input.id);this.validatePending(row);if(row.state!=='awaiting_approval')return this.writeSummary(row)
    if(!input.approve){this.db.prepare("UPDATE asset_writes SET state='rejected' WHERE id=? AND state='awaiting_approval'").run(input.id);return this.writeSummary(this.writeRow(input.id))}
    const data=this.writeData(row);this.db.exec('SAVEPOINT asset_dispatch')
    try{
      const checked=this.writeRow(input.id);this.validatePending(checked);if(checked.state!=='awaiting_approval')throw new AppError('ASSET_CHANGED');this.checkWrite(String(row.profileId),data.input)
      const {requestKey:_key,reason,...draft}=data.input,saved=this.save(draft,`agent:${data.profileName}`,reason)
      if(!data.input.id)this.operations.grantCreatedAsset(String(row.profileId),saved.id)
      this.db.prepare("UPDATE asset_writes SET state='succeeded',detail=? WHERE id=? AND state='awaiting_approval'").run(this.encode(`asset-write:${input.id}`,{...data,assetId:saved.id,revision:saved.revision}),input.id)
      this.db.exec('RELEASE asset_dispatch')
    }catch(error){this.db.exec('ROLLBACK TO asset_dispatch');this.db.exec('RELEASE asset_dispatch');throw error}
    return this.writeSummary(this.writeRow(input.id))
  }
  forBackup(){return this.metadata().map(doc=>this.get(doc.id))}
  restoreTags(source:ServerTags,mapping:Map<string,string>):Map<string,string>{
    const target=this.getTags(),tagMap=new Map<string,string>()
    for(const tag of source.tags){let match=target.tags.find(t=>t.name.toLocaleLowerCase('en-US')===tag.name.toLocaleLowerCase('en-US'));if(!match){match={id:randomUUID(),name:tag.name,color:tag.color};target.tags.push(match)}tagMap.set(tag.id,match.id)}
    for(const [old,id]of mapping)target.assignments[id]=(source.assignments[old]??[]).map(tag=>tagMap.get(tag)!)
    this.saveTags(target);return tagMap
  }
}

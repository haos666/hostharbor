import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { msg, errorText, getLocale } from '../../../shared/i18n'
import type { AssetWriteRequest, AssetWriteReview } from '../../../shared/assets'
import { Dialog } from './Dialog'
import { Toast } from './Toast'
const api=window.hostharbor
// Linear bounded line alignment: removed and added lines stay literal text.
export function AssetDiff({before,after}:{before:string;after:string}){
 const old=before.split('\n'),next=after.split('\n');let start=0,end=0
 if(old.length+next.length>2000)return <div><h4>{msg('assetWrite.before')}</h4><pre className="asset-diff">{before}</pre><h4>{msg('assetWrite.after')}</h4><pre className="asset-diff">{after}</pre></div>
 while(start<old.length&&start<next.length&&old[start]===next[start])start++
 while(end<old.length-start&&end<next.length-start&&old[old.length-1-end]===next[next.length-1-end])end++
 const context=3,lines=[...old.slice(Math.max(0,start-context),start).map(text=>({kind:'same',text})),...old.slice(start,old.length-end).map(text=>({kind:'removed',text})),...next.slice(start,next.length-end).map(text=>({kind:'added',text})),...next.slice(next.length-end,next.length-end+context).map(text=>({kind:'same',text}))]
 return <pre className="asset-diff">{lines.map((line,i)=><span className={line.kind} key={i}>{line.kind==='added'?'+ ':line.kind==='removed'?'- ':'  '}{line.text}{'\n'}</span>)}</pre>
}
export function AssetWriteApprovals({onRefresh,targetId}:{targetId?:string|null;onRefresh:()=>Promise<void>}){
 const [requests,setRequests]=useState<AssetWriteRequest[]>([]),[review,setReview]=useState<AssetWriteReview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>{let active=true,pending=false;const load=async()=>{if(pending)return;pending=true;try{const r=await api.listAssetWrites();if(active){if(r.ok){setRequests(r.value);setReview(old=>old?{...old,request:r.value.find(v=>v.id===old.request.id)??old.request}:null)}else setError(errorText(r.error))}}catch{if(active)setError(msg('assets.failed'))}finally{pending=false}};void load();const timer=setInterval(()=>void load(),1500);return()=>{active=false;clearInterval(timer)}},[])
 useEffect(()=>{if(targetId)void open(targetId)},[targetId])
 async function open(id:string){if(busy)return;setBusy(true);try{const r=await api.getAssetWriteReview(id);if(r.ok)setReview(r.value);else setError(errorText(r.error))}catch{setError(msg('assets.failed'))}finally{setBusy(false)}}
 async function decide(approve:boolean){if(!review||busy)return;setBusy(true);try{const r=await api.decideAssetWrite({id:review.request.id,approve});if(r.ok){setReview(old=>old?{...old,request:r.value}:null);setRequests(old=>old.map(v=>v.id===r.value.id?r.value:v));void onRefresh()}else setError(errorText(r.error))}catch{setError(msg('assets.failed'))}finally{setBusy(false)}}
 return <>{requests.length>0&&<details className="asset-write-panel" open={requests.some(r=>r.state==='awaiting_approval')}><summary>{msg('assetWrite.requests')} · {requests.filter(r=>r.state==='awaiting_approval').length}</summary><div className="asset-write-list">{requests.map(r=><div key={r.id}><span><strong>{r.name}</strong><small>{msg('lan.source')} · {r.profileName} · {new Date(r.createdAt).toLocaleString(getLocale())}</small></span><span>{msg(`assetWrite.state.${r.state}`)}</span><button className="text-button" disabled={busy} onClick={()=>void open(r.id)}>{msg('assetWrite.review')}</button></div>)}</div></details>}
 {error&&<Toast message={error} error onDismiss={()=>setError('')}/>}
 {review&&<Dialog className="asset-document-dialog" labelledBy="asset-write-title" onDismiss={()=>{if(!busy)setReview(null)}}><header className="asset-document-heading"><h2 id="asset-write-title">{msg('assetWrite.review')}</h2><button className="icon-button" disabled={busy} aria-label={msg('agentWorkspace.cancel')} onClick={()=>setReview(null)}><X size={18}/></button></header><div className="asset-document-body"><p className="asset-exposure-warning">{msg('assetWrite.reviewHelp')}</p><p>{msg('lan.source')} · {review.request.profileName} · {msg(`assetWrite.state.${review.request.state}`)}</p><p>{review.request.reason}</p>{review.contentAvailable?<><h3>{msg('assets.name')}</h3><AssetDiff before={review.before?.name??''} after={review.after.name}/><h3>{msg('assets.tags')}</h3><AssetDiff before={review.beforeTags.map(t=>t.name).join(', ')} after={review.afterTags.map(t=>t.name).join(', ')}/><h3>{msg('assets.content')}</h3><AssetDiff before={review.before?.markdown??''} after={review.after.markdown}/></>:<p>{msg('assetWrite.bodyCleared')}</p>}</div><footer className="asset-document-footer"><span/>{review.request.state==='awaiting_approval'?<><button className="destructive-button" disabled={busy} onClick={()=>void decide(false)}>{msg('assetWrite.reject')}</button><button className="credential-primary" disabled={busy} onClick={()=>void decide(true)}>{msg('assetWrite.approve')}</button></>:<button className="quiet-button" onClick={()=>setReview(null)}>{msg('agentWorkspace.cancel')}</button>}</footer></Dialog>}</>
}

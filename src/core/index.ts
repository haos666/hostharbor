import { KnowledgeService } from './knowledge/service'
import { AssetService } from './assets/service'
import { ServerTagsService } from './servers/tags'
import { InspectionService } from './inspection/service'
import { FileService } from './files/service'
import { BackupService } from './backup/service'
import { DesktopSession, desktopPublicMethods } from './security/desktop-session'
import { join } from 'node:path'
import { ServerService } from './servers/service'
import { ApplicationService } from './applications/service'
import { InvestigationService } from './investigation/service'
import { AiService } from './ai/service'
import { OperationService } from './operations/service'
import { LocalMcpServer } from './mcp/server'
import { idSchema, parse } from './validation'
import { z } from 'zod'
import { Store } from './storage/database'
import { AppError, failure } from '../shared/errors'

const port = process.parentPort
if (!port || !process.argv[2]) throw new Error('Core requires a parent and data directory')
const service = new ServerService(new Store(join(process.argv[2], 'hostharbor.sqlite')))
const desktop = new DesktopSession(process.argv[2], service)
const ai = new AiService(service)
const operations = new OperationService(service, ai)
const knowledge = new KnowledgeService(operations, join(__dirname.includes('app.asar/') ? join(__dirname,'../../..') : join(__dirname,'../../work'),'knowledge-runtime/worker.cjs'))
const assets = new AssetService(operations)
assets.startLifecycle()
const files = new FileService(operations)
const investigations = new InvestigationService(operations, ai)
const applications = new ApplicationService(operations, investigations)
const inspections = new InspectionService(operations, applications, investigations, ai)
const backup = new BackupService(service, operations, () => investigations.busy)
const mcpPort = process.argv[3] === undefined ? 43821 : Number(process.argv[3])
if (!Number.isInteger(mcpPort) || mcpPort < 0 || mcpPort > 65535) throw new AppError('INVALID_INPUT')
const mcp = new LocalMcpServer(operations, mcpPort, applications, files, inspections, assets, knowledge)
port.on('message', (event) => {
  const message = event.data as { id?: unknown; method?: unknown; payload?: unknown }
  if (typeof message?.id !== 'number' || typeof message.method !== 'string') return
  const revision = desktop.revision
  void dispatch(message.method, message.payload).then(
    (value) => {
      try {
        if (!desktopPublicMethods.has(message.method as string)) desktop.assertRevision(revision)
        port.postMessage({ type: 'result', id: message.id, result: { ok: true, value } })
      } catch (error) { port.postMessage({ type: 'result', id: message.id, result: failure(error) }) }
    },
    (error: unknown) => port.postMessage({ type: 'result', id: message.id, result: failure(error) }),
  )
})
async function dispatch(method: string, payload: unknown): Promise<unknown> {
  if (!desktopPublicMethods.has(method)) desktop.assertOpen()
  switch (method) {
    case 'knowledge': {
      const i=parse(z.object({action:z.enum(['recall','indexStatus','indexActivity','configureIndex','clearIndex','rebuildIndex','health','maintenanceState','graph','workspace','workspaceStamp','getDocument','saveModule','deleteModule','saveDocument','change','versions','restoreVersion','requests','review','decide']),payload:z.unknown().optional()}).strict(),payload)
      switch(i.action){
        case 'getDocument': return knowledge.getDesktop(i.payload)
        case 'indexStatus': return knowledge.indexStatus()
        case 'indexActivity': return knowledge.indexActivity()
        case 'clearIndex': return knowledge.clearMemory()
        case 'configureIndex': return knowledge.configureIndex(i.payload)
        case 'rebuildIndex': return knowledge.rebuildIndex(i.payload)
        case 'health': return knowledge.health(undefined,i.payload)
        case 'maintenanceState': return knowledge.maintenanceState(undefined,i.payload)
        case 'graph': return knowledge.graph(i.payload)
        case 'recall': return knowledge.recall(undefined,i.payload)
        case 'workspace': return knowledge.workspace(i.payload)
        case 'workspaceStamp': return knowledge.workspaceStamp()
        case 'saveModule': return knowledge.saveModule(i.payload)
        case 'deleteModule': return knowledge.deleteModule(i.payload)
        case 'saveDocument': return knowledge.saveDesktop(i.payload)
        case 'change': case 'restoreVersion': return knowledge.changeDesktop(i.payload)
        case 'versions': return knowledge.versions(undefined,i.payload)
        case 'requests': return knowledge.requests()
        case 'review': return knowledge.review(i.payload)
        case 'decide': return knowledge.decide(i.payload)
      }
    }
    case 'listAssetWrites': return assets.listWrites()
    case 'getAssetWriteReview': return assets.reviewWrite(payload)
    case 'decideAssetWrite': return assets.decideWrite(payload)
    case 'getAssetVersions': return assets.versions(payload)
    case 'restoreAssetVersion': return assets.restoreVersion(payload)
    case 'queryAssets': return assets.query(payload as import('../shared/assets').AssetListInput)
    case 'getAsset': return assets.get(payload)
    case 'saveAsset': return assets.save(payload)
    case 'deleteAsset': return assets.remove(payload)
    case 'getAssetTags': return assets.getTags()
    case 'saveAssetTags': return assets.saveTags(payload)
    case 'getAssetReads': return assets.reads(payload)

    case 'ignoreInspectionFinding': return inspections.ignore(payload)
    case 'draftInspectionException': {const revision=desktop.revision;return inspections.draftException(payload,()=>desktop.assertRevision(revision))}
    case 'saveInspectionException': return inspections.saveException(payload)
    case 'queryInspectionCatalog': return inspections.catalog(payload)
    case 'getInspectionWorkspace': return inspections.workspace(payload)
    case 'saveInspectionPlan': return inspections.save(payload)
    case 'draftInspectionPlan': { const revision = desktop.revision; return inspections.draft(payload, () => desktop.assertRevision(revision)) }
    case 'listInspectionReports': return inspections.reports(payload)
    case 'getInspectionReport': return inspections.report(payload)
    case 'deleteInspectionReport': return inspections.removeReport(payload)
    case 'backupSummary': return backup.summary()
    case 'exportBackup': { const i = parse(z.object({ path: z.string().max(4096), password: z.string().max(1048576) }).strict(), payload), revision = desktop.revision; return backup.export(i.path, i.password, () => desktop.assertRevision(revision)) }
    case 'previewBackup': { const i = parse(z.object({ path: z.string().max(4096), password: z.string().max(1048576) }).strict(), payload), revision = desktop.revision; return backup.preview(i.path, i.password, () => desktop.assertRevision(revision)) }
    case 'commitBackup': { const revision = desktop.revision; return backup.commit(payload, () => desktop.assertRevision(revision)) }
    case 'cancelBackup': return backup.clear()
    case 'recentTerminalServers': return operations.recentTerminalServers()
    case 'terminal': {
      const revision = desktop.revision
      return operations.terminal(payload, () => desktop.assertRevision(revision))
    }
    case 'closeTerminals': return operations.closeTerminals()
    case 'browseFiles': { const i = parse(z.object({ profileId: idSchema, request: z.unknown() }).strict(), payload); const revision = desktop.revision; return files.browse(i.profileId, i.request, () => desktop.assertRevision(revision)) }
    case 'fileWorkspace': return files.workspace(payload)
    case 'getFileAccess': { const i = parse(z.object({ profileId: idSchema, serverId: idSchema }).strict(), payload); return files.access(i.profileId, i.serverId) }
    case 'saveFileAccess': return files.save(payload)
    case 'startFileTransfer': { const i = parse(z.object({ profileId: idSchema, request: z.unknown() }).strict(), payload); const revision = desktop.revision; return files.start(i.profileId, i.request, () => desktop.assertRevision(revision)) }
    case 'getMcpLockSettings': return desktop.get()
    case 'saveMcpLockSettings': return desktop.save(payload)
    case 'lockDesktop': operations.closeTerminals(); try{knowledge.interruptPending();assets.interruptPending()}finally{backup.clear();desktop.lock()}return
    case 'listApplications': return applications.list(payload)
    case 'saveApplication': return applications.save(payload)
    case 'deleteApplication': return applications.remove(payload)
    case 'editServerDossier': return investigations.edit(payload)
    case 'getServerDossier': return investigations.get(payload)
    case 'startInvestigation': return investigations.start(payload)
    case 'cancelInvestigation': return investigations.cancel(payload)
    case 'testAiTools': return ai.probe(payload)
    case 'getAiSettings': return ai.get()
    case 'saveAiProvider': return ai.save(payload)
    case 'removeAiProvider': return ai.remove(payload)
    case 'listAiModels': return ai.models(payload)
    case 'queryActivity': return operations.activity(payload, assets, knowledge)
    case 'queryHistory': return operations.history(payload)
    case 'getOperation': return operations.get(parse(idSchema, payload))
    case 'getRecordingStorage': return operations.recordings.stats()
    case 'saveRecordingSettings': return operations.recordings.save(payload)
    case 'cleanRecordings': operations.recordings.maintain(); return operations.recordings.stats()
    case 'clearOperationOutput': return operations.recordings.clearOutput(parse(idSchema, payload))
    case 'deleteOperation': return operations.deleteRecord(payload)
    case 'reclaimRecordingSpace': return operations.recordings.reclaim()
    case 'getChannelApprovalPolicy': return operations.policy.channel(payload)
    case 'saveChannelApprovalPolicy': return operations.policy.saveChannel(payload)
    case 'getApprovalPolicy': return operations.policy.get()
    case 'saveApprovalPolicy': return operations.policy.save(payload)
    case 'previewApprovalPolicy': return operations.previewPolicy(payload)
    case 'queryProfiles': return operations.queryProfiles(payload)
    case 'deleteProfile': return operations.deleteProfile(payload)
    case 'listProfiles': return operations.listProfiles()
    case 'createProfile': return operations.createProfile(payload)
    case 'updateProfile': return operations.updateProfile(payload)
    case 'prepareProfileToken': return operations.prepareProfileToken(payload)
    case 'installationProfile': return operations.installationProfile(payload)
    case 'revokeProfile': return operations.revokeProfile(payload)
    case 'mcpStatus': return mcp.status()
    case 'startMcp': return mcp.start(payload)
    case 'stopMcp': return mcp.stop()
    case 'listOperations': return operations.list()
    case 'decideOperation': return operations.decide(payload)
    case 'cancelOperation': return operations.cancel(parse(idSchema, payload))
    case 'readOperationOutput': { const input = parse(z.object({ id: idSchema, cursor: z.number().int().min(0) }).strict(), payload); return operations.read(input.id, input.cursor) }
    case 'approvalSnapshot': return { vault: service.vaultState, ids: [...operations.pendingIds(),...assets.pendingWriteIds(),...knowledge.pendingIds()] }
    case 'status': return { vault: desktop.vaultState, backgroundMcp: desktop.backgroundMcp, mcp: mcp.status(), pendingApprovals: operations.pendingCount()+assets.pendingWrites()+knowledge.pendingIds().length }
    case 'validateKey':
    case 'unlock':
    case 'unlockDesktop': {
      if (!(payload instanceof Uint8Array)) throw new AppError('KEY_UNAVAILABLE')
      const key = Buffer.from(payload)
      try { if (method === 'validateKey') service.validateKey(key); else { desktop.unlock(key, method === 'unlockDesktop'); try { operations.recordings.maintain() } catch (error) { desktop.lock(true); throw error } } } finally { key.fill(0); payload.fill(0) }
      return
    }
    case 'lock': backup.clear(); return desktop.lock(true)
    case 'getServerTags': return new ServerTagsService(service).get()
    case 'saveServerTags': return new ServerTagsService(service).save(payload)
    case 'listProxies': return service.migrateProxies()
    case 'saveProxy': return service.saveProxy(payload)
    case 'deleteProxy': return service.deleteProxy(payload)
    case 'listServers': return service.listServers()
    case 'saveServer': return service.saveServer(payload)
    case 'deleteServer': return service.deleteServer(payload)
    case 'listCredentials': return service.listCredentials()
    case 'saveCredential': return service.saveCredential(payload)
    case 'deleteCredential': return service.deleteCredential(payload)
    case 'testConnection': return service.testConnection(payload)
    case 'trustHost': return service.trustHost(payload)
    default: throw new AppError('INVALID_INPUT')
  }
}
process.on('exit', () => { knowledge.close(); backup.close(); investigations.close(); ai.close(); operations.close(); void mcp.stop(); service.close() })
port.postMessage({ type: 'core-ready', protocolVersion: 1 })

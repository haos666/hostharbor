import { lanUrls, requestScope } from './network'
import { KnowledgeService } from '../knowledge/service'
import { AssetService } from '../assets/service'
import type { InspectionService } from '../inspection/service'
import { FileService } from '../files/service'
import { mcpInstructions } from '../../shared/mcp-instructions'
import type { AddressInfo } from 'node:net'
import { createServer, type Server } from 'node:http'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { AppError, failure } from '../../shared/errors'
import type { McpStatus } from '../../shared/contracts'
import { type OperationService } from '../operations/service'
import type { ApplicationService } from '../applications/service'
import { mcpToolDefinitions } from '../../shared/mcp-tools'
import { knowledgeToolDefinitions } from '../../shared/knowledge'

const knowledgeCatalog = {
  tools: Object.keys(knowledgeToolDefinitions),
  refresh: 'If any tool is missing, refresh tools/list or reconnect this MCP client. Until then use search_module for literal terms and get_module_document for reading.',
}

// Stateless transport; operation lifetime and identity belong to the application,
// never MCP session IDs or clientInfo supplied by the caller.
export class LocalMcpServer {
  private server: Server | undefined
  private url: string | null = null
  private starting = false
  private inFlight = 0
  private subscriptions = 0
  constructor(readonly operations: OperationService, private readonly listenPort = 43821, private readonly applications?: ApplicationService, private readonly files = new FileService(operations), private readonly inspections?: InspectionService, private readonly assets = new AssetService(operations), private readonly knowledge = new KnowledgeService(operations)) {}
  status(): McpStatus {
    const address = this.server?.address()
    const status = { running: !!this.url, url: this.url }
    if (!address || typeof address === 'string' || address.address !== '0.0.0.0') return status
    return { ...status, lanUrls: lanUrls(address.port) }
  }
  async start(bind: unknown = '127.0.0.1'): Promise<McpStatus> {
    if (bind !== '127.0.0.1' && bind !== '0.0.0.0') throw new AppError('INVALID_INPUT')
    this.operations.servers.assertUnlocked()
    if (this.url) return this.status()
    if (this.starting) throw new AppError('MCP_FAILED')
    this.starting = true
    // The wildcard listener is opt-in for this run only.
    const server = createServer({ maxHeaderSize: 8192, requestTimeout: 10000, headersTimeout: 10000 }, (request, response) => {
      void (async () => {
        response.setHeader('Cache-Control', 'no-store')
        const scope = requestScope(bind === '0.0.0.0', request.socket, request.headers)
        if (!scope) { response.writeHead(403).end(); return }
        if (request.url !== '/mcp') { response.writeHead(404).end(); return }
        const auth = request.headers.authorization
        let profileId: string
        try { if (!auth?.startsWith('Bearer ')) throw new AppError('ACCESS_DENIED'); profileId = this.operations.authenticate(auth.slice(7), scope === 'lan') }
        catch { response.writeHead(401).end(); return }
        // The catalog is fixed for the lifetime of this server. A new stream
        // (including resubscription after an upgrade) invalidates client caches
        // once. Never send tool results, profile data or credentials over GET.
        if (request.method === 'GET' && request.headers.accept?.split(',').some(v => v.trim() === 'text/event-stream')) {
          if (this.subscriptions >= 8) { response.writeHead(429).end(); return }
          this.subscriptions++
          const revoke = (id: string) => { if (id === profileId) response.end() }
          this.operations.profileInvalidated.add(revoke)
          const heartbeat = setInterval(() => {
            try {
              if (this.operations.authenticate(auth.slice(7), scope === 'lan') !== profileId || !response.write(': keepalive\n\n')) response.end()
            } catch { response.end() }
          }, 30000)
          heartbeat.unref()
          response.once('close', () => {
            clearInterval(heartbeat)
            this.operations.profileInvalidated.delete(revoke)
            this.subscriptions--
          })
          response.writeHead(200, { 'Content-Type': 'text/event-stream' })
          response.write('event: message\ndata: {"jsonrpc":"2.0","method":"notifications/tools/list_changed"}\n\n')
          return
        }
        if (request.method !== 'POST') { response.writeHead(405, { Allow: 'POST' }).end(); return }
        if (this.inFlight >= 16) { response.writeHead(429).end(); return }
        this.inFlight++
        const mcp = new McpServer({ name: 'hostharbor', version: '0.4.0' }, { instructions: mcpInstructions })
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 1048576 })
        const invoke = async (work: () => unknown) => {
          try {
            // Reauthenticate each tool dispatch, including revocation during body upload.
            if (this.operations.authenticate(auth!.slice(7), scope === 'lan') !== profileId) throw new AppError('ACCESS_DENIED')
            const value = await work()
            if (this.operations.authenticate(auth!.slice(7), scope === 'lan') !== profileId) throw new AppError('ACCESS_DENIED')
            return { content: [{ type: 'text' as const, text: JSON.stringify(value) }] }
          } catch (error) { return { isError: true, content: [{ type: 'text' as const, text: JSON.stringify(failure(error)) }] } }
        }
        if (this.inspections) {
          const inspections = this.inspections
          mcp.registerTool('list_inspection_plans', mcpToolDefinitions.list_inspection_plans, input => invoke(() => inspections.listPlans(profileId, input)))
          mcp.registerTool('get_inspection_plan', mcpToolDefinitions.get_inspection_plan, ({serverId}) => invoke(() => inspections.getPlan(profileId, serverId)))
          mcp.registerTool('submit_inspection_report', mcpToolDefinitions.submit_inspection_report, input => invoke(() => inspections.submit(profileId, input)))
        }
        const writeResult = (value: import('../../shared/knowledge').KnowledgeRequest, compact?: boolean) =>
          compact
            ? {
                requestId: value.id,
                state: value.state,
                moduleId: value.moduleId,
                documentId: value.documentId,
                revision: value.revision,
                sectionId: value.sectionId,
                ...(value.state === 'awaiting_approval' ? { expiresAt: value.expiresAt } : {}),
              }
            : { ...value, requestId: value.id }
        mcp.registerTool('check_module_health',mcpToolDefinitions.check_module_health,input=>invoke(()=>this.knowledge.health(profileId,input)))
        mcp.registerTool('get_maintenance_state',mcpToolDefinitions.get_maintenance_state,input=>invoke(()=>this.knowledge.maintenanceState(profileId,input)))
        mcp.registerTool('analyze_knowledge_changes',mcpToolDefinitions.analyze_knowledge_changes,input=>invoke(()=>this.knowledge.analyze(profileId,input)))
        mcp.registerTool('record_knowledge_review',mcpToolDefinitions.record_knowledge_review,input=>invoke(()=>writeResult(this.knowledge.submit(profileId,'review',input))))
        mcp.registerTool('create_module', mcpToolDefinitions.create_module, (input) =>
          invoke(() => writeResult(this.knowledge.createModule(profileId, input))),
        )
        mcp.registerTool('list_modules', mcpToolDefinitions.list_modules, (input) =>
          invoke(() => ({
            ...this.knowledge.list(profileId, input),
            knowledgeCatalog,
          })),
        )
        mcp.registerTool('get_module_index', mcpToolDefinitions.get_module_index, (input) =>
          invoke(() => this.knowledge.index(profileId, input)),
        )
        mcp.registerTool('recall_memory', mcpToolDefinitions.recall_memory, (input) =>
          invoke(async () => {
            const result = await this.knowledge.recall(profileId, input)
            if (!input.compact) return result
            return {
              ...result,
              hits: result.hits.map(({ updatedAt, matchedBy, otherSections, facts, ...hit }) => ({
                ...hit,
                ...(otherSections.length ? { otherSections } : {}),
                ...(facts.length ? { facts } : {}),
              })),
            }
          }),
        )
        mcp.registerTool('get_module_section', mcpToolDefinitions.get_module_section, (input) =>
          invoke(() => {
            const page = this.knowledge.readSection(profileId, input)
            if (!input.compact || !('markdown' in page)) return page
            return {
              revision: page.revision,
              markdown: page.markdown,
              complete: page.complete,
              editable: page.editable,
              ...(page.complete
                ? { sectionReceipt: page.sectionReceipt }
                : { readSession: page.readSession, nextCursor: page.nextCursor }),
            }
          }),
        )
        mcp.registerTool('edit_module_document', mcpToolDefinitions.edit_module_document, (input) =>
          invoke(() => writeResult(this.knowledge.submit(profileId, 'edit', input), input.compact)),
        )
        mcp.registerTool('search_module', mcpToolDefinitions.search_module, (input) =>
          invoke(() => this.knowledge.search(profileId, input)),
        )
        mcp.registerTool('get_module_document', mcpToolDefinitions.get_module_document, (input) =>
          invoke(() => this.knowledge.readDocument(profileId, input)),
        )
        mcp.registerTool('save_module_document', mcpToolDefinitions.save_module_document, (input) =>
          invoke(() => writeResult(this.knowledge.submit(profileId, 'save', input))),
        )
        mcp.registerTool('change_module_structure', mcpToolDefinitions.change_module_structure, (input) =>
          invoke(() => writeResult(this.knowledge.submit(profileId, 'change', input))),
        )
        mcp.registerTool('list_module_versions', mcpToolDefinitions.list_module_versions, (input) =>
          invoke(() => this.knowledge.versions(profileId, input)),
        )
        mcp.registerTool('get_module_write', mcpToolDefinitions.get_module_write, (input) =>
          invoke(() => writeResult(this.knowledge.request(profileId, input), input.compact)),
        )
        mcp.registerTool('get_file_access', mcpToolDefinitions.get_file_access, ({ serverId }) => invoke(() => this.files.describe(profileId, serverId)))
        mcp.registerTool('list_remote_files', mcpToolDefinitions.list_remote_files, input => invoke(() => this.files.browse(profileId, input)))
        mcp.registerTool('upload_file', mcpToolDefinitions.upload_file, input => invoke(() => this.files.start(profileId, { ...input, direction: 'upload' })))
        mcp.registerTool('download_file', mcpToolDefinitions.download_file, input => invoke(() => this.files.start(profileId, { ...input, direction: 'download' })))
        mcp.registerTool('save_asset',mcpToolDefinitions.save_asset,input=>invoke(()=>this.assets.writeForProfile(profileId,input)))
        mcp.registerTool('list_assets', mcpToolDefinitions.list_assets, input => invoke(() => this.assets.listForProfile(profileId,input)))
        mcp.registerTool('get_asset', mcpToolDefinitions.get_asset, input => invoke(() => this.assets.readForProfile(profileId,input)))
        mcp.registerTool('list_servers', mcpToolDefinitions.list_servers, ({ query }) => invoke(() => this.operations.listServers(profileId).filter(s => !query || [s.name, s.host, ...s.tags.map(t=>t.name)].some(v => v.toLocaleLowerCase().includes(query.toLocaleLowerCase())))))
        if (this.applications) {
          const applications = this.applications
          mcp.registerTool('get_server_context', mcpToolDefinitions.get_server_context, ({ serverId }) => invoke(() => applications.serverContext(profileId, serverId)))
          mcp.registerTool('find_applications', mcpToolDefinitions.find_applications, input => invoke(() => applications.find(profileId, input)))
          mcp.registerTool('query_application_logs', mcpToolDefinitions.query_application_logs, input => invoke(() => applications.queryLogs(profileId, input)))
        }
        mcp.registerTool('start_command', mcpToolDefinitions.start_command, (input) => invoke(() => this.operations.start(profileId, input)))
        mcp.registerTool('get_operation', mcpToolDefinitions.get_operation, ({ id }) => invoke(() => this.operations.get(id, profileId)))
        mcp.registerTool('read_output', mcpToolDefinitions.read_output, ({ id, cursor }) => invoke(() => this.operations.read(id, cursor, profileId)))
        mcp.registerTool('cancel_operation', mcpToolDefinitions.cancel_operation, ({ id }) => invoke(() => this.operations.cancel(id, profileId)))
        let cleaned = false
        const cleanup = () => { if (cleaned) return; cleaned = true; this.inFlight--; void transport.close().catch(() => {}); void mcp.close().catch(() => {}) }
        response.once('close', cleanup)
        try { await mcp.connect(transport); await transport.handleRequest(request, response) }
        catch { if (!response.headersSent) response.writeHead(500).end(); else response.end() }
        finally { if (response.writableEnded) cleanup() }
      })().catch(() => { if (!response.headersSent) response.writeHead(500).end(); else response.end() })
    })
    server.maxConnections = 32
    server.on('error', () => { if (this.server === server) { this.url = null; this.server = undefined; server.closeAllConnections(); server.close() } })
    try {
      await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(this.listenPort, bind, () => { server.removeListener('error', reject); resolve() }) })
      this.server = server; this.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`
      return this.status()
    } catch { server.close(); throw new AppError('MCP_FAILED') }
    finally { this.starting = false }
  }
  async stop(): Promise<void> {
    const server = this.server; this.server = undefined; this.url = null
    if (server) { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())) }
  }
}

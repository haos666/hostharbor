import { KnowledgeMaintenance, ReviewDetails } from './KnowledgeMaintenance'
import { useLayoutEffect, useEffect, useRef, useState } from 'react'
import { BookOpen, X, Settings, ArrowLeft, LoaderCircle, Search } from 'lucide-react'
import type { AppStatus, AccessProfile } from '../../../shared/contracts'
import type {
  KnowledgeModule,
  KnowledgeDocument,
  KnowledgeWorkspace,
  KnowledgeSummary,
  KnowledgeRequest,
  KnowledgeReview,
} from '../../../shared/knowledge'
import type { KnowledgeCommand } from '../../../shared/knowledge-api'
import { errorText, getLocale, msg } from '../../../shared/i18n'
import { compareFiles, KnowledgeCatalog, KnowledgeTree, TreeDivider } from './KnowledgeNavigation'
import { LockedPage } from './LockedPage'
import { Dialog } from './Dialog'
import { Toast } from './Toast'
import { MarkdownDocument } from './MarkdownDocument'
import { AssetDiff } from './AssetWriteApprovals'
const api = window.hostharbor
export async function knowledgeCall<T>(action: KnowledgeCommand['action'], payload?: unknown): Promise<T> {
  const r = await api.knowledge({ action, payload })
  if (!r.ok) throw new Error(errorText(r.error))
  return r.value as T
}
const empty = { stamp: '', modules: [], documents: [] }
// Keep only opaque IDs and offsets in memory for this unlocked desktop session.
const readingPositions = new Map<string, { id: string; top: number }>()
let readingSession: AppStatus['lockRevision'] | undefined
const initialFilter = { query: '', scope: 'all', page: 0 }
export function KnowledgePage({
  guard,
  status,
  onRefresh,
  onSetup,
}: {
  guard: { current: ((work: () => void) => void) | null }
  status: AppStatus
  onRefresh: () => Promise<void>
  onSetup: () => void
}) {
  const [data, setData] = useState<KnowledgeWorkspace>(empty),
    [moduleId, setModuleId] = useState(''),
    [folderId, setFolderId] = useState<string | null>(null),
    [selected, setSelected] = useState<KnowledgeDocument | null>(null),
    [draft, setDraft] = useState<KnowledgeDocument | null>(null),
    [filter, setFilter] = useState(initialFilter),
    [expanded, setExpanded] = useState(new Set<string>()),
    [width, setWidth] = useState(244),
    [query, setQuery] = useState(''),
    [archived, setArchived] = useState(false),
    [maintenanceOpen, setMaintenanceOpen] = useState(false),
    [graphOpen, setGraphOpen] = useState(false),
    [searching, setSearching] = useState(false),
    [focusLine, setFocusLine] = useState<number>(),
    [preview, setPreview] = useState(false),
    [deleting, setDeleting] = useState<{ target: KnowledgeModule; documents: KnowledgeSummary[] } | null>(null),
    [settings, setSettings] = useState<KnowledgeModule | null | false>(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [versions, setVersions] = useState<KnowledgeDocument[] | null>(null),
    [discard, setDiscard] = useState<(() => void) | null>(null)
  const content = useRef<HTMLDivElement>(null)
  const generation = useRef(0),
    unlocked = status.vault === 'unlocked',
    m = data.modules.find((v) => v.id === moduleId),
    dirty = JSON.stringify(draft) !== JSON.stringify(selected)
  const scope = moduleId ? { moduleId } : { catalog: true }
  async function load() {
    const v = await knowledgeCall<KnowledgeWorkspace>('workspace', scope)
    setData(v)
    return v
  }
  useEffect(() => {
    if (!unlocked || readingSession !== status.lockRevision) readingPositions.clear()
    readingSession = status.lockRevision
    if (!unlocked) return
    let active = true
    void knowledgeCall<KnowledgeWorkspace>('workspace', scope)
      .then((v) => {
        if (active) {
          setData(v)
        }
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
      generation.current++
    }
  }, [unlocked, status.lockRevision])
  // Only poll an opaque revision stamp. Keep the current draft intact on external changes.
  useEffect(() => {
    if (!unlocked || !data.stamp || busy) return
    let active = true,
      checking = false
    const refresh = async () => {
      if (checking || document.hidden) return
      checking = true
      try {
        const stamp = await knowledgeCall<string>('workspaceStamp')
        if (active && stamp !== data.stamp) {
          const next = await knowledgeCall<KnowledgeWorkspace>('workspace', scope)
          if (active) setData(next)
        }
      } catch (e) {
        if (active) setError((e as Error).message)
      } finally {
        checking = false
      }
    }
    const timer = setInterval(() => void refresh(), 2500)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [unlocked, data.stamp, busy, moduleId])
  useLayoutEffect(() => {
    guard.current = unlocked ? navigate : null
    return () => {
      guard.current = null
    }
  })
  function navigate(work: () => void) {
    if (busy) return
    if (dirty) setDiscard(() => work)
    else work()
  }
  async function job(work: () => Promise<void>) {
    if (busy) return
    const epoch = ++generation.current
    setBusy(true)
    try {
      await work()
    } catch (e) {
      if (epoch === generation.current) setError(e instanceof Error ? e.message : msg('assets.failed'))
    } finally {
      if (epoch === generation.current) setBusy(false)
    }
  }
  function backToList() {
    if (moduleId) {
      const epoch = generation.current
      void knowledgeCall<KnowledgeWorkspace>('workspace', { catalog: true })
        .then((v) => {
          if (epoch === generation.current) setData(v)
        })
        .catch((e) => setError(e.message))
    }
    setModuleId('')
    setFocusLine(undefined)
    setSearching(false)
    setMaintenanceOpen(false)
    setGraphOpen(false)
    setSelected(null)
    setDraft(null)
    setVersions(null)
    setQuery('')
    setExpanded(new Set())
    setFolderId(null)
    setArchived(false)
  }
  function reveal(parentId: string | null, documents = docs) {
    setFolderId(parentId)
    setExpanded((old) => {
      const next = new Set(old)
      let id = parentId
      const seen = new Set<string>()
      while (id && !seen.has(id)) {
        seen.add(id)
        next.add(id)
        id = documents.find((item) => item.id === id)?.parentId ?? null
      }
      return next
    })
  }
  async function showDocument(
    target: KnowledgeModule,
    id: string,
    documents: KnowledgeSummary[],
    hit?: Pick<RecallHit, 'revision' | 'matchLine'>,
  ) {
    const epoch = generation.current
    const d = await knowledgeCall<KnowledgeDocument>('getDocument', { moduleId: target.id, documentId: id })
    if (epoch !== generation.current) return
    if (hit && hit.revision !== d.revision) throw new Error(msg('knowledge.newRevision', { version: d.revision }))
    setFocusLine(hit?.matchLine)
    if (hit) setQuery('')
    setModuleId(target.id)
    setSelected(d)
    setDraft(d)
    setVersions(null)
    setPreview(true)
    reveal(d.parentId, documents)
    setArchived(d.archived)
    if (d.kind === 'entry') setQuery('')
  }
  function chooseModule(target: KnowledgeModule) {
    void job(async () => {
      const epoch = generation.current
      const workspace = await knowledgeCall<KnowledgeWorkspace>('workspace', { moduleId: target.id })
      if (epoch !== generation.current) return
      const last = readingPositions.get(target.id)
      const doc = workspace.documents.find((d) => d.id === last?.id && !d.archived && d.kind !== 'folder')
      await showDocument(target, doc?.id ?? target.entryId, workspace.documents)
      if (epoch === generation.current) setData(workspace)
    })
  }
  useLayoutEffect(() => {
    if (!content.current) return
    const last = readingPositions.get(moduleId)
    const top = last && last.id === selected?.id ? last.top : 0
    content.current.scrollTop = top
    const match = content.current.querySelector('.knowledge-hit')
    if (match) match.scrollIntoView({ block: 'center' })
    if (selected && !selected.archived)
      readingPositions.set(moduleId, { id: selected.id, top: content.current.scrollTop })
  }, [moduleId, selected?.id, preview, focusLine])
  async function deleteModule() {
    if (!deleting) return
    const { target, documents } = deleting
    await job(async () => {
      try {
        await knowledgeCall('deleteModule', {
          id: target.id,
          revision: target.revision,
          documents: documents.map(({ id, revision }) => ({ id, revision })),
        })
      } finally {
        setDeleting(null)
      }
      const remaining = data.modules.filter((item) => item.id !== target.id)
      setData({ ...data, modules: remaining, documents: data.documents.filter((d) => d.moduleId !== target.id) })
      readingPositions.delete(target.id)
      backToList()
      setNotice(msg('knowledge.deleted'))
      await load()
    })
  }
  function open(id: string) {
    if (m) navigate(() => void job(() => showDocument(m, id, docs)))
  }
  function createDocument() {
    if (!m) return
    navigate(() => {
      const now = Date.now()
      setSelected(null)
      setDraft({
        id: '',
        moduleId: m.id,
        parentId: folderId,
        kind: 'document',
        title: '',
        filename: '',
        summary: '',
        keywords: [],
        markdown: '# ' + msg('knowledge.newDocument') + '\n\n',
        archived: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
        updatedBy: 'desktop',
        reason: '',
      })
      setPreview(false)
    })
  }
  async function save() {
    if (!draft) return
    await job(async () => {
      const d = await knowledgeCall<KnowledgeDocument>('saveDocument', {
        moduleId: draft.moduleId,
        ...(selected ? { documentId: selected.id, revision: selected.revision } : {}),
        parentId: draft.parentId,
        title: draft.title,
        filename: draft.filename,
        summary: draft.summary,
        keywords: draft.keywords.map((k) => k.trim()).filter(Boolean),
        markdown: draft.markdown,
        reason: msg('knowledge.desktopEdit'),
        requestKey: crypto.randomUUID(),
      })
      setSelected(d)
      setFocusLine(undefined)
      setDraft(d)
      reveal(d.parentId)
      setArchived(false)
      setQuery('')
      setNotice(msg('assets.saved'))
      await load()
    })
  }
  async function change(d: KnowledgeSummary, action: string, fields: Record<string, unknown> = {}) {
    await job(async () => {
      const saved = await knowledgeCall<KnowledgeDocument>('change', {
        moduleId,
        documentId: d.id,
        revision: d.revision,
        action,
        reason: msg('knowledge.desktopEdit'),
        requestKey: crypto.randomUUID(),
        ...fields,
      })
      if (selected?.id === d.id) {
        setSelected(saved)
        setDraft(saved)
        setPreview(true)
        setArchived(saved.archived)
        reveal(saved.parentId)
        setQuery('')
      }
      setVersions(null)
      await load()
      setNotice(msg('assets.saved'))
    })
  }
  const docs = data.documents.filter((d) => d.moduleId === moduleId),
    current = docs.find((d) => d.id === selected?.id),
    stale = !!selected && !!current && current.revision > selected.revision,
    readonly = !!m?.archived || !!draft?.archived
  function path(d: KnowledgeSummary) {
    let name = d.filename,
      parent = d.parentId
    const visited = new Set<string>()
    while (parent && !visited.has(parent)) {
      visited.add(parent)
      const item = docs.find((v) => v.id === parent)
      if (!item) break
      name = item.filename + '/' + name
      parent = item.parentId
    }
    return name
  }
  function enterFolder(id: string, force = false) {
    if (!force && !query.trim() && expanded.has(id)) {
      setExpanded((old) => {
        const next = new Set(old)
        next.delete(id)
        return next
      })
      setFolderId(docs.find((d) => d.id === id)?.parentId ?? null)
    } else reveal(id)
    setQuery('')
    setArchived(false)
  }
  if (!unlocked)
    return (
      <LockedPage
        label={msg('knowledge.workspace')}
        title={msg('knowledge.title')}
        status={status}
        onRefresh={onRefresh}
        onSetup={onSetup}
      />
    )
  return (
    <section className="assets-page knowledge-page">
      {!m ? (
        <KnowledgeCatalog
          data={data}
          busy={busy}
          onOpen={chooseModule}
          onCopyTask={() =>
            void job(async () => {
              setNotice('')
              setError('')
              const result = await api.copyKnowledgeTask()
              if (!result.ok) throw new Error(errorText(result.error))
              setNotice(msg('knowledge.copied'))
            })
          }
          filter={filter}
          setFilter={setFilter}
          onSettings={setSettings}
          onDelete={(target) =>
            void job(async () => {
              const epoch = generation.current
              const { documents } = await knowledgeCall<KnowledgeWorkspace>('workspace', { moduleId: target.id })
              if (epoch === generation.current) setDeleting({ target, documents })
            })
          }
        />
      ) : (
        <>
          <header className="knowledge-reader-header">
            <button className="text-button knowledge-back" disabled={busy} onClick={() => navigate(backToList)}>
              <ArrowLeft size={15} />
              {msg('knowledge.title')}
            </button>
            <span aria-hidden="true">/</span>
            <h1 title={m.name}>{m.name}</h1>
            {m.archived && <small>{msg('knowledge.archived')}</small>}
            <div className="knowledge-actions">
              {!m.archived && (
                <button
                  className="text-button maintenance-open"
                  disabled={busy}
                  onClick={() => setMaintenanceOpen(true)}
                >
                  {msg('maintenance.title')}
                </button>
              )}
              {!m.archived && (
                <button className="text-button memory-open" disabled={busy} onClick={() => setGraphOpen(true)}>
                  {msg('knowledge.relations')}
                </button>
              )}
              {!m.archived && (
                <button
                  className="text-button knowledge-search-open"
                  disabled={busy}
                  onClick={() => setSearching(true)}
                >
                  <Search size={14} />
                  {msg('knowledge.searchText')}
                </button>
              )}
              <button
                className="icon-button"
                disabled={busy}
                title={msg('knowledge.settings')}
                aria-label={msg('knowledge.settings')}
                onClick={() =>
                  navigate(() => {
                    setDraft(selected)
                    setPreview(true)
                    setSettings(m)
                  })
                }
              >
                <Settings size={16} />
              </button>
            </div>
          </header>
          {maintenanceOpen && !m.archived && (
            <KnowledgeMaintenance
              moduleId={m.id}
              dismiss={() => setMaintenanceOpen(false)}
              notify={setNotice}
              select={(f) => {
                setMaintenanceOpen(false)
                navigate(
                  () =>
                    void job(() => showDocument(m, f.documentId, docs, { revision: f.revision, matchLine: f.line })),
                )
              }}
            />
          )}
          {graphOpen && !m.archived && (
            <RelationDialog
              moduleId={m.id}
              dismiss={() => setGraphOpen(false)}
              select={(hit) => {
                setGraphOpen(false)
                navigate(() => void job(() => showDocument(m, hit.documentId, docs, hit)))
              }}
            />
          )}
          {searching && !m.archived && (
            <RecallDialog
              moduleId={m.id}
              dismiss={() => setSearching(false)}
              select={(hit) => {
                setSearching(false)
                navigate(() => void job(() => showDocument(m, hit.documentId, docs, hit)))
              }}
            />
          )}
          <div
            className="knowledge-layout"
            style={{ gridTemplateColumns: 'min(' + width + 'px, 39%) 10px minmax(0, 1fr)' }}
          >
            <KnowledgeTree
              module={m}
              docs={docs}
              selectedId={draft?.id}
              folderId={folderId}
              expanded={expanded}
              toggle={enterFolder}
              query={query}
              setQuery={setQuery}
              archived={archived}
              setArchived={setArchived}
              busy={busy}
              path={path}
              open={open}
              onCreate={createDocument}
              onArchive={(d) => {
                const apply = () => void change(d, d.archived ? 'restore' : 'archive')
                if (d.id === selected?.id) navigate(apply)
                else apply()
              }}
            />
            <TreeDivider width={width} resize={setWidth} />
            <div
              className="knowledge-content"
              ref={content}
              onScroll={(e) => {
                if (preview && selected && !selected.archived && !dirty)
                  readingPositions.set(moduleId, { id: selected.id, top: e.currentTarget.scrollTop })
              }}
            >
              {busy && (
                <span className="knowledge-loading" role="status">
                  <LoaderCircle className="dossier-spin" size={16} />
                </span>
              )}
              {draft ? (
                <>
                  <div className="knowledge-toolbar">
                    <strong title={path(draft)}>
                      {draft.kind === 'entry' ? 'INDEX.md' : draft.title || msg('knowledge.newDocument')}
                    </strong>
                    <small className="knowledge-version">
                      v{draft.revision} · {draft.updatedBy} · {new Date(draft.updatedAt).toLocaleString(getLocale())}
                    </small>
                    <button className="text-button" disabled={readonly || busy} onClick={() => setPreview((v) => !v)}>
                      {msg(readonly ? 'knowledge.archived' : preview ? 'assets.editor' : 'assets.preview')}
                    </button>
                    {selected && (
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() =>
                          void job(async () =>
                            setVersions(
                              await knowledgeCall<KnowledgeDocument[]>('versions', {
                                moduleId,
                                documentId: selected.id,
                              }),
                            ),
                          )
                        }
                      >
                        {msg('knowledge.history')}
                      </button>
                    )}
                    {(!preview || dirty) && !readonly && (
                      <button
                        className="credential-primary"
                        disabled={busy || !dirty || readonly || stale}
                        onClick={() => void save()}
                      >
                        {msg('agentWorkspace.saveChanges')}
                      </button>
                    )}
                  </div>
                  {stale && selected && (
                    <div className="knowledge-toolbar knowledge-conflict" role="status">
                      <span>{msg('knowledge.newRevision', { version: current!.revision })}</span>
                      <button className="text-button" onClick={() => void open(selected.id)}>
                        {msg('knowledge.reload')}
                      </button>
                    </div>
                  )}
                  {!preview && draft.kind === 'entry' && <p className="agent-hint">{msg('knowledge.entryHelp')}</p>}
                  {preview ? (
                    <MarkdownDocument text={draft.markdown} focusLine={focusLine} />
                  ) : (
                    <fieldset disabled={busy || readonly} className="knowledge-editor">
                      <div className="knowledge-meta">
                        <label>
                          {msg('knowledge.documentTitle')}
                          <input
                            value={draft.title}
                            maxLength={100}
                            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                          />
                        </label>
                        <label>
                          {msg('knowledge.filename')}
                          <input
                            disabled={draft.kind === 'entry'}
                            value={draft.filename}
                            maxLength={100}
                            onChange={(e) => setDraft({ ...draft, filename: e.target.value })}
                          />
                        </label>
                        <label>
                          {msg('knowledge.summary')}
                          <input
                            value={draft.summary}
                            maxLength={300}
                            onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                          />
                        </label>
                        <label>
                          {msg('knowledge.keywords')}
                          <input
                            value={draft.keywords.join(',')}
                            onChange={(e) =>
                              setDraft({ ...draft, keywords: e.target.value ? e.target.value.split(/[,，]/) : [] })
                            }
                          />
                        </label>
                        <label>
                          {msg('knowledge.directory')}
                          <select
                            disabled={draft.kind === 'entry'}
                            value={draft.parentId ?? ''}
                            onChange={(e) => setDraft({ ...draft, parentId: e.target.value || null })}
                          >
                            <option value="">/</option>
                            {docs
                              .filter((d) => d.kind === 'folder' && !d.archived)
                              .map((d) => (
                                <option key={d.id} value={d.id}>
                                  {path(d)}
                                </option>
                              ))}
                          </select>
                        </label>
                      </div>
                      <p className="agent-hint">{msg('knowledge.secretHelp')}</p>
                      <textarea
                        className="asset-markdown-input"
                        aria-label={msg('assets.content')}
                        spellCheck={false}
                        maxLength={draft.kind === 'entry' ? 1000 : 131072}
                        value={draft.markdown}
                        onChange={(e) => setDraft({ ...draft, markdown: e.target.value })}
                      />
                    </fieldset>
                  )}
                  {draft.kind === 'entry' && preview && (
                    <details className="knowledge-index" open>
                      <summary>{msg('knowledge.generatedDirectory')}</summary>
                      {docs
                        .filter((d) => d.parentId === null && d.kind !== 'entry' && !d.archived)
                        .sort(compareFiles)
                        .map((d) => (
                          <p key={d.id}>
                            <button
                              className="text-button"
                              title={path(d)}
                              onClick={() => (d.kind === 'folder' ? enterFolder(d.id, true) : open(d.id))}
                            >
                              {d.title || d.filename}
                            </button>
                            {d.summary && <span>{d.summary}</span>}
                          </p>
                        ))}
                    </details>
                  )}
                </>
              ) : (
                <div className="knowledge-empty">
                  <BookOpen size={30} />
                  <p>{msg('knowledge.chooseDocument')}</p>
                </div>
              )}
            </div>
          </div>
        </>
      )}
      {deleting && (
        <Dialog
          className="credential-confirm knowledge-delete-dialog"
          labelledBy="knowledge-delete-title"
          onDismiss={() => {
            if (!busy) setDeleting(null)
          }}
        >
          <h2 id="knowledge-delete-title">{msg('knowledge.deleteTitle', { name: deleting.target.name })}</h2>
          <p>
            {msg('knowledge.deleteImpact', { count: deleting.documents.filter((d) => d.kind === 'document').length })}
          </p>
          <div className="confirm-actions">
            <button data-initial-focus className="quiet-button" disabled={busy} onClick={() => setDeleting(null)}>
              {msg('agentWorkspace.cancel')}
            </button>
            <button className="destructive-button" disabled={busy} onClick={() => void deleteModule()}>
              {msg('knowledge.deleteConfirm')}
            </button>
          </div>
        </Dialog>
      )}
      {settings !== false && (
        <ModuleEditor
          initial={settings}
          onClose={() => setSettings(false)}
          onSaved={(v) => {
            setSettings(false)
            void load()
              .then(() => {
                if (!settings) {
                  setFilter(initialFilter)
                  chooseModule(v)
                }
              })
              .catch((e) => setError(e.message))
          }}
        />
      )}
      {versions && (
        <Dialog
          className="credential-confirm knowledge-history"
          labelledBy="knowledge-history-title"
          onDismiss={() => setVersions(null)}
        >
          <h2 id="knowledge-history-title">{msg('knowledge.history')}</h2>
          <div className="knowledge-version-list">
            {versions.map((v) => (
              <div key={v.revision}>
                <span>
                  <details>
                    <summary>
                      v{v.revision} · {v.updatedBy}
                    </summary>
                    <MarkdownDocument text={v.markdown} />
                  </details>
                  <small>
                    {new Date(v.updatedAt).toLocaleString(getLocale())} · {v.reason}
                  </small>
                </span>
                <button
                  className="text-button"
                  disabled={busy || readonly || stale || v.revision === selected?.revision}
                  onClick={() =>
                    selected && navigate(() => void change(selected, 'restore_version', { fromRevision: v.revision }))
                  }
                >
                  {msg('knowledge.restore')}
                </button>
              </div>
            ))}
          </div>
          <button className="quiet-button" onClick={() => setVersions(null)}>
            {msg('agentWorkspace.cancel')}
          </button>
        </Dialog>
      )}
      {discard && (
        <Dialog className="credential-confirm" labelledBy="knowledge-discard" onDismiss={() => setDiscard(null)}>
          <h2 id="knowledge-discard">{msg('knowledge.unsaved')}</h2>
          <div className="confirm-actions">
            <button className="quiet-button" onClick={() => setDiscard(null)}>
              {msg('agentWorkspace.cancel')}
            </button>
            <button
              className="credential-primary"
              onClick={() => {
                const work = discard
                setDiscard(null)
                work()
              }}
            >
              {msg('knowledge.discard')}
            </button>
          </div>
        </Dialog>
      )}
      {notice && <Toast message={notice} onDismiss={() => setNotice('')} />}{' '}
      {error && <Toast message={error} error onDismiss={() => setError('')} />}
    </section>
  )
}
function ModuleEditor({
  initial,
  onClose,
  onSaved,
}: {
  initial: KnowledgeModule | null
  onClose: () => void
  onSaved: (m: KnowledgeModule) => void
}) {
  const [name, setName] = useState(initial?.name ?? ''),
    [description, setDescription] = useState(initial?.description ?? ''),
    [aliases, setAliases] = useState(initial?.aliases.join(', ') ?? ''),
    [repository, setRepository] = useState(initial?.repository ?? ''),
    [workspace, setWorkspace] = useState(initial?.workspace ?? ''),
    [archived, setArchived] = useState(initial?.archived ?? false),
    [assetIds, setAssetIds] = useState(initial?.assetIds ?? []),
    [assets, setAssets] = useState<{ id: string; name: string }[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    void (async () => {
      const all: { id: string; name: string }[] = []
      for (let offset = 0; ; offset += 100) {
        const r = await api.queryAssets({ offset, pageSize: 100 })
        if (!r.ok) throw new Error(errorText(r.error))
        all.push(...r.value.documents)
        if (offset + 100 >= r.value.total) break
      }
      if (active) setAssets(all)
    })().catch((e) => {
      if (active) setError(e.message)
    })
    return () => {
      active = false
    }
  }, [])
  return (
    <Dialog
      className="credential-confirm knowledge-module-dialog"
      labelledBy="knowledge-module-title"
      onDismiss={() => {
        if (!busy) onClose()
      }}
    >
      <h2 id="knowledge-module-title">{msg(initial ? 'knowledge.settings' : 'knowledge.newModule')}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          setBusy(true)
          void knowledgeCall<KnowledgeModule>('saveModule', {
            ...(initial ? { id: initial.id, revision: initial.revision } : {}),
            name,
            description,
            aliases: aliases
              .split(/[,，]/)
              .map((v) => v.trim())
              .filter(Boolean),
            repository,
            workspace,
            assetIds,
            archived,
          })
            .then(onSaved)
            .catch((e) => setError(e.message))
            .finally(() => setBusy(false))
        }}
      >
        <fieldset disabled={busy}>
          <label>
            {msg('assets.name')}
            <input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            {msg('knowledge.summary')}
            <input maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label>
            {msg('knowledge.aliases')}
            <input value={aliases} onChange={(e) => setAliases(e.target.value)} />
          </label>
          <label>
            {msg('knowledge.repository')}
            <input maxLength={300} value={repository} onChange={(e) => setRepository(e.target.value)} />
          </label>
          <label>
            {msg('knowledge.workspaceHint')}
            <input maxLength={500} value={workspace} onChange={(e) => setWorkspace(e.target.value)} />
          </label>
          <label>
            {msg('knowledge.linkAssets')}
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) setAssetIds((v) => [...new Set([...v, e.target.value])])
              }}
            >
              <option value="">{msg('knowledge.chooseAsset')}</option>
              {assets
                .filter((a) => !assetIds.includes(a.id))
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </label>
          <div className="asset-chips">
            {assetIds.map((id) => (
              <button
                type="button"
                className="quiet-button"
                key={id}
                onClick={() => setAssetIds((v) => v.filter((x) => x !== id))}
              >
                {assets.find((a) => a.id === id)?.name ?? msg('knowledge.missingAsset')} ×
              </button>
            ))}
          </div>
          <label className="agent-check">
            <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
            {msg('knowledge.archived')}
          </label>
          <p className="agent-hint">{msg('knowledge.grantHelp')}</p>
        </fieldset>
        <div className="confirm-actions">
          <button type="button" className="quiet-button" disabled={busy} onClick={onClose}>
            {msg('agentWorkspace.cancel')}
          </button>
          <button className="credential-primary" disabled={busy}>
            {msg('agentWorkspace.saveChanges')}
          </button>
        </div>
      </form>
      {error && <Toast message={error} error onDismiss={() => setError('')} />}
    </Dialog>
  )
}
export function KnowledgeGrants({
  profile,
  onChange,
}: {
  profile?: AccessProfile
  onChange: (v: {
    moduleIds: string[]
    moduleWriteIds: string[]
    moduleCanCreate: boolean
    knowledgeWriteRequiresApproval: boolean
  }) => void
}) {
  const [modules, setModules] = useState<KnowledgeModule[]>([]),
    [ids, setIds] = useState(profile?.moduleIds ?? []),
    [writes, setWrites] = useState(profile?.moduleWriteIds ?? []),
    [create, setCreate] = useState(profile?.moduleCanCreate ?? false),
    [approval, setApproval] = useState(profile?.knowledgeWriteRequiresApproval ?? true),
    [query, setQuery] = useState(''),
    [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void knowledgeCall<KnowledgeWorkspace>('workspace', { modulesOnly: true })
      .then((v) => {
        if (active) setModules(v.modules)
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [])
  const matching = modules.filter((m) =>
    [m.name, ...m.aliases, m.description].some((v) => v.toLowerCase().includes(query.trim().toLowerCase())),
  )
  const visible = matching.map((m) => m.id)
  const allSelected = visible.length > 0 && visible.every((id) => ids.includes(id))
  function update(next: string[], edit: string[], mode = approval, allowCreate = create) {
    const retained = edit.filter((id) => next.includes(id))
    setIds(next)
    setWrites(retained)
    setApproval(mode)
    setCreate(allowCreate)
    onChange({
      moduleIds: next,
      moduleWriteIds: retained,
      moduleCanCreate: allowCreate,
      knowledgeWriteRequiresApproval: mode,
    })
  }
  return (
    <fieldset className="profile-server-picker knowledge-grants">
      <legend>
        {msg('knowledge.title')} · {ids.length}
      </legend>
      <div className="asset-write-options">
        <label className="agent-check asset-create-grant">
          <input type="checkbox" checked={create} onChange={(e) => update(ids, writes, approval, e.target.checked)} />
          {msg('knowledge.createGrant')}
        </label>
        <small>{msg('knowledge.createEffect')}</small>
      </div>
      <div className="profile-server-tools">
        <input
          type="search"
          aria-label={msg('knowledge.moduleSearch')}
          placeholder={msg('knowledge.moduleSearch')}
          value={query}
          onChange={(e) => {
            e.stopPropagation()
            setQuery(e.target.value)
          }}
        />
        <button
          type="button"
          className="credential-secondary"
          disabled={!visible.length}
          onClick={() => {
            update(allSelected ? ids.filter((id) => !visible.includes(id)) : [...new Set([...ids, ...visible])], writes)
          }}
        >
          {msg(allSelected ? 'agentWorkspace.clearVisible' : 'agentWorkspace.selectVisible')}
        </button>
        <select
          aria-label={msg('knowledge.approvals')}
          value={approval ? 'manual' : 'auto'}
          onChange={(e) => update(ids, writes, e.target.value === 'manual')}
        >
          <option value="manual">{msg('assetWrite.manual')}</option>
          <option value="auto">{msg('assetWrite.auto')}</option>
        </select>
      </div>
      <div className="profile-server-results">
        {!matching.length && <p>{msg(modules.length ? 'knowledge.noResults' : 'knowledge.empty')}</p>}
        {matching.map((m) => (
          <div className="asset-grant-row" key={m.id}>
            <label className="agent-check">
              <input
                type="checkbox"
                checked={ids.includes(m.id)}
                onChange={(e) => update(e.target.checked ? [...ids, m.id] : ids.filter((id) => id !== m.id), writes)}
              />
              {m.name}
              {m.archived ? ' · ' + msg('knowledge.archived') : ''}
            </label>
            <label className="agent-check asset-edit-grant">
              <input
                type="checkbox"
                disabled={!ids.includes(m.id)}
                checked={ids.includes(m.id) && writes.includes(m.id)}
                onChange={(e) => update(ids, e.target.checked ? [...writes, m.id] : writes.filter((id) => id !== m.id))}
              />
              {msg('knowledge.maintain')}
            </label>
          </div>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
    </fieldset>
  )
}
export function KnowledgeApprovals({
  onRefresh,
  targetId,
}: {
  onRefresh: () => Promise<void>
  targetId?: string | null
}) {
  const [requests, setRequests] = useState<KnowledgeRequest[]>([]),
    [review, setReview] = useState<KnowledgeReview | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true,
      pending = false
    const load = async () => {
      if (pending) return
      pending = true
      try {
        const v = await knowledgeCall<KnowledgeRequest[]>('requests')
        if (active) {
          setRequests(v)
          setReview((old) => {
            if (!old || old.request.state !== 'awaiting_approval') return old
            const request = v.find((r) => r.id === old.request.id)
            if (!request) return null
            return request.state === 'awaiting_approval' ? old : { request, before: null, after: null }
          })
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : msg('assets.failed'))
      } finally {
        pending = false
      }
    }
    void load()
    const t = setInterval(() => void load(), 1500)
    return () => {
      active = false
      clearInterval(t)
    }
  }, [])
  async function open(id: string) {
    try {
      setReview(await knowledgeCall<KnowledgeReview>('review', { requestId: id }))
    } catch (e) {
      setError((e as Error).message)
    }
  }
  useEffect(() => {
    if (targetId) void open(targetId)
  }, [targetId])
  async function decide(approve: boolean) {
    if (!review || busy) return
    setBusy(true)
    try {
      await knowledgeCall('decide', { requestId: review.request.id, approve })
      setReview(await knowledgeCall<KnowledgeReview>('review', { requestId: review.request.id }))
      setRequests(await knowledgeCall<KnowledgeRequest[]>('requests'))
      await onRefresh()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {requests.length > 0 && (
        <details
          className="asset-write-panel knowledge-write-panel"
          open={requests.some((r) => r.state === 'awaiting_approval')}
        >
          <summary>
            {msg('knowledge.approvals')} · {requests.filter((r) => r.state === 'awaiting_approval').length}
          </summary>
          <div className="asset-write-list">
            {requests.map((r) => (
              <div key={r.id}>
                <span>
                  <strong>
                    {r.maintenance && msg('maintenance.review') + ' · '}
                    {r.createsModule && msg('knowledge.tool.create_module.title') + ' · '}
                    {r.moduleName && r.moduleName + ' / '}
                    {r.path ?? r.name}
                  </strong>
                  <small>
                    {msg('lan.source')} · {r.profileName} · {r.reason}
                  </small>
                </span>
                <span>{msg(`assetWrite.state.${r.state}`)}</span>
                <button className="text-button" disabled={busy} onClick={() => void open(r.id)}>
                  {msg('assetWrite.review')}
                </button>
              </div>
            ))}
          </div>
        </details>
      )}
      {review && (
        <Dialog
          className="asset-document-dialog knowledge-review-dialog"
          labelledBy="knowledge-review-title"
          onDismiss={() => setReview(null)}
        >
          <header className="asset-document-heading">
            <h2 id="knowledge-review-title">{msg('knowledge.approvals')}</h2>
            <button className="icon-button" onClick={() => setReview(null)} aria-label={msg('agentWorkspace.cancel')}>
              <X size={17} />
            </button>
          </header>
          <div className="asset-document-body">
            <strong>
              {review.request.moduleName} /{' '}
              {review.request.previousPath &&
                review.request.previousPath !== review.request.path &&
                review.request.previousPath + ' → '}
              {review.request.path ?? review.request.name}
            </strong>
            <p>
              {msg('lan.source')} · {review.request.profileName} · {review.request.reason} · {msg(`assetWrite.state.${review.request.state}`)}
            </p>
            {review.request.section && (
              <p>
                {review.request.section.headingPath.join(' / ')} ·{' '}
                {msg('knowledge.sectionLine', { line: review.request.section.line })} ·{' '}
                {msg(`knowledge.${review.request.section.operation}`)} · v{review.before?.revision} → v
                {review.after?.revision}
              </p>
            )}
            {review.maintenance ? (
              <ReviewDetails review={review.maintenance} />
            ) : review.request.state === 'awaiting_approval' && review.after ? (
              <>
                {review.proposedModule && (
                  <>
                    <strong>
                      {msg('knowledge.tool.create_module.title')} · {msg('knowledge.createEffect')}
                    </strong>
                    <pre>
                      {JSON.stringify(
                        {
                          name: review.proposedModule.name,
                          description: review.proposedModule.description,
                          aliases: review.proposedModule.aliases,
                          repository: review.proposedModule.repository,
                          workspace: review.proposedModule.workspace,
                        },
                        null,
                        2,
                      )}
                    </pre>
                  </>
                )}
                <AssetDiff
                  before={JSON.stringify(review.before && { ...review.before, markdown: undefined }, null, 2)}
                  after={JSON.stringify({ ...review.after, markdown: undefined }, null, 2)}
                />
                <AssetDiff before={review.before?.markdown ?? ''} after={review.after.markdown} />
                {review.request.section && (
                  <details>
                    <summary>{msg('knowledge.full')}</summary>
                    <pre className="asset-diff">{review.before?.markdown}</pre>
                    <pre className="asset-diff">{review.after.markdown}</pre>
                  </details>
                )}
              </>
            ) : (
              <p>{msg('assetWrite.bodyCleared')}</p>
            )}
          </div>
          <footer className="asset-document-footer">
            <span />
            {review.request.state === 'awaiting_approval' && (
              <>
                <button className="destructive-button" disabled={busy} onClick={() => void decide(false)}>
                  {msg('assetWrite.reject')}
                </button>
                <button className="credential-primary" disabled={busy} onClick={() => void decide(true)}>
                  {msg('assetWrite.approve')}
                </button>
              </>
            )}
          </footer>
        </Dialog>
      )}
      {error && <Toast message={error} error onDismiss={() => setError('')} />}
    </>
  )
}

type RecallHit = {
  sourceRole?: 'primary' | 'supplement'
  documentId: string
  revision: number
  sectionId: string
  otherSections?: { sectionId: string; line: number }[]
  facts?: { deprecated: boolean; conflict: boolean }[]
  path: string
  headingPath: string[]
  matchLine: number
  excerpt: string
}
function RecallDialog({
  moduleId,
  dismiss,
  select,
}: {
  moduleId: string
  dismiss: () => void
  select: (hit: RecallHit) => void
}) {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<{
    hits: RecallHit[]
    related: RecallHit[]
    modeUsed: 'hybrid' | 'lexical' | 'deep'
    truncated: boolean
    degradedReason?: string
  }>()
  const [mode, setMode] = useState('auto')
  const hits = result?.hits
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setResult(undefined)
    setError('')
    if (!query.trim()) return
    const timer = setTimeout(() => {
      void knowledgeCall<NonNullable<typeof result>>('recall', { moduleId, query, mode, includeRelated: true })
        .then((result) => {
          if (active) setResult(result)
        })
        .catch((e) => {
          if (active) setError(e.message)
        })
    }, 220)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, moduleId, mode])
  return (
    <Dialog className="asset-document-dialog knowledge-recall" labelledBy="recall-title" onDismiss={dismiss}>
      <header className="asset-document-heading">
        <h2 id="recall-title">{msg('knowledge.searchText')}</h2>
        <button className="icon-button" aria-label={msg('agentWorkspace.cancel')} onClick={dismiss}>
          <X size={16} />
        </button>
      </header>
      <div className="asset-document-body">
        <input
          data-initial-focus
          type="search"
          value={query}
          maxLength={512}
          aria-label={msg('knowledge.searchText')}
          placeholder={msg('knowledge.searchText')}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="memory-row">
          {(['auto', 'lexical', 'hybrid', 'deep'] as const).map((x) => (
            <button key={x} aria-pressed={mode === x} className="text-button" onClick={() => setMode(x)}>
              {msg(`knowledge.${x}`)}
            </button>
          ))}
          {result && (
            <small>
              {msg(`knowledge.${result.modeUsed}`)} · {result.hits.length}
            </small>
          )}
        </div>
        {result?.degradedReason && <small>{fallback(result.degradedReason)}</small>}
        {error ? (
          <p role="alert">{error}</p>
        ) : query.trim() && !hits ? (
          <LoaderCircle className="spin" size={16} />
        ) : hits?.length === 0 ? (
          <p role="status">{msg('knowledge.noHits')}</p>
        ) : (
          hits?.map((hit) => (
            <div key={hit.documentId} className="knowledge-search-group">
              <button className="knowledge-evidence" onClick={() => select(hit)}>
                <strong>
                  {hit.sourceRole && (
                    <>{msg(hit.sourceRole === 'primary' ? 'knowledge.primary' : 'knowledge.supplement')} · </>
                  )}
                  {hit.path} · {msg('knowledge.sectionLine', { line: hit.matchLine })}
                </strong>
                <small>{hit.headingPath.join(' / ')}</small>
                {hit.facts?.some((f) => f.deprecated) && (
                  <small className="memory-warning">{msg('knowledge.deprecated')}</small>
                )}
                {hit.facts?.some((f) => f.conflict) && (
                  <small className="memory-warning">{msg('knowledge.conflict')}</small>
                )}
                <span>{hit.excerpt}</span>
              </button>
              {!!hit.otherSections?.length && (
                <div className="memory-row">
                  {msg('knowledge.otherSections')}
                  {hit.otherSections.map(({ sectionId, line }) => (
                    <button
                      key={sectionId}
                      className="text-button"
                      onClick={() => select({ ...hit, sectionId, matchLine: line })}
                    >
                      {msg('knowledge.sectionLine', { line })}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
        {!!result?.related.length && (
          <>
            <strong>{msg('knowledge.related')}</strong>
            {result.related.map((hit) => (
              <button key={hit.documentId} className="knowledge-evidence" onClick={() => select(hit)}>
                {hit.path}
                <span>{hit.excerpt}</span>
              </button>
            ))}
          </>
        )}
        {result?.truncated && <small>{msg('knowledge.trimmed')}</small>}
      </div>
    </Dialog>
  )
}
export function fallback(reason: string) {
  return msg(
    reason === 'identifier_exact'
      ? 'knowledge.identifier'
      : reason === 'vector_budget'
        ? 'knowledge.limited'
        : reason === 'model_disabled'
          ? 'knowledge.disabledModel'
          : 'knowledge.fallback',
  )
}
type Reference = { documentId: string; revision: number; path: string; line: number }
function RelationDialog({
  moduleId,
  select,
  dismiss,
}: {
  moduleId: string
  select: (hit: RecallHit) => void
  dismiss: () => void
}) {
  const [data, setData] = useState<{
    links: { from: Reference; label: string; target: string; to?: Reference }[]
    facts: (Reference & { text: string; deprecated: boolean; conflict: boolean })[]
    truncated: boolean
  }>()
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('')
  useEffect(() => {
    let active = true
    void Promise.all([
      knowledgeCall<NonNullable<typeof data>>('graph', { moduleId }),
      knowledgeCall<{ options: { relations: boolean } }>('indexStatus'),
    ])
      .then(([graph, status]) => {
        if (active) {
          if (!status.options.relations) setError(msg('knowledge.graphOff'))
          else setData(graph)
        }
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [moduleId])
  const node = (ref: Reference) => (
    <button
      className="text-button"
      onClick={() => select({ ...ref, matchLine: ref.line, sectionId: '', headingPath: [], excerpt: '' })}
    >
      {ref.path} · {ref.line}
    </button>
  )
  const matches = (s: string) => s.toLowerCase().includes(filter.toLowerCase().trim())
  const links =
    data?.links.filter((l) => matches(l.from.path + ' ' + l.label + ' ' + l.target + ' ' + (l.to?.path ?? ''))) ?? []
  const facts = data?.facts.filter((f) => matches(f.text + ' ' + f.path)) ?? []
  return (
    <Dialog className="asset-document-dialog knowledge-recall" labelledBy="relations-title" onDismiss={dismiss}>
      <header className="asset-document-heading">
        <h2 id="relations-title">{msg('knowledge.relations')}</h2>
        <button className="icon-button" aria-label={msg('agentWorkspace.cancel')} onClick={dismiss}>
          <X size={16} />
        </button>
      </header>
      <div className="asset-document-body">
        {error ? (
          <p role="status">{error}</p>
        ) : !data ? (
          <LoaderCircle size={16} className="spin" />
        ) : (
          <>
            <input
              type="search"
              placeholder={msg('knowledge.searchText')}
              aria-label={msg('knowledge.searchText')}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <small>{msg('knowledge.rules')}</small>
            {!links.length && !facts.length && <p>{msg(filter ? 'knowledge.noHits' : 'knowledge.noGraph')}</p>}
            {links.slice(0, 100).map(({ from, to, label, target }, i) => (
              <div className="memory-edge" key={i}>
                {node(from)}
                <small>{label} →</small>
                {to ? (
                  node(to)
                ) : (
                  <small className="memory-warning">
                    {target} · {msg('knowledge.broken')}
                  </small>
                )}
              </div>
            ))}
            {facts.slice(0, 100).map((f, i) => (
              <div className="memory-fact" key={i}>
                {node(f)} {f.deprecated && <small className="memory-warning">{msg('knowledge.deprecated')}</small>}{' '}
                {f.conflict && <small className="memory-warning">{msg('knowledge.conflict')}</small>}
                <div>{f.text}</div>
              </div>
            ))}
            {(data.truncated || links.length > 100 || facts.length > 100) && <small>{msg('knowledge.trimmed')}</small>}
          </>
        )}
      </div>
    </Dialog>
  )
}

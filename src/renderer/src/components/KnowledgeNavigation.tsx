import { useEffect, useId, useRef, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Copy,
  Ellipsis,
  FileText,
  Folder,
  Plus,
  Search,
  Settings,
  Trash2,
} from 'lucide-react'
import type { KnowledgeModule, KnowledgeSummary, KnowledgeWorkspace } from '../../../shared/knowledge'
import { getLocale, msg } from '../../../shared/i18n'
import { PageHeader } from './PageHeader'

export function KnowledgeCatalog({
  data,
  busy,
  onOpen,
  onCopyTask,
  onSettings,
  onDelete,
  filter,
  setFilter,
}: {
  data: KnowledgeWorkspace
  busy: boolean
  onOpen: (module: KnowledgeModule) => void
  onCopyTask: () => void
  onSettings: (module: KnowledgeModule | null) => void
  onDelete: (module: KnowledgeModule) => void
  filter: { query: string; scope: string; page: number }
  setFilter: (value: typeof filter) => void
}) {
  const { query, scope } = filter
  const term = query.trim().toLocaleLowerCase()
  const stats = new Map(Object.entries(data.stats ?? {}))
  for (const d of data.documents) {
    const row = stats.get(d.moduleId) ?? { count: 0, updated: 0 }
    if (!d.archived && d.kind === 'document') row.count++
    row.updated = Math.max(row.updated, d.updatedAt)
    stats.set(d.moduleId, row)
  }
  const modules = data.modules
    .filter(
      (m) =>
        (scope === 'all' || m.archived === (scope === 'archived')) &&
        [m.name, m.description, m.repository, ...m.aliases].some((text) => text.toLocaleLowerCase().includes(term)),
    )
    .map((m) => ({
      m,
      count: stats.get(m.id)?.count ?? 0,
      updated: Math.max(m.updatedAt, stats.get(m.id)?.updated ?? 0),
    }))
    .sort((a, b) => b.updated - a.updated || a.m.name.localeCompare(b.m.name))
  const pages = Math.ceil(modules.length / 20),
    page = Math.max(0, Math.min(pages - 1, filter.page))
  const table = useRef<HTMLDivElement>(null)
  useEffect(() => {
    table.current?.scrollTo({ top: 0 })
  }, [term, scope, page])
  const date = new Intl.DateTimeFormat(getLocale(), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  return (
    <>
      <PageHeader
        label={
          <>
            {msg('knowledge.workspace')}
            {data.usage && (
              <span className="knowledge-usage">
                {' '}
                ·{' '}
                {msg('knowledge.usage', {
                  used: (data.usage.bytes / 1048576).toFixed(1),
                  total: data.usage.limit / 1048576,
                })}
              </span>
            )}
          </>
        }
        title={msg('knowledge.title')}
        count={modules.length}
        actions={
          <div className="server-header-actions">
            <button className="credential-secondary" disabled={busy} onClick={onCopyTask}>
              <Copy size={16} />
              {msg('knowledge.copyGuide')}
            </button>
            <button className="credential-primary" disabled={busy} onClick={() => onSettings(null)}>
              <Plus size={16} />
              {msg('knowledge.newModule')}
            </button>
          </div>
        }
      />
      <div className="credentials-controls asset-filters">
        <div className="server-list-tools">
          <div className="server-tag-toolbar">
            <label>
              <select
                aria-label={msg('knowledge.filter')}
                value={scope}
                onChange={(e) => setFilter({ ...filter, scope: e.target.value, page: 0 })}
              >
                <option value="all">{msg('knowledge.all')}</option>
                <option value="active">{msg('knowledge.active')}</option>
                <option value="archived">{msg('knowledge.archived')}</option>
              </select>
            </label>
          </div>
          <div className="credential-search">
            <Search size={16} />
            <input
              type="search"
              maxLength={100}
              placeholder={msg('knowledge.moduleSearch')}
              aria-label={msg('knowledge.moduleSearch')}
              value={query}
              onChange={(e) => setFilter({ ...filter, query: e.target.value, page: 0 })}
            />
          </div>
        </div>
      </div>
      <div className="asset-table knowledge-catalog" ref={table}>
        <table aria-label={msg('knowledge.title')}>
          <thead>
            <tr>
              <th>{msg('knowledge.moduleName')}</th>
              <th>{msg('knowledge.description')}</th>
              <th>{msg('knowledge.docCount')}</th>
              <th>{msg('maintenance.health')}</th>
              <th>{msg('maintenance.last')}</th>
              <th>{msg('assets.updated')}</th>
              <th>{msg('assets.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {modules.slice(page * 20, page * 20 + 20).map(({ m, count, updated }) => (
              <tr key={m.id}>
                <td>
                  <button
                    className="text-button knowledge-open"
                    title={m.name}
                    disabled={busy}
                    onClick={() => onOpen(m)}
                  >
                    <BookOpen size={14} />
                    <span>{m.name}</span>
                    {m.archived && <small>{msg('knowledge.archived')}</small>}
                  </button>
                </td>
                <td title={m.description || m.repository}>{m.description || m.repository || '—'}</td>
                <td>{count}</td>
                <td>
                  {(() => {
                    const info = data.maintenance?.[m.id],
                      h = info?.health
                    if (m.archived) return '—'
                    return (
                      <span
                        className="maintenance-badge"
                        data-level={!h || h.stale ? 'info' : h.count || h.partial ? 'warning' : 'ok'}
                        title={h ? date.format(h.at) : undefined}
                      >
                        {!h
                          ? msg('maintenance.never')
                          : h.stale
                            ? msg('maintenance.stale')
                            : h.partial
                              ? msg('maintenance.limit')
                              : h.count
                                ? msg('maintenance.pending', { n: h.count })
                                : msg('maintenance.ok')}
                      </span>
                    )
                  })()}
                </td>
                <td>{data.maintenance?.[m.id]?.at ? date.format(data.maintenance[m.id].at!) : '—'}</td>
                <td>{date.format(updated)}</td>
                <td>
                  <div className="knowledge-actions">
                    <button className="text-button" disabled={busy} onClick={() => onOpen(m)}>
                      {msg('knowledge.open')}
                    </button>
                    <button
                      className="icon-button"
                      disabled={busy}
                      aria-label={msg('knowledge.settings')}
                      title={msg('knowledge.settings')}
                      onClick={() => onSettings(m)}
                    >
                      <Settings size={15} />
                    </button>
                    <button
                      className="icon-button knowledge-delete"
                      disabled={busy}
                      aria-label={msg('knowledge.deleteModule')}
                      title={msg('knowledge.deleteModule')}
                      onClick={() => onDelete(m)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!modules.length && (
          <p className="assets-empty">{msg(data.modules.length ? 'knowledge.noResults' : 'knowledge.empty')}</p>
        )}
      </div>
      {pages > 1 && (
        <div className="asset-pagination">
          <button
            className="quiet-button"
            aria-label={msg('knowledge.prev')}
            disabled={!page}
            onClick={() => setFilter({ ...filter, page: page - 1 })}
          >
            ‹
          </button>
          <span>
            {page + 1} / {pages}
          </span>
          <button
            className="quiet-button"
            aria-label={msg('knowledge.next')}
            disabled={page + 1 >= pages}
            onClick={() => setFilter({ ...filter, page: page + 1 })}
          >
            ›
          </button>
        </div>
      )}
    </>
  )
}

export function compareFiles(a: KnowledgeSummary, b: KnowledgeSummary) {
  return (
    Number(b.kind === 'folder') - Number(a.kind === 'folder') ||
    a.filename.localeCompare(b.filename, getLocale(), { numeric: true, sensitivity: 'base' })
  )
}

export function KnowledgeTree({
  module,
  docs,
  selectedId,
  folderId,
  expanded,
  toggle,
  archived,
  setArchived,
  query,
  setQuery,
  busy,
  path,
  open,
  onArchive,
  onCreate,
}: {
  module: KnowledgeModule
  docs: KnowledgeSummary[]
  selectedId?: string
  folderId: string | null
  expanded: Set<string>
  toggle: (id: string) => void
  archived: boolean
  setArchived: (v: boolean) => void
  query: string
  setQuery: (q: string) => void
  busy: boolean
  path: (doc: KnowledgeSummary) => string
  open: (id: string) => void
  onArchive: (doc: KnowledgeSummary) => void
  onCreate: () => void
}) {
  const term = query.trim().toLocaleLowerCase()
  const list = useRef<HTMLDivElement>(null)
  const popup = useId()
  const items = docs.filter((d) => d.kind !== 'entry').sort(compareFiles)
  const rows: { d: KnowledgeSummary; depth: number }[] = []
  if (term || archived) {
    for (const d of items)
      if (
        d.archived === archived &&
        [d.title, d.filename, d.summary, ...d.keywords].some((v) => v.toLocaleLowerCase().includes(term))
      )
        rows.push({ d, depth: 0 })
  } else {
    function append(parentId: string | null, depth: number) {
      for (const d of items)
        if (!d.archived && d.parentId === parentId) {
          rows.push({ d, depth })
          if (d.kind === 'folder' && expanded.has(d.id)) append(d.id, depth + 1)
        }
    }
    append(null, 0)
  }
  useEffect(() => {
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
  }, [selectedId, term, archived])
  return (
    <aside className="knowledge-tree" aria-label={msg('knowledge.directory')}>
      <div className="credential-search">
        <Search size={14} />
        <input
          type="search"
          placeholder={msg('knowledge.search')}
          aria-label={msg('knowledge.search')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="knowledge-tree-heading">
        <strong>{msg(archived ? 'knowledge.archived' : 'knowledge.directory')}</strong>
        <button
          className="icon-button"
          aria-pressed={archived}
          title={msg('knowledge.archived')}
          aria-label={msg('knowledge.archived')}
          onClick={() => {
            setQuery('')
            setArchived(!archived)
          }}
        >
          <Archive size={14} />
        </button>
      </div>
      <div className="knowledge-tree-list" ref={list}>
        {!archived && !term && (
          <div className="knowledge-row">
            <button
              className="knowledge-node"
              title="INDEX.md"
              disabled={busy}
              aria-current={selectedId === module.entryId ? 'page' : undefined}
              onClick={() => open(module.entryId)}
            >
              <BookOpen size={14} />
              <span>{msg('knowledge.home')}</span>
            </button>
          </div>
        )}
        {!rows.length && (term || archived) && <p className="agent-hint">{msg('knowledge.noResults')}</p>}
        {rows.map(({ d, depth }) => {
          const folder = d.kind === 'folder',
            opened = expanded.has(d.id)
          const action = msg(d.archived ? 'knowledge.restore' : 'knowledge.archive')
          const nonempty = folder && items.some((doc) => doc.parentId === d.id)
          return (
            <div key={d.id} className="knowledge-row" style={{ paddingInlineStart: Math.min(depth, 6) * 12 }}>
              <button
                className="knowledge-node"
                title={path(d)}
                aria-expanded={folder && !archived && !term ? opened : undefined}
                aria-current={selectedId === d.id ? 'page' : undefined}
                disabled={busy || (folder && archived)}
                onClick={() => (folder ? toggle(d.id) : open(d.id))}
              >
                {folder ? opened && !term ? <ChevronDown size={12} /> : <ChevronRight size={12} /> : null}
                {folder ? <Folder size={14} /> : <FileText size={14} />}
                <span>{d.title || d.filename}</span>
              </button>
              {!module.archived && (
                <>
                  <button
                    className="icon-button knowledge-more"
                    disabled={busy}
                    aria-label={msg('knowledge.more', { name: d.title })}
                    popoverTarget={popup + d.id}
                  >
                    <Ellipsis size={14} />
                  </button>
                  <div id={popup + d.id} popover="auto" className="knowledge-popover">
                    <button
                      disabled={busy || nonempty}
                      title={nonempty ? msg('knowledge.nonempty') : action}
                      onClick={(e) => {
                        e.currentTarget.parentElement?.hidePopover()
                        onArchive(d)
                      }}
                    >
                      {d.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                      {action}
                    </button>
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>
      {!module.archived && !archived && (
        <button
          className="credential-secondary"
          disabled={busy}
          title={folderId ? docs.find((d) => d.id === folderId)?.title : undefined}
          onClick={onCreate}
        >
          <Plus size={14} />
          {msg('knowledge.newDocument')}
        </button>
      )}
    </aside>
  )
}

export function TreeDivider({ width, resize }: { width: number; resize: (px: number) => void }) {
  const divider = useRef<HTMLDivElement>(null)
  const [max, setMax] = useState(420)
  useEffect(() => {
    const parent = divider.current?.parentElement
    if (!parent) return
    const observer = new ResizeObserver(([entry]) =>
      setMax(Math.max(172, Math.min(420, Math.floor(entry.contentRect.width * 0.39)))),
    )
    observer.observe(parent)
    return () => observer.disconnect()
  }, [])
  const actual = Math.min(width, max)
  function adjust(px: number) {
    resize(Math.max(172, Math.min(max, Math.round(px))))
  }
  return (
    <div
      ref={divider}
      className="knowledge-divider"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={msg('knowledge.resize')}
      aria-valuenow={actual}
      aria-valuemin={172}
      aria-valuemax={max}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        e.preventDefault()
      }}

      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          adjust(e.clientX - e.currentTarget.parentElement!.getBoundingClientRect().left - 5)
      }}
      onDoubleClick={() => resize(244)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          adjust(actual + (e.key === 'ArrowLeft' ? -16 : 16))
        }
      }}
    />
  )
}

import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CornerDownLeft, KeyRound, Search, Server, ShieldCheck, SquareTerminal, X } from 'lucide-react'
import type { ServerRecord } from '../../../shared/contracts'
import { emptyServerTags } from '../../../shared/server-tags'
import { msg } from '../../../shared/i18n'
import { TagChip } from './ServerTagsEditor'

export function endpoint(s: ServerRecord) {
  return s.username + '@' + (s.host.includes(':') ? '[' + s.host + ']' : s.host) + ':' + s.port
}

export function TerminalPicker({ servers, title, open, dismiss, manage }: {
  servers: ServerRecord[]; title: string; open: (s: ServerRecord | null) => void; dismiss?: () => void; manage: () => void
}) {
  const [query, search] = useState('')
  const [cursor, move] = useState(0)
  const [recent, setRecent] = useState<string[] | null>(null)
  const [tags, setTags] = useState(emptyServerTags)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    void Promise.all([window.hostharbor.getServerTags().catch(() => null), window.hostharbor.recentTerminalServers().catch(() => null)])
      .then(([labels, visits]) => {
        if (!alive) return
        if (labels?.ok) setTags(labels.value)
        setRecent(visits?.ok ? visits.value : [])
      })
    input.current?.focus()
    return () => { alive = false }
  }, [])
  const labels = new Map(tags.tags.map(t => [t.id, t]))
  const words = query.trim().toLowerCase().split(/\s+/)
  const matches = servers.map(server => {
    const items = (tags.assignments[server.id] ?? []).flatMap(id => labels.get(id) ?? [])
    return { server, items, text: [server.name, endpoint(server), ...items.map(t => t.name)].join(' ').toLowerCase() }
  }).filter(s => words.every(word => s.text.includes(word)))
    .sort((a, b) => Number(!!b.server.credentialId) - Number(!!a.server.credentialId))
  const latest = (recent ?? []).flatMap(id => matches.find(m => m.server.id === id && m.server.credentialId) ?? [])
  const rest = matches.filter(m => !latest.includes(m))
  const groups = [
    { label: msg('terminal.recent'), rows: latest },
    { label: msg(latest.length ? 'terminal.other' : 'navigation.servers'), rows: rest },
  ].filter(group => group.rows.length)
  const showLocal = words.every(word => (msg('terminal.localShell') + ' 本地 本机 local shell').toLowerCase().includes(word))
  const options: (ServerRecord | null)[] = groups.flatMap(group => group.rows.map(m => m.server).filter(s => s.credentialId))
  if (showLocal) options.push(null)
  const available = recent === null ? 0 : options.length
  const index = Math.min(cursor, available - 1)
  const selected = index < 0 ? undefined : options[index]
  const activeId = selected === undefined ? undefined : 'pty-option-' + (selected?.id ?? 'local')
  useEffect(() => {
    const node = list.current
    if (!node) return
    if (index <= 0) node.scrollTop = 0
    else node.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [activeId, index, query])
  return <div className="pty-picker">
    <div className="pty-heading">
      <div className="pty-emblem"><SquareTerminal size={23}/></div>
      <h2 id="pty-picker-title">{title}</h2>
      <div className="pty-summary"><kbd>↑</kbd><kbd>↓</kbd>{msg('terminal.select')}<kbd>↵</kbd>{msg('terminal.connect')}</div>
      {dismiss ? <button title={msg('terminal.close')} onClick={dismiss}><X size={17}/></button>
        : <button onClick={manage}>{msg('terminal.manage')}<ArrowRight size={14}/></button>}
    </div>
    <div className="pty-catalog">
      <div className="pty-query">
        <Search size={17}/>
        <input ref={input} data-initial-focus aria-label={msg('terminal.lookup')} placeholder={msg('terminal.lookup')}
          value={query} onChange={e => { search(e.target.value); move(0) }}
          role="combobox" aria-controls="pty-results" aria-expanded="true"
          aria-activedescendant={activeId}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape' && query) { e.preventDefault(); search(''); move(0) }
            if (!available) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              move((index + (e.key === 'ArrowUp' ? -1 : 1) + available) % available)
            }
            if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); open(options[index]) }
          }}/>
        {query && <button title={msg('terminal.clear')} onClick={() => { search(''); move(0); input.current?.focus() }}><X size={14}/></button>}
      </div>
      <div className="pty-results-table" role="listbox" id="pty-results" aria-label={title} aria-busy={recent === null}>
        <div className="pty-servers" ref={list}>
          {recent !== null && groups.map(({ label, rows }) => <div key={label} role="group" aria-label={label}>
            <div className="pty-columns" aria-hidden="true">
              <span>{label} <b>{rows.length}</b></span>
              <span>{msg('tags.title')}</span>
              <span>{msg('serversPage.connectionRoute')}</span>
              <span>{msg('credentialsPage.actions')}</span>
            </div>
            {rows.map(({server: s, items}) => <button key={s.id} id={'pty-option-' + s.id}
              role="option" aria-selected={s === selected} disabled={!s.credentialId} onClick={() => open(s)}
              title={s.name + ' · ' + endpoint(s)}>
              <Server size={15}/>
              <span className="pty-identity"><strong>{s.name}</strong><small>{endpoint(s)}</small></span>
              <span className="pty-tag">{items.length ? <TagChip tag={items[0]}/> : '—'}</span>
              <small className="pty-route">{s.route.type === 'direct' ? msg('serversPage.direct') : s.route.type === 'socks5' ? 'SOCKS5' : msg('terminal.jump')}</small>
              {s.credentialId ? <span className="pty-go">{msg('terminal.connect')}{s === selected ? <CornerDownLeft size={13}/> : <ArrowRight size={13}/>}</span>
                : <span className="pty-unbound" title={msg('serversPage.noCredentialsBound')}><KeyRound size={13}/>{msg('serversPage.unbound')}</span>}
            </button>)}
          </div>)}
        </div>
        {recent !== null && showLocal && <button className="pty-local" id="pty-option-local" role="option"
          aria-selected={selected === null} onClick={() => open(null)}>
          <SquareTerminal size={16}/><span>{msg('terminal.localShell')}</span>
          <span className="pty-go">{msg('terminal.open')}{selected === null ? <CornerDownLeft size={13}/> : <ArrowRight size={13}/>}</span>
        </button>}
        {recent !== null && !matches.length && !showLocal && <div className="pty-empty">
          <Server size={25}/>{msg(servers.length ? 'serversPage.noMatchingServers' : 'serversPage.addYourFirstServer')}
          <button onClick={() => { if (servers.length) { search(''); move(0); input.current?.focus() } else manage() }}>
            {msg(servers.length ? 'terminal.clear' : 'terminal.manage')}
          </button>
        </div>}
      </div>
    </div>
    <div className="pty-tip"><ShieldCheck size={15}/>{msg('terminal.verify')}</div>
  </div>
}

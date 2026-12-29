import { Fragment, lazy, Suspense, useEffect, useState } from 'react'
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels'
import { Columns2, Plus, Rows2, SquareTerminal, X } from 'lucide-react'
import type { ServerRecord } from '../../../shared/contracts'
import { msg } from '../../../shared/i18n'
import './terminal.css'

const TerminalPane = lazy(async () => ({ default: (await import('./TerminalPane')).TerminalPane }))

type Pane = { id: string; server: ServerRecord }
type Direction = 'horizontal' | 'vertical'
type Tab = { id: string; panes: Pane[]; focus: string; direction: Direction }

export function TerminalWorkspace({ visible, servers, launch, consumed }: {
  visible: boolean; servers: ServerRecord[]; launch: ServerRecord | null; consumed: () => void
}) {
  const [tabs, setTabs] = useState<Tab[]>([])
  const [selected, select] = useState('')
  const [picker, pick] = useState<Direction | 'new' | null>(null)
  const [query, search] = useState('')
  const current = tabs.find(t => t.id === selected)
  const count = tabs.reduce((n, t) => n + t.panes.length, 0)
  function update(tab: Tab) { setTabs(old => old.map(t => t.id === tab.id ? tab : t)) }
  function open(server: ServerRecord, direction: typeof picker = 'new') {
    if (count >= 12) return
    const pane = { id: crypto.randomUUID(), server }
    if (direction && direction !== 'new' && current) {
      update({ ...current, direction, panes: [...current.panes, pane], focus: pane.id })
    } else {
      setTabs(old => [...old, { id: pane.id, focus: pane.id, panes: [pane], direction: 'horizontal' }])
      select(pane.id)
    }
    pick(null)
    search('')
  }
  useEffect(() => {
    if (launch) { open(launch); consumed() }
  }, [launch])
  function close(tab: Tab, id?: string) {
    const panes = tab.panes.filter(p => p.id !== id)
    if (id && panes.length) update({ ...tab, panes, focus: panes[0].id })
    else {
      const rest = tabs.filter(t => t !== tab)
      setTabs(rest)
      if (tab.id === selected) select(rest.at(-1)?.id ?? '')
    }
    pick(null)
  }
  useEffect(() => {
    if (!visible) return
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') pick(null)
      if (!e.metaKey || !['t','d','D','w','1','2','3','4','5','6','7','8','9'].includes(e.key)) return
      e.preventDefault()
      if (e.key === 't') pick('new')
      else if (e.key === 'w' && current) close(current, current.focus)
      else if (e.key.toLowerCase() === 'd' && current && current.panes.length === 1) open(current.panes[0].server, e.shiftKey ? 'vertical' : 'horizontal')
      else if (tabs[Number(e.key)-1]) select(tabs[Number(e.key)-1].id)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  return <div className="pty-work" hidden={!visible}>
    <div className="pty-toolbar">
      <div className="pty-tabs">{tabs.map(tab => <div key={tab.id} className={selected === tab.id ? 'chosen' : ''}>
        <button onClick={() => { select(tab.id); pick(null) }}><SquareTerminal size={15}/><span>{tab.panes.map(p => p.server.name).join(' / ')}</span></button>
        <button onClick={() => close(tab)} title={msg('terminal.close')}><X size={13}/></button>
      </div>)}</div>
      <button disabled={count >= 12} onClick={() => pick('new')} title={msg('terminal.new')}><Plus size={17}/></button>
      {current && current.panes.length === 1 && <>
        <button disabled={count >= 12} onClick={() => pick('horizontal')} title={msg('terminal.horizontal')}><Columns2 size={16}/></button>
        <button disabled={count >= 12} onClick={() => pick('vertical')} title={msg('terminal.vertical')}><Rows2 size={16}/></button>
      </>}
    </div>
    {tabs.map(tab => <div key={tab.id} className="pty-body" hidden={tab.id !== selected}>
      <PanelGroup direction={tab.direction}>
        {tab.panes.map((pane, i) => <Fragment key={pane.id}>
          {i > 0 && <PanelResizeHandle className="pty-divider"/>}
          <Panel id={pane.id} order={i} minSize={25}>
            <Suspense fallback={<small>{msg('terminal.connecting')}</small>}>
            <TerminalPane server={pane.server} focused={visible && !picker && selected === tab.id && pane.id === tab.focus}
              activate={() => { if (pane.id !== tab.focus) update({ ...tab, focus: pane.id }) }}
              close={() => close(tab, pane.id)}/>
            </Suspense>
          </Panel>
        </Fragment>)}
      </PanelGroup>
    </div>)}
    {(picker || !current) && visible && <div className="pty-overlay" onClick={() => pick(null)}>
      <div className="pty-picker" onClick={e => e.stopPropagation()}>
        <div><SquareTerminal size={19}/><strong>{msg(picker === 'horizontal' ? 'terminal.horizontal' : picker === 'vertical' ? 'terminal.vertical' : 'terminal.new')}</strong>
          {current && <button title={msg('terminal.close')} onClick={() => pick(null)}><X size={16}/></button>}</div>
        <input autoFocus value={query} placeholder={msg('terminal.filter')} onChange={e => search(e.target.value)}/>
        <div className="pty-servers">{servers.filter(s => [s.name,s.host,s.username].some(v => v.toLowerCase().includes(query.trim().toLowerCase()))).map(s =>
          <button key={s.id} disabled={!s.credentialId || count >= 12} onClick={() => open(s, picker)}>
            <span>{s.name}</span><small>{s.credentialId ? s.username + '@' + s.host : msg('serversPage.noCredentialsBound')}</small>
          </button>)}</div>
        <small>{msg('terminal.hint')}</small>
      </div>
    </div>}
    <div className="pty-footer">SSH · {count} / 12 <span>{msg(count >= 12 ? 'terminal.limit' : 'terminal.privacy')}</span></div>
  </div>
}

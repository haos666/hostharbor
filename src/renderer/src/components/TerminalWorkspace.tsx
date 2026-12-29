import { Fragment, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels'
import { Columns2, Maximize2, Minimize2, Plus, Rows2, ShieldCheck, SquareTerminal, Server, X } from 'lucide-react'
import type { ServerRecord } from '../../../shared/contracts'
import type { TerminalFrame } from '../../../shared/terminal'
import { msg } from '../../../shared/i18n'
import { Dialog } from './Dialog'
import { TerminalPicker, endpoint } from './TerminalPicker'
import './terminal.css'

const TerminalPane = lazy(async () => ({ default: (await import('./TerminalPane')).TerminalPane }))

type Pane = { id: string; server: ServerRecord | null }
type Direction = 'horizontal' | 'vertical'
type Tab = { id: string; panes: Pane[]; focus: string; direction: Direction }

export function TerminalWorkspace({ visible, servers, launch, consumed, manage }: {
  visible: boolean; servers: ServerRecord[]; launch: ServerRecord | null; consumed: () => void; manage: () => void
}) {
  const [tabs, setTabs] = useState<Tab[]>([])
  const [selected, select] = useState('')
  const [picker, pick] = useState<Direction | 'new' | null>(null)
  const [wide, expand] = useState(false)
  const [states, report] = useState<Record<string, TerminalFrame['state']>>({})
  const rail = useRef<HTMLDivElement>(null)
  const current = tabs.find(t => t.id === selected)
  const panes = tabs.flatMap(t => t.panes)
  const full = panes.length >= 12
  const connected = panes.filter(p => states[p.id] === 'connected').length
  function update(tab: Tab) { setTabs(old => old.map(t => t.id === tab.id ? tab : t)) }
  function open(server: ServerRecord | null, direction: typeof picker = 'new') {
    if (full) return
    const pane = { id: crypto.randomUUID(), server }
    if (direction && direction !== 'new' && current && current.panes.length === 1) {
      update({ ...current, direction, panes: [...current.panes, pane], focus: pane.id })
    } else {
      setTabs(old => [...old, { id: pane.id, focus: pane.id, panes: [pane], direction: 'horizontal' }])
      select(pane.id)
    }
    pick(null)
  }
  useEffect(() => {
    if (launch) { open(launch); consumed() }
    else if (visible && !tabs.length) open(null)
  }, [launch, visible])
  useEffect(() => {
    if (visible) rail.current?.querySelector('.chosen')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
    else { pick(null); expand(false) }
  }, [selected, visible, panes.length])
  function close(tab: Tab, id: string) {
    const rest = tab.panes.filter(p => p.id !== id)
    report(old => { const next = { ...old }; delete next[id]; return next })
    if (rest.length) update({ ...tab, panes: rest, focus: rest[0].id })
    else {
      const index = tabs.indexOf(tab)
      const remaining = tabs.filter(t => t.id !== tab.id)
      setTabs(remaining)
      if (tab.id === selected) select((remaining[index] ?? remaining[index - 1])?.id ?? '')
      if (!remaining.length) { expand(false); manage() }
    }
    pick(null)
  }
  useEffect(() => {
    if (!visible || !current || picker) return
    function key(e: KeyboardEvent) {
      if (!current || e.isComposing || !e.metaKey || !['t','d','D','w','1','2','3','4','5','6','7','8','9'].includes(e.key)) return
      e.preventDefault()
      if (e.repeat) return
      if (e.key === 't' && !full) open(null)
      else if (e.key === 'w') close(current, current.focus)
      else if (e.key.toLowerCase() === 'd' && current.panes.length === 1) open(current.panes[0].server, e.shiftKey ? 'vertical' : 'horizontal')
      else if (tabs[Number(e.key)-1]) select(tabs[Number(e.key)-1].id)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  if (!current) return null
  return <div className={'pty-work' + (wide ? ' pty-wide' : '')} hidden={!visible}>
    <div className="pty-toolbar">
      <div className="pty-tabs" ref={rail} onWheel={e => { if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY }}>
        {tabs.map(tab => {
          const pane = tab.panes.find(p => p.id === tab.focus)!
          const split = tab.panes.length > 1
          const label = pane.server?.name ?? msg('terminal.local')
          return <div key={tab.id} className={selected === tab.id ? 'chosen' : ''}>
            <button aria-pressed={selected === tab.id} onMouseDown={e => e.preventDefault()} onClick={() => select(tab.id)}
              title={tab.panes.map(p => p.server ? endpoint(p.server) : msg('terminal.local')).join('\n')}>
              {pane.server ? <i className={'pty-dot ' + (states[pane.id] ?? 'connecting')}/> : <SquareTerminal size={15}/>}
              <span>{label}</span>
              {split && (tab.direction === 'horizontal' ? <Columns2 size={14}/> : <Rows2 size={14}/>)}
            </button>
            {!split && <button onClick={() => close(tab, pane.id)} aria-label={msg('terminal.close') + ' ' + label} title={msg('terminal.close')}><X size={13}/></button>}
          </div>
        })}
      </div>
      <button disabled={full} onClick={() => open(null)} title={msg('terminal.newLocal')}><Plus size={17}/></button>
      <button className="pty-ssh" disabled={full} onClick={() => pick('new')} title={msg('terminal.new')}><Server size={14}/>SSH</button>
      <div className="pty-actions">
        {current.panes.length === 1 && <>
          <button disabled={full} onClick={() => current.panes[0].server ? pick('horizontal') : open(null, 'horizontal')} title={msg('terminal.horizontal')}><Columns2 size={16}/></button>
          <button disabled={full} onClick={() => current.panes[0].server ? pick('vertical') : open(null, 'vertical')} title={msg('terminal.vertical')}><Rows2 size={16}/></button>
        </>}
        <button title={msg(wide ? 'terminal.restore' : 'terminal.expand')} aria-pressed={wide} onClick={() => expand(!wide)}>
          {wide ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}
        </button>
      </div>
    </div>
    {tabs.map(tab => <div key={tab.id} className="pty-body" hidden={tab.id !== selected}>
      <PanelGroup direction={tab.direction}>
        {tab.panes.map((pane, i) => <Fragment key={pane.id}>
          {i > 0 && <PanelResizeHandle className="pty-divider"/>}
          <Panel id={pane.id} order={i} minSize={28}>
            <Suspense fallback={<small>{msg('terminal.connecting')}</small>}>
              <TerminalPane manage={manage} server={pane.server} split={tab.panes.length > 1} wide={wide} focused={visible && !picker && selected === tab.id && pane.id === tab.focus}
                report={state => report(old => old[pane.id] === state ? old : { ...old, [pane.id]: state })}
                activate={() => { if (pane.id !== tab.focus) update({ ...tab, focus: pane.id }) }}
                close={() => close(tab, pane.id)}/>
            </Suspense>
          </Panel>
        </Fragment>)}
      </PanelGroup>
    </div>)}
    {picker && visible && <Dialog className="pty-dialog" labelledBy="pty-picker-title" onDismiss={() => pick(null)}>
      <TerminalPicker servers={servers} title={msg(picker === 'horizontal' ? 'terminal.horizontal' : picker === 'vertical' ? 'terminal.vertical' : 'terminal.new')}
        open={s => open(s, picker)} dismiss={() => pick(null)} manage={manage}/>
    </Dialog>}
    <div className="pty-footer">
      <span><b>{connected}</b> {msg('terminal.connected')}</span>
      {full ? msg('terminal.limit') : <span><ShieldCheck size={13}/>{msg('terminal.privacy')}</span>}
    </div>
  </div>
}

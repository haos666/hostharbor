import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { RotateCw, Search, X } from 'lucide-react'
import { msg, errorText } from '../../../shared/i18n'
import type { TerminalFrame, TerminalRequest } from '../../../shared/terminal'
import type { ServerRecord } from '../../../shared/contracts'
import '@xterm/xterm/css/xterm.css'

export function TerminalPane({ server, focused, activate, close }: {
  server: ServerRecord; focused: boolean; activate: () => void; close: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const terminal = useRef<Terminal | null>(null)
  const fitter = useRef<FitAddon | null>(null)
  const search = useRef<SearchAddon | null>(null)
  const paste = useRef('')
  const [confirm, setConfirm] = useState(false)
  const [finding, setFinding] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<TerminalFrame>({ state: 'connecting' })
  const [font, setFont] = useState(14)
  const { id: serverId, revision, name, username, host: address, port } = server
  useEffect(() => {
    const node = host.current!
    const term = new Terminal({
      fontFamily: 'Menlo, Monaco, monospace', fontSize: 14, lineHeight: 1.22,
      scrollback: 5000, cursorBlink: true, cursorStyle: 'bar', disableStdin: true,
      theme: { background: '#0d1519', foreground: '#dbe7e4', cursor: '#90ebca',
        selectionBackground: '#375950', green: '#80d7aa', blue: '#79baf5', red: '#ff8b84' },
      linkHandler: { activate() {} },
    })
    const fit = new FitAddon()
    const finder = new SearchAddon()
    fitter.current = fit
    term.loadAddon(fit)
    term.loadAddon(finder)
    term.parser.registerOscHandler(52, () => true)
    term.open(node)
    terminal.current = term
    search.current = finder
    const id = crypto.randomUUID()
    let stopped = false, started = false, queued = 0
    let writes = Promise.resolve()
    const send = async (request: TerminalRequest) => {
      const response = await window.hostharbor.terminal(request)
      if (!response.ok) throw response.error
      return response.value
    }
    function stop(error?: TerminalFrame['error'], exitCode?: number) {
      if (stopped) return
      stopped = true
      term.options.disableStdin = true
      paste.current = ''
      setConfirm(false)
      setStatus({ state: 'closed', error, exitCode })
      if (started) void send({ action: 'close', id }).catch(() => {})
    }
    const fail = (e: { code?: TerminalFrame['error'] }) => stop(e?.code ?? 'CORE_UNAVAILABLE')
    function write(data: string, binary = false) {
      if (stopped || !data || term.options.disableStdin) return
      queued += data.length
      if (queued > 262144) return stop('OPERATION_LIMIT')
      writes = writes.then(async () => {
        if (!stopped && (await send({ action: 'write', id, data, binary })).state === 'closed') stop()
        queued -= data.length
      }).catch(fail)
    }
    term.onData(data => write(data))
    term.onBinary(data => write(data, true))
    term.onResize(({ cols, rows }) => {
      if (started && !stopped) void send({ action: 'resize', id, cols, rows }).catch(fail)
    })
    async function connect() {
      if (stopped) return
      started = true
      setStatus({ state: 'connecting' })
      await send({ action: 'open', id, serverId, revision, cols: term.cols, rows: term.rows })
      while (!stopped) {
        const frame = await send({ action: 'read', id })
        if (stopped) break
        if (frame.state === 'connected' && term.options.disableStdin) {
          term.options.disableStdin = false
          setStatus({ state: 'connected' })
        }
        if (frame.data?.length) await new Promise<void>(resolve => term.write(frame.data!, resolve))
        if (frame.state === 'closed') stop(frame.error, frame.exitCode)
      }
    }
    const resize = new ResizeObserver(() => {
      if (stopped || !node.clientWidth || !node.clientHeight) return
      fit.fit()
      if (!started) void connect().catch(fail)
    })
    resize.observe(node)
    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text/plain') ?? ''
      e.preventDefault()
      e.stopImmediatePropagation()
      if (term.options.disableStdin || !text) return
      if (/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(text) || text.length > 60000) {
        paste.current = text.length <= 60000 ? text : ''
        setConfirm(true)
      } else term.paste(text)
    }
    node.addEventListener('paste', onPaste, true)
    return () => {
      resize.disconnect()
      node.removeEventListener('paste', onPaste, true)
      stopped = true
      if (started) void send({ action: 'close', id }).catch(() => {})
      paste.current = ''
      fitter.current = null
      term.dispose()
      terminal.current = null
      search.current = null
    }
  }, [serverId, revision, attempt])
  useEffect(() => {
    if (!focused || finding || confirm) return
    const frame = requestAnimationFrame(() => terminal.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [focused, finding, confirm, attempt])
  useEffect(() => {
    if (!focused) return
    function key(e: KeyboardEvent) {
      if (!e.metaKey || !['f', '=', '+', '-', '0', 'k'].includes(e.key)) return
      e.preventDefault()
      if (e.key === 'f') setFinding(true)
      else if (e.key === 'k') terminal.current?.clear()
      else setFont(n => e.key === '0' ? 14 : Math.min(24, Math.max(10, n + (e.key === '-' ? -1 : 1))))
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [focused])
  useEffect(() => {
    if (terminal.current) terminal.current.options.fontSize = font
    if (host.current?.clientWidth) fitter.current?.fit()
  }, [font, attempt])
  function dismissPaste() { paste.current = ''; setConfirm(false) }
  return <div className={'pty-pane' + (focused ? ' focused' : '')} onPointerDown={activate} onFocus={activate}>
    <div className="pty-bar">
      <i className={status.state}/><span title={name}>{username}@{address}:{port}</span>
      <small>{msg(`terminal.${status.state}`)}</small>
      <button title={msg('terminal.find')} onClick={() => setFinding(!finding)}><Search size={14}/></button>
      <button title={msg('terminal.close')} onClick={close}><X size={15}/></button>
    </div>
    <div className="pty-host" ref={host}/>
    {finding && <div className="pty-find">
      <input autoFocus placeholder={msg('terminal.find')} onChange={e => search.current?.findNext(e.target.value, { incremental: true })}
        onKeyDown={e => {
          if (e.key === 'Escape') setFinding(false)
          if (e.key === 'Enter') e.shiftKey ? search.current?.findPrevious(e.currentTarget.value) : search.current?.findNext(e.currentTarget.value)
        }}/>
      <button onClick={() => setFinding(false)} title={msg('terminal.close')}><X size={14}/></button>
    </div>}
    {confirm && <div className="pty-notice" role="alert">
      <span>{msg(paste.current ? 'terminal.multiline' : 'terminal.tooLong')}</span>
      {paste.current && <button onClick={() => { terminal.current?.paste(paste.current); dismissPaste() }}>{msg('terminal.paste')}</button>}
      <button onClick={dismissPaste}>{msg('terminal.cancel')}</button>
    </div>}
    {status.state === 'closed' && <div className="pty-notice">
      <span>{status.error ? errorText({ code: status.error }) : status.exitCode !== undefined
        ? msg('terminal.exit', { code: status.exitCode }) : msg('terminal.closed') + ' ' + msg('terminal.unknown')}</span>
      <button onClick={() => { setFinding(false); setAttempt(n => n + 1) }}><RotateCw size={14}/>{msg('terminal.retry')}</button>
    </div>}
  </div>
}

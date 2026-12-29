import type { ClientChannel } from 'ssh2'
import { AppError, type ErrorCode } from '../../shared/errors'
import type { TerminalFrame, TerminalRequest } from '../../shared/terminal'
import type { ServerService } from '../servers/service'

type Open = Extract<TerminalRequest, { action: 'open' }>

// One outstanding read per pane. The renderer requests the next frame only after
// xterm has consumed this one. Pause both SSH streams while the window is full.
export class TerminalSession {
  private channel?: ClientChannel
  private stop?: (code: ErrorCode) => void
  private pending?: () => void
  private chunks: Buffer[] = []
  private bytes = 0
  private state: TerminalFrame['state'] = 'connecting'
  private error?: ErrorCode
  private exitCode?: number
  private lease?: NodeJS.Timeout
  private writing = false
  private disposed = false
  private announced = false
  constructor(private size: Open, readonly check: () => void, private remove: () => void) {}

  private renew() {
    clearTimeout(this.lease)
    this.lease = setTimeout(() => this.close('CONNECTION_TIMEOUT'), 60000)
  }
  private receive = (chunk: Buffer) => {
    if (this.disposed) return
    this.chunks.push(chunk)
    this.bytes += chunk.length
    if (this.bytes >= 131072) {
      this.channel?.pause()
      this.channel?.stderr.pause()
    }
    this.pending?.()
  }
  async run(servers: ServerService, dispatch: () => void, running: () => void, finish: (code?: ErrorCode, exit?: number) => void) {
    this.renew()
    let timeout: NodeJS.Timeout | undefined
    try {
      await servers.withConnection(this.size.serverId, async (client, scope) => {
        this.check()
        scope.controller.signal.throwIfAborted()
        dispatch()
        timeout = setTimeout(() => scope.fail(new AppError('CONNECTION_TIMEOUT')), 15000)
        await scope.wait(new Promise<void>((resolve, reject) => {
          client.shell({ term: 'xterm-256color', cols: this.size.cols, rows: this.size.rows, width: 0, height: 0 }, (err, stream) => {
            if (err) return reject(err)
            stream.on('error', reject)
            stream.stderr.on('error', reject)
            if (scope.controller.signal.aborted) return stream.destroy()
            try {
              this.check()
              running()
              clearTimeout(timeout)
              this.channel = stream
              stream.setWindow(this.size.rows, this.size.cols, 0, 0)
              stream.on('data', this.receive)
              stream.stderr.on('data', this.receive)
              stream.once('exit', (code: number | null) => { if (typeof code === 'number') this.exitCode = code })
              stream.once('close', () => resolve())
              this.state = 'connected'
              this.pending?.()
            } catch (error) { reject(error) }
          })
        }))
      }, true, 15000, scope => {
        scope.interactive = true
        this.stop = code => scope.fail(new AppError(code))
      })
    } catch (error) {
      this.error = error instanceof AppError ? error.code : 'CONNECTION_FAILED'
    } finally {
      clearTimeout(timeout)
      this.channel = undefined
      this.stop = undefined
      this.state = 'closed'
      finish(this.error, this.exitCode)
      this.pending?.()
    }
  }
  close(code: ErrorCode = 'CANCEL_REQUESTED') {
    clearTimeout(this.lease)
    if (this.disposed) return
    this.disposed = true
    this.error = code
    this.chunks = []
    this.bytes = 0
    this.remove()
    this.stop?.(code)
    this.pending?.()
  }
  async handle(input: Exclude<TerminalRequest, Open>): Promise<TerminalFrame> {
    if (input.action === 'close') {
      this.close()
      return { state: 'closed' }
    }
    this.check()
    if (input.action === 'read') {
      if (this.pending) throw new AppError('INVALID_INPUT')
      this.renew()
      if (!this.bytes && (this.state === 'connecting' || (this.state === 'connected' && this.announced))) {
        await new Promise<void>(resolve => {
          const timer = setTimeout(() => this.pending?.(), 8000)
          this.pending = () => { clearTimeout(timer); this.pending = undefined; resolve() }
        })
      }
      this.check()
      if (this.disposed) return { state: 'closed', error: this.error }
      this.announced = this.state === 'connected'
      const data = this.bytes ? new Uint8Array(Buffer.concat(this.chunks, this.bytes)) : undefined
      this.chunks = []
      this.bytes = 0
      this.channel?.resume()
      this.channel?.stderr.resume()
      if (this.state === 'closed') {
        clearTimeout(this.lease)
        this.remove()
      }
      return { state: this.state, data, error: this.error, exitCode: this.exitCode }
    }
    if (input.action === 'resize') {
      this.size.cols = input.cols
      this.size.rows = input.rows
      this.channel?.setWindow(input.rows, input.cols, 0, 0)
    } else {
      const channel = this.channel
      if (!channel || this.writing) throw new AppError('ACCESS_DENIED')
      this.writing = true
      try {
        await new Promise<void>((resolve, reject) => {
          channel.write(Buffer.from(input.data, input.binary ? 'latin1' : 'utf8'), (error?: Error | null) => error ? reject(error) : resolve())
        })
      } finally { this.writing = false }
    }
    return { state: this.state }
  }
}

import { isIPv4 } from 'node:net'
import { networkInterfaces } from 'node:os'

function privateIPv4(address?: string): address is string {
  return !!address && isIPv4(address) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)
}

export function lanUrls(port: number): string[] {
  const urls = new Set<string>()
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (!entry.internal && privateIPv4(entry.address)) urls.add(`http://${entry.address}:${port}/mcp`)
    }
  }
  return [...urls]
}

// Only kernel socket endpoints determine scope. Never trust forwarded headers.
export function requestScope(lanEnabled: boolean, socket: {
  localAddress?: string; remoteAddress?: string; localPort?: number
}, headers: { host?: string; origin?: string }): 'local' | 'lan' | null {
  const { localAddress, remoteAddress, localPort } = socket
  if (!localAddress || !localPort) return null
  const host = `${localAddress}:${localPort}`
  if (headers.host !== host || (headers.origin !== undefined && headers.origin !== `http://${host}`)) return null
  if (localAddress === '127.0.0.1' && remoteAddress === '127.0.0.1') return 'local'
  return lanEnabled && privateIPv4(localAddress) && privateIPv4(remoteAddress) ? 'lan' : null
}

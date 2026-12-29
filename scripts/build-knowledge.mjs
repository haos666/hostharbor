import { build } from 'vite'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { existsSync, mkdirSync, statSync } from 'node:fs'

const outDir = resolve('work/knowledge-runtime')
mkdirSync(outDir, { recursive: true })
await build({
  configFile: false,
  build: {
    ssr: resolve('src/core/knowledge/worker.ts'),
    outDir,
    emptyOutDir: false,
    rollupOptions: { output: { format: 'cjs', entryFileNames: 'worker.cjs' } },
  },
})
if (process.platform === 'darwin') {
  const bin = resolve(outDir, 'embed')
  const source = 'scripts/knowledge-embedding.swift'
  if (
    !existsSync(bin) ||
    [source, 'scripts/build-knowledge.mjs'].some((file) => statSync(file).mtimeMs > statSync(bin).mtimeMs)
  ) {
    const files = ['arm64', 'x86_64'].map((arch) => {
      const file = resolve('work', 'embedding-' + arch)
      execFileSync('xcrun', [
        'swiftc',
        '-O',
        '-module-cache-path',
        resolve('work/swift-cache'),
        '-target',
        arch + '-apple-macosx13.0',
        source,
        '-o',
        file,
      ])
      return file
    })
    execFileSync('xcrun', ['lipo', '-create', ...files, '-output', bin])
    execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', bin])
  }
}

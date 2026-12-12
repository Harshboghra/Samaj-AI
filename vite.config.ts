import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

import { validateBrowserEnv, validatePagesBranch, validateReleaseTarget } from './scripts/browser-env.mjs'

function distributionNotices(): Plugin {
  const license = readFileSync(new URL('./LICENSE', import.meta.url), 'utf8')
  return {
    name: 'distribution-notices',
    configureServer(server) {
      server.middlewares.use('/license.txt', (_request, response) => {
        response.setHeader('Content-Type', 'text/plain; charset=utf-8')
        response.end(license)
      })
    },
    generateBundle(_options, bundle) {
      this.emitFile({ type: 'asset', fileName: 'license.txt', source: license })
      if (process.env.SAMAJ_RELEASE_BUILD !== '1') return
      const packages = new Set<string>()
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue
        for (const id of Object.keys(output.modules)) {
          const name = id.match(/.*\/node_modules\/((?:@[^/]+\/)?[^/?]+)/)?.[1]
          if (name) packages.add(name)
        }
      }
      this.emitFile({ type: 'asset', fileName: 'browser-packages.json', source: JSON.stringify([...packages].sort()) })
    },
  }
}

export default defineConfig(({ mode }) => {
  validatePagesBranch(process.env)
  const browserEnv = loadEnv(mode, process.cwd(), 'VITE_')
  validateBrowserEnv(browserEnv)
  validateReleaseTarget(process.env, browserEnv)
  return {
    plugins: [react(), distributionNotices()],
    server: { allowedHosts: ['terminal.local'] },
  }
})

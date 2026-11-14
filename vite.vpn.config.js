import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { isAbsolute, join, resolve } from 'path'
import { readFileSync, writeFileSync } from 'fs'
import { execSync } from 'child_process'

/**
 * Config isolada do gateway VPN DEV (PP-DEV-REMOTE-ACCESS-01).
 * - Bind estrito em 127.0.0.1 (Tailscale Serve encaminha HTTPS privado).
 * - Proxy same-origin → Supabase DEV em 127.0.0.1:54421.
 * - allowedHosts explícitos (sem allowedHosts=true).
 * Não altera o fluxo certificado npm run dev:local (vite.config.js).
 */

const MAGIC_DNS = (process.env.PP_VPN_MAGICDNS || 'srv-prime.tail88c79f.ts.net').toLowerCase()
const TAILSCALE_IP = process.env.PP_VPN_TAILSCALE_IP || '100.113.39.90'
const VPN_PORT = Number(process.env.PP_VPN_PORT || 5291)
const API_TARGET = process.env.PP_VPN_API_TARGET || 'http://127.0.0.1:54421'

function versaoApp() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA
  if (sha) return sha.slice(0, 7)
  try {
    return execSync('git rev-parse --short=7 HEAD').toString().trim()
  } catch {
    return 'local'
  }
}
const APP_VERSAO = versaoApp()

function carimbarServiceWorker() {
  let outDir
  return {
    name: 'stamp-service-worker-vpn',
    apply: 'build',
    configResolved(config) {
      outDir = isAbsolute(config.build.outDir)
        ? config.build.outDir
        : resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const swPath = join(outDir, 'sw.js')
      try {
        let s = readFileSync(swPath, 'utf8')
        s = s.replace(/__BUILD_TIME__/g, String(Date.now()))
        s = s.replace(/__APP_VERSION__/g, APP_VERSAO)
        writeFileSync(swPath, s)
      } catch (e) {
        console.warn('[vpn] Não foi possível carimbar o sw.js:', e.message)
      }
    },
  }
}

const apiProxy = {
  target: API_TARGET,
  changeOrigin: true,
  secure: false,
}

const apiProxyWs = {
  ...apiProxy,
  ws: true,
}

export default defineConfig({
  plugins: [react(), carimbarServiceWorker()],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSAO),
  },
  build: {
    outDir: 'dist-vpn',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
  },
  preview: {
    host: '127.0.0.1',
    port: VPN_PORT,
    strictPort: true,
    allowedHosts: [MAGIC_DNS, 'srv-prime', TAILSCALE_IP, '127.0.0.1', 'localhost'],
    proxy: {
      '/auth/v1': apiProxy,
      '/rest/v1': apiProxy,
      '/functions/v1': apiProxy,
      '/storage/v1': apiProxy,
      '/realtime/v1': apiProxyWs,
    },
  },
  server: {
    host: '127.0.0.1',
    port: VPN_PORT,
    strictPort: true,
    allowedHosts: [MAGIC_DNS, 'srv-prime', TAILSCALE_IP, '127.0.0.1', 'localhost'],
    proxy: {
      '/auth/v1': apiProxy,
      '/rest/v1': apiProxy,
      '/functions/v1': apiProxy,
      '/storage/v1': apiProxy,
      '/realtime/v1': apiProxyWs,
    },
  },
})

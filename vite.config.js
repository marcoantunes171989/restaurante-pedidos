import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync } from 'fs'
import { isAbsolute, join, resolve } from 'path'
import { execSync } from 'child_process'
import ppPreviewGuard from './vite-plugin-pp-preview-guard.mjs'

// Versão do sistema = mesmo commit que aparece na Vercel (7 caracteres).
// Em produção (Vercel) usa VERCEL_GIT_COMMIT_SHA; localmente usa o git local.
function versaoApp() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA
  if (sha) return sha.slice(0, 7)
  try { return execSync('git rev-parse --short=7 HEAD').toString().trim() } catch { return 'local' }
}
const APP_VERSAO = versaoApp()

// Carimba o sw.js com o timestamp do build (muda a cada deploy → o navegador
// detecta a atualização) e com a versão (commit) para o banner mostrar qual
// versão será aplicada.
function carimbarServiceWorker() {
  let outDir
  return {
    name: 'stamp-service-worker',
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
        console.warn('Não foi possível carimbar o sw.js:', e.message)
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), carimbarServiceWorker(), ppPreviewGuard()],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSAO),
  },
  build: {
    chunkSizeWarningLimit: 1200,
  },
  // Valores fictícios exclusivos do Vitest.
  // Evitam depender de .env/segredos reais; src/lib/supabase.js continua fail-closed em runtime.
  test: {
    // preview-guard.test.mjs usa node:test (sem vitest) → roda via `npm run test:node`.
    exclude: ['**/node_modules/**', '**/dist/**', '**/dist-vpn/**', '**/.git/**', 'tests/scripts/preview-guard.test.mjs'],
    env: {
      VITE_SUPABASE_URL: 'https://pedido-prime-test.invalid',
      VITE_SUPABASE_ANON_KEY: 'pedido-prime-test-anon-key',
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5187,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 5287,
    strictPort: true,
  },
})

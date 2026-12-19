import { defineConfig, loadEnv } from 'vite'
import { readFileSync, writeFileSync } from 'fs'
import react from '@vitejs/plugin-react'
import { isAbsolute, join, resolve } from 'path'
import { execSync } from 'child_process'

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

// Rotas /api que rodam AQUI no computador (código deste repositório) quando SUPABASE_SERVICE_ROLE_KEY está no .env.local
// (arquivo ignorado pelo git). As demais seguem pelo proxy (VITE_DEV_API_PROXY), se houver.
// gerenciar-usuario-auth está na lista para o cadastro/edição de usuários funcionar no localhost (antes caía no HTML do Vite
// e o app mostrava "Não foi possível sincronizar o login").
const ROTAS_API_LOCAIS = ['/api/fiscal-emitir', '/api/gerenciar-usuario-auth']

function apiLocal(env, apiProxy) {
  return {
    name: 'api-local',
    apply: 'serve',
    configureServer(server) {
      // Aviso no terminal ao iniciar (só diz se a chave existe; nunca mostra o valor).
      if (!env.SUPABASE_SERVICE_ROLE_KEY) {
        console.log(`\n[api-local] Rotas LOCAIS INATIVAS: falta SUPABASE_SERVICE_ROLE_KEY no .env.local. ${apiProxy ? `As chamadas /api vão para ${apiProxy}.` : 'Sem VITE_DEV_API_PROXY: cadastro de usuários e emissão fiscal não funcionam neste localhost.'}\n`)
      } else {
        console.log(`\n[api-local] Rotas LOCAIS ATIVAS (código deste repositório): ${ROTAS_API_LOCAIS.join(', ')}\n`)
        process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY
        process.env.SUPABASE_URL = env.SUPABASE_URL || env.VITE_SUPABASE_URL
        if (!process.env.SUPABASE_ANON_KEY) process.env.SUPABASE_ANON_KEY = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || ''
        for (const rota of ROTAS_API_LOCAIS) {
          server.middlewares.use(rota, async (req, res) => {
            const partes = []
            for await (const parte of req) partes.push(parte)
            req.body = Buffer.concat(partes).toString('utf8')
            try {
              const mod = await server.ssrLoadModule(`${rota}.js`)
              await mod.default(req, res)
            } catch (e) {
              console.error(`[api-local ${rota}]`, e)
              res.statusCode = 500
              res.setHeader('content-type', 'application/json')
              const msg = 'Falha no servidor local: ' + String(e?.message || e).slice(0, 200)
              res.end(JSON.stringify({ ok: false, erro: msg, error: msg }))
            }
          })
        }
      }
      // Sem proxy: qualquer /api que não rode aqui responde JSON claro (e não o HTML do Vite),
      // para a tela mostrar o motivo real em vez de um erro genérico.
      if (!apiProxy) {
        server.middlewares.use('/api', (req, res, next) => {
          if (res.headersSent) return next()
          res.statusCode = 503
          res.setHeader('content-type', 'application/json; charset=utf-8')
          const msg = 'Esta função do servidor não está ativa no localhost. Coloque SUPABASE_SERVICE_ROLE_KEY (ou VITE_DEV_API_PROXY) no .env.local e reinicie o npm run dev.'
          res.end(JSON.stringify({ ok: false, code: 'API_LOCAL_INATIVA', erro: msg, error: msg }))
        })
      }
    },
  }
}

export default defineConfig(({ mode }) => {
  // Só em desenvolvimento local: VITE_DEV_API_PROXY encaminha /api para um servidor já publicado (ex.: o de homologação).
  const env = loadEnv(mode, process.cwd(), '')
  const apiProxy = env.VITE_DEV_API_PROXY
  const rotaLocal = !!env.SUPABASE_SERVICE_ROLE_KEY // com a chave local, as ROTAS_API_LOCAIS rodam aqui; o resto segue pelo proxy
  return {
  plugins: [react(), carimbarServiceWorker(), apiLocal(env, apiProxy)],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSAO),
  },
  build: {
    // Bibliotecas em arquivos separados: continuam no cache do navegador entre uma publicação e outra.
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 3 },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/, priority: 2 },
            { name: 'animacao', test: /node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/, priority: 1 },
          ],
        },
      },
    },
  },
  ...(apiProxy ? { server: { proxy: { '/api': { target: apiProxy, changeOrigin: true, secure: true, bypass: (req) => (rotaLocal && ROTAS_API_LOCAIS.some((r) => req.url?.startsWith(r)) ? req.url : undefined) } } } } : {}),
  // Configuração do Vitest. As variáveis abaixo são fictícias e só existem nos testes:
  // assim nada depende de .env nem de segredos reais (src/lib/supabase.js segue fail-closed em runtime).
  test: {
    // preview-guard.test.mjs usa node:test (sem vitest) → roda via `npm run test:node`.
    exclude: ['**/node_modules/**', '**/dist/**', '**/dist-vpn/**', '**/.git/**', 'tests/scripts/preview-guard.test.mjs'],
    env: {
      // Fuso fixo: datas e horas dos cupons, das impressões e dos testes "idênticos ao anterior" saem
      // no horário do Brasil. Sem isto o GitHub (UTC) gera outros textos e o workflow de produção barra.
      TZ: 'America/Sao_Paulo',
      VITE_SUPABASE_ANON_KEY: 'pedido-prime-test-anon-key',
      VITE_SUPABASE_URL: 'https://pedido-prime-test.invalid',
    },
    // Corrida de teste (já existia): um componente termina uma chamada assíncrona DEPOIS de o jsdom ser desmontado e o React tenta ler
    // `window` ("window is not defined", origem react-dom). Não é falha do teste nem do produto, mas derrubava de forma INTERMITENTE o
    // `npm test` do workflow de produção (todos os testes passavam e o processo saía com erro). Só esse erro exato é ignorado.
    onUnhandledError(error) {
      const msg = String(error?.message || '')
      const stack = String(error?.stack || '')
      if (error?.name === 'ReferenceError' && /window is not defined/.test(msg) && /react-dom/.test(stack)) return false
    },
  },
  }
})

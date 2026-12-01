import { defineConfig } from 'vitest/config'
/**
 * DEV-03-B5-F2 — configuração alternativa de testes.
 * Independente do vite.config.js do projeto.
 * Não é sandbox de sistema operacional.
 *
 * Carregar exclusivamente com --config.
 * Não executar npm test sem seleção explícita.
 *
 * envDir: false impede a descoberta de arquivos
 * .env no fluxo de configuração proposto.
 * Não remove variáveis herdadas de process.env.
 */
export default defineConfig({
  envDir: false,
  plugins: [],
  test: {
    environment: 'node',
    isolate: true,
    pool: 'forks',
    maxWorkers: 1,
    fileParallelism: false,
    execArgv: [],
    watch: false,
    cache: false,
    coverage: { enabled: false },
    setupFiles: [],
    globalSetup: [],
    passWithNoTests: false,
    env: {
      VITE_SUPABASE_URL: 'https://pedido-prime-test.invalid',
      VITE_SUPABASE_ANON_KEY: 'pedido-prime-test-anon-key',
    },
    include: [
      'src/login/authMessages.test.js',
      'src/lib/usuarioForm.test.js',
      'src/lib/cardapioCategorias.test.js',
      'src/lib/masks.test.js',
      'src/pages/admin/documentacao/helpUtils.test.js',
    ],
  },
})

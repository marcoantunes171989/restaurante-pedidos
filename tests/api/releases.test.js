import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import rotaReleases from '../../api/releases.js'
import { buildServiceRoleHeaders, classifyServiceKey, listReleases } from '../../server/release-store.js'
import {
  CHAVE_SERVICE_ROLE,
  FORMATO_UUID,
  ID_OPERADOR,
  JWT_ANON,
  JWT_SEM_ROLE,
  LINHA_SUPER_ADMIN,
  SHA,
  cabecalhoBearer,
  chamadasCom,
  commitFalso,
  compareDivergente,
  compareIdentico,
  conteudoMigration,
  corpoArvore,
  corpoBranch,
  corpoCompare,
  criarRegistroRelease,
  exigirSemSegredos,
  githubPronto,
  instalarFetch,
  invocar,
  posicaoDaChamada,
  prepararAmbienteSupabase,
  requisicao,
  respostaHttp,
  roteadorGithub,
  rotaPara,
  rotasOperador,
} from './helpers/operacaoApi.js'

// /api/releases: control plane de preflight, promoção, agendamento, cancelamento e
// histórico de releases. Nenhum teste chama GitHub/Supabase reais: fetch é sempre falso.

const URL_EXECUCAO_GITHUB = 'https://github.com/marcoantunes171989/restaurante-pedidos/actions/runs/321'
const execucaoConcluidaDoGithub = (idRelease) => ({
  conclusion: 'success',
  html_url: URL_EXECUCAO_GITHUB,
  id: 321,
  name: `Production release ${idRelease}`,
  status: 'completed',
})
const ARQUIVO_WORKFLOW_PRODUCAO = 'vercel-production-deploy.yml'
const TOKEN_LEITURA = 'github-read-token-secreto-teste'
const TOKEN_RELEASE = 'github-release-token-secreto-teste'
const TOKEN_VERCEL = 'vercel-token-secreto-teste'
const CHAVE_SECRET = 'sb_secret_teste_nao_real_1234567890'
const BEARER_OPERADOR = 'jwt-operador-secreto-teste'
const CHAVE_PROD_CHECK = 'chave-release-prod-secreta-teste-0123456789abcdef'
const CHAVE_PROD_MIGRATE = 'chave-release-migracao-secreta-teste-0123456789abcdef'
const CHAVE_PROD_MANUTENCAO = 'chave-release-manutencao-secreta-teste-0123456789abcdef'
const SEGREDOS = [
  TOKEN_LEITURA, TOKEN_RELEASE, TOKEN_VERCEL, CHAVE_SERVICE_ROLE, BEARER_OPERADOR,
  CHAVE_PROD_CHECK, CHAVE_PROD_MIGRATE, CHAVE_PROD_MANUTENCAO,
]

// Nome curto usado em todos os testes abaixo para a função exportada pela rota.
const handler = rotaReleases

prepararAmbienteSupabase({
  GITHUB_READ_TOKEN: TOKEN_LEITURA,
  GITHUB_RELEASE_TOKEN: TOKEN_RELEASE,
  VERCEL_TOKEN: TOKEN_VERCEL,
  SUPABASE_PROD_ANON_KEY: JWT_ANON,
  RELEASE_PROD_CHECK_KEY: CHAVE_PROD_CHECK,
  RELEASE_PROD_MIGRATE_KEY: CHAVE_PROD_MIGRATE,
  RELEASE_PROD_MANUTENCAO_KEY: CHAVE_PROD_MANUTENCAO,
})

// Verificações curtas que se repetem em quase todos os testes da rota.
const esperarStatus = (resposta, statusEsperado) => expect(resposta.statusCode).toBe(statusEsperado)
const esperarCodigoErro = (resposta, codigoEsperado) => expect(resposta.json().error).toBe(codigoEsperado)
const removerVariavelDeAmbiente = (nome) => {
  delete process.env[nome]
}

const semSegredos = (resposta) => exigirSemSegredos(String(resposta.corpo), SEGREDOS)

// ───────────── mundo simulado: operador, registro, GitHub e RPCs do PROD ─────────────

function instalarMundo(configuracao = {}) {
  const {
    sessaoValida = true, linhasUsuario = [LINHA_SUPER_ADMIN], github, registro = criarRegistroRelease(),
    prodOnline = 0, prodOk = true, aplicaOk = true, erroAplica = 'erro de teste', rollbackOk = true,
    manutencaoOk = true, simulacao = { ok: true, simuladas: 1 },
  } = configuracao
  const resultadoRpc = (ok, extra = {}) => respostaHttp(200, { ok, ...extra })
  const falso = instalarFetch([
    ...rotasOperador({ sessaoValida, linhasUsuario }),
    rotaPara('/rest/v1/app_release_runs', (alvo, opcoes) => registro.tratar(alvo, opcoes)),
    rotaPara('/rest/v1/rpc/app_release_prod_status', () => (
      prodOk
        ? respostaHttp(200, { ok: true, online: prodOnline, em_manutencao: false })
        : respostaHttp(403, {})
    )),
    // Ensaio no PROD (migration 294): simulacao === 404 é função ainda inexistente no PROD.
    rotaPara('/rest/v1/rpc/app_release_migration_simular', () => (
      simulacao === 404 ? respostaHttp(404, { code: 'PGRST202' }) : respostaHttp(200, simulacao)
    )),
    rotaPara('/rest/v1/rpc/app_release_migration_apply', () => (
      aplicaOk ? resultadoRpc(true) : resultadoRpc(false, { erro: erroAplica })
    )),
    rotaPara('/rest/v1/rpc/app_release_migration_rollback', () => (
      rollbackOk ? resultadoRpc(true) : resultadoRpc(false, { erro: 'erro de teste' })
    )),
    {
      quando: (alvo) => ['app_release_manutencao_ligar', 'app_release_manutencao_desligar']
        .some((rpc) => alvo.includes(`/rest/v1/rpc/${rpc}`)),
      responde: () => resultadoRpc(manutencaoOk),
    },
    rotaPara('api.github.com', (alvo, opcoes) => {
      if (typeof github !== 'function') throw new Error(`github fetch inesperado no teste: ${alvo}`);
      return github(alvo, opcoes)
    }),
  ])
  falso.registro = registro
  return falso
}

// ───────────── ações do handler ─────────────

const cabecalhosOperador = cabecalhoBearer(BEARER_OPERADOR)
const enviar = (corpo) => invocar(handler, requisicao({ cabecalhos: cabecalhosOperador, corpo }))
const acao = (nome, extra = {}) => enviar({ action: nome, ...extra })

const executarPreflight = (extra) => acao('preflight', extra)
const promover = (extra) => acao('promote', { targetSha: SHA.hml, confirmation: 'PROMOVER', ...extra })
const historico = (extra) => acao('history', extra)
const situacao = (extra) => acao('status', extra)
const cancelar = (extra) => acao('cancel', { confirmation: 'CANCELAR', ...extra })
const instanteFuturo = (ms = 360_000) => new Date(Date.now() + ms).toISOString()
const agendar = (extra) => acao('schedule', {
  targetSha: SHA.hml,
  scheduledAt: instanteFuturo(),
  confirmation: 'AGENDAR',
  ...extra,
})

// ───────────── leitura das chamadas ─────────────

const chamadasRegistro = (falso) => chamadasCom(falso.mock.calls, '/rest/v1/app_release_runs')
const postsRegistro = (falso) => chamadasCom(falso.mock.calls, '/rest/v1/app_release_runs', 'POST')
const chamadasGithub = (falso) => chamadasCom(falso.mock.calls, 'api.github.com')
const disparos = (falso) => chamadasCom(chamadasGithub(falso), '/dispatches')
const chamadasActions = (falso) => chamadasCom(chamadasGithub(falso), '/actions/')
const chamadasLeitura = (falso) => chamadasGithub(falso).filter(([url]) => (
  String(url).includes('/branches/') || String(url).includes('/compare/')
))
const chamadasRpc = (falso, rpc) => chamadasCom(falso.mock.calls, `/rpc/${rpc}`)
const codigosBloqueio = (corpo) => (corpo.blockers || []).map((bloqueio) => bloqueio.code)
const corpoDe = (chamada) => JSON.parse(chamada[1].body)
const autorizacaoDe = (chamada) => chamada[1].headers.Authorization

const githubComCompare = (compare, extra = {}) => githubPronto({ compare: () => respostaHttp(200, compare), ...extra })
const datasDoRegistro = (instante) => ({ created_at: instante, updated_at: instante })
const DATA_BASE_REGISTRO = '2026-09-01T00:00:00.000Z'
const MODO_AGENDADO = 'scheduled'
const STATUS_SUCESSO = 'SUCCEEDED'
const RUN_DO_SCHEDULE_SIMULADO = 'wrun_mock_schedule'
const CODIGO_CANCELADO_PELO_OPERADOR = 'CANCELED_BY_OPERATOR'
const INSTANTE_DO_CANCELAMENTO = '2026-09-01T01:00:00.000Z'
const MENSAGEM_COM_BEARER = 'falha Bearer super-secreto-xyz'
const STATUS_AGENDADA = 'SCHEDULED'
const STATUS_CANCELADA = 'CANCELED'
const BLOQUEIO_BASELINE_PROD = { automation: 'blocked', reason: 'PROD_MIGRATION_BASELINE_UNTRUSTED' }
const arquivoDoCompare = (filename, status) => ({ filename, status })
const linhaRelease = (id, { modo = 'immediate', status, ...extras }) => ({
  id,
  mode: modo,
  status,
  base_sha: SHA.main,
  target_sha: SHA.hml,
  created_at: DATA_BASE_REGISTRO,
  updated_at: DATA_BASE_REGISTRO,
  ...extras,
})
const ID_ATIVA = '33333333-3333-4333-8333-333333333333'
const registroComRunning = () => criarRegistroRelease({ semente: [linhaRelease(ID_ATIVA, { status: 'RUNNING' })] })

describe('releases — endpoint e método', () => {
  it('exporta o handler como função', () => {
    expect(handler).toBeTypeOf('function')
  })

  it('GET → 405 com Allow adequado, sem nenhuma chamada externa', async () => {
    const falso = instalarMundo()
    const res = await invocar(handler, requisicao({ metodo: 'GET' }))
    esperarStatus(res, 405)
    expect(res.cabecalhos.Allow).toBe('OPTIONS, POST')
    esperarCodigoErro(res, 'method_not_allowed')
    expect(falso).not.toHaveBeenCalled()
  })

  it('PUT também é recusado com 405', async () => {
    instalarMundo()
    const res = await invocar(handler, requisicao({ metodo: 'PUT' }))
    esperarStatus(res, 405)
  })
})

describe('releases — action e identificadores inválidos', () => {
  it('action desconhecida → 400 action_invalida', async () => {
    instalarMundo()
    const res = await acao('deploy-agora')
    esperarStatus(res, 400)
    esperarCodigoErro(res, 'action_invalida')
  })

  it('status com releaseId que não é UUID → 404 RELEASE_NOT_FOUND', async () => {
    instalarMundo()
    const res = await situacao({ releaseId: 'nao-e-um-uuid' })
    esperarStatus(res, 404)
    esperarCodigoErro(res, 'RELEASE_NOT_FOUND')
  })
})

describe('releases — quem pode chamar a rota', () => {
  it.each([
    { caso: 'POST sem Authorization', mundo: {}, cabecalhos: {}, status: 401 },
    { caso: 'Bearer inválido', mundo: { sessaoValida: false }, cabecalhos: cabecalhosOperador, status: 401 },
    {
      caso: 'Super Admin inativo',
      mundo: { linhasUsuario: [{ ...LINHA_SUPER_ADMIN, ativo: false }] },
      cabecalhos: cabecalhosOperador,
      status: 403,
    },
    {
      caso: 'usuário autenticado porém não Super Admin',
      mundo: { linhasUsuario: [{ ativo: true, super_admin: false, loja_id: 5, ids_acesso: [] }] },
      cabecalhos: cabecalhosOperador,
      status: 403,
    },
  ])('$caso → $status e não consulta o GitHub', async ({ mundo, cabecalhos, status }) => {
    const falso = instalarMundo(mundo)
    const res = await invocar(handler, requisicao({ cabecalhos, corpo: { action: 'preflight' } }))
    expect(res.statusCode).toBe(status)
    expect(chamadasGithub(falso)).toHaveLength(0)
  })
})

describe('releases — preflight consultado no GitHub pelo servidor', () => {
  it('consulta main, homologacao e compare no servidor, só com GET e token de leitura', async () => {
    const falso = instalarMundo({ github: githubPronto() })
    const res = await executarPreflight()
    esperarStatus(res, 200)
    const consultadas = chamadasGithub(falso)
    for (const trecho of ['/branches/main', '/branches/homologacao', '/compare/main...homologacao']) {
      expect(chamadasCom(consultadas, trecho)).not.toHaveLength(0)
    }
    for (const chamada of consultadas) {
      expect(chamada[1].method).toBe('GET')
      expect(autorizacaoDe(chamada)).toBe(`Bearer ${TOKEN_LEITURA}`)
    }
  })
})

describe('releases — regras para um candidato a release', () => {
  it('main igual a homologacao: releaseReady false com NO_CHANGES_TO_RELEASE', async () => {
    instalarMundo({
      github: githubPronto({
        homologacao: () => respostaHttp(200, corpoBranch(SHA.main)),
        compare: () => respostaHttp(200, compareIdentico()),
      }),
    })
    const res = await executarPreflight()
    esperarStatus(res, 200)
    const corpo = res.json()
    expect(corpo).toMatchObject({ ok: true, action: 'preflight', releaseReady: false, targetSha: SHA.main })
    expect(codigosBloqueio(corpo)).toContain('NO_CHANGES_TO_RELEASE')
  })

  it('homologacao à frente por fast-forward: releaseReady true', async () => {
    instalarMundo({
      github: githubComCompare(corpoCompare({
        adiante: 3,
        commits: [commitFalso(SHA.hml), commitFalso(SHA.outro)],
        arquivos: [
          arquivoDoCompare('api/releases.js', 'added'),
          arquivoDoCompare('src/x.js', 'modified'),
        ],
      })),
    })
    const res = await executarPreflight()
    esperarStatus(res, 200)
    const corpo = res.json()
    expect(corpo.releaseReady).toBe(true)
    expect(corpo.source).toEqual({ branch: 'homologacao', sha: SHA.hml })
    expect(corpo.destination).toEqual({ branch: 'main', sha: SHA.main })
    expect(corpo.compare).toMatchObject({ ahead: 3, behind: 0, fastForward: true })
    expect(corpo.targetSha).toBe(SHA.hml)
    expect(corpo.commits.length).toBeGreaterThan(0)
    expect(corpo.filesChanged).toBe(2)
    expect(corpo.blockers).toEqual([])
  })

  it('branches divergentes: releaseReady false com BRANCH_DIVERGED', async () => {
    instalarMundo({ github: githubComCompare(compareDivergente()) })
    const res = await executarPreflight()
    esperarStatus(res, 200)
    const corpo = res.json()
    expect(corpo.releaseReady).toBe(false)
    expect(corpo.compare.fastForward).toBe(false)
    expect(codigosBloqueio(corpo)).toContain('BRANCH_DIVERGED')
  })

  it('targetSha do cliente diferente do HEAD real de homologacao → TARGET_SHA_CHANGED', async () => {
    instalarMundo({ github: githubPronto() })
    const res = await executarPreflight({ targetSha: SHA.outro })
    esperarStatus(res, 200)
    const corpo = res.json()
    expect(corpo.releaseReady).toBe(false)
    expect(corpo.targetSha).toBe(SHA.hml)
    expect(codigosBloqueio(corpo)).toContain('TARGET_SHA_CHANGED')
  })
})

describe('releases — fail-closed do GitHub', () => {
  it('consulta abortada não inventa SHA e impede a release', async () => {
    instalarMundo({
      github: githubPronto({
        main: () => {
          throw Object.assign(new Error('aborted'), { name: 'AbortError' })
        },
      }),
    })
    const res = await executarPreflight({ targetSha: SHA.hml })
    esperarStatus(res, 200)
    const corpo = res.json()
    expect(corpo.releaseReady).toBe(false)
    expect(corpo.source.sha).toBeNull()
    expect(corpo.destination.sha).toBeNull()
    expect(corpo.targetSha).toBeNull()
    expect(codigosBloqueio(corpo)).toContain('GITHUB_UNAVAILABLE')
  })

  it('HTTP 500 do GitHub → fail-closed', async () => {
    instalarMundo({ github: () => respostaHttp(500, { message: 'boom' }) })
    const corpo = (await executarPreflight()).json()
    expect(corpo.releaseReady).toBe(false)
    expect(corpo.source.sha).toBeNull()
    expect(codigosBloqueio(corpo)).toContain('GITHUB_UNAVAILABLE')
  })
})

describe('releases — cancel, database e segredos', () => {
  it('cancel sem confirmation → CANCEL_CONFIRMATION_REQUIRED, sem GitHub', async () => {
    const falso = instalarMundo()
    const res = await acao('cancel')
    esperarStatus(res, 409)
    esperarCodigoErro(res, 'CANCEL_CONFIRMATION_REQUIRED')
    expect(chamadasGithub(falso)).toHaveLength(0)
  })

  it('database.automation bloqueada por PROD_MIGRATION_BASELINE_UNTRUSTED', async () => {
    instalarMundo({ github: githubPronto() })
    const { database } = (await executarPreflight()).json()
    expect(database.automation).toBe('blocked')
    expect(database.reason).toBe('PROD_MIGRATION_BASELINE_UNTRUSTED')
  })

  it('nenhum segredo aparece na resposta do preflight', async () => {
    instalarMundo({ github: githubPronto() })
    semSegredos(await executarPreflight())
  })
})

describe('releases — promote exige confirmação e target', () => {
  it.each([
    {
      caso: 'sem confirmation',
      corpo: { action: 'promote', targetSha: SHA.hml },
      erro: 'PROMOTION_CONFIRMATION_REQUIRED',
    },
    {
      caso: 'confirmation diferente de PROMOVER',
      corpo: { action: 'promote', targetSha: SHA.hml, confirmation: 'DEPLOY-PROD' },
      erro: 'PROMOTION_CONFIRMATION_REQUIRED',
    },
    {
      caso: 'sem targetSha',
      corpo: { action: 'promote', confirmation: 'PROMOVER' },
      erro: 'TARGET_SHA_REQUIRED',
    },
  ])('$caso → 409 $erro, sem GitHub e sem dispatch', async ({ corpo, erro }) => {
    const falso = instalarMundo({ github: githubPronto() })
    const res = await enviar(corpo)
    esperarStatus(res, 409)
    expect(res.json().error).toBe(erro)
    expect(chamadasGithub(falso)).toHaveLength(0)
    expect(disparos(falso)).toHaveLength(0)
  })
})

describe('releases — promote revalida o preflight antes de disparar', () => {
  it.each([
    {
      caso: 'targetSha mudou',
      github: githubPronto(),
      extra: { targetSha: SHA.outro },
      bloqueio: 'TARGET_SHA_CHANGED',
      alvoNaResposta: SHA.hml,
    },
    {
      caso: 'branch divergiu',
      github: githubComCompare(compareDivergente()),
      bloqueio: 'BRANCH_DIVERGED',
    },
    {
      caso: 'sem mudanças para liberar',
      github: githubPronto({
        homologacao: () => respostaHttp(200, corpoBranch(SHA.main)),
        compare: () => respostaHttp(200, compareIdentico()),
      }),
      extra: { targetSha: SHA.main },
      bloqueio: 'NO_CHANGES_TO_RELEASE',
    },
  ])('$caso → RELEASE_NOT_READY e nenhum dispatch', async ({ github, extra, bloqueio, alvoNaResposta }) => {
    const falso = instalarMundo({ github })
    const res = await promover(extra)
    esperarStatus(res, 409)
    const corpo = res.json()
    expect(corpo.error).toBe('RELEASE_NOT_READY')
    expect(corpo.releaseReady).toBe(false)
    expect(codigosBloqueio(corpo)).toContain(bloqueio)
    if (alvoNaResposta) expect(corpo.targetSha).toBe(alvoNaResposta);
    expect(chamadasActions(falso)).toHaveLength(0)
    expect(disparos(falso)).toHaveLength(0)
  })
})

describe('releases — promote: guardas e dispatch', () => {
  it('GITHUB_RELEASE_TOKEN ausente → 503 GITHUB_RELEASE_UNAVAILABLE e leituras só com o token de leitura', async () => {
    removerVariavelDeAmbiente('GITHUB_RELEASE_TOKEN')
    const falso = instalarMundo({ github: githubPronto() })
    const res = await promover()
    esperarStatus(res, 503)
    esperarCodigoErro(res, 'GITHUB_RELEASE_UNAVAILABLE')
    expect(disparos(falso)).toHaveLength(0)
    expect(chamadasActions(falso)).toHaveLength(0)
    for (const chamada of chamadasLeitura(falso)) {
      expect(autorizacaoDe(chamada)).toBe(`Bearer ${TOKEN_LEITURA}`)
    }
  })

  it.each([
    {
      caso: 'release ativa no GitHub',
      github: { runs: () => respostaHttp(200, { workflow_runs: [{ id: 11, status: 'in_progress' }] }) },
      status: 409,
      erro: 'RELEASE_ALREADY_IN_PROGRESS',
      disparosEsperados: 0,
    },
    {
      caso: 'falha ao consultar as runs ativas',
      github: { runs: () => respostaHttp(500, { message: 'boom' }) },
      status: 503,
      erro: 'RELEASE_STATUS_UNAVAILABLE',
      disparosEsperados: 0,
    },
    {
      caso: 'dispatch do GitHub falha (sem retry)',
      github: { dispatch: () => respostaHttp(500, { message: 'dispatch failed' }) },
      status: 502,
      erro: 'WORKFLOW_DISPATCH_FAILED',
      disparosEsperados: 1,
    },
  ])('$caso → $status $erro', async ({ github, status, erro, disparosEsperados }) => {
    const falso = instalarMundo({ github: githubPronto(github) })
    const res = await promover()
    expect(res.statusCode).toBe(status)
    expect(res.json().error).toBe(erro)
    expect(disparos(falso)).toHaveLength(disparosEsperados)
  })

  it('dispatch com sucesso → 202 com identidade gerada no servidor', async () => {
    const falso = instalarMundo({ github: githubPronto() })
    const res = await promover({ releaseId: 'id-enviado-pelo-frontend' })
    esperarStatus(res, 202)
    const corpo = res.json()
    expect(corpo).toMatchObject({
      ok: true,
      action: 'promote',
      status: 'DISPATCHED',
      baseSha: SHA.main,
      targetSha: SHA.hml,
      workflow: 'vercel-production-deploy.yml',
      database: { automation: 'blocked', reason: 'PROD_MIGRATION_BASELINE_UNTRUSTED' },
    })
    expect(corpo.database).toEqual({ automation: 'blocked', reason: 'PROD_MIGRATION_BASELINE_UNTRUSTED' })
    expect(corpo.releaseId).not.toBe('id-enviado-pelo-frontend')
    expect(corpo.releaseId).toMatch(FORMATO_UUID)

    const enviados = disparos(falso)
    expect(enviados).toHaveLength(1)
    const [url, opcoes] = enviados[0]
    expect(String(url)).toContain(`/actions/workflows/${ARQUIVO_WORKFLOW_PRODUCAO}/dispatches`)
    expect(opcoes.method).toBe('POST')
    expect(autorizacaoDe(enviados[0])).toBe(`Bearer ${TOKEN_RELEASE}`)
    expect(corpoDe(enviados[0])).toMatchObject({
      ref: 'main',
      inputs: {
        release_sha: SHA.hml,
        base_sha: SHA.main,
        confirmation: 'DEPLOY-PROD',
        request_id: corpo.releaseId,
      },
    })

    for (const chamada of chamadasLeitura(falso)) {
      expect(chamada[1].method).toBe('GET')
      expect(autorizacaoDe(chamada)).toBe(`Bearer ${TOKEN_LEITURA}`)
    }
    for (const chamada of chamadasActions(falso)) {
      expect(autorizacaoDe(chamada)).toBe(`Bearer ${TOKEN_RELEASE}`)
    }
    for (const [url2, opcoes2] of chamadasGithub(falso)) {
      expect(['PATCH', 'PUT']).not.toContain(opcoes2.method)
      expect(String(url2)).not.toMatch(/\/git\/refs/)
    }
    semSegredos(res)
  })
})

describe('releases — workflow de produção (conteúdo do arquivo)', () => {
  const caminhoDoWorkflow = path.resolve(process.cwd(), '.github/workflows', ARQUIVO_WORKFLOW_PRODUCAO)
  const workflow = fs.readFileSync(caminhoDoWorkflow, 'utf8')
  const FORCE_ISOLADO = /(?:^|[\s"])--force(?:\s|$)/m

  it.each([
    'workflow_dispatch', 'base_sha', 'release_sha', 'request_id', 'DEPLOY-PROD',
    'contents: write', 'pedido-prime-production', 'npm test', 'npm run build',
    'git fetch origin main homologacao', 'Revalidate branches before push', 'refs/heads/main',
  ])('contém %s', (trecho) => {
    expect(workflow).toContain(trecho)
  })

  it.each(['vercel --prod', 'VERCEL_TOKEN', '--force-with-lease'])('não contém %s', (trecho) => {
    expect(workflow).not.toContain(trecho)
  })

  it('não usa --force isolado', () => {
    expect(workflow).not.toMatch(FORCE_ISOLADO)
  })
})

describe('releases — schedule (scheduler nativo)', () => {
  it.each([
    {
      caso: 'sem confirmation',
      corpo: { confirmation: undefined },
      erro: 'SCHEDULE_CONFIRMATION_REQUIRED',
    },
    {
      caso: 'confirmation diferente de AGENDAR',
      corpo: { confirmation: 'PROMOVER' },
      erro: 'SCHEDULE_CONFIRMATION_REQUIRED',
    },
    {
      caso: 'sem targetSha',
      corpo: { targetSha: undefined },
      erro: 'TARGET_SHA_REQUIRED',
    },
    {
      caso: 'scheduledAt sem fuso explícito',
      corpo: { scheduledAt: '2026-09-10 10:00:00' },
      erro: 'INVALID_SCHEDULE_TIME',
    },
    {
      caso: 'scheduledAt no passado',
      corpo: { scheduledAt: new Date(Date.now() - 60_000).toISOString() },
      erro: 'INVALID_SCHEDULE_TIME',
    },
  ])('$caso → 409 $erro, sem registry e sem GitHub', async ({ corpo, erro }) => {
    const falso = instalarMundo({ github: githubPronto() })
    const res = await agendar(corpo)
    esperarStatus(res, 409)
    expect(res.json().error).toBe(erro)
    expect(postsRegistro(falso)).toHaveLength(0)
    expect(chamadasGithub(falso)).toHaveLength(0)
  })

  it('preflight bloqueado (branches divergidas) → RELEASE_NOT_READY, sem registry', async () => {
    const falso = instalarMundo({ github: githubComCompare(compareDivergente()) })
    const res = await agendar()
    esperarStatus(res, 409)
    esperarCodigoErro(res, 'RELEASE_NOT_READY')
    expect(codigosBloqueio(res.json())).toContain('BRANCH_DIVERGED')
    expect(postsRegistro(falso)).toHaveLength(0)
  })

  it('release ativa no registry → RELEASE_ALREADY_IN_PROGRESS sem criar segunda linha', async () => {
    const falso = instalarMundo({ github: githubPronto(), registro: registroComRunning() })
    const res = await agendar()
    esperarStatus(res, 409)
    esperarCodigoErro(res, 'RELEASE_ALREADY_IN_PROGRESS')
    expect(falso.registro.linhas.size).toBe(1)
  })

  it('falha de escrita no registry → 503 RELEASE_REGISTRY_UNAVAILABLE, nada gravado', async () => {
    const falso = instalarMundo({
      github: githubPronto(),
      registro: criarRegistroRelease({ falhaEscrita: true }),
    })
    const res = await agendar()
    esperarStatus(res, 503)
    esperarCodigoErro(res, 'RELEASE_REGISTRY_UNAVAILABLE')
    expect(falso.registro.linhas.size).toBe(0)
  })

  it('sucesso → grava mode=scheduled/status=SCHEDULED, 202, sem dispatch nem runs do Actions', async () => {
    const agendadaPara = instanteFuturo(600_000)
    const falso = instalarMundo({ github: githubPronto() })
    const res = await agendar({ scheduledAt: agendadaPara })
    esperarStatus(res, 202)
    const corpo = res.json()
    expect(corpo).toMatchObject({
      ok: true,
      action: 'schedule',
      status: STATUS_AGENDADA,
      baseSha: SHA.main,
      targetSha: SHA.hml,
      scheduledAtUtc: new Date(agendadaPara).toISOString(),
      displayTimezone: 'America/Sao_Paulo',
    })
    expect(corpo.releaseId).toMatch(FORMATO_UUID)

    const gravacoes = postsRegistro(falso)
    expect(gravacoes).toHaveLength(1)
    expect(corpoDe(gravacoes[0])).toMatchObject({
      status: STATUS_AGENDADA,
      mode: MODO_AGENDADO,
      base_sha: SHA.main,
      target_sha: SHA.hml,
      scheduled_at: new Date(agendadaPara).toISOString(),
      requested_by_user_id: ID_OPERADOR,
    })

    // Só o preflight de leitura no GitHub: dispatch e runs são do executor, não do schedule.
    expect(disparos(falso)).toHaveLength(0)
    expect(chamadasActions(falso)).toHaveLength(0)
    for (const chamada of chamadasLeitura(falso)) {
      expect(chamada[1].method).toBe('GET')
      expect(autorizacaoDe(chamada)).toBe(`Bearer ${TOKEN_LEITURA}`)
    }
    semSegredos(res)
  })
})

describe('releases — promote grava o registro antes do dispatch', () => {
  it('cria o registro REQUESTED antes do dispatch e o marca DISPATCHED no sucesso', async () => {
    const falso = instalarMundo({ github: githubPronto() })
    const res = await promover()
    esperarStatus(res, 202)
    const gravacoes = postsRegistro(falso)
    expect(gravacoes).toHaveLength(1)
    expect(corpoDe(gravacoes[0])).toMatchObject({
      status: 'REQUESTED',
      mode: 'immediate',
      requested_by_user_id: ID_OPERADOR,
      requested_by_email: 'super@teste.com',
      base_sha: SHA.main,
      target_sha: SHA.hml,
    })

    const posicaoGravacao = posicaoDaChamada(falso, '/rest/v1/app_release_runs', 'POST')
    expect(posicaoGravacao).toBeGreaterThan(-1)
    expect(posicaoDaChamada(falso, '/dispatches')).toBeGreaterThan(posicaoGravacao)

    const [salva] = falso.registro.linhas.values()
    expect(salva.status).toBe('DISPATCHED')
    expect(salva.id).toBe(res.json().releaseId)
    semSegredos(res)
  })

  it('falha ao gravar no registry → 503 e nenhum dispatch', async () => {
    const falso = instalarMundo({
      github: githubPronto(),
      registro: criarRegistroRelease({ falhaEscrita: true }),
    })
    const res = await promover()
    esperarStatus(res, 503)
    esperarCodigoErro(res, 'RELEASE_REGISTRY_UNAVAILABLE')
    expect(disparos(falso)).toHaveLength(0)
  })

  it('release já ativa no registry → RELEASE_ALREADY_IN_PROGRESS sem dispatch', async () => {
    const falso = instalarMundo({ github: githubPronto(), registro: registroComRunning() })
    const res = await promover()
    esperarStatus(res, 409)
    esperarCodigoErro(res, 'RELEASE_ALREADY_IN_PROGRESS')
    expect(disparos(falso)).toHaveLength(0)
  })

  it('falha no dispatch → registro FAILED, um único dispatch e a manutenção do PROD é desligada', async () => {
    const falso = instalarMundo({
      github: githubPronto({ dispatch: () => respostaHttp(500, { message: 'dispatch failed' }) }),
    })
    const res = await promover()
    esperarStatus(res, 502)
    esperarCodigoErro(res, 'WORKFLOW_DISPATCH_FAILED')
    expect(disparos(falso)).toHaveLength(1)
    const [salva] = falso.registro.linhas.values()
    expect(salva.status).toBe('FAILED')
    expect(salva.result_code).toBe('WORKFLOW_DISPATCH_FAILED')
    expect(chamadasRpc(falso, 'app_release_manutencao_desligar')).toHaveLength(1)
  })
})

describe('releases — cancel seguro (sem orquestrador externo)', () => {
  const ID_AGENDADA = '11111111-1111-4111-8111-111111111111'

  it('release inexistente → 404 RELEASE_NOT_FOUND', async () => {
    instalarMundo()
    const res = await cancelar({ releaseId: '99999999-9999-4999-8999-999999999999' })
    esperarStatus(res, 404)
    esperarCodigoErro(res, 'RELEASE_NOT_FOUND')
  })

  it.each([
    {
      caso: 'release imediata',
      linha: linhaRelease('44444444-4444-4444-8444-444444444444', { status: 'REQUESTED' }),
    },
    {
      caso: 'release agendada já em RUNNING',
      linha: linhaRelease('55555555-5555-4555-8555-555555555555', {
        modo: 'scheduled', status: 'RUNNING', workflow_run_id: 'wrun_running',
      }),
    },
  ])('$caso → 409 RELEASE_NOT_CANCELABLE', async ({ linha }) => {
    instalarMundo({ registro: criarRegistroRelease({ semente: [linha] }) })
    const res = await cancelar({ releaseId: linha.id })
    esperarStatus(res, 409)
    esperarCodigoErro(res, 'RELEASE_NOT_CANCELABLE')
  })

  it.each([
    { caso: 'agendada com run legado', extras: { workflow_run_id: 'wrun_legado_pre_migracao' } },
    { caso: 'agendada sem workflow_run_id (não depende de orquestrador)', extras: { workflow_run_id: null } },
    {
      caso: 'já CANCELED (idempotente)',
      extras: {
        canceled_at: INSTANTE_DO_CANCELAMENTO,
        result_code: CODIGO_CANCELADO_PELO_OPERADOR,
        status: STATUS_CANCELADA,
        workflow_run_id: RUN_DO_SCHEDULE_SIMULADO,
      },
    },
  ])('cancel de $caso → CANCELED, sem chamar serviço externo', async ({ extras }) => {
    const linha = linhaRelease(ID_AGENDADA, { modo: 'scheduled', status: 'SCHEDULED', ...extras })
    const falso = instalarMundo({ registro: criarRegistroRelease({ semente: [linha] }) })
    const res = await cancelar({ releaseId: ID_AGENDADA })
    esperarStatus(res, 200)
    expect(res.json().status).toBe(STATUS_CANCELADA)
    const salva = falso.registro.linhas.get(ID_AGENDADA)
    expect(salva.status).toBe('CANCELED')
    expect(salva.result_code).toBe('CANCELED_BY_OPERATOR')
    expect(chamadasGithub(falso)).toHaveLength(0)
    semSegredos(res)
  })
})

describe('releases — histórico (action history)', () => {
  it('limite padrão 20, teto 50 e ordem do mais novo para o mais antigo', async () => {
    const registro = criarRegistroRelease({
      semente: [
        linhaRelease('66666666-6666-4666-8666-666666666666', {
          status: STATUS_SUCESSO,
          error_message: MENSAGEM_COM_BEARER,
          ...datasDoRegistro('2026-09-01T10:00:00.000Z'),
        }),
        linhaRelease('77777777-7777-4777-8777-777777777777', {
          modo: 'scheduled',
          status: STATUS_CANCELADA,
          ...datasDoRegistro('2026-09-02T10:00:00.000Z'),
        }),
      ],
    })
    const falso = instalarMundo({ registro })
    const listagens = () => chamadasRegistro(falso)
      .map(([url]) => String(url))
      .filter((url) => url.includes('order=created_at.desc'))

    const padrao = await historico()
    expect(padrao.statusCode).toBe(200)
    expect(listagens()[0]).toContain('limit=20')
    expect(padrao.json().items.map((item) => item.releaseId)).toEqual([
      '77777777-7777-4777-8777-777777777777',
      '66666666-6666-4666-8666-666666666666',
    ])
    semSegredos(padrao)

    const limitado = await historico({ limit: 999 })
    expect(limitado.statusCode).toBe(200)
    const ultima = listagens().at(-1)
    expect(ultima).toContain('limit=50')
    expect(ultima).not.toContain('limit=999')
  })
})

// ───────────── diagnóstico sanitizado do registry ─────────────

// Fetch em que o registro de releases responde com a falha pedida (ou erro de rede).
function instalarRegistroComFalha({ status, corpo, erroDeRede = false } = {}) {
  return instalarFetch([
    ...rotasOperador({ linhasUsuario: [LINHA_SUPER_ADMIN] }),
    rotaPara('/rest/v1/app_release_runs', () => {
      if (erroDeRede) throw new Error('network down');
      return respostaHttp(status, corpo ?? {})
    }),
  ])
}

const diagnosticoEsperado = (sobrescritas = {}) => ({
  stage: 'POSTGREST_RESPONSE',
  requestAttempted: true,
  httpStatus: null,
  postgrestCode: null,
  networkError: null,
  supabaseUrlConfigured: true,
  serviceKeyConfigured: true,
  serviceKeyKind: 'legacy',
  supabaseProjectRef: 'hml-x',
  viteSupabaseProjectRef: null,
  ...sobrescritas,
})

describe('releases — registryDiagnostic sanitizado (history)', () => {
  it.each([
    {
      caso: 'PostgREST 401',
      falha: { status: 401, corpo: { code: 'PGRST301', message: 'JWT expired', hint: 'check token' } },
      diagnostico: { httpStatus: 401, postgrestCode: 'PGRST301' },
      naoVaza: ['JWT expired', 'check token'],
    },
    {
      caso: 'PostgREST 403',
      falha: { status: 403, corpo: { code: '42501', message: 'permission denied for table app_release_runs' } },
      diagnostico: { httpStatus: 403, postgrestCode: '42501' },
      naoVaza: ['permission denied'],
    },
    {
      caso: 'PostgREST 404 com PGRST205',
      falha: {
        status: 404,
        corpo: {
          code: 'PGRST205',
          message: `Could not find the table 'public.app_release_runs' in the schema cache`,
          details: null,
          hint: null,
        },
      },
      diagnostico: { httpStatus: 404, postgrestCode: 'PGRST205' },
      naoVaza: ['schema cache'],
    },
    {
      caso: 'sb_secret válida com PostgREST 401',
      chave: CHAVE_SECRET,
      falha: { status: 401, corpo: { code: 'PGRST301', message: 'JWT expired' } },
      diagnostico: { httpStatus: 401, postgrestCode: 'PGRST301', serviceKeyKind: 'secret' },
      naoVaza: [],
    },
    {
      caso: 'erro de rede',
      falha: { erroDeRede: true },
      diagnostico: { stage: 'FETCH_NETWORK_ERROR', networkError: true },
      naoVaza: [],
    },
    {
      caso: 'erro 500 com campos crus, URL e credenciais no corpo',
      falha: {
        status: 500,
        corpo: {
          code: 'XX000',
          message: 'internal error',
          details: 'raw detail',
          hint: 'raw hint',
          url: 'https://rwnzggjxhxnfrhstbxkm.supabase.co',
          apikey: 'leaked-key',
          authorization: 'Bearer leaked-token',
        },
      },
      diagnostico: { httpStatus: 500, postgrestCode: 'XX000' },
      naoVaza: [
        'internal error', 'raw detail', 'raw hint', 'rwnzggjxhxnfrhstbxkm.supabase.co',
        'leaked-key', 'leaked-token',
      ],
    },
  ])('$caso → 503 com diagnóstico enxuto e sem vazamento', async ({ chave, falha, diagnostico, naoVaza }) => {
    if (chave) process.env.SUPABASE_SERVICE_ROLE_KEY = chave;
    instalarRegistroComFalha(falha)
    const res = await historico()
    esperarStatus(res, 503)
    const corpo = res.json()
    expect(corpo.error).toBe('RELEASE_REGISTRY_UNAVAILABLE')
    expect(corpo.registryDiagnostic).toEqual(diagnosticoEsperado(diagnostico))
    semSegredos(res)
    for (const trecho of naoVaza) expect(String(res.corpo)).not.toContain(trecho);
  })

  // O checkAuth de api/releases.js exige SUPABASE_URL/SERVICE_ROLE_KEY para autenticar o
  // operador e responde antes de chegar ao release-store; por isso estes dois casos
  // exercitam listReleases() direto (nível release-store), não o handler HTTP.
  it.each([
    {
      caso: 'SUPABASE_URL ausente',
      remover: 'SUPABASE_URL',
      diagnostico: {
        stage: 'SUPABASE_URL_MISSING',
        requestAttempted: false,
        supabaseUrlConfigured: false,
        supabaseProjectRef: null,
      },
    },
    {
      caso: 'SUPABASE_SERVICE_ROLE_KEY ausente',
      remover: 'SUPABASE_SERVICE_ROLE_KEY',
      diagnostico: {
        stage: 'SERVICE_KEY_INVALID',
        requestAttempted: false,
        serviceKeyConfigured: false,
        serviceKeyKind: 'missing',
      },
    },
  ])('$caso → diagnóstico sem tentar a requisição', async ({ remover, diagnostico }) => {
    delete process.env[remover]
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error(`fetch não deveria ser chamado sem ${remover}`)
    }))
    const resultado = await listReleases({ limit: 1 })
    expect(resultado.ok).toBe(false)
    expect(resultado.error).toBe('RELEASE_REGISTRY_UNAVAILABLE')
    expect(resultado.diagnostic).toEqual(diagnosticoEsperado(diagnostico))
    exigirSemSegredos(JSON.stringify(resultado), SEGREDOS)
  })

  it('SUPABASE_SERVICE_ROLE_KEY em formato inválido → SERVICE_KEY_INVALID sem tentar a requisição', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'formato-desconhecido-qualquer'
    instalarRegistroComFalha()
    const res = await historico()
    esperarStatus(res, 503)
    expect(res.json().registryDiagnostic).toEqual(diagnosticoEsperado({
      stage: 'SERVICE_KEY_INVALID',
      requestAttempted: false,
      serviceKeyKind: 'invalid',
    }))
    semSegredos(res)
  })
})

describe('releases — status e reconciliação com o GitHub', () => {
  it('release inexistente → 404 RELEASE_NOT_FOUND', async () => {
    instalarMundo()
    const res = await situacao({ releaseId: '99999999-9999-4999-8999-999999999999' })
    esperarStatus(res, 404)
    esperarCodigoErro(res, 'RELEASE_NOT_FOUND')
  })

  it('run concluída com sucesso no GitHub → SUCCEEDED e a manutenção do PROD é desligada', async () => {
    const id = '88888888-8888-4888-8888-888888888888'
    const falso = instalarMundo({
      github: githubPronto({
        runs: () => respostaHttp(200, {
          workflow_runs: [execucaoConcluidaDoGithub(id)],
        }),
      }),
      registro: criarRegistroRelease({ semente: [linhaRelease(id, { status: 'DISPATCHED' })] }),
    })
    const res = await situacao({ releaseId: id })
    esperarStatus(res, 200)
    const corpo = res.json()
    expect(corpo.status).toBe('SUCCEEDED')
    expect(corpo.release.status).toBe('SUCCEEDED')
    expect(corpo.activeRelease).toBeNull()
    expect(falso.registro.linhas.get(id).status).toBe('SUCCEEDED')
    expect(chamadasRpc(falso, 'app_release_manutencao_desligar')).toHaveLength(1)
    semSegredos(res)
  })

  it('run que falhou no GitHub sem migrations → FAILED com motivo, link do log e manutenção desligada', async () => {
    const id = '77777777-7777-4777-8777-777777777777'
    const falso = instalarMundo({
      github: githubPronto({
        runs: () => respostaHttp(200, {
          workflow_runs: [{ ...execucaoConcluidaDoGithub(id), conclusion: 'failure' }],
        }),
      }),
      registro: criarRegistroRelease({ semente: [linhaRelease(id, { status: 'RUNNING' })] }),
    })
    const res = await situacao({ releaseId: id })
    esperarStatus(res, 200)
    const salva = falso.registro.linhas.get(id)
    expect(salva.status).toBe('FAILED')
    expect(salva.result_code).toBe('WORKFLOW_RUN_FAILED')
    expect(salva.error_message).toContain('"failure"')
    expect(salva.error_message).toContain(URL_EXECUCAO_GITHUB)
    expect(chamadasRpc(falso, 'app_release_manutencao_desligar')).toHaveLength(1)
    semSegredos(res)
  })

  it('sem releaseId devolve activeRelease e o estado da automação de banco', async () => {
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    instalarMundo({
      registro: criarRegistroRelease({ semente: [linhaRelease(id, { modo: 'scheduled', status: 'SCHEDULED' })] }),
    })
    const res = await situacao()
    esperarStatus(res, 200)
    expect(res.json().activeRelease.releaseId).toBe(id)
    expect(res.json().database).toEqual(BLOQUEIO_BASELINE_PROD)
  })
})

describe('release-store — service key contra o Data API', () => {
  it.each([
    { caso: 'sb_secret_', chave: CHAVE_SECRET, esperado: { kind: 'secret', key: CHAVE_SECRET } },
    { caso: 'JWT legado com role=service_role', chave: CHAVE_SERVICE_ROLE, esperado: { kind: 'legacy', key: CHAVE_SERVICE_ROLE } },
    { caso: 'JWT com role=anon', chave: JWT_ANON, esperado: { kind: 'invalid' } },
    { caso: 'JWT sem role', chave: JWT_SEM_ROLE, esperado: { kind: 'invalid' } },
    { caso: 'formato desconhecido', chave: 'supabase-service-role-secreto-teste', esperado: { kind: 'invalid' } },
    { caso: 'string vazia', chave: '', esperado: { kind: 'invalid' } },
    { caso: 'null', chave: null, esperado: { kind: 'invalid' } },
  ])('classifyServiceKey: $caso', ({ chave, esperado }) => {
    expect(classifyServiceKey(chave)).toEqual(esperado)
  })

  it('buildServiceRoleHeaders com sb_secret_ usa só apikey, sem Authorization', () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_SECRET
    const cabecalhos = buildServiceRoleHeaders({ json: true, prefer: 'return=representation' })
    expect(cabecalhos.apikey).toBe(CHAVE_SECRET)
    expect(cabecalhos.authorization).toBeUndefined()
    expect(cabecalhos.Authorization).toBeUndefined()
    expect(cabecalhos).toMatchObject({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    })
  })

  it('buildServiceRoleHeaders com JWT legado service_role usa apikey + Authorization Bearer', () => {
    const cabecalhos = buildServiceRoleHeaders({})
    expect(cabecalhos.apikey).toBe(CHAVE_SERVICE_ROLE)
    expect(cabecalhos.authorization).toBe(`Bearer ${CHAVE_SERVICE_ROLE}`)
  })

  it.each([
    { caso: 'JWT anon', chave: JWT_ANON },
    { caso: 'formato desconhecido', chave: 'formato-desconhecido-qualquer' },
  ])('buildServiceRoleHeaders com $caso falha fechado (null, nenhum header)', ({ chave }) => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = chave
    expect(buildServiceRoleHeaders({})).toBeNull()
  })

  it('history com service key inválida → RELEASE_REGISTRY_UNAVAILABLE sem chamar o Data API', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = JWT_ANON
    const falso = instalarMundo()
    const res = await historico()
    esperarStatus(res, 503)
    esperarCodigoErro(res, 'RELEASE_REGISTRY_UNAVAILABLE')
    expect(chamadasRegistro(falso)).toHaveLength(0)
    semSegredos(res)
  })

  it('history com mock de service_role (JWT legado) envia apikey e Authorization', async () => {
    const registro = criarRegistroRelease({
      semente: [linhaRelease('99999999-9999-4999-8999-999999999999', { status: 'SUCCEEDED' })],
    })
    const falso = instalarMundo({ registro })
    const res = await historico()
    esperarStatus(res, 200)
    expect(res.json().items).toHaveLength(1)
    const [, opcoes] = chamadasRegistro(falso)[0]
    expect(opcoes.headers.apikey).toBe(CHAVE_SERVICE_ROLE)
    expect(opcoes.headers.authorization).toBe(`Bearer ${CHAVE_SERVICE_ROLE}`)
    semSegredos(res)
  })

  it('diagnóstico seguro continua disponível quando a service key falha fechado', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'formato-desconhecido-qualquer'
    instalarMundo()
    const res = await historico()
    esperarStatus(res, 503)
    expect(res.json().registryDiagnostic).toEqual(diagnosticoEsperado({
      stage: 'SERVICE_KEY_INVALID',
      requestAttempted: false,
      serviceKeyKind: 'invalid',
    }))
    semSegredos(res)
  })

  it('nenhuma service key aparece na resposta de sucesso', async () => {
    instalarMundo()
    const res = await historico()
    semSegredos(res)
    expect(String(res.corpo)).not.toContain(CHAVE_SECRET)
    expect(String(res.corpo)).not.toContain(JWT_ANON)
  })
})

describe('releases — atualizar produção pela tela (usuários online e migrations)', () => {
  const ARQUIVO = '174_release_prod_status.sql'
  const ID_REGISTRO = '44444444-4444-4444-8444-444444444444'
  const arquivosComMigration = [
    arquivoDoCompare(`supabase/migrations/${ARQUIVO}`, 'added'),
    arquivoDoCompare('src/x.js', 'modified'),
  ]
  const SQL_COM_ROLLBACK = 'create table public.x (id int);\n-- Rollback: drop table if exists public.x;\n'
  const SQL_SEM_ROLLBACK = 'create table public.x (id int);\n'
  const githubComMigration = (sql = SQL_COM_ROLLBACK, extra = {}) => githubPronto({
    compare: () => respostaHttp(200, corpoCompare({ arquivos: arquivosComMigration })),
    contents: () => conteudoMigration(sql),
    ...extra,
  })
  const nomeDaMigration = (chamada) => corpoDe(chamada).p_arquivo
  const migrationsAplicadas = (falso) => chamadasRpc(falso, 'app_release_migration_apply')
  const migrationsRevertidas = (falso) => chamadasRpc(falso, 'app_release_migration_rollback')
  const manutencaoLigada = (falso) => chamadasRpc(falso, 'app_release_manutencao_ligar')
  const manutencaoDesligada = (falso) => chamadasRpc(falso, 'app_release_manutencao_desligar')

  it('preflight lista as migrations e devolve o status do PROD', async () => {
    instalarMundo({ github: githubComMigration(), prodOnline: 3 })
    const res = await executarPreflight()
    const corpo = res.json()
    expect(corpo.migrations).toEqual([{ file: ARQUIVO, status: 'added', escopo: 'prod' }])
    expect(corpo.prodCheck).toMatchObject({ ok: true, online: 3, emManutencao: false })
    semSegredos(res)
  })

  // 31/12/2026: o compare do GitHub corta a lista em 300 arquivos e as migrations sumiam.
  describe('atualização grande: o compare não traz as migrations', () => {
    const cortado = corpoCompare({
      adiante: 223,
      arquivos: Array.from({ length: 300 }, (_, i) => arquivoDoCompare(`src/${i}.js`, 'modified')),
    })
    const nomes = Array.from({ length: 40 }, (_, i) => `${377 + i}_item.sql`)
    const pasta = (sha, extras) => respostaHttp(200, corpoArvore(
      sha === SHA.main ? { '100_mudou.sql': 'antes' } : { '100_mudou.sql': 'depois', ...Object.fromEntries(nomes.map((n) => [n, `grande-${n}`])) },
      extras,
    ))
    const shaDaPasta = (url) => (url.includes(SHA.main) ? SHA.main : SHA.hml)
    const githubGrande = (extra = {}) => githubComCompare(cortado, {
      arvore: (url) => pasta(shaDaPasta(url)),
      contents: () => conteudoMigration(SQL_COM_ROLLBACK),
      ...extra,
    })

    it('preflight encontra todas, em ordem, e não relê os scripts na consulta seguinte', async () => {
      const falso = instalarMundo({ github: githubGrande() })
      const { migrations, releaseReady } = (await executarPreflight()).json()
      expect(releaseReady).toBe(true)
      expect(migrations.map((m) => m.file)).toEqual(['100_mudou.sql', ...nomes])
      expect(migrations[0]).toEqual({ file: '100_mudou.sql', status: 'modified', escopo: 'prod' })
      const leituras = chamadasCom(falso.mock.calls, '/contents/').length
      expect(leituras).toBe(41)
      expect((await executarPreflight()).json().migrations).toEqual(migrations)
      expect(chamadasCom(falso.mock.calls, '/contents/')).toHaveLength(leituras)
    })

    it('promover aplica as 41 em ordem antes de disparar', async () => {
      const falso = instalarMundo({ github: githubGrande() })
      esperarStatus(await promover(), 202)
      expect(migrationsAplicadas(falso).map(nomeDaMigration)).toEqual(['100_mudou.sql', ...nomes])
      expect(posicaoDaChamada(falso, '/dispatches')).toBeGreaterThan(
        falso.mock.calls.indexOf(migrationsAplicadas(falso).at(-1)),
      )
    })

    it.each([
      ['GitHub fora do ar', () => respostaHttp(500)],
      ['pasta cortada', (url) => pasta(shaDaPasta(url), { truncated: true })],
      ['pasta vazia', () => respostaHttp(200, { tree: [], truncated: false })],
      ['só a produção falha', (url) => (url.includes(SHA.main) ? respostaHttp(404) : pasta(SHA.hml))],
    ])('não conseguiu ler a pasta (%s) → bloqueia e não toca em nada', async (_caso, arvore) => {
      const falso = instalarMundo({ github: githubGrande({ arvore }) })
      const previa = (await executarPreflight()).json()
      expect(previa.releaseReady).toBe(false)
      expect(codigosBloqueio(previa)).toContain('MIGRATIONS_UNAVAILABLE')
      const res = await promover()
      esperarStatus(res, 409)
      expect(res.json().error).toBe('RELEASE_NOT_READY')
      expect(migrationsAplicadas(falso)).toHaveLength(0)
      expect(manutencaoLigada(falso)).toHaveLength(0)
      expect(disparos(falso)).toHaveLength(0)
    })

    it('uma leitura de script falha → não promove', async () => {
      const falso = instalarMundo({
        github: githubGrande({
          contents: (url) => (url.includes('400_item') ? respostaHttp(500) : conteudoMigration(SQL_COM_ROLLBACK)),
        }),
      })
      const res = await promover()
      esperarStatus(res, 409)
      expect(res.json()).toMatchObject({ error: 'GITHUB_UNAVAILABLE', file: '400_item.sql' })
      expect(migrationsAplicadas(falso)).toHaveLength(0)
      expect(disparos(falso)).toHaveLength(0)
    })
  })

  it('usuário online no PROD → 409 USERS_ONLINE, sem dispatch, sem registro e sem ligar a manutenção', async () => {
    const falso = instalarMundo({ github: githubPronto(), prodOnline: 2 })
    const res = await promover()
    esperarStatus(res, 409)
    expect(res.json()).toMatchObject({ error: 'USERS_ONLINE', online: 2 })
    expect(disparos(falso)).toHaveLength(0)
    expect(postsRegistro(falso)).toHaveLength(0)
    expect(manutencaoLigada(falso)).toHaveLength(0)
  })

  it('migration sem bloco de rollback → 409 MIGRATION_SEM_ROLLBACK, sem dispatch nem registro', async () => {
    const falso = instalarMundo({ github: githubComMigration(SQL_SEM_ROLLBACK) })
    const res = await promover()
    esperarStatus(res, 409)
    expect(res.json()).toMatchObject({ error: 'MIGRATION_SEM_ROLLBACK', file: ARQUIVO })
    expect(disparos(falso)).toHaveLength(0)
    expect(postsRegistro(falso)).toHaveLength(0)
  })

  it('aplica a migration no PROD automaticamente e dispara', async () => {
    const falso = instalarMundo({ github: githubComMigration() })
    const res = await promover()
    esperarStatus(res, 202)
    expect(disparos(falso)).toHaveLength(1)
    expect(migrationsAplicadas(falso)).toHaveLength(1)
    expect(nomeDaMigration(migrationsAplicadas(falso)[0])).toBe(ARQUIVO)
  })

  // Incidente da 285 (07/12/2026): erro de script só aparecia no meio da atualização.
  it('ensaio no PROD com erro → SIMULACAO_FALHOU com arquivo e motivo, nada aplicado e manutenção nem ligada', async () => {
    const falso = instalarMundo({
      github: githubComMigration(),
      simulacao: { ok: false, arquivo: ARQUIVO, fase: 'apply', erro: 'EXECUTE of transaction commands is not implemented' },
    })
    const res = await promover()
    esperarStatus(res, 409)
    expect(res.json()).toMatchObject({
      error: 'SIMULACAO_FALHOU',
      file: ARQUIVO,
      fase: 'apply',
      detail: 'EXECUTE of transaction commands is not implemented',
    })
    expect(migrationsAplicadas(falso)).toHaveLength(0)
    expect(manutencaoLigada(falso)).toHaveLength(0)
    expect(disparos(falso)).toHaveLength(0)
  })

  it('simulador ausente no PROD (sem a 294 na leva) → SIMULACAO_INDISPONIVEL sem aplicar nada', async () => {
    const falso = instalarMundo({ github: githubComMigration(), simulacao: 404 })
    const res = await promover()
    esperarStatus(res, 409)
    expect(res.json()).toMatchObject({ error: 'SIMULACAO_INDISPONIVEL' })
    expect(migrationsAplicadas(falso)).toHaveLength(0)
  })

  it('reverte a migration já aplicada se o disparo no GitHub falhar depois', async () => {
    const falso = instalarMundo({ github: githubComMigration(SQL_COM_ROLLBACK, { dispatch: () => respostaHttp(500) }) })
    const res = await promover()
    expect(res.statusCode).toBeGreaterThanOrEqual(400)
    expect(migrationsRevertidas(falso)).toHaveLength(1)
  })

  it('migration que falha ao aplicar → 409 MIGRATION_FAILED, sem dispatch e sem rollback', async () => {
    const falso = instalarMundo({ github: githubComMigration(), aplicaOk: false })
    const res = await promover()
    esperarStatus(res, 409)
    expect(res.json()).toMatchObject({ error: 'MIGRATION_FAILED', file: ARQUIVO })
    expect(disparos(falso)).toHaveLength(0)
    expect(migrationsRevertidas(falso)).toHaveLength(0)
  })

  it(`migration marcada 'Escopo-release: hml' nunca vai ao PROD, só a de PROD de verdade`, async () => {
    const ARQUIVO_HML = '230_release_registry_migrations_aplicadas.sql'
    const SQL_SO_HML = '-- Escopo-release: hml\n-- Rollback: drop table if exists public.y;\ncreate table public.y (id int);'
    const falso = instalarMundo({
      github: githubPronto({
        compare: () => respostaHttp(200, corpoCompare({
          arquivos: [
            { filename: `supabase/migrations/${ARQUIVO}`, status: 'added' },
            { filename: `supabase/migrations/${ARQUIVO_HML}`, status: 'added' },
          ],
        })),
        contents: (url) => conteudoMigration(url.includes('230_release_registry_migrations_aplicadas') ? SQL_SO_HML : SQL_COM_ROLLBACK),
      }),
    })
    const res = await promover()
    esperarStatus(res, 202)
    expect(migrationsAplicadas(falso)).toHaveLength(1)
    expect(nomeDaMigration(migrationsAplicadas(falso)[0])).toBe(ARQUIVO)
    expect(disparos(falso)).toHaveLength(1)
  })

  it(`'ja_aplicada' (retomada após interrupção) não trava: segue, dispara e não reverte`, async () => {
    const falso = instalarMundo({ github: githubComMigration(), aplicaOk: false, erroAplica: 'ja_aplicada' })
    const res = await promover()
    esperarStatus(res, 202)
    expect(disparos(falso)).toHaveLength(1)
    expect(migrationsRevertidas(falso)).toHaveLength(0)
  })

  it('release REQUESTED travada há muito tempo destrava sozinha e permite tentar de novo', async () => {
    const antiga = '2020-01-01T00:00:00.000Z'
    const registro = criarRegistroRelease({
      semente: [linhaRelease(ID_REGISTRO, { status: 'REQUESTED', created_at: antiga, updated_at: antiga })],
    })
    const falso = instalarMundo({ github: githubPronto(), registro })
    const res = await promover()
    esperarStatus(res, 202)
    expect(disparos(falso)).toHaveLength(1)
    expect(registro.linhas.get(ID_REGISTRO)).toMatchObject({ status: 'BLOCKED', result_code: 'INTERRUPTED_RECOVERED' })
  })

  it('release REQUESTED recente (pode estar em andamento) NÃO é destravada', async () => {
    const agora = new Date().toISOString()
    const registro = criarRegistroRelease({
      semente: [linhaRelease('55555555-5555-4555-8555-555555555555', {
        status: 'REQUESTED', created_at: agora, updated_at: agora,
      })],
    })
    const falso = instalarMundo({ github: githubPronto(), registro })
    const res = await promover()
    esperarStatus(res, 409)
    esperarCodigoErro(res, 'RELEASE_ALREADY_IN_PROGRESS')
    expect(disparos(falso)).toHaveLength(0)
    expect(registro.linhas.get('55555555-5555-4555-8555-555555555555').status).toBe('REQUESTED')
  })

  it('liga a manutenção do PROD antes de aplicar migrations e disparar, e não desliga (fica em DISPATCHED)', async () => {
    const falso = instalarMundo({ github: githubComMigration() })
    const res = await promover()
    esperarStatus(res, 202)
    expect(manutencaoLigada(falso)).toHaveLength(1)
    expect(manutencaoDesligada(falso)).toHaveLength(0)
  })

  it('desliga a manutenção do PROD se a migration falhar (nada foi publicado)', async () => {
    const falso = instalarMundo({ github: githubComMigration(), aplicaOk: false })
    const res = await promover()
    esperarStatus(res, 409)
    expect(manutencaoDesligada(falso)).toHaveLength(1)
  })

  it('checagem do PROD indisponível → 503 e nenhum dispatch', async () => {
    const falso = instalarMundo({ github: githubPronto(), prodOk: false })
    const res = await promover()
    esperarStatus(res, 503)
    expect(disparos(falso)).toHaveLength(0)
  })

  it('checagem do PROD sem chave configurada → PROD_CHECK_NOT_CONFIGURED e nenhum dispatch', async () => {
    delete process.env.RELEASE_PROD_CHECK_KEY
    const falso = instalarMundo({ github: githubPronto() })
    const res = await promover()
    esperarCodigoErro(res, 'PROD_CHECK_NOT_CONFIGURED')
    expect(disparos(falso)).toHaveLength(0)
  })

  it('migration_sql devolve o script no SHA e recusa nome inválido', async () => {
    instalarMundo({
      github: roteadorGithub({
        contents: (url) => {
          if (url.includes(`/contents/supabase/migrations/${ARQUIVO}?ref=${SHA.hml}`)) {
            return conteudoMigration('select 1;')
          }
          throw new Error(`url inesperada ${url}`)
        },
      }),
    })
    const valido = await acao('migration_sql', { file: ARQUIVO, targetSha: SHA.hml })
    expect(valido.json()).toMatchObject({ ok: true, sql: 'select 1;' })
    const invalido = await acao('migration_sql', { file: '../../.env', targetSha: SHA.hml })
    expect(invalido.statusCode).toBe(400)
  })
})

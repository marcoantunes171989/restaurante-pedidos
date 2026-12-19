import { it, expect, describe } from 'vitest'
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  comandosSql,
  conferirTransacao,
  exigir,
  lerMigracao,
  proibir,
  valoresDoIn,
} from './testeMigracaoSql.js'

// Guarda estrutural da migration 140 (estado de manutenção do sistema):
// tabelas app_maintenance_state / app_maintenance_events, view pública segura,
// ACLs mínimas e verificações finais (postchecks) dentro da transação.

const ARQUIVO_140 = '140_maintenance_state.sql'
const { bruto: sql, limpo: sqlLimpo } = lerMigracao(ARQUIVO_140)
const textoMigration138 = lerMigracao('138_release_control_plane.sql').bruto
const textoMigration139 = lerMigracao('139_release_events_timeline.sql').bruto

// Nomes qualificados já escapados para uso dentro de RegExp.
const TABELA_ESTADO = 'public\\.app_maintenance_state'
const TABELA_EVENTOS = 'public\\.app_maintenance_events'
const VIEW_PUBLICA = 'public\\.vw_app_maintenance_public'

const PAPEIS_DE_CLIENTE = ['anon', 'authenticated', 'public']
const PAPEIS_COM_REVOKE = ['public', 'anon', 'authenticated', 'service_role']

// --- valores esperados dos CHECK constraints e da view ---

const FASES_DE_MANUTENCAO = [
  'NORMAL', 'NOTICE', 'FENCING', 'DRAINING', 'QUIESCENT', 'RELEASING', 'SMOKE', 'RECOVERING',
  'ABORTING', 'FAILED', 'CANCELED',
]

const TIPOS_DE_EVENTO_ESPERADOS = [
  'NOTICE_STARTED', 'NOTICE_TICK', 'FENCE_STARTED', 'DRAIN_STARTED', 'OPERATION_BEGUN',
  'OPERATION_DRAINED', 'OPERATION_EXPIRED', 'QUIESCENCE_REACHED', 'QUIESCENCE_PROBE_PASSED',
  'RELEASE_STARTED', 'SMOKE_STARTED', 'RECOVERY_STARTED', 'MAINTENANCE_COMPLETED',
  'MAINTENANCE_ABORTED', 'MAINTENANCE_FAILED', 'MAINTENANCE_CANCELED',
]

const ORIGENS_DE_EVENTO_ESPERADAS = ['api', 'ticker', 'executor', 'probe']

const COLUNAS_PUBLICAS_DA_VIEW = [
  'phase', 'epoch', 'fence_effective_at', 'notice_started_at', 'scheduled_for',
  'message_public', 'updated_at',
]

// Campos de uso interno que jamais podem aparecer na view pública.
const COLUNAS_INTERNAS_PROIBIDAS = [
  'reason', 'release_id', 'target_sha', 'timeout_at', 'abort_reason', 'result_code',
  'message_operator', 'created_by_email', 'updated_by_email', 'actor_email',
]

// --- helpers ---

/** Todos os GRANT do arquivo que citam o objeto (para provar o que NÃO foi concedido). */
function grantsDoObjeto(objeto) {
  const citaObjeto = new RegExp(`${objeto}\\b`, 'i')
  return comandosSql(sqlLimpo, 'grant').filter((grant) => citaObjeto.test(grant))
}

/** Padrão do `revoke all` de uma tabela/view para um papel. */
function padraoRevokeAll(objeto, papel) {
  return new RegExp(`revoke all on table ${objeto} from ${papel}`, 'i')
}

/** Nenhum dos GRANT recebidos pode ter anon/authenticated/public como destino. */
function garantirQueClientesNaoRecebemGrant(grants) {
  for (const grant of grants) {
    for (const papel of PAPEIS_DE_CLIENTE) {
      proibir(grant, [new RegExp(`\\bto\\b[^;]*\\b${papel}\\b`, 'i')])
    }
  }
}

/** Trecho do SELECT da view: o que fica entre `select` e `from app_maintenance_state`. */
function selectDaViewPublica() {
  const trecho = sqlLimpo.match(
    new RegExp(String.raw`create view public\.vw_app_maintenance_public[\s\S]*?select\s+([\s\S]*?)\s+from public\.app_maintenance_state`, 'i'),
  )
  expect(trecho).toBeTruthy()
  return trecho[1]
}

/** Padrão de `create index` sobre a tabela de eventos. */
function padraoIndiceDeEventos(nome, colunas) {
  return new RegExp(`create index ${nome}\\s+on ${TABELA_EVENTOS}\\s*\\(\\s*${colunas}\\s*\\)`, 'i')
}

// --- casos ---

describe('migration 140: arquivo e transação', () => {
  it('o arquivo existe, tem conteúdo e é a única migration 140', () => {
    expect(sql.length)
      .toBeGreaterThan(0)
    expect(arquivosDaMigracao(140)).toEqual([ARQUIVO_140])
  })

  it('roda em transação e termina com COMMIT', () => {
    conferirTransacao(sql, sqlLimpo)
  })
})

describe('migration 140: migrations 138 e 139 seguem intactas', () => {
  it.each([
    ['138', textoMigration138, /create table public\.app_release_runs/i],
    ['139', textoMigration139, /create table public\.app_release_events/i],
  ])('o texto da migration %s não menciona manutenção', (_numero, texto, criacaoEsperada) => {
    exigir(texto, [criacaoEsperada])
    proibir(texto, [/app_maintenance_/i, /vw_app_maintenance_public/i])
  })

  it('a 140 não altera nem recria app_release_runs / app_release_events', () => {
    proibir(sqlLimpo, [
      /alter table public\.app_release_runs/i,
      /alter table public\.app_release_events/i,
      /create table public\.app_release_/i,
    ])
  })
})

describe('migration 140: tabela app_maintenance_state', () => {
  it('é criada sem IF NOT EXISTS', () => {
    exigir(sqlLimpo, [new RegExp(`create table ${TABELA_ESTADO}\\s*\\(`, 'i')])
    proibir(sqlLimpo, [new RegExp(`create table if not exists ${TABELA_ESTADO}`, 'i')])
  })

  it('semeia o registro único global: NORMAL, epoch 0, version 1', () => {
    exigir(sqlLimpo, [
      new RegExp(`insert into ${TABELA_ESTADO}\\s*\\(\\s*scope,\\s*phase,\\s*epoch,\\s*version\\s*\\)`, 'i'),
      new RegExp(String.raw`values\s*\(\s*'global'\s*,\s*'NORMAL'\s*,\s*0\s*,\s*1\s*\)`, 'i'),
    ])
  })

  it(`scope só aceita 'global'`, () => {
    exigir(sqlLimpo, [/app_maintenance_state_scope_check/i, /scope = 'global'/i])
  })

  it('phase aceita exatamente as 11 fases discretas', () => {
    expect(FASES_DE_MANUTENCAO).toHaveLength(11)
    exigir(sqlLimpo, [/app_maintenance_state_phase_check/i])
    expect(valoresDoIn(sqlLimpo, 'app_maintenance_state_phase_check')).toEqual(FASES_DE_MANUTENCAO)
  })

  it('epoch >= 0 e version >= 1', () => {
    exigir(sqlLimpo, [
      /app_maintenance_state_epoch_check/i,
      /epoch >= 0/i,
      /app_maintenance_state_version_check/i,
      /version >= 1/i,
    ])
  })

  it('target_sha é NULL ou SHA-1 hexadecimal com 40 caracteres', () => {
    exigir(sqlLimpo, [
      /app_maintenance_state_target_sha_check/i,
      new RegExp(String.raw`target_sha is null or target_sha ~ '\^\[0-9a-f\]\{40\}\$'`),
    ])
  })

  it('chave estrangeira para app_release_runs com ON DELETE SET NULL', () => {
    exigir(sqlLimpo, [
      new RegExp(String.raw`references public\.app_release_runs\s*\(\s*id\s*\)\s*on delete set null`, 'i'),
    ])
  })

  it('liga RLS e não cria nenhuma policy para clientes', () => {
    exigir(sqlLimpo, [new RegExp(`alter table ${TABELA_ESTADO} enable row level security`, 'i')])
    proibir(sqlLimpo, [/create policy/i])
  })
})

describe('migration 140: permissões do estado', () => {
  it.each(PAPEIS_COM_REVOKE)('REVOKE ALL do papel %s', (papel) => {
    exigir(sqlLimpo, [padraoRevokeAll(TABELA_ESTADO, papel)])
  })

  it('service_role recebe apenas SELECT e UPDATE (nada de INSERT/DELETE)', () => {
    exigir(sqlLimpo, [new RegExp(`grant select, update on table ${TABELA_ESTADO} to service_role`, 'i')])
    const grants = grantsDoObjeto('app_maintenance_state')
    expect(grants.length)
      .toBeGreaterThan(0)
    for (const grant of grants) {
      proibir(grant, [/\binsert\b/i, /\bdelete\b/i, /\btruncate\b/i])
    }
    garantirQueClientesNaoRecebemGrant(grants)
  })
})

describe('migration 140: view pública', () => {
  it('vw_app_maintenance_public é criada com security_barrier', () => {
    exigir(sqlLimpo, [/create view public\.vw_app_maintenance_public/i, /security_barrier\s*=\s*true/i])
  })

  it('expõe exatamente as 7 colunas públicas seguras', () => {
    expect(COLUNAS_PUBLICAS_DA_VIEW).toHaveLength(7)
    const colunasDaView = selectDaViewPublica()
      .split(',')
      .map((coluna) => coluna.trim())
      .filter(Boolean)
    expect(colunasDaView).toEqual(COLUNAS_PUBLICAS_DA_VIEW)
  })

  it('nenhuma coluna interna vaza na view', () => {
    proibir(selectDaViewPublica().toLowerCase(), COLUNAS_INTERNAS_PROIBIDAS)
  })

  it('anon, authenticated e service_role só leem (SELECT) a view', () => {
    exigir(sqlLimpo, [
      padraoRevokeAll(VIEW_PUBLICA, 'public'),
      new RegExp(
        `grant select on table ${VIEW_PUBLICA} to anon,\\s*authenticated,\\s*service_role`,
        'i',
      ),
    ])
    const grants = grantsDoObjeto('vw_app_maintenance_public')
    expect(grants).toHaveLength(1)
    proibir(grants[0], [/\binsert\b/i, /\bupdate\b/i, /\bdelete\b/i])
  })
})

describe('migration 140: tabela app_maintenance_events', () => {
  it('é criada sem IF NOT EXISTS', () => {
    exigir(sqlLimpo, [new RegExp(`create table ${TABELA_EVENTOS}\\s*\\(`, 'i')])
    proibir(sqlLimpo, [new RegExp(`create table if not exists ${TABELA_EVENTOS}`, 'i')])
  })

  it('event_type aceita exatamente os 16 tipos', () => {
    expect(TIPOS_DE_EVENTO_ESPERADOS).toHaveLength(16)
    exigir(sqlLimpo, [/app_maintenance_events_event_type_check/i])
    expect(valoresDoIn(sqlLimpo, 'app_maintenance_events_event_type_check')).toEqual(
      TIPOS_DE_EVENTO_ESPERADOS,
    )
  })

  it('source aceita exatamente as 4 origens', () => {
    expect(ORIGENS_DE_EVENTO_ESPERADAS).toHaveLength(4)
    exigir(sqlLimpo, [/app_maintenance_events_source_check/i])
    expect(valoresDoIn(sqlLimpo, 'app_maintenance_events_source_check')).toEqual(
      ORIGENS_DE_EVENTO_ESPERADAS,
    )
  })

  it('só acrescenta linhas: RLS, nenhuma policy e SELECT+INSERT apenas para service_role', () => {
    exigir(sqlLimpo, [
      new RegExp(`alter table ${TABELA_EVENTOS} enable row level security`, 'i'),
      ...PAPEIS_COM_REVOKE.map((papel) => padraoRevokeAll(TABELA_EVENTOS, papel)),
      new RegExp(`grant select, insert on table ${TABELA_EVENTOS} to service_role`, 'i'),
    ])
    const grants = grantsDoObjeto('app_maintenance_events')
    expect(grants.length)
      .toBeGreaterThan(0)
    for (const grant of grants) {
      proibir(grant, [/\bupdate\b/i, /\bdelete\b/i])
    }
    garantirQueClientesNaoRecebemGrant(grants)
  })

  it('cria os índices por created_at, por tipo e por epoch', () => {
    exigir(sqlLimpo, [
      padraoIndiceDeEventos('app_maintenance_events_created_at_idx', 'created_at desc'),
      padraoIndiceDeEventos('app_maintenance_events_event_type_created_at_idx', 'event_type,\\s*created_at desc'),
      padraoIndiceDeEventos('app_maintenance_events_epoch_created_at_idx', 'maintenance_epoch,\\s*created_at desc'),
    ])
  })
})

describe('migration 140: verificações finais que abortam a transação', () => {
  it('tem precheck e postcheck, este antes do COMMIT', () => {
    exigir(sql, [/precheck 140/i, /postcheck 140/i])
    const posicaoPostcheck = sql.search(/postcheck 140/i)
    const posicaoCommit = sql.search(/^\s*commit\s*;/im)
    expect(posicaoPostcheck).toBeGreaterThan(-1)
    expect(posicaoCommit).toBeGreaterThan(posicaoPostcheck)
  })

  it('o precheck barra a execução sem a 138 ou com objetos novos já existentes', () => {
    exigir(sqlLimpo, [
      /app_release_runs.*não existe|não existe.*app_release_runs/i,
      /app_maintenance_state já existe/i,
      /app_maintenance_events já existe/i,
      /vw_app_maintenance_public já existe/i,
    ])
  })

  it('os postchecks conferem RLS, zero policies, grants, registro único e view', () => {
    exigir(sql, [
      'has_table_privilege(',
      'aclexplode(',
      'relrowsecurity',
      /policy_count=0/i,
      /singleton/i,
      /phase=%, epoch=%, version=%/i,
      'security_barrier=true',
    ])
  })
})

describe('migration 140: fora do escopo', () => {
  it('não cria registro de operações, guard, ticker, função nem trigger', () => {
    proibir(sqlLimpo, [
      /create\s+(or\s+replace\s+)?function/i,
      /create\s+trigger/i,
      /app_maintenance_operations/i,
      /maintenance_assert/i,
      /pg_cron/i,
      /create\s+table public\.(?!app_maintenance_state\b)(?!app_maintenance_events\b)/i,
      /create\s+view public\.(?!vw_app_maintenance_public\b)/i,
    ])
  })

  it('não mexe em tabelas de negócio nem em default privileges', () => {
    proibir(sqlLimpo, [
      new RegExp(String.raw`alter table public\.(?!app_maintenance_state\b)(?!app_maintenance_events\b)`, 'i'),
      'tab_impressoras',
      'tab_impressoes',
    ])
    proibir(sqlLimpo.toLowerCase(), [/alter\s+default\s+privileges/])
  })

  it('não traz token nem segredo escrito no arquivo', () => {
    proibir(sql, SEGREDOS_PROIBIDOS)
  })
})

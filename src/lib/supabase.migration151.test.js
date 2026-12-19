import { it, expect, describe } from 'vitest'
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  conferirTransacao,
  exigir,
  exigirEmOrdem,
  lerMigracao,
  proibir,
} from './testeMigracaoSql.js'
import {
  assinaturaComoRegex,
  contar,
  criaFuncao,
  donoPostgres,
  extrairFuncao,
  funcoesCriadas,
  posicaoDe,
  revogaTodos,
} from './testeFuncoesSql.js'

// Guarda estrutural da migration 151 (onboarding integrado ao registro de
// operações de manutenção). Confere no SQL real: as 6 RPCs de onboarding, o
// bloqueio de linha (FOR UPDATE) nas três que gravam dados comerciais, as
// permissões só para authenticated e o escopo fechado da migration.

const ARQUIVO_151 = '151_onboarding_operation_registry_integration.sql'
const { bruto: sql, limpo } = lerMigracao(ARQUIVO_151)
const textoMigration124 = lerMigracao('124_catalogo_admin_seguro.sql').bruto
const textoMigration149 = lerMigracao('149_maintenance_operation_lifecycle_canceled.sql').bruto
const textoMigration150 = lerMigracao('150_maintenance_operation_registry_core.sql').bruto

// Contrato público das 6 RPCs: tipos dos argumentos, parâmetros e retorno.
const CONTRATO_DAS_RPCS = [
  {
    nome: 'app_onboarding_criar_loja',
    args: 'text, text, text, text, text, text, text',
    parametros: [
      ['p_nome', 'text'], ['p_prefixo', 'text'], ['p_plano', 'text'],
      ['p_email_responsavel', 'text'], ['p_documento', 'text'], ['p_modo_uso', 'text'],
      ['p_logo_url', 'text'],
    ],
    ret: 'jsonb',
  },
  {
    nome: 'app_onboarding_criar_categoria',
    args: 'uuid, bigint, text, bigint, bigint, integer',
    parametros: [
      ['p_operation_id', 'uuid'], ['p_loja_id', 'bigint'], ['p_nome', 'text'],
      ['p_setor_id', 'bigint'], ['p_impressora_id', 'bigint'], ['p_ordem', 'integer'],
    ],
    ret: 'jsonb',
  },
  {
    nome: 'app_onboarding_seed_formas_pagamento',
    args: 'uuid, bigint',
    parametros: [['p_operation_id', 'uuid'], ['p_loja_id', 'bigint']],
    ret: 'void',
  },
  {
    nome: 'app_onboarding_salvar_emitente',
    args: 'uuid, bigint, jsonb',
    parametros: [['p_operation_id', 'uuid'], ['p_loja_id', 'bigint'], ['p_dados', 'jsonb']],
    ret: 'jsonb',
  },
  {
    nome: 'app_onboarding_finish',
    args: 'uuid, bigint, boolean',
    parametros: [['p_operation_id', 'uuid'], ['p_loja_id', 'bigint'], ['p_success', 'boolean']],
    ret: 'void',
  },
  {
    nome: 'app_onboarding_cancel',
    args: 'uuid, bigint',
    parametros: [['p_operation_id', 'uuid'], ['p_loja_id', 'bigint']],
    ret: 'void',
  },
]

const TODAS_AS_RPCS = CONTRATO_DAS_RPCS.map((rpc) => rpc.nome)
const RPCS_QUE_GRAVAM = [
  'app_onboarding_criar_categoria', 'app_onboarding_seed_formas_pagamento',
  'app_onboarding_salvar_emitente',
]
const RPCS_DE_ENCERRAMENTO = ['app_onboarding_finish', 'app_onboarding_cancel']

const RPCS_POR_NOME = Object.fromEntries(TODAS_AS_RPCS.map((nome) => [nome, extrairFuncao(limpo, nome)]))
const corpoDaRpc = (nome) => RPCS_POR_NOME[nome].corpo

// Mutação comercial de cada RPC que grava (precisa vir depois do assert).
const MUTACAO_COMERCIAL_POR_RPC = {
  app_onboarding_criar_categoria: new RegExp(String.raw`return\s+public\.app_criar_categoria\s*\(`, 'i'),
  app_onboarding_seed_formas_pagamento: new RegExp(String.raw`insert\s+into\s+public\.tab_formas_pagamento`, 'i'),
  app_onboarding_salvar_emitente: new RegExp(String.raw`insert\s+into\s+public\.loja_fiscal_emitente`, 'i'),
}

// Condições que a busca da operação precisa ter, na ordem em que aparecem.
const CONDICOES_DA_OPERACAO = [
  /o\.id\s*=\s*p_operation_id/i,
  /o\.operation_type\s*=\s*'ONBOARDING'/i,
  /o\.status\s*=\s*'IN_FLIGHT'/i,
]
const CONDICAO_CHAVE_DA_OPERACAO = /o\.operation_key\s*=\s*'ONBOARDING:loja:'\s*\|\|\s*p_loja_id(?::\s*text)?/i
const CONDICAO_PRAZO_FUTURO = /o\.expires_at\s*>\s*clock_timestamp\s*\(\)/i

const PADRAO_TRAVA_DA_OPERACAO =
  /perform\s+1\s+from\s+public\.app_maintenance_operations\s+o\s+where[\s\S]*?for\s+update/i

const PADRAO_CHAMADA_FINISH =
  /perform\s+public\.app_maintenance_operation_finish_internal\s*\(\s*p_operation_id\s*,\s*'ONBOARDING'\s*,\s*p_success\s*\)/i
const PADRAO_CHAMADA_CANCEL =
  /perform\s+public\.app_maintenance_operation_cancel_internal\s*\(\s*p_operation_id\s*,\s*'ONBOARDING'\s*\)/i

// Funções do core (150) e do assert (142) que a 151 não pode redefinir.
const FUNCOES_DO_CORE_E_ASSERT = [
  'app_maintenance_operation_begin_internal',
  'app_maintenance_operation_finish_internal',
  'app_maintenance_operation_cancel_internal',
  'app_assert_business_write_allowed',
]

/** Devolve o texto do único `perform 1 ... for update` do corpo. */
function extrairTravaDaOperacao(corpo, nome) {
  expect(contar(corpo, PADRAO_TRAVA_DA_OPERACAO), `${nome}: esperava 1 PERFORM ... FOR UPDATE`).toBe(1)
  return corpo.match(PADRAO_TRAVA_DA_OPERACAO)[0]
}

describe('migration 151: arquivo e transação', () => {
  it('o arquivo existe, tem conteúdo e é o único 151', () => {
    expect(sql.length)
      .toBeGreaterThan(0)
    expect(arquivosDaMigracao(151)).toEqual([ARQUIVO_151])
  })

  it('roda em transação e termina com COMMIT', () => {
    conferirTransacao(sql, limpo)
  })

  it('não redefine o core (150) nem o assert (142); as migrations 149 e 150 seguem únicas', () => {
    exigir(textoMigration149, [/canceled_at timestamptz null/i])
    exigir(textoMigration150, [/create function public\.app_maintenance_operation_begin_internal/i])
    proibir(
      limpo,
      FUNCOES_DO_CORE_E_ASSERT.map((nome) => criaFuncao(nome, { prefixo: true })),
    )
    expect(arquivosDaMigracao(149)).toEqual(['149_maintenance_operation_lifecycle_canceled.sql'])
    expect(arquivosDaMigracao(150)).toEqual(['150_maintenance_operation_registry_core.sql'])
  })
})

describe('migration 151: precheck que aborta a transação', () => {
  it('o precheck 151 vem antes das 6 criações de função', () => {
    exigirEmOrdem(sql, [
      ['precheck 151', /precheck 151/i],
      ['criação da primeira RPC', /create function public\.app_onboarding_criar_loja/i],
    ])
  })

  it('exige o core privado da 150, o assert da 142 e as RPCs legadas da 124', () => {
    exigir(limpo, [
      new RegExp(String.raw`app_maintenance_operation_begin_internal\(text\) não existe \(migration 150 ausente\)`, 'i'),
      new RegExp(String.raw`app_assert_business_write_allowed\(uuid,\s*text\) não existe`, 'i'),
      new RegExp(String.raw`app_criar_loja\(text, text, text, text, text, text, text\) não existe`, 'i'),
      new RegExp(String.raw`app_criar_categoria\(bigint, text, bigint, bigint, integer\) não existe`, 'i'),
    ])
  })

  it('barra colisão de nome com qualquer das 6 RPCs antes de criá-las', () => {
    exigir(limpo, [/colisão — alguma das 6 RPCs de onboarding já existe/i])
    exigir(
      limpo,
      TODAS_AS_RPCS.map((nome) => `'${nome}'`),
    )
  })

  it('nunca usa CREATE OR REPLACE', () => {
    proibir(limpo, [/create\s+or\s+replace\s+function/i])
  })
})

describe('migration 151: exatamente 6 RPCs de onboarding', () => {
  it('cria as 6 funções esperadas e nenhuma a mais', () => {
    const criadas = funcoesCriadas(limpo)
    expect(criadas)
      .toHaveLength(6)
    expect(new Set(criadas)).toEqual(new Set(TODAS_AS_RPCS))
  })

  it.each(CONTRATO_DAS_RPCS)('$nome: retorno e parâmetros tipados seguem o contrato', (rpc) => {
    const { cabeca } = RPCS_POR_NOME[rpc.nome]
    exigir(cabeca, [new RegExp(`returns ${rpc.ret}`, 'i')])
    exigir(
      cabeca,
      rpc.parametros.map(([nome, tipo]) => new RegExp(`${nome}\\s+${tipo}\\b`, 'i')),
    )
  })

  it.each(TODAS_AS_RPCS)('%s: plpgsql volátil, SECURITY DEFINER e search_path=public', (nome) => {
    exigir(RPCS_POR_NOME[nome].cabeca, [
      /language plpgsql/i,
      /\bvolatile\b/i,
      /security definer/i,
      /set search_path\s*=\s*public/i,
    ])
  })

  it('não substitui nem remove as RPCs legadas app_criar_loja e app_criar_categoria', () => {
    proibir(limpo, [
      criaFuncao('app_criar_loja'),
      criaFuncao('app_criar_categoria'),
      /drop\s+function\s+public\.app_criar_loja/i,
      /drop\s+function\s+public\.app_criar_categoria/i,
    ])
    exigir(textoMigration124, [
      /create or replace function public\.app_criar_loja\s*\(/i,
      /create or replace function public\.app_criar_categoria\s*\(/i,
    ])
  })
})

describe('migration 151: app_onboarding_criar_loja', () => {
  const corpo = corpoDaRpc('app_onboarding_criar_loja')

  it('abre a operação ONBOARDING antes de chamar app_criar_loja', () => {
    exigirEmOrdem(corpo, [
      ['begin_internal', /app_maintenance_operation_begin_internal\s*\(\s*'ONBOARDING'\s*\)/i],
      ['app_criar_loja', /public\.app_criar_loja\s*\(/i],
    ])
  })

  it('reaproveita app_criar_loja: sem INSERT duplicado e sem capturar exceção', () => {
    exigir(corpo, [/v_loja\s*:=\s*public\.app_criar_loja\s*\(/i])
    proibir(corpo, [/insert\s+into\s+public\.tab_lojas/i, /exception\s+when/i])
    expect(contar(corpo, /public\.app_criar_loja\s*\(/i)).toBe(1)
  })

  it('liga a operation_key à loja devolvida e exige exatamente 1 linha afetada', () => {
    exigir(corpo, [
      /v_loja_id\s*:=\s*\(v_loja->>'id'\)::bigint/i,
      new RegExp(String.raw`operation_key\s*=\s*'ONBOARDING:loja:'\s*\|\|\s*v_loja_id(?::\s*text)?`, 'i'),
      /get diagnostics v_row_count\s*=\s*row_count/i,
      /if\s+v_row_count\s*<>\s*1\s+then/i,
    ])
  })

  it('devolve o JSON da loja somado ao operation_id', () => {
    exigir(corpo, [
      /return v_loja\s*\|\|\s*jsonb_build_object\(\s*'operation_id'\s*,\s*v_operation_id\s*\)/i,
    ])
  })

  it('repete a exigência de SUPER ADMIN que app_criar_loja faz', () => {
    exigir(corpo, [/super_admin_required/, /app_caller_email\s*\(\)/])
  })
})

describe.each(RPCS_QUE_GRAVAM)('migration 151: RPC que grava dados, %s', (nome) => {
  const corpo = corpoDaRpc(nome)

  it('confere id, tipo, status e chave da operação antes de gravar', () => {
    exigir(corpo, [...CONDICOES_DA_OPERACAO, CONDICAO_CHAVE_DA_OPERACAO])
  })

  it('exige prazo ainda válido (expires_at > clock_timestamp)', () => {
    exigir(corpo, [CONDICAO_PRAZO_FUTURO])
  })

  it(`chama app_assert_business_write_allowed(p_operation_id, 'ONBOARDING') uma única vez`, () => {
    expect(contar(corpo, /app_assert_business_write_allowed/i)).toBe(1)
    exigir(corpo, [
      new RegExp(String.raw`perform\s+public\.app_assert_business_write_allowed\s*\(\s*p_operation_id\s*,\s*'ONBOARDING'\s*\)`, 'i'),
    ])
  })

  it('trava a linha da operação com FOR UPDATE simples, com o predicado completo', () => {
    const trava = extrairTravaDaOperacao(corpo, nome)
    exigir(trava, [
      /\bfor\s+update\b/i,
      ...CONDICOES_DA_OPERACAO,
      new RegExp(String.raw`o\.operation_key\s*=\s*'ONBOARDING:loja:'\s*\|\|\s*p_loja_id::text`, 'i'),
      CONDICAO_PRAZO_FUTURO,
    ])
    proibir(trava, [/skip\s+locked/i, /nowait/i, /key\s+share/i])
  })

  it('ordem: SUPER ADMIN, FOR UPDATE, assert e só então a mutação comercial', () => {
    exigirEmOrdem(corpo, [
      ['SUPER ADMIN', /super_admin_required/],
      ['FOR UPDATE', /\bfor\s+update\b/i],
      ['assert', /app_assert_business_write_allowed/i],
      ['mutação comercial', MUTACAO_COMERCIAL_POR_RPC[nome]],
    ])
  })

  it('falha fechado (OPERATION_NOT_IN_FLIGHT) quando a linha travada não existe mais', () => {
    const depoisDaTrava = corpo.slice(posicaoDe(corpo, /\bfor\s+update\b/i, 'FOR UPDATE'))
    const posicaoNotFound = posicaoDe(depoisDaTrava, /if\s+not\s+found\s+then/i, 'IF NOT FOUND')
    const posicaoAssert = posicaoDe(depoisDaTrava, /app_assert_business_write_allowed/i, 'assert')
    expect(posicaoAssert).toBeGreaterThan(posicaoNotFound)
    exigir(depoisDaTrava.slice(posicaoNotFound, posicaoAssert), [/ONBOARDING_OPERATION_NOT_IN_FLIGHT/])
  })

  it('não usa EXISTS sem trava, advisory lock, GUC, KEY SHARE, SKIP LOCKED nem NOWAIT', () => {
    proibir(corpo, [
      /if\s+not\s+exists/i,
      /pg_advisory/i,
      /set_config\s*\(/i,
      /current_setting\s*\(/i,
      /for\s+key\s+share/i,
      /skip\s+locked/i,
      /\bnowait\b/i,
    ])
  })

  it('segura a trava até o fim da transação (um só FOR UPDATE, sem COMMIT/ROLLBACK/unlock)', () => {
    proibir(corpo, [/\bcommit\s*;/i, /\brollback\s*;/i, /pg_advisory_unlock/i])
    expect(contar(corpo, /\bfor\s+update\b/i)).toBe(1)
  })
})

describe('migration 151: particularidades de cada RPC que grava', () => {
  it('categoria delega à app_criar_categoria existente, sem INSERT manual', () => {
    const corpo = corpoDaRpc('app_onboarding_criar_categoria')
    exigir(corpo, [/return\s+public\.app_criar_categoria\s*\(/i])
    proibir(corpo, [/insert\s+into\s+public\.tab_categorias/i])
    expect(contar(corpo, /public\.app_criar_categoria\s*\(/i)).toBe(1)
  })

  it('o seed insere o conjunto padrão do frontend, sem retry nem idempotência artificial', () => {
    const corpo = corpoDaRpc('app_onboarding_seed_formas_pagamento')
    exigir(corpo, [
      /insert\s+into\s+public\.tab_formas_pagamento/i,
      /'Dinheiro'\s*,\s*'dinheiro'\s*,\s*true\s*,\s*p_loja_id/i,
      /'Cartão de Crédito'\s*,\s*'cartao_credito'\s*,\s*false\s*,\s*p_loja_id/i,
      /'Cartão de Débito'\s*,\s*'cartao_debito'\s*,\s*false\s*,\s*p_loja_id/i,
      /'PIX'\s*,\s*'pix'\s*,\s*false\s*,\s*p_loja_id/i,
    ])
    proibir(corpo, [/on conflict/i, /retry/i])
    expect(contar(corpo, /insert\s+into\s+public\.tab_formas_pagamento/i)).toBe(1)
  })

  it('o emitente ignora loja_id vindo do jsonb e grava com a loja do parâmetro', () => {
    const corpo = corpoDaRpc('app_onboarding_salvar_emitente')
    proibir(corpo, [
      /p_dados\s*->>\s*'loja_id'/i,
      /p_dados\s*->>\s*'lojaId'/i,
      /jsonb_populate_record/i,
      /nfce_prox_numero\s*=/i,
    ])
    exigir(corpo, [
      /-\s*'loja_id'/i,
      /values\s*\(\s*p_loja_id\s*,/i,
      /on conflict\s*\(\s*loja_id\s*\)\s*do update/i,
    ])
  })
})

describe('migration 151: comparação entre as travas', () => {
  it('só as 3 RPCs que gravam dados usam FOR UPDATE', () => {
    const comTrava = TODAS_AS_RPCS.filter((nome) => /\bfor\s+update\b/i.test(corpoDaRpc(nome)))
    expect(comTrava).toEqual(RPCS_QUE_GRAVAM)
  })

  it('as 3 serializam na mesma linha de app_maintenance_operations', () => {
    const travasDistintas = new Set(
      RPCS_QUE_GRAVAM.map((nome) =>
        extrairTravaDaOperacao(corpoDaRpc(nome), nome).replace(/\s+/g, ' ').toLowerCase(),
      ),
    )
    expect(travasDistintas.size).toBe(1)
    const [trava] = travasDistintas
    exigir(trava, [/o\.id = p_operation_id/, /for update/])
  })

  it('criar_loja não tem a trava das demais e liga a chave depois de criar a loja', () => {
    const corpo = corpoDaRpc('app_onboarding_criar_loja')
    proibir(corpo, [/\bfor\s+update\b/i, /if\s+not\s+exists/i])
    exigirEmOrdem(corpo, [
      ['begin_internal', /app_maintenance_operation_begin_internal\s*\(\s*'ONBOARDING'\s*\)/i],
      ['app_criar_loja', /public\.app_criar_loja\s*\(/i],
      ['vínculo da chave', /operation_key\s*=\s*'ONBOARDING:loja:'\s*\|\|\s*v_loja_id::text/i],
    ])
  })
})

describe.each(RPCS_DE_ENCERRAMENTO)('migration 151: encerramento %s', (nome) => {
  const corpo = corpoDaRpc(nome)

  it('confere id, tipo, status e chave, sem exigir prazo nem assert', () => {
    exigir(corpo, [...CONDICOES_DA_OPERACAO, CONDICAO_CHAVE_DA_OPERACAO, /if\s+not\s+exists/i])
    proibir(corpo, [
      /\bfor\s+update\b/i,
      /clock_timestamp\s*\(/i,
      /expires_at\s*>/i,
      new RegExp(String.raw`app_assert_business_write_allowed`, 'i'),
    ])
  })
})

describe('migration 151: delegação ao core da 150', () => {
  it('finish delega a finish_internal(ONBOARDING, p_success)', () => {
    exigir(corpoDaRpc('app_onboarding_finish'), [PADRAO_CHAMADA_FINISH])
  })

  it('cancel delega a cancel_internal(ONBOARDING)', () => {
    exigir(corpoDaRpc('app_onboarding_cancel'), [PADRAO_CHAMADA_CANCEL])
  })
})

describe('migration 151: permissões e dono', () => {
  const assinaturaEscapada = (rpc) => `${rpc.nome}\\(${assinaturaComoRegex(rpc.args)}\\)`

  it.each(CONTRATO_DAS_RPCS)('$nome: REVOKE ALL de PUBLIC, anon e service_role', (rpc) => {
    exigir(limpo, revogaTodos(['public', 'anon', 'service_role'], assinaturaEscapada(rpc)))
  })

  it('EXECUTE só para authenticated, nas 6 funções', () => {
    expect(
      contar(limpo, /grant execute on function public\.app_onboarding_\w+\([^)]+\)\s+to authenticated/i),
    ).toBe(6)
    proibir(limpo, [
      /grant execute[^;]*to anon/i,
      /grant execute[^;]*to public/i,
      /grant execute[^;]*to service_role/i,
    ])
  })

  it.each(CONTRATO_DAS_RPCS)('$nome: o dono é postgres', (rpc) => {
    exigir(limpo, [donoPostgres(assinaturaEscapada(rpc))])
  })

  it('o postcheck cobre SECURITY DEFINER, search_path, dono e a ACL de cada papel', () => {
    exigir(limpo, [
      /deveria ser SECURITY DEFINER/i,
      /proconfig deveria conter search_path=public/i,
      /owner deveria ser postgres/i,
      /authenticated deveria ter EXECUTE/i,
      /anon NÃO deveria ter EXECUTE/i,
      /service_role NÃO deveria ter EXECUTE/i,
      /PUBLIC \(grantee=0 no ACL\) NÃO deveria ter EXECUTE/i,
    ])
  })
})

describe('migration 151: fora do escopo', () => {
  it('não altera esquema, índice, trigger, RLS, policy nem publication', () => {
    proibir(limpo, [
      /alter\s+table/i,
      /add\s+column/i,
      /drop\s+column/i,
      /create\s+(unique\s+)?index/i,
      /drop\s+index/i,
      /create\s+trigger/i,
      /drop\s+trigger/i,
      /enable row level security/i,
      /disable row level security/i,
      /create\s+policy/i,
      /drop\s+policy/i,
      /alter\s+publication/i,
    ])
  })

  it('não cria RPC genérica do registro de operações', () => {
    proibir(limpo, [
      criaFuncao('app_maintenance_operation_begin'),
      criaFuncao('app_maintenance_operation_finish'),
      criaFuncao('app_maintenance_operation_cancel'),
      criaFuncao('app_operation_', { prefixo: true }),
    ])
    exigir(limpo, [/RPC genérica de operation registry não é permitida/i])
  })

  it('não cria renovação/extensão nem prazo escolhido pelo chamador', () => {
    proibir(limpo, [
      /\bp_ttl\b/i,
      /\bp_expires\b/i,
      /\bp_renew\b/i,
      /\bp_extend\b/i,
      /create\s+function[\s\S]{0,80}(renew|extend|touch)/i,
    ])
  })

  it('não traz token nem segredo', () => {
    proibir(sql, SEGREDOS_PROIBIDOS)
  })
})

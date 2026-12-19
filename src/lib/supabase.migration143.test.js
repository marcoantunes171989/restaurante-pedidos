import { it, expect, describe } from 'vitest'
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  comandosSql,
  conferirTransacao,
  exigir,
  exigirAntes,
  lerMigracao,
  proibir,
} from './testeMigracaoSql.js'

// Guarda estrutural da migration 143: recria 4 RPCs de mesas e categorias só
// para inserir o guard de manutenção (app_assert_business_write_allowed) antes
// do primeiro comando de escrita, sem mexer em autenticação, tenant,
// validações nem permissões.

const ARQUIVO_143 = '143_maintenance_rpc_guard_allowlist.sql'
const { bruto: sql, limpo: sqlLimpo } = lerMigracao(ARQUIVO_143)
const textoMigration122 = lerMigracao('122_mesas_seguras.sql').bruto
const textoMigration124 = lerMigracao('124_catalogo_admin_seguro.sql').bruto
const textoMigration142 = lerMigracao('142_maintenance_write_assert.sql').bruto

const FUNCAO_ASSERT = 'app_assert_business_write_allowed'
// Chamada do guard sempre com (null, null); a versão com flag g conta ocorrências.
const PADRAO_DO_GUARD = /perform\s+public\.app_assert_business_write_allowed\s*\(\s*null\s*,\s*null\s*\)\s*;/i
const PADRAO_DO_GUARD_GLOBAL = new RegExp(PADRAO_DO_GUARD.source, 'gi')

// As 4 RPCs recriadas, na ordem do arquivo. `dml` é o primeiro comando de
// escrita da função e `origem` é o texto da migration onde ela foi criada.
const RPCS_RECRIADAS = [
  {
    nome: 'app_criar_mesa',
    args: 'bigint, integer, text, integer, text, text, boolean, boolean',
    tipos: ['bigint', 'integer', 'text', 'integer', 'text', 'text', 'boolean', 'boolean'],
    dml: new RegExp(String.raw`\binsert\s+into\s+public\.tab_mesas\b`, 'i'),
    origem: textoMigration122,
  },
  {
    nome: 'app_atualizar_mesa',
    args: 'bigint, integer, text, integer, text, text, boolean, boolean, boolean',
    tipos: ['bigint', 'integer', 'text', 'integer', 'text', 'text', 'boolean', 'boolean', 'boolean'],
    dml: new RegExp(String.raw`\bupdate\s+public\.tab_mesas\b`, 'i'),
    origem: textoMigration122,
  },
  {
    nome: 'app_atualizar_categoria', args: 'bigint, jsonb',
    tipos: ['bigint', 'jsonb'],
    dml: new RegExp(String.raw`\bupdate\s+public\.tab_categorias\b`, 'i'),
    origem: textoMigration124,
  },
  {
    nome: 'app_excluir_categoria', args: 'bigint',
    tipos: ['bigint'],
    dml: new RegExp(String.raw`\bdelete\s+from\s+public\.tab_categorias\b`, 'i'),
    origem: textoMigration124,
  },
]

const NOMES_DAS_RPCS = RPCS_RECRIADAS.map((rpc) => rpc.nome)

// Marcadores de regra de negócio que cada função precisa continuar contendo.
const MARCADORES_PRESERVADOS = {
  app_criar_mesa: [
    /not_authenticated/,
    /forbidden/,
    /loja_obrigatoria/,
    /loja_invalida/,
    /v_loja := v_caller\.loja_id/,
    /mesa_numero_invalido/,
    /mesa_numero_duplicado/,
    /jsonb_build_object/,
    /'permite_qr'/,
  ],
  app_atualizar_mesa: [
    /select \* into v_atual from public\.tab_mesas where id = p_mesa_id/,
    /mesa_nao_encontrada/,
    /v_atual\.loja_id is distinct from v_caller\.loja_id/,
    /mesa_numero_invalido/,
    /mesa_numero_duplicado/,
    /jsonb_build_object/,
  ],
  app_atualizar_categoria: [
    /categoria_nao_encontrada/,
    /categoria_nome_invalido/,
    /setor_invalido/,
    /impressora_invalida/,
    /categoria_nome_duplicado/,
    /p_patch \? 'nome'/,
    /v_atual\.loja_id is distinct from v_caller\.loja_id/,
    /jsonb_build_object/,
  ],
  app_excluir_categoria: [
    /categoria_nao_encontrada/,
    /v_atual\.loja_id is distinct from v_caller\.loja_id/,
    /foreign_key_violation/,
    /categoria_possui_produtos/,
    /jsonb_build_object\('ok', true, 'id', p_categoria_id\)/,
  ],
}

// --- helpers de leitura do SQL ---

/** Texto de `create or replace function public.<nome>(` até o `$$;` final. */
function trechoDaFuncao(texto, nome) {
  const trecho = texto.match(
    new RegExp(`create or replace function public\\.${nome}\\s*\\([\\s\\S]*?\\$\\$;`, 'i'),
  )
  expect(trecho, `função ${nome} não encontrada`).toBeTruthy()
  return trecho[0]
}

/** Só o corpo (entre `as $$` e `$$;`) da função. */
const corpoDaFuncao = (texto, nome) => {
  const trecho = trechoDaFuncao(texto, nome).match(/as\s+\$\$([\s\S]*?)\$\$;/i)
  expect(trecho, `corpo de ${nome} não encontrado`).toBeTruthy()
  return trecho[1]
}

const guardsNoTexto = (texto) => texto.match(PADRAO_DO_GUARD_GLOBAL) || []

/** Tira o PERFORM do guard (e sua linha) para comparar com a versão antiga da função. */
function semOGuard(trecho) {
  return trecho.replace(/\r?\n[ \t]*perform public\.app_assert_business_write_allowed\(\s*null\s*,\s*null\s*\)\s*;[ \t]*/gi, '')
}

function tiposDosArgumentos(argumentos) {
  return [...argumentos.matchAll(/\b(bigint|integer|text|boolean|jsonb)\b/gi)].map((trecho) =>
    trecho[1].toLowerCase(),
  )
}

/** Normaliza quebras de linha para a comparação com o texto original. */
function normalizarQuebras(texto) {
  return texto.replace(/\r\n/g, '\n').replace(/\n{2,}/g, '\n\n').trim()
}

/** Posição do primeiro INSERT/UPDATE/DELETE do corpo. */
function posicaoDoPrimeiroDml(corpo) {
  const posicoes = [/\binsert\s+into\b/i, /\bupdate\s+public\./i, /\bdelete\s+from\b/i]
    .map((padrao) => corpo.search(padrao))
    .filter((posicao) => posicao >= 0)
  expect(posicoes.length, 'DML não encontrado no corpo').toBeGreaterThan(0)
  return Math.min(...posicoes)
}

describe('migration 143: arquivo e transação', () => {
  it('o arquivo existe, tem conteúdo e é a única migration 143', () => {
    expect(sql.length)
      .toBeGreaterThan(0)
    expect(arquivosDaMigracao(143)).toEqual([ARQUIVO_143])
  })

  it('roda em transação e termina com COMMIT', () => {
    conferirTransacao(sql, sqlLimpo)
  })
})

describe('migration 143: migrations 122, 124 e 142 seguem intactas', () => {
  it.each([
    ['122', textoMigration122, ['app_criar_mesa', 'app_atualizar_mesa'], [FUNCAO_ASSERT]],
    ['124', textoMigration124, ['app_atualizar_categoria', 'app_excluir_categoria'], [FUNCAO_ASSERT]],
  ])('a migration %s ainda define as RPCs e não conhece o guard', (_numero, texto, funcoes, proibidos) => {
    for (const funcao of funcoes) {
      exigir(texto, [new RegExp(`create or replace function public\\.${funcao}\\s*\\(`, 'i')])
    }
    proibir(texto, proibidos.map((nome) => new RegExp(nome, 'i')))
  })

  it('a migration 142 só cria o assert', () => {
    exigir(textoMigration142, [new RegExp(`create function public\\.${FUNCAO_ASSERT}`, 'i')])
    proibir(textoMigration142, [/app_criar_mesa/i, /app_atualizar_categoria/i])
  })
})

describe('migration 143: precheck que aborta a transação', () => {
  it('o precheck 143 vem antes do primeiro CREATE OR REPLACE', () => {
    exigir(sql, [/precheck 143/i])
    exigirAntes(
      sql,
      ['precheck', /precheck 143/i],
      ['primeiro create', /create or replace function public\.app_criar_mesa/i],
    )
  })

  it('exige o assert da 142, as 4 RPCs existentes e a 143 ainda não aplicada', () => {
    exigir(sqlLimpo, [
      new RegExp(String.raw`app_assert_business_write_allowed\(uuid,\s*text\) não existe \(migration 142 ausente\)`, 'i'),
      /não existe/i,
      new RegExp(String.raw`já contém o guard \(migration 143 já aplicada conceitualmente\)`, 'i'),
      new RegExp(String.raw`to_regprocedure\('public\.app_assert_business_write_allowed\(uuid,\s*text\)'\)`),
    ])
    for (const nome of NOMES_DAS_RPCS) {
      exigir(sqlLimpo, [new RegExp(nome, 'i')])
    }
  })
})

describe('migration 143: exatamente 4 funções recriadas', () => {
  it('há exatamente 4 CREATE OR REPLACE FUNCTION', () => {
    expect(sqlLimpo.match(/create\s+or\s+replace\s+function/gi) || []).toHaveLength(4)
  })

  describe('as 4 assinaturas aprovadas, nesta ordem', () => {
    const assinaturasEncontradas = [
      ...sqlLimpo.matchAll(
        new RegExp(String.raw`create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(([\s\S]*?)\)\s*returns jsonb`, 'gi'),
      ),
    ].map((trecho) => ({
      nome: trecho[1],
      args: trecho[2].replace(/\s+/g, ' ').trim(),
    }))

    it('os nomes batem com os esperados', () => {
      expect(assinaturasEncontradas.map((funcao) => funcao.nome)).toEqual(NOMES_DAS_RPCS)
    })

    it.each(RPCS_RECRIADAS.map((rpc, indice) => [rpc.nome, indice, rpc.tipos]))(
      '%s tem os tipos de argumento esperados',
      (_nome, indice, tipos) => {
        expect(assinaturasEncontradas).toHaveLength(4)
        expect(tiposDosArgumentos(assinaturasEncontradas[indice].args)).toEqual(tipos)
      },
    )

    it('nomes e defaults dos parâmetros continuam os mesmos', () => {
      expect(assinaturasEncontradas).toHaveLength(4)
      exigir(assinaturasEncontradas[0].args, [/p_nome\s+text\s+default null/i])
      exigir(assinaturasEncontradas[1].args, [/p_ativo\s+boolean default true/i])
      exigir(assinaturasEncontradas[2].args, [/p_categoria_id bigint,\s*p_patch jsonb/i])
      exigir(assinaturasEncontradas[3].args, [/^p_categoria_id\s+bigint$/i])
    })
  })

  it('nenhuma outra RPC é recriada', () => {
    proibir(sqlLimpo, [
      /app_listar_mesas/i,
      /app_excluir_mesa/i,
      /app_criar_categoria/i,
      /app_criar_produto/i,
      /app_atualizar_produto/i,
      /app_excluir_produto/i,
      new RegExp(String.raw`create\s+or\s+replace\s+function\s+public\.app_assert_business_write_allowed`, 'i'),
    ])
  })

  it.each(RPCS_RECRIADAS)('$nome mantém SECURITY DEFINER, search_path=public e retorno jsonb', ({ nome }) => {
    exigir(trechoDaFuncao(sqlLimpo, nome), [
      /returns jsonb/i,
      /security definer/i,
      /set search_path\s*=\s*public/i,
      /language plpgsql/i,
    ])
  })
})

describe('migration 143: um único guard antes do primeiro comando de escrita', () => {
  it('o arquivo tem exatamente 4 PERFORM do assert', () => {
    expect(guardsNoTexto(sqlLimpo)).toHaveLength(4)
  })

  it('toda chamada do assert passa (null, null), sem operation_id', () => {
    const chamadas = [
      ...sqlLimpo.matchAll(/perform\s+public\.app_assert_business_write_allowed\s*\(([^)]*)\)/gi),
    ]
    expect(chamadas).toHaveLength(4)
    for (const chamada of chamadas) {
      expect(chamada[1].replace(/\s+/g, '')).toMatch(/^null,null$/i)
    }
  })

  it.each(RPCS_RECRIADAS)(
    '$nome: 1 guard, depois da autenticação e antes do primeiro DML',
    ({ nome, dml }) => {
      const corpo = corpoDaFuncao(sqlLimpo, nome)
      expect(guardsNoTexto(corpo)).toHaveLength(1)

      const posicaoBegin = corpo.search(/\bbegin\b/i)
      const posicaoAutenticacao = corpo.search(/app_caller_email/i)
      const posicaoNaoAutenticado = corpo.search(/not_authenticated/i)
      const posicaoProibido = corpo.search(/forbidden/i)
      const posicaoGuard = corpo.search(PADRAO_DO_GUARD)
      const posicaoDml = posicaoDoPrimeiroDml(corpo)
      const posicaoDmlDaFuncao = corpo.search(dml)

      const etapasAnteriores = [posicaoBegin, posicaoAutenticacao, posicaoNaoAutenticado, posicaoProibido]
      for (const posicao of etapasAnteriores) {
        expect(posicao).toBeGreaterThan(-1)
      }
      for (const posicao of etapasAnteriores) {
        expect(posicaoGuard).toBeGreaterThan(posicao)
      }
      expect(posicaoDml).toBeGreaterThan(posicaoGuard)
      expect(posicaoDmlDaFuncao).toBeGreaterThan(posicaoGuard)
      expect(posicaoDmlDaFuncao).toBe(posicaoDml)
      expect(guardsNoTexto(corpo.slice(posicaoDml))).toHaveLength(0)
    },
  )

  it.each(RPCS_RECRIADAS)('$nome: o guard não é o primeiro comando da função', ({ nome }) => {
    const corpoSemEspacoInicial = corpoDaFuncao(sqlLimpo, nome).replace(/^\s+/, '')
    expect(corpoSemEspacoInicial).not.toMatch(/^perform\s+public\.app_assert_business_write_allowed/i)
  })
})

describe('migration 143: autenticação, tenant e validações preservados', () => {
  it.each(RPCS_RECRIADAS)('$nome: igual à versão da 122/124 depois de remover o guard', ({ nome, origem }) => {
    const versaoNova = trechoDaFuncao(sql, nome)
    const versaoOriginal = trechoDaFuncao(origem, nome)
    expect(normalizarQuebras(semOGuard(versaoNova))).toBe(normalizarQuebras(versaoOriginal))
  })

  it.each(Object.entries(MARCADORES_PRESERVADOS))('%s mantém seus marcadores de negócio', (nome, padroes) => {
    exigir(corpoDaFuncao(sqlLimpo, nome), padroes)
  })

  it('app_atualizar_mesa nunca altera loja_id', () => {
    proibir(corpoDaFuncao(sqlLimpo, 'app_atualizar_mesa'), [/loja_id\s*=/])
  })
})

describe('migration 143: segurança e permissões', () => {
  it.each(RPCS_RECRIADAS)('$nome: reafirma REVOKE ALL de public, anon e authenticated', ({ nome, args }) => {
    exigir(sqlLimpo, [
      new RegExp(`revoke all on function public\\.${nome}\\(${args}\\) from public, anon, authenticated;`, 'i'),
    ])
  })

  it.each(RPCS_RECRIADAS)('$nome: EXECUTE só para authenticated', ({ nome, args }) => {
    exigir(sqlLimpo, [
      new RegExp(`grant execute on function public\\.${nome}\\(${args}\\) to authenticated;`, 'i'),
    ])
  })

  it('o arquivo tem exatamente 4 REVOKE e 4 GRANT', () => {
    expect(comandosSql(sqlLimpo, 'revoke')).toHaveLength(4)
    expect(comandosSql(sqlLimpo, 'grant')).toHaveLength(4)
  })

  it('ninguém recebe EXECUTE do assert', () => {
    proibir(sqlLimpo, [/grant\s+execute\s+on\s+function\s+public\.app_assert_business_write_allowed/i])
    for (const grant of comandosSql(sqlLimpo, 'grant')) {
      proibir(grant, [/app_assert_business_write_allowed/i])
    }
  })
})

describe('migration 143: fora do escopo', () => {
  it('não cria tabela, trigger, policy ou índice nem grava estado de infraestrutura', () => {
    proibir(sqlLimpo, [
      /create\s+table/i,
      /create\s+trigger/i,
      /create\s+policy/i,
      /create\s+index/i,
      /alter\s+table/i,
      /insert\s+into\s+public\.app_maintenance_/i,
      /update\s+public\.app_maintenance_/i,
      /insert\s+into\s+public\.app_release_/i,
      /update\s+public\.app_release_/i,
    ])
  })

  it('não envolve front/API nem NOTIFY pgrst', () => {
    proibir(sqlLimpo, [/notify pgrst/i])
    proibir(sql, [/src\//, /App\.jsx/, /supabase\.js/])
  })

  it('não traz token nem segredo escrito no arquivo', () => {
    proibir(sql, SEGREDOS_PROIBIDOS)
  })
})

describe('migration 143: verificações finais que abortam a transação', () => {
  it('o postcheck 143 vem antes do COMMIT e o assert não é executado', () => {
    exigir(sql, [/postcheck 143/i])
    const posicaoPostcheck = sql.search(/postcheck 143/i)
    const posicaoCommit = sql.search(/^\s*commit\s*;/im)
    expect(posicaoCommit).toBeGreaterThan(posicaoPostcheck)
    proibir(sqlLimpo, [/select\s+public\.app_assert_business_write_allowed/i])
  })

  it('confere assinatura, dono postgres, SECURITY DEFINER, search_path e permissões das 4 RPCs', () => {
    exigir(sqlLimpo, [
      /pg_get_userbyid\(p\.proowner\)/,
      /owner deveria ser postgres/,
      /prosecdef deveria ser true \(SECURITY DEFINER\)/,
      'search_path=public',
      /authenticated deveria ter EXECUTE/,
      /anon NÃO deveria ter EXECUTE/,
      /PUBLIC \(grantee=0 no ACL\) NÃO deveria ter EXECUTE/,
      'aclexplode(',
      /grantee = 0/,
    ])
  })

  it('confere que o guard aparece 1 vez em cada RPC, com (null, null)', () => {
    exigir(sqlLimpo, [
      new RegExp(String.raw`guard deveria aparecer exatamente 1 vez`),
      new RegExp(String.raw`app_assert_business_write_allowed\(\s*null\s*,\s*null\s*\)`),
      /regexp_matches\(v_prosrc,\s*'app_assert_business_write_allowed'/,
    ])
  })

  it('confere que o assert continua sem EXECUTE para PUBLIC, anon, authenticated e service_role', () => {
    exigir(sql, [
      /assert — PUBLIC \(grantee=0 no ACL\) NÃO deveria ter EXECUTE/i,
      /assert — anon NÃO deveria ter EXECUTE/i,
      /assert — authenticated NÃO deveria ter EXECUTE/i,
      /assert — service_role NÃO deveria ter EXECUTE/i,
    ])
    for (const papel of ['anon', 'authenticated', 'service_role']) {
      exigir(sqlLimpo, [
        new RegExp(
          `has_function_privilege\\('${papel}',\\s*'public\\.app_assert_business_write_allowed\\(uuid,\\s*text\\)',\\s*'execute'\\)`,
        ),
      ])
    }
  })
})

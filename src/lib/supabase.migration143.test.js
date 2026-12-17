import { describe, expect, it } from "vitest";
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  comandosSql,
  conferirTransacao,
  exigir,
  exigirAntes,
  lerMigracao,
  proibir,
} from "./testeMigracaoSql.js";

// Sentinela estrutural da migration 143: recria 4 RPCs de mesas/categorias
// só para inserir o guard de manutenção (app_assert_business_write_allowed)
// antes do primeiro DML, sem mexer em auth, tenant, validações nem ACL.
const { bruto: sql, limpo: sqlLimpo } = lerMigracao("143_maintenance_rpc_guard_allowlist.sql");
const migration122 = lerMigracao("122_mesas_seguras.sql").bruto;
const migration124 = lerMigracao("124_catalogo_admin_seguro.sql").bruto;
const migration142 = lerMigracao("142_maintenance_write_assert.sql").bruto;

const ASSERT = "app_assert_business_write_allowed";
const GUARD_UNICO = /perform\s+public\.app_assert_business_write_allowed\s*\(\s*null\s*,\s*null\s*\)\s*;/i;
const GUARDS_EM_TEXTO = new RegExp(GUARD_UNICO.source, "gi");

// As 4 RPCs recriadas, na ordem do arquivo; `origem` é a migration anterior.
const RPCS = [
  {
    nome: "app_criar_mesa",
    args: "bigint, integer, text, integer, text, text, boolean, boolean",
    tipos: ["bigint", "integer", "text", "integer", "text", "text", "boolean", "boolean"],
    dml: /\binsert\s+into\s+public\.tab_mesas\b/i,
    origem: migration122,
  },
  {
    nome: "app_atualizar_mesa",
    args: "bigint, integer, text, integer, text, text, boolean, boolean, boolean",
    tipos: ["bigint", "integer", "text", "integer", "text", "text", "boolean", "boolean", "boolean"],
    dml: /\bupdate\s+public\.tab_mesas\b/i,
    origem: migration122,
  },
  {
    nome: "app_atualizar_categoria",
    args: "bigint, jsonb",
    tipos: ["bigint", "jsonb"],
    dml: /\bupdate\s+public\.tab_categorias\b/i,
    origem: migration124,
  },
  {
    nome: "app_excluir_categoria",
    args: "bigint",
    tipos: ["bigint"],
    dml: /\bdelete\s+from\s+public\.tab_categorias\b/i,
    origem: migration124,
  },
];

// Trecho de `create or replace function public.<nome>(` até o `$$;` final.
function trechoDaFuncao(texto, nome) {
  const achou = texto.match(
    new RegExp(`create or replace function public\\.${nome}\\s*\\([\\s\\S]*?\\$\\$;`, "i"),
  );
  expect(achou, `função ${nome} não encontrada`).toBeTruthy();
  return achou[0];
}

function corpoDaFuncao(texto, nome) {
  const achou = trechoDaFuncao(texto, nome).match(/as\s+\$\$([\s\S]*?)\$\$;/i);
  expect(achou, `corpo de ${nome} não encontrado`).toBeTruthy();
  return achou[1];
}

const guardsEm = (texto) => texto.match(GUARDS_EM_TEXTO) || [];

// Remove o PERFORM do guard (e sua linha) para comparar com a versão antiga.
function removerGuard(trecho) {
  return trecho.replace(
    /\r?\n[ \t]*perform public\.app_assert_business_write_allowed\(\s*null\s*,\s*null\s*\)\s*;[ \t]*/gi,
    "",
  );
}

function tiposDosArgumentos(args) {
  return [...args.matchAll(/\b(bigint|integer|text|boolean|jsonb)\b/gi)].map((achou) =>
    achou[1].toLowerCase(),
  );
}

function igualaQuebras(texto) {
  return texto.replace(/\r\n/g, "\n").replace(/\n{2,}/g, "\n\n").trim();
}

// Posição do primeiro INSERT/UPDATE/DELETE do corpo.
function posPrimeiroDml(corpo) {
  const posicoes = [/\binsert\s+into\b/i, /\bupdate\s+public\./i, /\bdelete\s+from\b/i]
    .map((padrao) => corpo.search(padrao))
    .filter((pos) => pos >= 0);
  expect(posicoes.length, "DML não encontrado no corpo").toBeGreaterThan(0);
  return Math.min(...posicoes);
}

describe("migration 143 — existência e transação", () => {
  it("arquivo existe, é legível e é a única 143", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(143)).toEqual(["143_maintenance_rpc_guard_allowlist.sql"]);
  });

  it("é transacional e o COMMIT é o último statement", () => {
    conferirTransacao(sql, sqlLimpo);
  });
});

describe("migration 143 — 122/124/142 intactas", () => {
  it.each([
    ["122", migration122, ["app_criar_mesa", "app_atualizar_mesa"], [ASSERT]],
    ["124", migration124, ["app_atualizar_categoria", "app_excluir_categoria"], [ASSERT]],
  ])("o arquivo da migration %s ainda define as RPCs e não tem o guard", (_n, texto, funcoes, proibidos) => {
    for (const funcao of funcoes) {
      exigir(texto, [new RegExp(`create or replace function public\\.${funcao}\\s*\\(`, "i")]);
    }
    proibir(texto, proibidos.map((nome) => new RegExp(nome, "i")));
  });

  it("o arquivo da migration 142 só cria o assert", () => {
    exigir(migration142, [new RegExp(`create function public\\.${ASSERT}`, "i")]);
    proibir(migration142, [/app_criar_mesa/i, /app_atualizar_categoria/i]);
  });
});

describe("migration 143 — precheck fail-closed", () => {
  it("possui precheck 143 antes do primeiro CREATE OR REPLACE", () => {
    exigir(sql, [/precheck 143/i]);
    exigirAntes(
      sql,
      ["precheck", /precheck 143/i],
      ["primeiro create", /create or replace function public\.app_criar_mesa/i],
    );
  });

  it("exige o assert da 142, as 4 RPCs existentes e a 143 ainda não aplicada", () => {
    exigir(sqlLimpo, [
      /app_assert_business_write_allowed\(uuid,\s*text\) não existe \(migration 142 ausente\)/i,
      /não existe/i,
      /já contém o guard \(migration 143 já aplicada conceitualmente\)/i,
      /to_regprocedure\('public\.app_assert_business_write_allowed\(uuid,\s*text\)'\)/,
    ]);
    for (const { nome } of RPCS) {
      exigir(sqlLimpo, [new RegExp(nome, "i")]);
    }
  });
});

describe("migration 143 — exatamente 4 CREATE OR REPLACE e 4 assinaturas", () => {
  it("contém exatamente 4 CREATE OR REPLACE FUNCTION", () => {
    expect(sqlLimpo.match(/create\s+or\s+replace\s+function/gi) || []).toHaveLength(4);
  });

  describe("recria exatamente as 4 assinaturas aprovadas, nesta ordem", () => {
    const encontradas = [
      ...sqlLimpo.matchAll(
        /create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(([\s\S]*?)\)\s*returns jsonb/gi,
      ),
    ].map((achou) => ({
      nome: achou[1],
      args: achou[2].replace(/\s+/g, " ").trim(),
    }));

    it("tem 4 funções, com os nomes esperados", () => {
      expect(encontradas.map((funcao) => funcao.nome)).toEqual(RPCS.map((rpc) => rpc.nome));
    });

    it.each(RPCS.map((rpc, i) => [rpc.nome, i, rpc.tipos]))(
      "%s tem os tipos de argumento esperados",
      (_nome, i, tipos) => {
        expect(encontradas).toHaveLength(4);
        expect(tiposDosArgumentos(encontradas[i].args)).toEqual(tipos);
      },
    );

    it("preserva os nomes e defaults dos parâmetros", () => {
      expect(encontradas).toHaveLength(4);
      exigir(encontradas[0].args, [/p_nome\s+text\s+default null/i]);
      exigir(encontradas[1].args, [/p_ativo\s+boolean default true/i]);
      exigir(encontradas[2].args, [/p_categoria_id bigint,\s*p_patch jsonb/i]);
      exigir(encontradas[3].args, [/^p_categoria_id\s+bigint$/i]);
    });
  });

  it("não recria nenhuma outra RPC", () => {
    proibir(sqlLimpo, [
      /app_listar_mesas/i,
      /app_excluir_mesa/i,
      /app_criar_categoria/i,
      /app_criar_produto/i,
      /app_atualizar_produto/i,
      /app_excluir_produto/i,
      /create\s+or\s+replace\s+function\s+public\.app_assert_business_write_allowed/i,
    ]);
  });

  it.each(RPCS)("$nome preserva SECURITY DEFINER, search_path=public e retorno jsonb", ({ nome }) => {
    exigir(trechoDaFuncao(sqlLimpo, nome), [
      /returns jsonb/i,
      /security definer/i,
      /set search_path\s*=\s*public/i,
      /language plpgsql/i,
    ]);
  });
});

describe("migration 143 — guard único antes do primeiro DML", () => {
  it("contém exatamente 4 PERFORM do assert", () => {
    expect(guardsEm(sqlLimpo)).toHaveLength(4);
  });

  it("todo PERFORM do assert passa (null, null), sem operation_id", () => {
    const chamadas = [
      ...sqlLimpo.matchAll(/perform\s+public\.app_assert_business_write_allowed\s*\(([^)]*)\)/gi),
    ];
    expect(chamadas).toHaveLength(4);
    for (const chamada of chamadas) {
      expect(chamada[1].replace(/\s+/g, "")).toMatch(/^null,null$/i);
    }
  });

  it.each(RPCS)(
    "$nome: 1 guard, depois da auth e logo antes do primeiro DML",
    ({ nome, dml }) => {
      const corpo = corpoDaFuncao(sqlLimpo, nome);
      expect(guardsEm(corpo)).toHaveLength(1);

      const posBegin = corpo.search(/\bbegin\b/i);
      const posAuth = corpo.search(/app_caller_email/i);
      const posNaoAutenticado = corpo.search(/not_authenticated/i);
      const posProibido = corpo.search(/forbidden/i);
      const posGuard = corpo.search(GUARD_UNICO);
      const posDml = posPrimeiroDml(corpo);
      const posDmlDaFuncao = corpo.search(dml);

      for (const pos of [posBegin, posAuth, posNaoAutenticado, posProibido]) {
        expect(pos).toBeGreaterThan(-1);
      }
      for (const pos of [posBegin, posAuth, posNaoAutenticado, posProibido]) {
        expect(posGuard).toBeGreaterThan(pos);
      }
      expect(posDml).toBeGreaterThan(posGuard);
      expect(posDmlDaFuncao).toBeGreaterThan(posGuard);
      expect(posDmlDaFuncao).toBe(posDml);
      expect(guardsEm(corpo.slice(posDml))).toHaveLength(0);
    },
  );

  it.each(RPCS)("$nome: o guard não é o primeiro comando da função", ({ nome }) => {
    const semEspacoInicial = corpoDaFuncao(sqlLimpo, nome).replace(/^\s+/, "");
    expect(semEspacoInicial).not.toMatch(/^perform\s+public\.app_assert_business_write_allowed/i);
  });
});

describe("migration 143 — auth, tenant e validações preservados", () => {
  it.each(RPCS)("$nome: igual à versão de 122/124 após remover o único guard", ({ nome, origem }) => {
    const atual = trechoDaFuncao(sql, nome);
    const original = trechoDaFuncao(origem, nome);
    expect(igualaQuebras(removerGuard(atual))).toBe(igualaQuebras(original));
  });

  // Marcadores que cada função precisa continuar contendo no corpo.
  const PRESERVADOS = {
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
  };

  it.each(Object.entries(PRESERVADOS))("%s mantém seus marcadores de negócio", (nome, padroes) => {
    exigir(corpoDaFuncao(sqlLimpo, nome), padroes);
  });

  it("app_atualizar_mesa nunca altera loja_id", () => {
    proibir(corpoDaFuncao(sqlLimpo, "app_atualizar_mesa"), [/loja_id\s*=/]);
  });
});

describe("migration 143 — segurança e grants", () => {
  it.each(RPCS)("$nome: reafirma REVOKE ALL de public, anon e authenticated", ({ nome, args }) => {
    exigir(sqlLimpo, [
      new RegExp(`revoke all on function public\\.${nome}\\(${args}\\) from public, anon, authenticated;`, "i"),
    ]);
  });

  it.each(RPCS)("$nome: concede EXECUTE somente a authenticated", ({ nome, args }) => {
    exigir(sqlLimpo, [
      new RegExp(`grant execute on function public\\.${nome}\\(${args}\\) to authenticated;`, "i"),
    ]);
  });

  it("há exatamente 4 REVOKE e 4 GRANT no arquivo", () => {
    expect(comandosSql(sqlLimpo, "revoke")).toHaveLength(4);
    expect(comandosSql(sqlLimpo, "grant")).toHaveLength(4);
  });

  it("não concede EXECUTE do assert a ninguém", () => {
    proibir(sqlLimpo, [/grant\s+execute\s+on\s+function\s+public\.app_assert_business_write_allowed/i]);
    for (const grant of comandosSql(sqlLimpo, "grant")) {
      proibir(grant, [/app_assert_business_write_allowed/i]);
    }
  });
});

describe("migration 143 — proibições de escopo", () => {
  it("não cria table, trigger, policy, índice nem escreve estado de infra", () => {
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
    ]);
  });

  it("não cria frontend/API nem NOTIFY pgrst", () => {
    proibir(sqlLimpo, [/notify pgrst/i]);
    proibir(sql, [/src\//, /App\.jsx/, /supabase\.js/]);
  });

  it("não contém token ou segredo hardcoded", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });
});

describe("migration 143 — postchecks fail-closed", () => {
  it("possui postcheck 143 antes do COMMIT e não executa o assert", () => {
    exigir(sql, [/postcheck 143/i]);
    const posPostcheck = sql.search(/postcheck 143/i);
    const posCommit = sql.search(/^\s*commit\s*;/im);
    expect(posCommit).toBeGreaterThan(posPostcheck);
    proibir(sqlLimpo, [/select\s+public\.app_assert_business_write_allowed/i]);
  });

  it("prova assinatura, owner=postgres, SECURITY DEFINER, search_path e grants das 4 RPCs", () => {
    exigir(sqlLimpo, [
      /pg_get_userbyid\(p\.proowner\)/,
      /owner deveria ser postgres/,
      /prosecdef deveria ser true \(SECURITY DEFINER\)/,
      "search_path=public",
      /authenticated deveria ter EXECUTE/,
      /anon NÃO deveria ter EXECUTE/,
      /PUBLIC \(grantee=0 no ACL\) NÃO deveria ter EXECUTE/,
      "aclexplode(",
      /grantee = 0/,
    ]);
  });

  it("prova o guard exatamente 1 vez em cada RPC, com (null, null)", () => {
    exigir(sqlLimpo, [
      /guard deveria aparecer exatamente 1 vez/,
      /app_assert_business_write_allowed\(\s*null\s*,\s*null\s*\)/,
      /regexp_matches\(v_prosrc,\s*'app_assert_business_write_allowed'/,
    ]);
  });

  it("prova que o assert segue sem EXECUTE para PUBLIC/anon/authenticated/service_role", () => {
    exigir(sql, [
      /assert — PUBLIC \(grantee=0 no ACL\) NÃO deveria ter EXECUTE/i,
      /assert — anon NÃO deveria ter EXECUTE/i,
      /assert — authenticated NÃO deveria ter EXECUTE/i,
      /assert — service_role NÃO deveria ter EXECUTE/i,
    ]);
    for (const papel of ["anon", "authenticated", "service_role"]) {
      exigir(sqlLimpo, [
        new RegExp(
          `has_function_privilege\\('${papel}',\\s*'public\\.app_assert_business_write_allowed\\(uuid,\\s*text\\)',\\s*'execute'\\)`,
        ),
      ]);
    }
  });
});

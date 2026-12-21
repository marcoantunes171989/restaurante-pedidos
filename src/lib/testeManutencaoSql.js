// Utilitários dos testes estruturais das migrations 157-161 (orquestração de
// manutenção): extraem funções, blocos DO e tabelas do SQL real e conferem
// ACL, ordem de lock e DML, sem Postgres e sem rede.
import { expect } from "vitest";
import { exigir, proibir, valoresDoIn } from "./testeMigracaoSql.js";

export const PAPEIS_ACL = ["public", "anon", "authenticated", "service_role"];

// ---------------------------------------------------------------- funções

// Localiza `create [or replace] function public.<nome>(...) returns ... as $$ ... $$;`.
export function extrairFuncao(texto, nome) {
  const achou = texto.match(
    new RegExp(
      `create(?:\\s+or\\s+replace)?\\s+function\\s+public\\.${nome}\\s*\\(([\\s\\S]*?)\\)\\s*(returns[\\s\\S]*?)as \\$\\$([\\s\\S]*?)\\$\\$;`,
      "i",
    ),
  );
  expect(achou, `função ${nome} não encontrada`).toBeTruthy();
  const [bloco, params, retorno, corpo] = achou;
  return {
    bloco,
    params,
    retorno,
    corpo,
    cabeca: bloco.slice(0, bloco.length - corpo.length - "$$;".length),
  };
}

// Pares [nome, tipo] dos parâmetros `p_xxx tipo`.
export function parametrosDe(params) {
  return [...params.matchAll(/p_(\w+)\s+(\w+)/gi)].map((par) => [
    par[1].toLowerCase(),
    par[2].toLowerCase(),
  ]);
}

// Todas as declarações `create [or replace] function public.x(` na ordem do arquivo.
export function declaracoesDeFuncao(texto) {
  return [...texto.matchAll(/create(\s+or\s+replace)?\s+function\s+public\.(\w+)\s*\(/gi)].map(
    (par) => ({ nome: par[2], substitui: Boolean(par[1]) }),
  );
}

export const nomesCriados = (texto) =>
  declaracoesDeFuncao(texto)
    .filter((d) => !d.substitui)
    .map((d) => d.nome);

export const nomesSubstituidos = (texto) =>
  declaracoesDeFuncao(texto)
    .filter((d) => d.substitui)
    .map((d) => d.nome);

export function criaOuSubstitui(nome) {
  return new RegExp(`create(?:\\s+or\\s+replace)?\\s+function\\s+public\\.${nome}\\s*\\(`, "i");
}

export function dividirArgumentos(texto) {
  return texto
    .split(",")
    .map((parte) => parte.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

// Argumentos de cada `perform public.<destino>(...)` do corpo, na ordem.
export function chamadasPerform(corpo, destino) {
  return [
    ...corpo.matchAll(new RegExp(`perform\\s+public\\.${destino}\\s*\\(([\\s\\S]*?)\\)\\s*;`, "gi")),
  ].map((par) => dividirArgumentos(par[1]));
}

export function primeiraChamada(corpo, destino) {
  const chamadas = chamadasPerform(corpo, destino);
  expect(chamadas.length, `perform de ${destino} não encontrado`).toBeGreaterThan(0);
  return chamadas[0];
}

// Cláusula SET do UPDATE auxiliar de timestamp em app_maintenance_state.
export function setDoUpdateAuxiliar(corpo) {
  const achou = corpo.match(
    /update\s+public\.app_maintenance_state\s+set([\s\S]*?)where scope = 'global';/i,
  );
  expect(achou, "UPDATE auxiliar de timestamp não encontrado").toBeTruthy();
  return achou[1];
}

// Lista literal de `p_expected_phase not in (...)`.
export function fasesPermitidasNoFail(corpo) {
  const achou = corpo.match(/p_expected_phase not in \(([^)]*)\)/i);
  expect(achou, "allowlist de fail não encontrada").toBeTruthy();
  return achou[1];
}

// ---------------------------------------------------------------- blocos

// Troca cada literal `$tag$ ... $tag$` por um marcador, deixando só o SQL de apply.
export function semDollarQuote(texto) {
  return texto.replace(/\$[a-zA-Z0-9_]*\$[\s\S]*?\$[a-zA-Z0-9_]*\$/g, () => "$ $");
}

export function semCorposDeFuncao(texto) {
  return texto.replace(/as \$\$[\s\S]*?\$\$;/gi, () => "as $ $;");
}

// Blocos `do $$ ... end $$;` (precheck na posição 0, postcheck na 1).
export function blocosDo(texto) {
  return [...texto.matchAll(/do\s+\$\$[\s\S]*?end\s+\$\$;/gi)].map((par) => par[0]);
}

export function prechecksEPostchecks(texto) {
  const blocosDeCheck = blocosDo(texto);
  expect(blocosDeCheck.length, "esperados exatamente 2 blocos DO (precheck e postcheck)").toBe(2);
  return { precheck: blocosDeCheck[0], postcheck: blocosDeCheck[1] };
}

// ---------------------------------------------------------------- transação

// Um único BEGIN, um único COMMIT (último statement) e nenhum ROLLBACK.
export function conferirTransacaoUnica(limpo) {
  expect(limpo.match(/^\s*begin\s*;/gim) || [], "BEGIN").toHaveLength(1);
  expect(limpo.match(/^\s*commit\s*;/gim) || [], "COMMIT").toHaveLength(1);
  proibir(limpo, [/^\s*rollback\s*;/im]);
  expect(limpo.replace(/\s+$/, "").toLowerCase().endsWith("commit;"), "COMMIT final").toBe(true);
}

// ---------------------------------------------------------------- ordem

export function posicao(texto, padrao, rotulo) {
  const pos = texto.search(padrao);
  expect(pos, `${rotulo} não encontrado`).toBeGreaterThan(-1);
  return pos;
}

// Cada etapa [rótulo, padrão] precisa existir e vir estritamente depois da anterior.
export function conferirSequencia(texto, etapas) {
  let anterior = null;
  for (const [rotulo, padrao] of etapas) {
    const pos = posicao(texto, padrao, rotulo);
    if (anterior) {
      expect(pos, `${rotulo} deveria vir depois de ${anterior.rotulo}`).toBeGreaterThan(anterior.pos);
    }
    anterior = { rotulo, pos };
  }
}

// Ordem de lock: barreira exclusiva → singleton FOR UPDATE → release FOR UPDATE.
export function ordemDeLocks(corpo, rotulo, barreira) {
  const barreiraPos = posicao(corpo, new RegExp(`${barreira}\\(\\s*true\\s*\\)`, "i"), `${rotulo}: barreira`);
  const estadoPos = posicao(corpo, /from\s+public\.app_maintenance_state/i, `${rotulo}: singleton`);
  const lockEstado = corpo.slice(estadoPos).search(/for update;/i);
  expect(lockEstado, `${rotulo}: singleton FOR UPDATE`).toBeGreaterThan(-1);
  const releasePos = posicao(corpo, /from\s+public\.app_release_runs/i, `${rotulo}: app_release_runs`);
  const lockRelease = corpo.slice(releasePos).search(/for update;/i);
  expect(lockRelease, `${rotulo}: app_release_runs FOR UPDATE`).toBeGreaterThan(-1);
  const posLockEstado = estadoPos + lockEstado;
  const posLockRelease = releasePos + lockRelease;
  expect(barreiraPos, `${rotulo}: barreira antes do singleton`).toBeLessThan(posLockEstado);
  expect(posLockEstado, `${rotulo}: singleton antes da release`).toBeLessThan(posLockRelease);
  return { barreiraPos, posLockEstado, posLockRelease };
}

// ---------------------------------------------------------------- ACL

// REVOKE ALL de todos os papéis + GRANT EXECUTE só para service_role.
export function conferirAclServiceRole(texto, nome, assinatura) {
  const alvo = `public\\.${nome}\\(${assinatura}\\)`;
  exigir(texto, [
    ...PAPEIS_ACL.map((papel) => new RegExp(`revoke all on function ${alvo} from ${papel}`, "i")),
    new RegExp(`grant execute on function ${alvo} to service_role`, "i"),
  ]);
}

export function conferirOwnerPostgres(texto, nome, assinatura) {
  exigir(texto, [
    new RegExp(`alter function public\\.${nome}\\(${assinatura}\\) owner to postgres`, "i"),
  ]);
}

export function conferirSecurityDefiner(cabeca) {
  exigir(cabeca, [/security definer/i, /set search_path\s*=\s*public/i]);
}

// ---------------------------------------------------------------- DML

const PADROES_DML = {
  update: (tabela) => new RegExp(`\\bupdate\\s+(?:only\\s+)?(?:public\\.)?${tabela}\\b`, "gi"),
  insert: (tabela) => new RegExp(`\\binsert\\s+into\\s+(?:public\\.)?${tabela}\\b`, "gi"),
  delete: (tabela) => new RegExp(`\\bdelete\\s+from\\s+(?:public\\.)?${tabela}\\b`, "gi"),
};

export function contarDml(texto, verbo, tabela) {
  return [...texto.matchAll(PADROES_DML[verbo](tabela))].length;
}

// Nenhum UPDATE/INSERT/DELETE na tabela, em nenhum dos textos informados.
export function conferirSemDml(textos, tabela) {
  for (const texto of textos) {
    for (const verbo of Object.keys(PADROES_DML)) {
      expect(contarDml(texto, verbo, tabela), `${verbo} em ${tabela}`).toBe(0);
    }
  }
}

// ---------------------------------------------------------------- tabelas

export function corpoDaTabela(texto, tabela) {
  const achou = texto.match(new RegExp(`create table public\\.${tabela}\\s*\\(([\\s\\S]*?)\\)\\s*;`, "i"));
  expect(achou, `CREATE TABLE ${tabela} não encontrado`).toBeTruthy();
  return achou[1];
}

function dividirNoNivelZero(texto) {
  const partes = [];
  let atual = "";
  let nivel = 0;
  for (const letra of texto) {
    if (letra === "(") nivel += 1;
    if (letra === ")") nivel -= 1;
    if (letra === "," && nivel === 0) {
      partes.push(atual.trim());
      atual = "";
    } else {
      atual += letra;
    }
  }
  if (atual.trim()) partes.push(atual.trim());
  return partes.filter(Boolean);
}

export function nomesDeColuna(corpoTabela) {
  return dividirNoNivelZero(corpoTabela)
    .filter((parte) => !/^constraint\b/i.test(parte))
    .map((parte) => parte.split(/\s+/)[0].replace(/"/g, ""));
}

export function conferirColunas(corpoTabela, esperadas) {
  const colunas = nomesDeColuna(corpoTabela);
  for (const coluna of esperadas) {
    expect(colunas, `coluna ${coluna}`).toContain(coluna);
  }
}

export { valoresDoIn };

// GRANTs completos (até o `;`).
export const todosOsGrants = (texto) => texto.match(/\bgrant\b[^;]*;/gi) || [];

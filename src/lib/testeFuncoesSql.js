// Utilitários para testar, no texto do .sql, funções PL/pgSQL das migrations
// do plano de manutenção (151 a 155): recortar função, medir ordem de trechos
// e montar os padrões de REVOKE/GRANT/OWNER a partir da assinatura.
import { expect } from "vitest";

const ESCAPE_PARENTESES = /[()[\]]/g;

// Prefixo do CREATE: só "create" ou também "create or replace".
function prefixoCreate(substituivel) {
  return substituivel ? "create(?:\\s+or\\s+replace)?" : "create";
}

// Recorta uma função: cabeçalho (até `as $$`), corpo e lista de parâmetros.
export function extrairFuncao(texto, nome, { substituivel = false } = {}) {
  const inicio = `${prefixoCreate(substituivel)}\\s+function\\s+public\\.${nome}\\s*\\(`;
  const completa = texto.match(
    new RegExp(`(${inicio}[\\s\\S]*?as \\$\\$)([\\s\\S]*?)\\$\\$;`, "i"),
  );
  expect(completa, `função ${nome} não encontrada`).toBeTruthy();
  const parametros = texto.match(
    new RegExp(`${inicio}([\\s\\S]*?)\\)\\s*returns`, "i"),
  );
  expect(parametros, `assinatura de ${nome} não encontrada`).toBeTruthy();
  return { cabeca: completa[1], corpo: completa[2], parametros: parametros[1] };
}

// Nomes criados por `create function` (nu) ou por `create or replace function`.
export function funcoesCriadas(texto, { substituivel = false } = {}) {
  const sintaxe = substituivel ? "create\\s+or\\s+replace" : "create";
  const re = new RegExp(`${sintaxe}\\s+function\\s+public\\.(\\w+)\\s*\\(`, "gi");
  return [...texto.matchAll(re)].map((par) => par[1]);
}

// Padrão que detecta a criação de uma função (com ou sem OR REPLACE).
// `prefixo: true` aceita qualquer nome que comece com `nome`.
export function criaFuncao(nome, { prefixo = false } = {}) {
  const fim = prefixo ? "" : "\\s*\\(";
  return new RegExp(`create\\s+(or\\s+replace\\s+)?function\\s+public\\.${nome}${fim}`, "i");
}

// Quantas vezes o padrão aparece no texto.
export function contar(texto, padrao) {
  return (texto.match(new RegExp(padrao.source, `${padrao.flags.replace("g", "")}g`)) || []).length;
}

// Posição do padrão; falha com rótulo claro se não existir.
export function posicaoDe(texto, padrao, rotulo) {
  const pos = texto.search(padrao);
  expect(pos, `${rotulo ?? padrao} não encontrado`).toBeGreaterThan(-1);
  return pos;
}

// Transforma "bigint, text[]" no trecho de regex que casa com a assinatura.
export function assinaturaComoRegex(argumentos) {
  return argumentos
    .replace(ESCAPE_PARENTESES, (c) => `\\${c}`)
    .replace(/,\s*/g, ",\\s*");
}

export const PAPEIS_REVOGADOS = ["public", "anon", "authenticated", "service_role"];

// Cada papel precisa ter o REVOKE ALL da função (assinatura já em regex).
export function revogaTodos(papeis, assinatura) {
  return papeis.map(
    (papel) =>
      new RegExp(`revoke all on function public\\.${assinatura} from ${papel}`, "i"),
  );
}

export function concedeExecute(assinatura, papel) {
  return new RegExp(`grant execute on function public\\.${assinatura} to ${papel}`, "i");
}

export function donoPostgres(assinatura) {
  return new RegExp(`alter function public\\.${assinatura} owner to postgres`, "i");
}

// Quantos BEGIN/COMMIT/ROLLBACK soltos em linha própria o SQL tem.
export function contarControleTransacao(limpo) {
  const linhas = (verbo) => (limpo.match(new RegExp(`^\\s*${verbo}\\s*;`, "gim")) || []).length;
  return { begin: linhas("begin"), commit: linhas("commit"), rollback: linhas("rollback") };
}

// Trecho do UPDATE do singleton global de app_maintenance_state.
export function updateDoEstado(corpo, rotulo = "função") {
  const achou = corpo.match(
    /update\s+public\.app_maintenance_state[\s\S]*?where scope = 'global';/i,
  );
  expect(achou, `UPDATE de app_maintenance_state não encontrado em ${rotulo}`).toBeTruthy();
  return achou[0];
}

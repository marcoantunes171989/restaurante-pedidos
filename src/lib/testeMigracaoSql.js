// Utilitários dos testes estruturais de migrations: leem o .sql real em
// supabase/migrations e conferem o texto, sem Postgres e sem rede.
import { readdirSync, readFileSync } from "node:fs";
import { expect } from "vitest";

const PASTA = "supabase/migrations";

// Segredos que nunca podem aparecer em migration.
const SEGREDOS_LITERAIS = [
  "GITHUB_READ_TOKEN",
  "GITHUB_RELEASE_TOKEN",
  "VERCEL_TOKEN",
  "SUPABASE_SERVICE_ROLE_KEY",
];
const SEGREDOS_PADRAO = [/Bearer\s+\S+/i, /eyJ[A-Za-z0-9_-]{20,}/, /sk_live_/];
export const SEGREDOS_PROIBIDOS = [...SEGREDOS_LITERAIS, ...SEGREDOS_PADRAO];

export function semComentariosSql(texto) {
  return texto
    .split("\n")
    .map((linha) => linha.replace(/\r$/, "").replace(/--.*$/, ""))
    .join("\n");
}

// Devolve o SQL bruto e a versão sem comentários de `--`.
export function lerMigracao(arquivo) {
  const bruto = readFileSync(`${PASTA}/${arquivo}`, "utf8");
  return { bruto, limpo: semComentariosSql(bruto) };
}

export function arquivosDaMigracao(numero) {
  return readdirSync(PASTA).filter((nome) => new RegExp(`^${numero}[_.]`).test(nome));
}

function casa(texto, padrao) {
  return padrao instanceof RegExp ? padrao.test(texto) : texto.includes(padrao);
}

// Cada padrão (regex ou trecho literal) precisa existir no texto.
export function exigir(texto, padroes) {
  for (const padrao of padroes) {
    expect(casa(texto, padrao), `deveria conter ${padrao}`).toBe(true);
  }
}

// Nenhum padrão pode existir no texto.
export function proibir(texto, padroes) {
  for (const padrao of padroes) {
    expect(casa(texto, padrao), `não deveria conter ${padrao}`).toBe(false);
  }
}

// Instruções completas (até o `;`) que começam com o verbo informado.
export function comandosSql(texto, verbo) {
  return texto.match(new RegExp(`\\b${verbo}\\b[^;]*;`, "gi")) || [];
}

// Todos os padrões precisam aparecer, cada um depois do anterior.
export function exigirEmOrdem(texto, etapas) {
  let anterior = { rotulo: "início", pos: -1 };
  for (const [rotulo, padrao] of etapas) {
    const pos = texto.search(padrao);
    expect(pos, `etapa ausente: ${rotulo}`).toBeGreaterThan(-1);
    expect(pos, `${rotulo} deveria vir depois de ${anterior.rotulo}`).toBeGreaterThan(
      anterior.pos,
    );
    anterior = { rotulo, pos };
  }
}

// O texto termina (ignorando espaços finais) com o COMMIT da transação.
export function terminaEmCommit(limpo) {
  return limpo.replace(/\s+$/, "").toLowerCase().endsWith("commit;");
}

// Valores literais de `constraint ... in ( 'a', 'b' )`, na ordem escrita.
export function valoresDoIn(texto, constraint) {
  const achou = texto.match(new RegExp(`${constraint}[\\s\\S]*?\\bin\\s*\\(([^)]*)\\)`, "i"));
  expect(achou, `lista IN de ${constraint} não encontrada`).toBeTruthy();
  return [...achou[1].matchAll(/'([^']+)'/g)].map((par) => par[1]);
}

// Estrutura comum a toda migration transacional de controle.
export function conferirTransacao(bruto, limpo) {
  expect(/^\s*begin\s*;/im.test(bruto), "falta BEGIN").toBe(true);
  expect(/^\s*commit\s*;/im.test(bruto), "falta COMMIT").toBe(true);
  expect(terminaEmCommit(limpo), "COMMIT deveria ser o último statement").toBe(true);
}

// `antes` e `depois` são [rótulo, padrão]; ambos existem e `antes` vem primeiro.
export function exigirAntes(texto, [rotuloAntes, padraoAntes], [rotuloDepois, padraoDepois]) {
  const posAntes = texto.search(padraoAntes);
  const posDepois = texto.search(padraoDepois);
  expect(posAntes, `ausente: ${rotuloAntes}`).toBeGreaterThan(-1);
  expect(posDepois, `ausente: ${rotuloDepois}`).toBeGreaterThan(-1);
  expect(posAntes, `${rotuloAntes} deveria vir antes de ${rotuloDepois}`).toBeLessThan(
    posDepois,
  );
}

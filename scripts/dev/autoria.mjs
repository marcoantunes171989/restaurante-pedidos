#!/usr/bin/env node
// Relatório de autoria do código (só leitura).
//
// Usa `git blame` linha a linha para dizer quanto do código de hoje foi
// escrito por cada origem. A origem vem das marcas que o próprio git guarda:
//   claude     autor "Claude" ou assinatura "Co-Authored-By: Claude" no commit
//   cursor     autor "Cursor Agent" ou assinatura "Co-Authored-By: Cursor"
//   sem-marca  qualquer outro commit (quem escreveu não deixou rastro)
//
// Uso:
//   npm run autoria                 resumo da versão atual (HEAD)
//   npm run autoria -- --topo 25    mais arquivos nas listas
//   npm run autoria -- --ref origin/homologacao
//   npm run autoria -- --json       saída em JSON, para outras ferramentas
//
// Limites que o relatório não esconde:
//   - "sem-marca" não prova que a linha não é do Claude Code; só mostra que
//     o commit não foi assinado. Daqui para a frente, todo commit feito pelo
//     Claude Code leva a assinatura, e o aviso de commit (.githooks) lembra
//     de assinar os demais.
//   - Linha que continua idêntica a um código antigo fica com o autor antigo
//     (nome de função exportada, de RPC, de coluna, JSX de contrato).

import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

const executar = promisify(execFile);

const ORIGENS = ["claude", "cursor", "sem-marca"];
const PASTAS_ANALISADAS = [
  "src", "api", "server", "functions", "supabase/functions", "scripts",
  "mobile", "e2e", "tests", "public", "vite.config.js",
];
const EXTENSOES = /\.(jsx?|mjs|cjs|tsx?|css|html|sh|ps1|py)$/;
const ARQUIVO_DE_TESTE = /\.(test|spec)\.|__snapshots__|golden|comparacao|saida/;
const LINHAS_EM_PARALELO = 8;

// ───────────── funções puras (testadas em tests/scripts/autoria.test.js) ─────────────

/** Origem de um commit pelo autor e pela mensagem. */
export function classificarCommit({ autor = "", email = "", mensagem = "" }) {
  if (/cursoragent|Cursor Agent/i.test(`${autor}${email}`) || /co-authored-by:\s*cursor/i.test(mensagem)) {
    return "cursor";
  }
  if (autor === "Claude" || /co-authored-by:\s*claude|claude-session|generated with \[?claude/i.test(mensagem)) {
    return "claude";
  }
  return "sem-marca";
}

/** Linha que não conta: vazia ou só pontuação/fechamento de bloco ou de tag. */
export function linhaSemConteudo(texto) {
  const t = texto.trim();
  return !t || /^[)\]}({[;,<>/]*$/.test(t) || /^<\/[\w.]+>$/.test(t);
}

export const ehArquivoDeTeste = (caminho) => ARQUIVO_DE_TESTE.test(caminho);

const zerado = () => Object.fromEntries(ORIGENS.map((origem) => [origem, 0]));

/** Soma as linhas de um arquivo por origem: { claude, cursor, "sem-marca" }. */
export function contarPorOrigem(linhas) {
  const total = zerado();
  for (const linha of linhas) if (!linha.vazia) total[linha.origem] += 1;
  return total;
}

// ───────────── leitura do git ─────────────

const git = (args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 29 });

function lerCommits() {
  const origemPorCommit = {};
  const dadosPorCommit = {};
  const registros = git(["log", "--all", "--format=%H%x01%an%x01%ae%x01%cI%x01%B%x02"]).split("\x02");
  for (const registro of registros) {
    const [hash, autor, email, data, mensagem] = registro.trim().split("\x01");
    if (!hash) continue;
    origemPorCommit[hash] = classificarCommit({ autor, email, mensagem });
    dadosPorCommit[hash] = { data, autor };
  }
  return { origemPorCommit, dadosPorCommit };
}

async function blameDoArquivo(ref, arquivo, origemPorCommit) {
  const { stdout } = await executar(
    "git",
    ["blame", "-w", "-M", "-C", "--line-porcelain", ref, "--", arquivo],
    { encoding: "utf8", maxBuffer: 1 << 29 },
  );
  const linhas = [];
  let hash = null;
  for (const linha of stdout.split("\n")) {
    const cabecalho = linha.match(/^([0-9a-f]{40}) \d+ \d+/);
    if (cabecalho) {
      hash = cabecalho[1];
    } else if (linha[0] === "\t") {
      linhas.push({ hash, origem: origemPorCommit[hash] || "sem-marca", vazia: linhaSemConteudo(linha.slice(1)) });
    }
  }
  return linhas;
}

async function medirArquivos(ref, arquivos, origemPorCommit) {
  const porArquivo = {};
  let proximo = 0;
  async function trabalhador() {
    while (proximo < arquivos.length) {
      const arquivo = arquivos[proximo];
      proximo += 1;
      porArquivo[arquivo] = await blameDoArquivo(ref, arquivo, origemPorCommit);
    }
  }
  await Promise.all(Array.from({ length: LINHAS_EM_PARALELO }, trabalhador));
  return porArquivo;
}

// ───────────── relatório ─────────────

function resumir(porArquivo, dadosPorCommit) {
  const total = zerado();
  const producao = zerado();
  const testes = zerado();
  const arquivos = [];
  const semMarcaPorMes = {};

  for (const [caminho, linhas] of Object.entries(porArquivo)) {
    const contagem = contarPorOrigem(linhas);
    const teste = ehArquivoDeTeste(caminho);
    for (const origem of ORIGENS) {
      total[origem] += contagem[origem];
      (teste ? testes : producao)[origem] += contagem[origem];
    }
    arquivos.push({ caminho, teste, ...contagem });
    for (const linha of linhas) {
      if (linha.vazia || linha.origem !== "sem-marca") continue;
      const mes = (dadosPorCommit[linha.hash]?.data || "?").slice(0, 7);
      semMarcaPorMes[mes] = (semMarcaPorMes[mes] || 0) + 1;
    }
  }
  return { total, producao, testes, arquivos, semMarcaPorMes };
}

const soma = (contagem) => ORIGENS.reduce((acumulado, origem) => acumulado + contagem[origem], 0);
const percentual = (parte, todo) => (todo ? `${((parte / todo) * 100).toFixed(1)}%` : "—");
const alinhado = (valor, largura) => String(valor).padStart(largura);

function imprimir(ref, resumo, topo) {
  const { total, producao, testes, arquivos, semMarcaPorMes } = resumo;
  const geral = soma(total);
  console.log(`Autoria do código em ${ref}: ${arquivos.length} arquivos, ${geral} linhas com conteúdo\n`);
  console.log("origem        total        produção     testes");
  for (const origem of ORIGENS) {
    console.log(
      `${origem.padEnd(10)} ${alinhado(total[origem], 8)} (${alinhado(percentual(total[origem], geral), 6)})`
      + `${alinhado(producao[origem], 10)}${alinhado(testes[origem], 10)}`,
    );
  }

  for (const origem of ["cursor", "sem-marca"]) {
    console.log(`\nArquivos de produção com mais linhas "${origem}":`);
    arquivos
      .filter((arquivo) => !arquivo.teste && arquivo[origem] > 0)
      .sort((a, b) => b[origem] - a[origem])
      .slice(0, topo)
      .forEach((arquivo) => console.log(`${alinhado(arquivo[origem], 6)}  ${arquivo.caminho}`));
  }

  console.log('\nLinhas "sem-marca" por mês do commit:');
  Object.entries(semMarcaPorMes)
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([mes, linhas]) => console.log(`${mes}  ${alinhado(linhas, 6)}`));

  console.log('\n"sem-marca" só diz que o commit não foi assinado, não prova quem escreveu.');
}

function lerOpcoes(argv) {
  const opcoes = { ref: "HEAD", topo: 15, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--ref") opcoes.ref = argv[(i += 1)];
    else if (argv[i] === "--topo") opcoes.topo = Math.max(1, Number(argv[(i += 1)]) || 15);
    else if (argv[i] === "--json") opcoes.json = true;
  }
  return opcoes;
}

async function principal() {
  const { ref, topo, json } = lerOpcoes(process.argv.slice(2));
  const { origemPorCommit, dadosPorCommit } = lerCommits();
  const listados = git(["ls-tree", "-r", "--name-only", ref, ...PASTAS_ANALISADAS]).split("\n");
  const arquivos = listados.filter((caminho) => caminho && EXTENSOES.test(caminho));

  const resumo = resumir(await medirArquivos(ref, arquivos, origemPorCommit), dadosPorCommit);
  if (json) {
    const { arquivos: porArquivo, ...restante } = resumo;
    console.log(JSON.stringify({ ref, ...restante, arquivos: porArquivo }, null, 2));
  } else {
    imprimir(ref, resumo, topo);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal().catch((erro) => {
    console.error(`Falha ao medir a autoria: ${erro.message}`);
    process.exit(1);
  });
}

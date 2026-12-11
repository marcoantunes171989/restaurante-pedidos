#!/usr/bin/env node
// Filtra a base pública de CNPJ (dados abertos da Receita Federal) por segmento/UF/município
// e gera a lista de leads para o painel (CRM → Captação ativa → Importar).
//
// 100% LOCAL: só lê arquivos que VOCÊ baixou do portal oficial; não acessa a internet,
// não raspa site, não envia mensagem. Saída: arquivo JSON + CSV na pasta indicada.
//
// Uso (ver docs/dev/captacao-whatsapp-cnpj.md):
//   node scripts/captacao/importar-cnpj.mjs --estabelecimentos "D:\cnpj\Estabelecimentos*.csv" \
//        --uf SP --municipio-nome "Presidente Prudente" --municipios "D:\cnpj\Municipios.csv" \
//        [--empresas "D:\cnpj\Empresas*.csv"] [--cnae 5611201,5611203] [--limite 5000] [--saida .\\saida]
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { leadDeEstabelecimento, CNAES_PADRAO, deduplicarLeads, telefonesCompartilhados, segmentoDoLead } from "../../src/lib/captacaoFria.js";

function args() {
  const a = process.argv.slice(2); const o = {};
  for (let i = 0; i < a.length; i++) if (a[i].startsWith("--")) o[a[i].slice(2)] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : true;
  return o;
}

function arquivosDoPadrao(padrao) {
  if (!padrao) return [];
  const dir = path.dirname(padrao); const base = path.basename(padrao);
  const re = new RegExp("^" + base.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$", "i");
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => re.test(f)).map((f) => path.join(dir, f)) : [];
}

// Layout oficial: campos entre aspas separados por ";", texto em ISO-8859-1.
function campos(linha) {
  const out = []; let i = 0;
  while (i <= linha.length) {
    if (linha[i] === '"') { let j = i + 1; let v = ""; while (j < linha.length) { if (linha[j] === '"') { if (linha[j + 1] === '"') { v += '"'; j += 2; continue; } break; } v += linha[j++]; } out.push(v); i = j + 2; }
    else { const j = linha.indexOf(";", i); const fim = j === -1 ? linha.length : j; out.push(linha.slice(i, fim)); i = fim + 1; }
  }
  return out;
}

async function lerLinhas(arq, aoLer) {
  const rl = readline.createInterface({ input: fs.createReadStream(arq, { encoding: "latin1" }), crlfDelay: Infinity });
  for await (const l of rl) if (l) await aoLer(campos(l));
}

const o = args();
if (!o.estabelecimentos) { console.error("Informe --estabelecimentos <arquivo(s) .csv/.ESTABELE> (use * para vários)."); process.exit(1); }
const estab = arquivosDoPadrao(o.estabelecimentos);
if (!estab.length) { console.error("Nenhum arquivo de estabelecimentos encontrado."); process.exit(1); }

const filtros = {
  cnaes: o.cnae ? String(o.cnae).split(",").map((s) => s.replace(/\D/g, "")).filter(Boolean) : CNAES_PADRAO,
  ufs: o.uf ? String(o.uf).toUpperCase().split(",") : [],
  somenteMatriz: o["so-matriz"] === true,
  incluirEmpresarioIndividual: o["incluir-mei"] === true,
};

// Municípios: código da Receita → nome (arquivo Municipios.csv do mesmo portal).
const nomeMun = new Map();
for (const f of arquivosDoPadrao(o.municipios)) await lerLinhas(f, (c) => { nomeMun.set(String(c[0]).trim(), String(c[1]).trim()); });
if (o["municipio-nome"]) {
  if (!nomeMun.size) { console.error("Para filtrar por nome de município informe --municipios <Municipios.csv>."); process.exit(1); }
  const alvo = String(o["municipio-nome"]).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().split(",").map((s) => s.trim());
  filtros.municipios = [...nomeMun].filter(([, n]) => alvo.includes(n.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase())).map(([k]) => k);
  if (!filtros.municipios.length) { console.error("Município não encontrado em Municipios.csv."); process.exit(1); }
}

// Passo 1: estabelecimentos → candidatos (sem natureza jurídica ainda).
const brutos = []; const contagem = {};
const limite = Number(o.limite) || 20000;
for (const f of estab) {
  console.log("Lendo", path.basename(f));
  await lerLinhas(f, (c) => {
    if (brutos.length >= limite) return;
    const r = leadDeEstabelecimento(c, { ...filtros, incluirEmpresarioIndividual: true, permitirSemNome: true });
    if (r.descartado) { contagem[r.descartado] = (contagem[r.descartado] || 0) + 1; return; }
    r.lead.municipio = nomeMun.get(r.lead.municipio_codigo) || null;
    brutos.push(r.lead);
  });
}

// Passo 2 (opcional): Empresas → razão social e natureza jurídica só dos candidatos (exclui empresário individual).
let candidatos = brutos;
const emp = arquivosDoPadrao(o.empresas);
if (emp.length) {
  const bases = new Map(brutos.map((l) => [l.cnpj.slice(0, 8), null]));
  for (const f of emp) { console.log("Lendo", path.basename(f)); await lerLinhas(f, (c) => { if (bases.has(c[0])) bases.set(c[0], { razao: c[1], natureza: c[2] }); }); }
  candidatos = [];
  for (const l of brutos) {
    const e = bases.get(l.cnpj.slice(0, 8));
    if (e) { l.razao_social = l.razao_social || e.razao; l.natureza_juridica = e.natureza; }
    if (!l.nome_fantasia && l.razao_social) { l.nome_fantasia = l.razao_social; l.segmento = segmentoDoLead(l.cnae_principal, l.razao_social) || l.segmento; }
    if (!l.nome_fantasia) { contagem.sem_nome = (contagem.sem_nome || 0) + 1; continue; }
    if (l.natureza_juridica === "2135" && !filtros.incluirEmpresarioIndividual) { contagem.empresario_individual = (contagem.empresario_individual || 0) + 1; continue; }
    candidatos.push(l);
  }
  candidatos = candidatos.filter((l) => l.nome_fantasia);
} else if (!filtros.incluirEmpresarioIndividual) {
  console.warn("AVISO: sem --empresas não dá para excluir empresário individual (telefone costuma ser pessoal). Revise antes de usar.");
}

// Telefone repetido em vários CNPJs costuma ser do contador, não do restaurante: sai da lista.
const contador = telefonesCompartilhados(candidatos, 2);
if (contador.size) contagem.telefone_compartilhado = candidatos.filter((l) => contador.has(l.telefone)).length;
const { leads, motivos } = deduplicarLeads(candidatos.filter((l) => !contador.has(l.telefone)));
// --fonte aceita AAAA-MM-DD ou AAAA-MM (vira dia 01): o banco guarda a data da fonte como date.
const fonteBruta = o.fonte === true ? "" : String(o.fonte || "");
const fonte = /^\d{4}-\d{2}-\d{2}$/.test(fonteBruta) ? fonteBruta : /^\d{4}-\d{2}$/.test(fonteBruta) ? fonteBruta + "-01" : new Date().toISOString().slice(0, 10);
const saida = path.resolve(String(o.saida || "saida-captacao"));
fs.mkdirSync(saida, { recursive: true });
const nome = `leads-cnpj-${fonte}`;
const doc = { origem: "cnpj_rfb", fonte_data: fonte, filtros: { ...filtros, municipios: filtros.municipios?.length }, gerado_em: new Date().toISOString(), total: leads.length, leads };
fs.writeFileSync(path.join(saida, nome + ".json"), JSON.stringify(doc));
const cab = ["cnpj", "nome_fantasia", "segmento", "cnae_principal", "uf", "municipio", "telefone"];
fs.writeFileSync(path.join(saida, nome + ".csv"), [cab.join(";"), ...leads.map((l) => cab.map((k) => String(l[k] ?? "").replace(/;/g, ",")).join(";"))].join("\r\n"), "utf8");

console.log("\nResumo");
console.log("  Leads gerados:", leads.length);
console.log("  Descartados na leitura:", JSON.stringify(contagem));
console.log("  Duplicados/bloqueados:", JSON.stringify(motivos));
const porSeg = {}; for (const l of leads) porSeg[l.segmento] = (porSeg[l.segmento] || 0) + 1;
console.log("  Por segmento:", JSON.stringify(porSeg));
console.log("  Arquivos em:", saida);

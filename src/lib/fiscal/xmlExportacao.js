// XMLs fiscais: pesquisa (por período, chave de acesso ou qualquer conteúdo das tags),
// seleção e exportação em ZIP.
//
// Quem busca e entrega os XMLs são as funções do banco (migration 194), que verificam
// a permissão na loja de cada nota.

import {
  zipSync,
  strToU8,
} from "fflate";
import {
  nomeArquivoXml,
} from "./xmlNota";

const IDS_POR_CHAMADA = 50;
const MS_POR_DIA = 24 * 60 * 60 * 1000;
const FUSO_BRASILIA = "America/Sao_Paulo";
const MODELO_NFE = 55;
const PRAZO_REVOGAR_URL_MS = 1000;
const NIVEL_COMPRESSAO_ZIP = 6;

// ─── Erros das funções do banco ──────────────────────────────

const MENSAGEM_POR_CODIGO = Object.fromEntries([
  ["LOTE_GRANDE", "Lote de XMLs grande demais."],
  ["SEM_NOTAS", "Nenhuma nota selecionada."],
  ["MODELO_INVALIDO", "Modelo inválido."],
  ["FORBIDDEN", "Você não tem permissão para consultar os XMLs desta loja."],
]);

/** A função do banco ainda não existe (migration 194 não aplicada)? */
function funcaoAusenteNoBanco(error) {
  if (!error) return false;
  const mensagemIndica = /could not find the function|does not exist/i.test(String(error.message));
  return mensagemIndica || ["42883", "PGRST202"].includes(String(error.code));
}

function montarErroRpc(error, data) {
  if (funcaoAusenteNoBanco(error)) {
    const mensagem = "A pesquisa de XMLs ainda não está instalada no banco (migration 194).";
    return Object.assign(new Error(mensagem), { code: "MIGRACAO_PENDENTE" });
  }
  if (error) {
    return Object.assign(new Error("Não foi possível consultar os XMLs agora."), { code: "RPC_ERROR" });
  }
  const mensagem = MENSAGEM_POR_CODIGO[data?.code] || "Não foi possível consultar os XMLs.";
  return Object.assign(new Error(mensagem), { code: data?.code || "RPC_ERROR" });
}

// ─── Período ─────────────────────────────────────────────────

const dataValida = (data) => data && !Number.isNaN(data.getTime());

/** Converte as datas do formulário (AAAA-MM-DD, dia inteiro no horário de Brasília) no
 * intervalo [de, ate) em formato ISO. O limite `ate` é exclusivo, o que faz o último dia
 * entrar por completo. */
export function intervaloDoPeriodo(
  de,
  ate,
) {
  const inicio = de ? new Date(`${de}T00:00:00-03:00`) : null;
  const fimExclusivo = ate ? new Date(new Date(`${ate}T00:00:00-03:00`).getTime() + MS_POR_DIA) : null;
  return {
    de: dataValida(inicio) ? inicio.toISOString() : null,
    ate: dataValida(fimExclusivo) ? fimExclusivo.toISOString() : null,
  };
}

/** Atalhos de período, a partir da data de hoje no horário de Brasília. */
export function atalhoDePeriodo(
  id,
  agora = new Date(),
) {
  // O formato en-CA produz AAAA-MM-DD.
  const formatarData = (data) => new Intl.DateTimeFormat("en-CA", { timeZone: FUSO_BRASILIA }).format(data);
  const diasAtras = (dias) => formatarData(new Date(agora.getTime() - dias * MS_POR_DIA));
  const hoje = formatarData(agora);

  switch (id) {
    case "hoje":
      return { de: hoje, ate: hoje };
    case "ontem":
      return { de: diasAtras(1), ate: diasAtras(1) };
    case "7":
    case "15":
    case "30":
      return { de: diasAtras(Number(id) - 1), ate: hoje };
    case "7d":
      return { de: diasAtras(6), ate: hoje };
    case "30d":
      return { de: diasAtras(29), ate: hoje };
    case "mes":
      return { de: `${hoje.slice(0, 8)}01`, ate: hoje };
    default:
      return { de: "", ate: "" };
  }
}

// ─── Busca ───────────────────────────────────────────────────

/** Converte a linha devolvida pelo banco no formato usado pela tela. */
function notaDaLinha(linha) {
  return {
    id: linha.id,
    modelo: Number(linha.modelo),
    serie: linha.serie,
    numero: linha.numero,
    ambiente: linha.ambiente,
    status: linha.status,
    chave: linha.chave,
    protocolo: linha.protocolo,
    valorTotal: Number(linha.valor_total || 0),
    tpEmis: Number(linha.tp_emis || 1),
    dhAutorizacao: linha.dh_autorizacao,
    quando: linha.quando,
  };
}

/** Consulta as notas com XML disponível. @returns {Promise<{notas:object[], total:number, truncado:boolean}>} */
export async function buscarXmls(
  supabase,
  { lojaId, de, ate, modelo = null, termo = "", limite = 200 } = {},
) {
  const parametros = {
    p_loja_id: lojaId,
    p_de: de || null,
    p_ate: ate || null,
    p_modelo: modelo ? Number(modelo) : null,
    p_termo: String(termo || "").trim() || null,
    p_limite: limite,
  };
  const { data, error } = await supabase.rpc("app_fiscal_xml_buscar", parametros);
  if (error || data?.ok === false) throw montarErroRpc(error, data);
  const notas = (data?.notas || []).map(notaDaLinha);
  const total = Number(data?.total ?? notas.length);
  return { notas, total, truncado: !!data?.truncado };
}

// ─── Notas canceladas ────────────────────────────────────────
// Define o tratamento das notas CANCELADAS na listagem e na exportação. Antes existia apenas a
// caixa "incluir XML de cancelamento", que só alterava os arquivos de evento dentro do ZIP e não
// mudava quais notas entravam: a nota cancelada sempre aparecia e sempre era exportada.

export const OPCOES_CANCELADAS = [
  { id: "com_evento", rotulo: "Incluir, com o XML do cancelamento" },
  { id: "sem_evento", rotulo: "Incluir só a nota (sem o XML do cancelamento)" },
  { id: "nao", rotulo: "Não incluir (só autorizadas)" },
  { id: "so", rotulo: "Somente canceladas (com o XML do cancelamento)" },
];

/** @returns {{ notas:object[], incluirEventos:boolean }} a lista válida para a tela e o ZIP, e se os eventos de cancelamento entram. */
export function aplicarCanceladas(notas = [], opcao = "com_evento") {
  const estaCancelada = (nota) => nota.status === "cancelado";
  switch (opcao) {
    case "nao":
      return { notas: notas.filter((nota) => !estaCancelada(nota)), incluirEventos: false };
    case "so":
      return { notas: notas.filter(estaCancelada), incluirEventos: true };
    case "sem_evento":
      return { notas, incluirEventos: false };
    default:
      return { notas, incluirEventos: true };
  }
}

// ─── Download em lotes ───────────────────────────────────────

/** Busca os XMLs das notas pedidas, em lotes, pois o banco entrega no máximo 100 por chamada. */
export async function baixarLote(
  supabase,
  ids,
  { onProgresso } = {},
) {
  const xmls = [];
  for (let inicio = 0; inicio < ids.length; inicio += IDS_POR_CHAMADA) {
    const lote = ids.slice(inicio, inicio + IDS_POR_CHAMADA);
    const { data, error } = await supabase.rpc("app_fiscal_xml_lote", { p_ids: lote });
    if (error || data?.ok === false) throw montarErroRpc(error, data);
    xmls.push(...(data?.xmls || []));
    onProgresso?.(Math.min(inicio + lote.length, ids.length), ids.length);
  }
  return xmls;
}

// ─── ZIP ─────────────────────────────────────────────────────

// Marca de ordem de bytes (BOM) UTF-8, que faz o Excel exibir os acentos corretamente.
const BOM_UTF8 = String.fromCharCode(0xfeff);
const SEPARADOR_CSV = ";";

/** Campo de CSV entre aspas (aspas internas dobradas). */
const campoCsv = (valor) => `"${String(valor ?? "").replace(/"/g, '""')}"`;
const linhaCsv = (campos) => campos.map(campoCsv).join(SEPARADOR_CSV);
const rotuloDoModelo = (modelo) => (modelo === MODELO_NFE ? "NF-e" : "NFC-e");

/** Monta o ZIP com um arquivo por nota (NFCe/<chave>-nfce.xml e NFe/<chave>-nfe.xml), os
 * eventos em eventos/<chave>-evento-<tipo>-<seq>.xml quando incluídos, e um indice.csv
 * com o resumo, que abre direto no Excel.
 * @returns {Uint8Array} */
export function montarZip(
  xmls,
  { incluirEventos = true } = {},
) {
  const conteudoDoZip = {};
  const indice = [["modelo", "serie", "numero", "chave", "status", "arquivo"].join(SEPARADOR_CSV)];

  for (const nota of xmls) {
    const nome = nomeArquivoXml(nota);
    const pasta = Number(nota.modelo) === MODELO_NFE ? "NFe" : "NFCe";
    const caminhoDaNota = `${pasta}/${nome}`;
    conteudoDoZip[caminhoDaNota] = strToU8(nota.xml);
    indice.push(linhaCsv([rotuloDoModelo(nota.modelo), nota.serie, nota.numero, nota.chave, nota.status, caminhoDaNota]));

    if (!incluirEventos) continue;
    const prefixoDoEvento = String(nota.chave || nome).replace(/[^0-9A-Za-z]/g, "");
    for (const evento of nota.eventos || []) {
      const caminhoDoEvento = `eventos/${prefixoDoEvento}-evento-${evento.tp_evento}-${evento.n_seq}.xml`;
      conteudoDoZip[caminhoDoEvento] = strToU8(evento.xml);
      indice.push(linhaCsv([rotuloDoModelo(nota.modelo), nota.serie, nota.numero, nota.chave, `evento ${evento.tp_evento}`, caminhoDoEvento]));
    }
  }
  conteudoDoZip["indice.csv"] = strToU8(`${BOM_UTF8}${indice.join("\r\n")}\r\n`);
  return zipSync(conteudoDoZip, { level: NIVEL_COMPRESSAO_ZIP });
}

export function nomeDoZip({
  de,
  ate,
  quantidade,
}) {
  const periodo = de && ate ? (de === ate ? de : `${de}_a_${ate}`) : de || ate || "todos";
  return `xml-fiscais-${periodo}-${quantidade}notas.zip`;
}

/** Salva os bytes como arquivo, pelo navegador. */
export function baixarBytes(
  bytes,
  nome,
  tipo = "application/zip",
  { doc = globalThis.document, url = globalThis.URL } = {},
) {
  const endereco = url.createObjectURL(new Blob([bytes], { type: tipo }));
  const ancora = doc.createElement("a");
  ancora.href = endereco;
  ancora.download = nome;
  ancora.rel = "noopener";
  doc.body.appendChild(ancora);
  ancora.click();
  ancora.remove();
  setTimeout(() => url.revokeObjectURL(endereco), PRAZO_REVOGAR_URL_MS);
}

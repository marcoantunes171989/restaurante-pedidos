// Estilos, textos e funções puras do painel "Detalhes e histórico" de uma nota fiscal.
import { mascaraDocumentoFiscal } from "../../../../lib/fiscal/xmlNota";

export const CLASSE_ACAO_DISCRETA = "inline-flex min-h-9 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#012E46] hover:border-[#012E46]";
export const CLASSE_TITULO_MINUSCULO = "text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
export const CLASSE_CAIXA_CLARA = "mt-3 rounded-lg border border-[var(--pp-border)] bg-white px-3 py-2";
export const CLASSE_COR_FALHA = "text-[var(--pp-danger)]";
export const CLASSE_COR_SUCESSO = "text-[var(--pp-success)]";

// Cor do selo e da borda do cartão conforme o resultado da tentativa.
const CORES_SUCESSO = ["bg-[#E8F5EC] text-[var(--pp-success)]", "border-[#BFE3CB]"];
const CORES_FALHA = ["bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)]", "border-[var(--pp-danger-border)]"];
const CORES_ATENCAO = ["bg-[#FEF3E2] text-[#8A5200]", "border-[#F8D9A8]"];
const CORES_NEUTRAS = ["bg-[#EEF2F5] text-[#012E46]", "border-[var(--pp-border)]"];
export const CORES_POR_RESULTADO = {
  autorizada: CORES_SUCESSO,
  rejeitada: CORES_FALHA,
  tecnica: CORES_FALHA,
  tecnica_apos: CORES_ATENCAO,
  nao_recebida: CORES_ATENCAO,
  sem_resposta: CORES_ATENCAO,
  sem_confirmacao: CORES_ATENCAO,
  interrompida: CORES_NEUTRAS,
  em_andamento: CORES_NEUTRAS,
};
export const RESPONSAVEL_PELA_ACAO = { cliente: "Cliente", tecnico: "Técnico", contador: "Contador" };
export const OPCOES_DE_FILTRO = [["tudo", "Tudo"], ["envios", "Envios à SEFAZ"], ["manutencoes", "Manutenções"], ["sistema", "Sistema"]];
export const SITUACOES_EMITIDAS = ["autorizado", "cancelado"];

const OPCOES_DATA_CURTA = { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" };

export function dataHoraCurta(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", OPCOES_DATA_CURTA);
}

// Tempo de resposta em texto curto: "menos de 1 s", "12 s" ou "1 min 5 s".
export function duracaoLegivel(ms) {
  if (ms == null) return null;
  if (ms < 1000) return "menos de 1 s";
  if (ms < 60000) return `${Math.round(ms / 1000)} s`;
  return `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`;
}

export const ordemDecrescente = (a, b) => String(b.criado_em).localeCompare(String(a.criado_em));

// Copia para a área de transferência; se o navegador negar, tenta pelo textarea escondido.
export async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch { /* sem permissão de área de transferência */ }
  try {
    const campo = document.createElement("textarea");
    campo.value = texto;
    campo.style.position = "fixed";
    campo.style.opacity = "0";
    document.body.appendChild(campo);
    campo.select();
    const copiou = document.execCommand("copy");
    campo.remove();
    return copiou;
  } catch {
    return false;
  }
}

// Texto do campo "CPF/CNPJ do consumidor": undefined = ainda consultando o XML, null = nota sem documento.
export function descreverConsumidor(consumidor) {
  if (consumidor === undefined) return "consultando o XML…";
  if (!consumidor) return "não identificado (a nota saiu sem CPF/CNPJ)";
  return `${consumidor.tipo} ${mascaraDocumentoFiscal(consumidor.documento)} (consta no XML enviado à SEFAZ)`;
}

export function camposDaNota(nota, consumidor) {
  const campos = [
    ["Situação", `${nota.status}${nota.cStat != null ? ` · código ${nota.cStat}` : ""}`],
    ["Motivo / resposta", nota.xMotivo || "—"],
    ["Chave de acesso", nota.chave || "ainda não gerada"],
    ["Protocolo", nota.protocolo || "—"],
  ];
  if (SITUACOES_EMITIDAS.includes(nota.status)) campos.push(["CPF/CNPJ do consumidor na nota", descreverConsumidor(consumidor)]);
  campos.push(
    ["Ambiente", nota.ambiente === "homologacao" ? "Homologação (teste, sem valor fiscal)" : "Produção"],
    ["Tipo de emissão", Number(nota.tpEmis || 1) === 1 ? "Normal" : `Contingência (${nota.tpEmis})`],
    ["Criada em", dataHoraCurta(nota.criadoEm)],
    ["Autorizada em", nota.dhAutorizacao ? dataHoraCurta(nota.dhAutorizacao) : "—"],
  );
  return campos;
}

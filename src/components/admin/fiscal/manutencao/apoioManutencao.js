// Estilos, textos e funções puras da Manutenção Fiscal.

const BASE_DO_BOTAO = "inline-flex min-h-9 items-center justify-center rounded-xl px-3 py-1.5 text-[12px] font-semibold transition";
export const CLASSE_ACAO_ESCURA = `${BASE_DO_BOTAO} bg-[#012E46] text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45`;
export const CLASSE_ACAO_CLARA = `${BASE_DO_BOTAO} border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:border-[#012E46] disabled:opacity-45`;
export const CLASSE_ROTULO_MINUSCULO = "text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
export const CLASSE_TITULO_DE_COLUNA = "px-2 py-1 font-semibold text-[var(--pp-text-muted)]";
export const CLASSE_COR_ERRO = "text-[var(--pp-danger)]";

export const TEXTO_FALHA_AO_ABRIR = "Não foi possível abrir a manutenção desta nota.";
export const TEXTO_FALHA_AO_GRAVAR = "Não foi possível gravar.";
export const TEXTO_FALHA_DE_REDE = "Não foi possível gravar agora. Tente novamente.";
export const DICA_CAMPO_TRAVADO = "Campo travado: altere pelo pedido ou cadastro";
export const TITULO_DO_EVENTO_NO_LOG = "Manutenção fiscal";
export const TAMANHO_MINIMO_DO_MOTIVO = 5;
export const ABAS_DA_MANUTENCAO = [["campos", "Campos"], ["xml", "XML formatado"], ["log", "Log de manutenções"]];
export const GRUPOS_DISPENSAM_PREFIXO = ["Empresa", "Nota", "Cliente"];
export const SECOES_EM_TABELA = ["Itens", "Pagamentos"];

const OPCOES_DATA_HORA = { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" };

export function dataHoraBrasil(iso) {
  return iso ? new Date(iso).toLocaleString("pt-BR", OPCOES_DATA_HORA) : "—";
}

const CAMPO_EM_DINHEIRO = /\.(vUnCom|vProd|vPag)$/;
const CAMPO_DE_QUANTIDADE = /\.qCom$/;

// Campo travado é só para ler: data e números no formato brasileiro. O valor gravado na nota não muda.
export function valorTravadoLegivel({ caminho, valor }) {
  const texto = String(valor ?? "");
  if (!texto) return "—";
  if (caminho === "ide.dhEmi") return Number.isNaN(Date.parse(texto)) ? texto : dataHoraBrasil(texto);
  const dinheiro = CAMPO_EM_DINHEIRO.test(caminho);
  if ((dinheiro || CAMPO_DE_QUANTIDADE.test(caminho)) && Number.isFinite(Number(texto))) {
    return Number(texto).toLocaleString("pt-BR", { minimumFractionDigits: dinheiro ? 2 : 0, maximumFractionDigits: 10 });
  }
  return texto;
}

// Na grade de itens o rótulo "CST ICMS" aparece como "CSOSN" (regime Simples Nacional).
export const tituloDaColuna = (celula) => celula.rotulo.replace(/^CST ICMS$/, "CSOSN");

export const valorMostrado = (celula, edicoes) => edicoes[celula.caminho] ?? String(celula.valor ?? "");

export const estadoAoFalharAbertura = () => ({ carregando: false, erro: TEXTO_FALHA_AO_ABRIR, base: null, documento: null });

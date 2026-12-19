// Limites, classes e montagem do resumo do painel "XML da nota".

export const LIMITE_DE_TAGS_NA_TELA = 400;
export const LIMITE_DE_LINHAS_DO_TEXTO = 1500;
export const FORMAS_DE_EXIBIR = [["tags", "Tags"], ["xml", "XML"]];

const BASE_DO_BOTAO = "inline-flex min-h-9 items-center justify-center rounded-xl px-3 py-1.5 text-[12px] font-semibold transition";
export const CLASSE_ACAO_ESCURA = `${BASE_DO_BOTAO} bg-[#012E46] text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45`;
export const CLASSE_ACAO_CLARA = `${BASE_DO_BOTAO} border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:border-[#012E46]`;
export const CLASSE_TITULO_DE_CAMPO = "text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
export const CLASSE_LISTA_ROLAVEL = "mt-1 max-h-[340px] overflow-auto rounded-lg border border-[var(--pp-border)] bg-white";

export function linhasDoResumo(resumo, dados) {
  return [
    ["Chave de acesso", resumo.chave || dados.chave || "—"],
    ["Protocolo", resumo.protocolo || dados.protocolo || "—"],
    ["Emissão", resumo.emissao || "—"],
    ["Valor da nota", resumo.valorNota ? `R$ ${resumo.valorNota}` : "—"],
    ["Emitente", resumo.emitente || "—"],
    ["Itens", String(resumo.itens)],
  ];
}

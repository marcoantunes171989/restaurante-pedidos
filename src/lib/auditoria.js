// Auditoria Gerencial (migrations 045 + 053): transforma o registro do banco no que a tela mostra.

const AUDIT_ACAO = { login: { l: "Login realizado" }, logout: { l: "Logout realizado" }, criar: { l: "Cadastro criado" }, editar: { l: "Registro alterado" }, excluir: { l: "Exclusão" }, cancelar: { l: "Cancelamento" }, baixar: { l: "Baixa de conta" }, abrir_caixa: { l: "Caixa aberto" }, fechar_caixa: { l: "Caixa fechado" }, tesouraria_contar: { l: "Contagem da tesouraria" }, conferir_tesouraria: { l: "Tesouraria conferida" }, reabrir_tesouraria: { l: "Conferência reaberta" }, corrigir_forma_pagamento: { l: "Forma de pagamento corrigida" }, regra_da_tesouraria: { l: "Regra da tesouraria alterada" }, regra_do_fornecedor: { l: "Regra do fornecedor alterada" }, ver_valores_antes_da_conferencia: { l: "Viu valores do caixa antes da conferência" }, alterar_plano: { l: "Plano alterado" }, alterar_licenca: { l: "Alteração de licença" } };

// Níveis de risco e suas cores oficiais (verde / laranja / vermelho — duas intensidades)
export const AUDIT_RISCO = {
  baixo:   { label: "Baixo",   classes: "border-[#15803D]/30 bg-[#15803D]/10 text-[var(--pp-success-text)]", dot: "bg-[var(--pp-success)]" },
  medio:   { label: "Médio",   classes: "border-[#F38525]/40 bg-[#F38525]/10 text-[#012E46]", dot: "bg-[#F38525]" },
  alto:    { label: "Alto",    classes: "border-[#DC2626]/25 bg-[#DC2626]/[0.06] text-[var(--pp-danger-text)]", dot: "bg-[#DC2626]/70" },
  critico: { label: "Crítico", classes: "border-[#DC2626]/40 bg-[#DC2626]/10 text-[var(--pp-danger-text)]", dot: "bg-[var(--pp-danger)]" },
};
export const RISCO_PESO = { baixo: 0, medio: 1, alto: 2, critico: 3 };

// Classificação automática de risco a partir do texto da ação/entidade/dados
export function classificarRisco(texto = "") {
  const s = ("" + texto).toLowerCase();
  const tem = (...ks) => ks.some((k) => s.includes(k));
  if (
    tem("permiss", "perfil admin", "alterar_plano", "plano alterad", "licença removid", "licenca removid",
        "licença modific", "licenca modific", "tentativa", "suspeit", "config crít", "configuração crít") ||
    (tem("exclu", "remov", "excluir") && tem("usuári", "usuario", "perfil"))
  ) return "critico";
  if (tem("cancel", "fechar_caixa", "caixa fechad", "reabert", "abrir_caixa", "exclus", "excluir",
          "remov", "preço", "preco", "estoque", "pagamento", "valor financ", "financeir")) return "alto";
  if (tem("cadastro", "criar", "novo", "produto alterad", "cliente alterad", "editar", "cadastra",
          "licença ativ", "licenca ativ", "alterar_licenca", "alteração de licença", "atualiz")) return "medio";
  if (tem("login", "logout", "consulta", "visualiz", "acesso", "sessão", "sessao")) return "baixo";
  return "medio";
}

// Deriva dispositivo/navegador a partir do user-agent
function dispositivoDoUA(ua = "") {
  const s = ("" + ua).toLowerCase();
  let dispositivo = "Desktop";
  if (/mobile|iphone|android.*mobile/.test(s)) dispositivo = "Mobile";
  else if (/ipad|tablet/.test(s)) dispositivo = "Tablet";
  let navegador = "—";
  if (s.includes("edg")) navegador = "Edge";
  else if (s.includes("chrome")) navegador = "Chrome";
  else if (s.includes("firefox")) navegador = "Firefox";
  else if (s.includes("safari")) navegador = "Safari";
  return { dispositivo, navegador };
}

const CAMPOS_DO_LANCAMENTO = { status: "situação", data: "data do lançamento", vencimento: "vencimento", descricao: "descrição", valor: "valor", tipo: "natureza", categoria: "categoria", forma_pagamento: "forma de pagamento", data_pagamento: "data do pagamento", fornecedor: "fornecedor", data_compra: "data da compra" };
const VAZIO_DO_CAMPO = { fornecedor: "sem fornecedor", data_compra: "não informada" };
const valorDoLancamento = (campo, v) => {
  if (v == null || v === "") return VAZIO_DO_CAMPO[campo] || "vazio";
  if (campo === "valor") return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split("-").reverse().join("/") : String(v);
};
/** Lançamento do Financeiro (migration 390): diz qual conta é e o que mudou, em português. */
function resumoDoLancamento({ acao, dados: d, dadosAnteriores: antes, dadosNovos: novos }) {
  const conta = d.valor == null ? d.descricao : `${d.descricao} (${valorDoLancamento("valor", d.valor)})`; // sem valor: mudou a compra inteira, não uma conta
  if (acao === "cancelar") return `${conta} · motivo: ${d.motivo || "não informado"}`;
  if (!novos || !antes) return [`${conta} · ${d.tipo}, ${d.situacao}`, d.fornecedor && `fornecedor: ${d.fornecedor}`, d.data_compra && `data da compra: ${valorDoLancamento("data_compra", d.data_compra)}`].filter(Boolean).join(" · ");
  const motivo = d.motivo ? [`motivo: ${d.motivo}`] : [];
  return [conta, ...Object.keys(novos).filter((k) => CAMPOS_DO_LANCAMENTO[k]).map((k) => `${CAMPOS_DO_LANCAMENTO[k]}: de ${valorDoLancamento(k, antes[k])} para ${valorDoLancamento(k, novos[k])}`), ...motivo].join(" · ");
}

// Fornecedor (migration 407): documento, telefone e e-mail já chegam mascarados do banco.
const ACAO_DO_FORNECEDOR = { criar: "Fornecedor cadastrado", editar: "Fornecedor alterado", inativar: "Fornecedor inativado", reativar: "Fornecedor reativado" };
const CAMPOS_DO_FORNECEDOR = { nome: "nome", documento: "CNPJ ou CPF", telefone: "telefone", email: "e-mail", contato: "contato", observacao: "observação" };
const resumoDoFornecedor = ({ dados: d, dadosAnteriores: antes, dadosNovos: novos }) =>
  [d.nome, ...Object.keys(novos || {}).filter((k) => CAMPOS_DO_FORNECEDOR[k]).map((k) => `${CAMPOS_DO_FORNECEDOR[k]}: de ${antes?.[k] || "vazio"} para ${novos[k] || "vazio"}`)].join(" · ");

function resumoAuditoria(log) {
  if (log.entidade === "fornecedor" && log.dados?.nome) return resumoDoFornecedor(log);
  if (log.entidade === "lancamento" && log.dados?.descricao) return resumoDoLancamento(log);
  if (log.resumoDados) return log.resumoDados;
  if (log.dadosNovos && log.dadosAnteriores && typeof log.dadosNovos === "object") {
    const campos = Object.keys(log.dadosNovos);
    return campos.map((k) => `${k} alterado de ${log.dadosAnteriores?.[k] ?? "—"} para ${log.dadosNovos[k]}`).join(" · ");
  }
  if (log.dados && typeof log.dados === "object") return Object.entries(log.dados).map(([k, v]) => `${k}: ${v}`).join(" · ");
  return "—";
}

function codigoAuditoria(log) {
  if (log.codigoEvento) return log.codigoEvento;
  const ano = (log.criadoEmISO ? new Date(log.criadoEmISO) : new Date()).getFullYear();
  const num = ("" + (log.id ?? "")).replace(/\D/g, "") || "0";
  return `EVT-${ano}-${num.padStart(6, "0").slice(-6)}`;
}

// Converte um registro do banco no modelo de exibição da Auditoria Gerencial
export function mapearEvento(log, lojas = []) {
  const acaoTxt = (log.entidade === "fornecedor" && ACAO_DO_FORNECEDOR[log.acao]) || AUDIT_ACAO[log.acao]?.l || log.acao || "Ação";
  const resumo = resumoAuditoria(log);
  const risco = log.nivelRisco && AUDIT_RISCO[log.nivelRisco]
    ? log.nivelRisco
    : classificarRisco(`${log.acao} ${acaoTxt} ${log.entidade} ${resumo}`);
  const dev = (log.dispositivo || log.navegador)
    ? { dispositivo: log.dispositivo || "—", navegador: log.navegador || "—" }
    : dispositivoDoUA(log.userAgent);
  const loja = lojas.find((l) => l.id === log.lojaId);
  return {
    id: log.id,
    codigo: codigoAuditoria(log),
    acaoKey: log.acao,
    acao: acaoTxt,
    risco,
    usuarioNome: log.usuarioNome || "—",
    usuarioEmail: log.usuarioEmail || "",
    perfil: log.usuarioPerfil || "—",
    entidade: log.entidade || "—",
    entidadeId: log.entidadeId,
    entidadeLabel: log.entidade === "lancamento" ? `Lançamento #${log.entidadeId}` : log.entidade === "fornecedor" ? `Fornecedor #${log.entidadeId}` : `${log.entidade || "—"}${log.entidadeId ? ` #${log.entidadeId}` : ""}`,
    resumo,
    dadosAnteriores: log.dadosAnteriores,
    dadosNovos: log.dadosNovos,
    origem: log.origem || "Sistema Web",
    ip: log.ipOrigem || "—",
    dispositivo: dev.dispositivo,
    navegador: dev.navegador,
    quandoISO: log.criadoEmISO,
    analisado: !!log.analisado,
    statusAnalise: log.statusAnalise || (log.analisado ? "Analisado" : "Pendente"),
    lojaNome: loja?.nome || "",
  };
}

export function fmtDataHora(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

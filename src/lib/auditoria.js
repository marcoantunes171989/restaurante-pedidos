// Auditoria Gerencial (migrations 045 + 053): transforma o registro do banco no que a tela mostra.

const AUDIT_ACAO = { login: { l: "Login realizado" }, logout: { l: "Logout realizado" }, criar: { l: "Cadastro criado" }, editar: { l: "Registro alterado" }, excluir: { l: "Exclusão" }, cancelar: { l: "Cancelamento" }, abrir_caixa: { l: "Caixa aberto" }, fechar_caixa: { l: "Caixa fechado" }, alterar_plano: { l: "Plano alterado" }, alterar_licenca: { l: "Alteração de licença" } };

// Níveis de risco e suas cores oficiais (verde / laranja / vermelho — duas intensidades)
export const AUDIT_RISCO = {
  baixo:   { label: "Baixo",   classes: "border-[#5E8C31]/30 bg-[#5E8C31]/10 text-[#3F6420]", dot: "bg-[#5E8C31]" },
  medio:   { label: "Médio",   classes: "border-[#F38525]/40 bg-[#F38525]/10 text-[#F38525]", dot: "bg-[#F38525]" },
  alto:    { label: "Alto",    classes: "border-[#C81E4A]/25 bg-[#C81E4A]/[0.06] text-[#A0173B]", dot: "bg-[#C81E4A]/70" },
  critico: { label: "Crítico", classes: "border-[#C81E4A]/40 bg-[#C81E4A]/10 text-[#A0173B]", dot: "bg-[#C81E4A]" },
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

function resumoAuditoria(log) {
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
  const acaoTxt = AUDIT_ACAO[log.acao]?.l || log.acao || "Ação";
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
    entidadeLabel: `${log.entidade || "—"}${log.entidadeId ? ` #${log.entidadeId}` : ""}`,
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

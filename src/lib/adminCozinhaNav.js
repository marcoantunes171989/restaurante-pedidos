import { canAccessModule, getBlockedModuleMessage, getCurrentCompanyPlan } from "./plans.js";
import { podeAbrirTela } from "./telasExternasAdmin.js";

/** Item único da Cozinha no menu administrativo (grupo Operação). */
export const ADMIN_COZINHA_NAV = {
  id: "kitchen",
  label: "Cozinha",
  grupo: "Operação",
  rota: "/admin/cozinha",
};

export const ACESSO_COZINHA = {
  PERMITIDO: "permitido",
  NEGADO_PERMISSAO: "negado_permissao",
  BLOQUEADO_PLANO: "bloqueado_plano",
};

// Itens dos grupos do menu lateral, na ordem em que aparecem (sem os ícones React).
const itensDoMenu = (pares) => pares.map(([id, label]) => ({ id, label }));

export const ADMIN_OPERACAO_ITENS = itensDoMenu([
  ["mesas", "Mesas"],
  ["comandas-gestao", "Comandas"],
  ["comandas", "QR Code"],
  ["chamados", "Chamados"],
  [ADMIN_COZINHA_NAV.id, ADMIN_COZINHA_NAV.label],
  ["setores", "Setores de Produtos"],
  ["setor-impressoras", "Setor Impressoras"],
  ["impressoes", "Impressões Setores"],
]);

export const ADMIN_VISAO_GERAL_ITENS = itensDoMenu([
  ["dashboard", "Dashboard"],
  ["copiloto", "Copiloto IA"],
  ["relatorios", "Relatórios"],
]);

// Grupo próprio do WhatsApp da loja no menu lateral.
export const ADMIN_WHATSAPP_ITENS = itensDoMenu([
  ["whatsapp", "Atendimento"],
  ["whatsapp-crm", "CRM"],
  ["whatsapp-config", "Configurações"],
]);

export const ADMIN_GESTAO_ITENS = itensDoMenu([
  ["products", "Produtos"],
  ["categorias", "Categorias"],
  ["promocoes", "Promoções"],
  ["cupons", "Cupons"],
  ["crm", "Clientes / CRM"],
  ["fidelidade", "Fidelidade"],
  ["cardapioqr", "Cardápio QR"],
  ["cardapioext", "Cardápio Externo"],
  ["entregadores", "Entregadores"],
  ["ifood", "iFood"],
]);

// Grupo Fiscal do menu (etapa 1 da reorganização): telas fiscais da loja, mesmos ids de antes.
export const ADMIN_FISCAL_ITENS = itensDoMenu([
  ["painel-fiscal", "Painel Fiscal"],
  ["monitor-sefaz", "Monitor SEFAZ"],
  ["notas-fiscais", "Notas Emitidas"],
  ["vendas-sem-nota", "Venda Balcão"],
  ["cancelamento-nfce", "Cancelar NFC-e"],
  ["cancelamento-nfe", "Cancelar NF-e"],
  ["xmls-fiscais", "XMLs fiscais"],
  ["dados-fiscais-empresa", "Dados da Empresa"],
  ["emissao-fiscal", "Emissão"],
  ["config-fiscal", "Tributação"],
  ["tributos-ibpt", "Tributos (IBPT)"],
  ["testes-fiscais", "Testes (homologação)"],
  ["fiscal", "Cadastros Fiscais"],
  ["como-funciona-fiscal", "Como funciona"],
]);

/**
 * Permissão funcional da Cozinha — quem tem "kitchen" no cargo ou é
 * administrador (telas externas do admin, ver telasExternasAdmin.js).
 * O plano continua valendo (só o super admin tem bypass de plano).
 */
export function temPermissaoFuncionalCozinha(user) {
  return podeAbrirTela(user, ADMIN_COZINHA_NAV.id);
}

export function montarContextoPlanoCozinha(user, { lojaContexto = null, assinaturas = [], planos = [], planoModulos = [], liberacoes = [] } = {}) {
  const isSuperAdmin = Boolean(user?.superAdmin);
  // O super admin não tem loja própria: vale a empresa que ele colocou em foco.
  const lojaId = user?.lojaId ?? (isSuperAdmin ? lojaContexto : null);
  const daLoja = (registro) => registro.lojaId === lojaId;
  const assinatura = (lojaId != null && assinaturas.find(daLoja)) || null;
  return {
    assinatura,
    plano: getCurrentCompanyPlan(assinatura, planos),
    planoModulos,
    isSuperAdmin,
    liberacoes: liberacoes.filter(daLoja),
  };
}

// As três marcas de "pode" andam sempre juntas.
function decisaoCozinha(estado, mensagem, extra) {
  const permitido = estado === ACESSO_COZINHA.PERMITIDO;
  return {
    estado,
    permitido,
    podeAtualizarSetor: permitido,
    podeRenderizarPainel: permitido,
    mensagem,
    ...extra,
  };
}

/**
 * Regra única: permissão funcional AND módulo do plano.
 * Usada por menu, CommandPalette, URL direta e render.
 */
export function decidirAcessoCozinhaAdmin(user, planoCtx = {}) {
  if (!temPermissaoFuncionalCozinha(user)) {
    return decisaoCozinha(ACESSO_COZINHA.NEGADO_PERMISSAO, "Sem permissão");
  }
  if (!canAccessModule(ADMIN_COZINHA_NAV.id, planoCtx)) {
    const { titulo, descricao } = getBlockedModuleMessage(ADMIN_COZINHA_NAV.id, planoCtx.liberacoes);
    return decisaoCozinha(ACESSO_COZINHA.BLOQUEADO_PLANO, titulo, { descricao });
  }
  return decisaoCozinha(ACESSO_COZINHA.PERMITIDO, null);
}

/**
 * Executa a navegação da Cozinha. Nenhum callback de estado da Cozinha
 * (setor / abertura do painel) dispara se a decisão não for permitida.
 */
export function executarNavegacaoCozinha(decisao, acoes = {}) {
  const { setorId, setSetor, abrirPainel, onSemPermissao, onBloqueadoPlano } = acoes;

  if (decisao?.permitido) {
    setSetor?.(setorId ?? null);
    abrirPainel?.();
    return { navegou: true, setorAtualizado: true, estado: ACESSO_COZINHA.PERMITIDO };
  }

  const avisar = {
    [ACESSO_COZINHA.NEGADO_PERMISSAO]: onSemPermissao,
    [ACESSO_COZINHA.BLOQUEADO_PLANO]: onBloqueadoPlano,
  }[decisao?.estado];
  avisar?.(decisao);
  return { navegou: false, setorAtualizado: false, estado: decisao?.estado ?? ACESSO_COZINHA.NEGADO_PERMISSAO };
}

/** Mesma decisão do menu e da CommandPalette: só a Cozinha entra neste helper. */
export function aoAcionarCozinhaAdmin(user, planoCtx, acoes = {}) {
  return executarNavegacaoCozinha(decidirAcessoCozinhaAdmin(user, planoCtx), acoes);
}

// Setor pedido na URL: número quando der, o texto como veio quando não der.
export function parseSetorIdCozinha(search) {
  const bruto = new URLSearchParams(search || "").get("setorId");
  if (!bruto) return null;
  const numero = Number(bruto);
  return Number.isNaN(numero) ? bruto : numero;
}

export function rotaAdminCozinha(setorId) {
  const consulta = setorId != null ? `?setorId=${setorId}` : "";
  return `${ADMIN_COZINHA_NAV.rota}${consulta}`;
}

/**
 * Resolve URL /admin/cozinha nas duas dimensões (permissão + plano).
 * Não aplica setState — o caller decide a partir de `acao`.
 */
export function resolverRotaAdminCozinha({ user, search, planoCtx, temAcessoAdmin = false } = {}) {
  const decisao = decidirAcessoCozinhaAdmin(user, planoCtx);
  if (decisao.permitido) return { acao: "abrir", setor: parseSetorIdCozinha(search), decisao };

  let acao = "fallback";
  if (decisao.estado === ACESSO_COZINHA.BLOQUEADO_PLANO) {
    acao = temAcessoAdmin ? "admin_bloqueado" : "painel_bloqueado";
  }
  return { acao, setor: null, decisao };
}

/** Filtro da busca rápida (Ctrl+K) — case-insensitive em rótulo e grupo. */
export function filtrarBuscaTelas(sections, q) {
  const termo = String(q || "").trim().toLowerCase();
  const telas = Array.isArray(sections) ? sections : [];
  if (!termo) return telas;
  const contem = (texto) => String(texto || "").toLowerCase().includes(termo);
  return telas.filter((tela) => contem(tela.label) || contem(tela.grupo));
}

export function montarSecoesBuscaAdmin(menu, { user, planoCtx } = {}) {
  // Sem usuário não há o que marcar como bloqueado.
  const cozinhaBloqueada = Boolean(user)
    && decidirAcessoCozinhaAdmin(user, planoCtx).estado === ACESSO_COZINHA.BLOQUEADO_PLANO;

  return (menu || []).flatMap(({ grupo, itens }) => (itens || []).map(({ id, label }) => ({
    id,
    label,
    grupo,
    blocked: id === ADMIN_COZINHA_NAV.id && cozinhaBloqueada,
  })));
}

export function itensCozinhaDoMenu(menu) {
  const ehCozinha = ({ id, label }) => id === ADMIN_COZINHA_NAV.id || /^cozinha$/i.test(label || "");
  return (menu || []).flatMap((grupo) => grupo.itens || []).filter(ehCozinha);
}

export function menuAdminRelevanteParaTeste() {
  return [
    ["Visão Geral", ADMIN_VISAO_GERAL_ITENS],
    ["WhatsApp", ADMIN_WHATSAPP_ITENS],
    [ADMIN_COZINHA_NAV.grupo, ADMIN_OPERACAO_ITENS],
    ["Gestão", ADMIN_GESTAO_ITENS],
    ["Fiscal", ADMIN_FISCAL_ITENS],
  ].map(([grupo, itens]) => ({ grupo, itens }));
}

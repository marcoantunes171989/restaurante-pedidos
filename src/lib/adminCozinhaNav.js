// Navegação e acesso à Cozinha dentro do painel administrativo, mais as listas
// de itens dos grupos do menu lateral (sem os ícones React, que ficam na tela).
import { getCurrentCompanyPlan, canAccessModule, getBlockedModuleMessage } from "./plans.js";
import { podeAbrirTela } from "./telasExternasAdmin.js";

/* ------------------------------------------------------------------ */
/* Identificação da Cozinha e estados de acesso                        */
/* ------------------------------------------------------------------ */

// A Cozinha tem um único item no menu administrativo (grupo Operação).
export const ADMIN_COZINHA_NAV = Object.fromEntries([
  ["id", "kitchen"],
  ["label", "Cozinha"],
  ["grupo", "Operação"],
  ["rota", "/admin/cozinha"],
]);

export const ACESSO_COZINHA = Object.fromEntries([
  ["PERMITIDO", "permitido"],
  ["NEGADO_PERMISSAO", "negado_permissao"],
  ["BLOQUEADO_PLANO", "bloqueado_plano"],
]);

/* ------------------------------------------------------------------ */
/* Itens do menu lateral, na ordem em que aparecem                     */
/* ------------------------------------------------------------------ */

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
  ["relatorios", "Resultados"],
]);

// O WhatsApp da loja tem grupo próprio no menu lateral.
export const ADMIN_WHATSAPP_ITENS = itensDoMenu([
  ["whatsapp", "Atendimento"],
  ["whatsapp-crm", "Clientes"],
  ["whatsapp-desempenho", "Desempenho"],
  ["whatsapp-oportunidades", "Oportunidades"],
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

// Grupo Fiscal (etapa 1 da reorganização do menu): telas fiscais da loja, com
// os mesmos ids de antes.
export const ADMIN_FISCAL_ITENS = itensDoMenu([
  ["painel-fiscal", "Painel Fiscal"],
  ["monitor-sefaz", "Monitor SEFAZ"],
  ["atualizacoes-fiscais", "Atualizações fiscais"],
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

/* ------------------------------------------------------------------ */
/* Decisão de acesso: permissão funcional E módulo do plano            */
/* ------------------------------------------------------------------ */

// Permissão funcional: quem tem "kitchen" no cargo ou é administrador (telas
// externas do admin, ver telasExternasAdmin.js). O plano continua valendo; só
// o super admin tem bypass de plano.
export const temPermissaoFuncionalCozinha = (user) => podeAbrirTela(user, ADMIN_COZINHA_NAV.id);

// Reúne o que o plano precisa saber da empresa em foco.
export function montarContextoPlanoCozinha(
  user,
  { lojaContexto = null, assinaturas = [], planos = [], planoModulos = [], liberacoes = [] } = {},
) {
  const isSuperAdmin = Boolean(user?.superAdmin);
  // O super admin não tem loja própria: vale a empresa que ele colocou em foco.
  const lojaDoFoco = isSuperAdmin ? lojaContexto : null;
  const lojaId = user?.lojaId ?? lojaDoFoco;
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

// Monta a decisão; as três marcas de "pode" andam sempre juntas.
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

// Regra única de acesso (permissão funcional E módulo do plano), usada por
// o menu, a CommandPalette, a URL direta e o render.
export function decidirAcessoCozinhaAdmin(user, planoCtx = {}) {
  const moduloId = ADMIN_COZINHA_NAV.id;
  const semPermissao = !temPermissaoFuncionalCozinha(user);
  if (semPermissao) return decisaoCozinha(ACESSO_COZINHA.NEGADO_PERMISSAO, "Sem permissão");
  if (canAccessModule(moduloId, planoCtx)) return decisaoCozinha(ACESSO_COZINHA.PERMITIDO, null);
  const { titulo, descricao } = getBlockedModuleMessage(moduloId, planoCtx.liberacoes);
  return decisaoCozinha(ACESSO_COZINHA.BLOQUEADO_PLANO, titulo, { descricao });
}

// Executa a navegação. Nenhum callback de estado da Cozinha (setor ou abertura
// do painel) dispara se a decisão não for permitida; nesse caso só o aviso
// correspondente ao motivo é chamado.
export function executarNavegacaoCozinha(veredito, acoes = {}) {
  if (veredito?.permitido) {
    acoes.setSetor?.(acoes.setorId ?? null);
    acoes.abrirPainel?.();
    return {
      navegou: true,
      setorAtualizado: true,
      estado: ACESSO_COZINHA.PERMITIDO,
    };
  }

  const estado = veredito?.estado;
  if (estado === ACESSO_COZINHA.NEGADO_PERMISSAO) acoes.onSemPermissao?.(veredito);
  else if (estado === ACESSO_COZINHA.BLOQUEADO_PLANO) acoes.onBloqueadoPlano?.(veredito);
  return {
    navegou: false,
    setorAtualizado: false,
    estado: estado ?? ACESSO_COZINHA.NEGADO_PERMISSAO,
  };
}

// Reaproveita a decisão do menu e da CommandPalette; só a Cozinha usa este caminho.
export function aoAcionarCozinhaAdmin(user, planoCtx, acoes = {}) {
  const veredito = decidirAcessoCozinhaAdmin(user, planoCtx);
  return executarNavegacaoCozinha(veredito, acoes);
}

/* ------------------------------------------------------------------ */
/* URL /admin/cozinha                                                  */
/* ------------------------------------------------------------------ */

// Setor vindo da URL: número quando der para converter, senão o texto original.
export function parseSetorIdCozinha(search) {
  const bruto = new URLSearchParams(search || "").get("setorId");
  if (!bruto) return null;
  return Number.isNaN(Number(bruto)) ? bruto : Number(bruto);
}

export function rotaAdminCozinha(setorId) {
  return setorId == null ? ADMIN_COZINHA_NAV.rota : `${ADMIN_COZINHA_NAV.rota}?setorId=${setorId}`;
}

// Resolve a URL /admin/cozinha nas duas dimensões (permissão e plano). Não
// aplica setState: quem chama decide o que fazer a partir de `acao`.
export function resolverRotaAdminCozinha(parametros = {}) {
  const { user, search, planoCtx, temAcessoAdmin = false } = parametros;
  const veredito = decidirAcessoCozinhaAdmin(user, planoCtx);
  if (veredito.permitido) return { acao: "abrir", setor: parseSetorIdCozinha(search), decisao: veredito };

  const bloqueadoPeloPlano = veredito.estado === ACESSO_COZINHA.BLOQUEADO_PLANO;
  const acaoDoBloqueio = temAcessoAdmin ? "admin_bloqueado" : "painel_bloqueado";
  return { acao: bloqueadoPeloPlano ? acaoDoBloqueio : "fallback", setor: null, decisao: veredito };
}

/* ------------------------------------------------------------------ */
/* Busca rápida (Ctrl+K) e menu                                        */
/* ------------------------------------------------------------------ */

// Busca rápida: sem diferenciar maiúsculas, olha o rótulo e o grupo da tela.
export function filtrarBuscaTelas(sections, q) {
  const termo = String(q || "").trim().toLowerCase();
  const telas = Array.isArray(sections) ? sections : [];
  const casa = (texto) => String(texto || "").toLowerCase().includes(termo);
  return termo ? telas.filter((tela) => casa(tela.label) || casa(tela.grupo)) : telas;
}

// Lista plana de telas para a busca; a Cozinha sai marcada como bloqueada
// quando o plano da empresa não a inclui.
export function montarSecoesBuscaAdmin(menu, opcoes = {}) {
  const { user, planoCtx } = opcoes;
  // Sem usuário não há o que marcar como bloqueado.
  const cozinhaBloqueada = user
    ? decidirAcessoCozinhaAdmin(user, planoCtx).estado === ACESSO_COZINHA.BLOQUEADO_PLANO
    : false;
  const secaoDe = (grupo) => ({ id, label }) => ({ id, label, grupo, blocked: id === ADMIN_COZINHA_NAV.id && cozinhaBloqueada });

  return (menu || []).flatMap(({ grupo, itens }) => (itens || []).map(secaoDe(grupo)));
}

export function itensCozinhaDoMenu(menu) {
  const todosOsItens = (menu || []).flatMap((grupo) => grupo.itens || []);
  return todosOsItens.filter(({ id, label }) => id === ADMIN_COZINHA_NAV.id || /^cozinha$/i.test(label || ""));
}

// Menu enxuto percorrido pelos testes: apenas os grupos relevantes, em ordem.
export function menuAdminRelevanteParaTeste() {
  const grupos = new Map([
    ["Visão Geral", ADMIN_VISAO_GERAL_ITENS],
    ["WhatsApp", ADMIN_WHATSAPP_ITENS],
    [ADMIN_COZINHA_NAV.grupo, ADMIN_OPERACAO_ITENS],
    ["Gestão", ADMIN_GESTAO_ITENS],
    ["Fiscal", ADMIN_FISCAL_ITENS],
  ]);
  return Array.from(grupos, ([grupo, itens]) => ({ grupo, itens }));
}

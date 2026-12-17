import { ADMIN_COZINHA_NAV } from "./adminCozinhaNav.js";
import { idRelatorioPorSlug, RELATORIOS_NAV, rotaRelatorioPorId } from "./relatoriosNav.js";

// Regras do histórico do app (botão Voltar, F5, deep-link e navegação interna).
// Tudo aqui é decisão pura; só aplicarEscritaHistorico mexe na History API.

const STATE_APP = { ppApp: true };

/** Base inerte para `new URL` — nunca é a origem real do app. */
const ORIGEM_INERTE = "https://pp.invalid";

/** Clique no NotificationBell — navegação interna já validada pelo App, sem popstate sintético. */
export const EVENTO_NAVEGAR_INTERNA = "pp-navegar-interna";

/**
 * Seções administrativas reais do menu (AdminView). Não aceitar qualquer
 * coisa que comece com /admin. "kitchen" NÃO entra aqui — a Cozinha é
 * /admin/cozinha, tratada à parte.
 */
export const SECOES_ADMIN_RECONHECIDAS = Object.freeze([
  "dashboard", "copiloto", "relatorios",
  "mesas", "comandas-gestao", "comandas", "chamados", "whatsapp", "whatsapp-crm", "whatsapp-captacao", "whatsapp-agente", "whatsapp-config", "setores",
  "setor-impressoras", "impressoes", "operacaomobile", "acessosop",
  "products", "categorias", "painel-fiscal", "monitor-sefaz", "notas-fiscais", "vendas-sem-nota", "cancelamento-nfce", "cancelamento-nfe", "xmls-fiscais", "dados-fiscais-empresa", "emissao-fiscal", "tributos-ibpt", "testes-fiscais", "como-funciona-fiscal", "fiscal", "config-fiscal", "promocoes",
  "cupons", "crm", "fidelidade", "cardapioqr", "cardapioext", "entregadores", "ifood",
  "financeiro", "lancamentos", "contas-receber", "contas-pagar", "convenio",
  "caixa", "pagamento", "fiscal-caixa",
  "config", "plano", "minhaempresa", "versoes",
  "users", "cargos", "access", "link", "controle-acessos",
  "audiencia-landing", "auditoria",
  "lojas", "central-fiscal", "licencas", "ambientes", "manutencao", "atualizar-producao", "monitoramento-banco", "integracoes",
]);

const SECOES_ADMIN = new Set(SECOES_ADMIN_RECONHECIDAS);

/** Query permitida por pathname canônico: [chave, formato aceito]. O resto é removido. */
const DESTAQUE = ["destacar", /^[A-Za-z0-9._-]{1,80}$/];
const QUERY_PERMITIDA = new Map([
  ["/admin/cozinha", ["setorId", /^\d{1,10}$/]],
  ["/operacional/pedidos", DESTAQUE],
  ["/operacional/caixa", DESTAQUE],
  ["/operacional/cozinha", DESTAQUE],
  ["/operacional/bar", DESTAQUE],
]);

/** Pathnames fixos (correspondência exata) e a classe de cada um. */
const ROTAS_FIXAS = new Map([
  ["/admin", { tipo: "admin_raiz" }],
  ["/admin/", { tipo: "admin_raiz" }],
  [ADMIN_COZINHA_NAV.rota, { tipo: "admin_cozinha" }],
  ["/operacional", { tipo: "operacional", sub: "central" }],
  ["/operacional/", { tipo: "operacional", sub: "central" }],
  ["/app", { tipo: "app_raiz" }],
  ["/app/", { tipo: "app_raiz" }],
]);

export function ehRotaLogin(pathname) {
  return pathname === "/login";
}

export function ehRotaRaiz(pathname) {
  return pathname === "/" || pathname === "";
}

export function ehRotaProtegida(pathname) {
  return /^\/(admin|app|operacional)(\/|$)/.test(pathname || "");
}

export function parseRota(rota) {
  const texto = String(rota || "");
  const corte = texto.indexOf("?");
  const fim = corte === -1 ? texto.length : corte;
  return { pathname: texto.slice(0, fim) || "/", search: texto.slice(fim) };
}

export function juntarPath(pathname, search = "") {
  const base = pathname || "";
  if (!search || search === "?") return base;
  const separador = search.startsWith("?") ? "" : "?";
  return `${base}${separador}${search}`;
}

function rotaDoRelatorio(id) {
  return rotaRelatorioPorId(id) || RELATORIOS_NAV.geral.path;
}

/**
 * Espelha a tela interna na URL. `opmobileTab` só altera o subpath de
 * /operacional. `relatorioSub` (5º argumento, opcional) só vale quando
 * section === "relatorios"; id desconhecido nunca gera path arbitrário —
 * cai para a Visão geral (/admin/relatorios).
 */
export function rotaDoEstado(tab, section, setorId, opmobileTab, relatorioSub) {
  switch (tab) {
    case "admin":
      if (section === "relatorios" && relatorioSub) return rotaDoRelatorio(relatorioSub);
      return `/admin/${section || "dashboard"}`;
    case "kitchen":
      return `${ADMIN_COZINHA_NAV.rota}${setorId != null ? `?setorId=${setorId}` : ""}`;
    case "panel":
      return "/app/painel";
    case "cashier":
      return "/app/caixa";
    case "tablet":
      return "/app/tablet";
    case "opmobile":
      return opmobileTab && opmobileTab !== "central" ? `/operacional/${opmobileTab}` : "/operacional";
    default:
      return "/login";
  }
}

/**
 * Rota autenticada segura para o perfil (pouso de abaInicialDoUsuario).
 * Admin sempre cai em /admin/dashboard — nunca numa seção residual.
 */
export function pathRotaSegura(tabInicial, { section = "dashboard", setorId = null, opmobileTab = null } = {}) {
  if (tabInicial === "admin") return rotaDoEstado("admin", "dashboard");
  return rotaDoEstado(tabInicial, section, setorId, opmobileTab);
}

/**
 * Classifica um pathname autenticado já isolado (sem query).
 * Exige correspondência EXATA — segmentos extras não são engolidos.
 *
 * Política /app e /app/ (app_raiz): no aplicarRota do App, mapear para a
 * rota inicial segura do perfil, aplicar essa tela e replaceState.
 * Motivo: /admin e /admin/ já pousam no dashboard; /operacional pousa na
 * central. /app não é tela concreta. Não manter a tela anterior (isso
 * deixaria URL /app com Cozinha, ou home com tela anterior).
 */
export function classificarPathname(pathname) {
  const desconhecida = { tipo: "desconhecida" };
  if (typeof pathname !== "string" || !pathname) return desconhecida;
  if (pathname.includes("//") || pathname.includes("..")) return desconhecida;

  const fixa = ROTAS_FIXAS.get(pathname);
  if (fixa) return { ...fixa };

  const relatorio = pathname.match(/^\/admin\/relatorios\/([a-z0-9-]+)$/);
  if (relatorio) {
    const id = idRelatorioPorSlug(relatorio[1]);
    return id ? { tipo: "admin", secao: "relatorios", sub: id } : desconhecida;
  }

  const secao = pathname.match(/^\/admin\/([a-z0-9-]+)$/)?.[1];
  if (secao && SECOES_ADMIN.has(secao)) return { tipo: "admin", secao };

  const sub = pathname.match(/^\/operacional\/(pedidos|cozinha|bar|caixa|entregas)$/)?.[1];
  if (sub) return { tipo: "operacional", sub };

  const seg = pathname.match(/^\/app\/(painel|caixa|tablet|operacao)$/)?.[1];
  if (seg) return { tipo: "app", seg };

  return desconhecida;
}

/** Path oficial de cada classe; null quando a classe não é uma tela concreta. */
function pathCanonico({ tipo, secao, sub, seg }) {
  switch (tipo) {
    case "admin_raiz":
      return "/admin/dashboard";
    case "admin_cozinha":
      return ADMIN_COZINHA_NAV.rota;
    case "admin":
      return secao === "relatorios" && sub ? rotaDoRelatorio(sub) : `/admin/${secao}`;
    case "operacional":
      return sub === "central" ? "/operacional" : `/operacional/${sub}`;
    case "app":
      return seg === "operacao" ? "/operacional" : `/app/${seg}`;
    default:
      return null;
  }
}

function queryPermitida(canonico, params) {
  const regra = QUERY_PERMITIDA.get(canonico);
  if (!regra) return "";
  const [chave, formato] = regra;
  const valor = params.get(chave);
  if (valor == null || !formato.test(valor)) return "";
  return `?${new URLSearchParams({ [chave]: valor })}`;
}

/**
 * Valida e canonicaliza uma rota de navegação interna (pp-navegar-interna).
 * Aceita somente string; trim; uma única / inicial; allowlist de pathnames
 * autenticados. Rejeita absoluta, protocol-relative, javascript/data/blob,
 * públicas, desconhecidas e segmentos extras. Query inesperada é removida;
 * destacar/setorId só entram se o formato for válido.
 *
 * @returns {string|null} path canônico ou null
 */
export function validarRotaNavegacaoInterna(rota) {
  if (typeof rota !== "string") return null;
  const limpa = rota.trim();
  // A barra inicial única já exclui qualquer protocolo explícito e "//host".
  if (!limpa.startsWith("/") || limpa.startsWith("//")) return null;
  if (/[\s\\#]/.test(limpa)) return null;

  let url;
  try {
    url = new URL(limpa, ORIGEM_INERTE);
  } catch {
    return null;
  }
  const { pathname } = parseRota(limpa);
  // Se o parser de URL mudou o caminho (".", "..", caracteres codificados), recusa.
  if (url.origin !== ORIGEM_INERTE || url.pathname !== pathname) return null;

  // A allowlist abaixo barra o resto: públicas, "//", "..", "%" e desconhecidas.
  const canonico = pathCanonico(classificarPathname(pathname));
  if (!canonico) return null;
  return juntarPath(canonico, queryPermitida(canonico, url.searchParams));
}

/** Resultado "fica na tela atual", usando o path que está de fato renderizado. */
function manterTelaAtual(atual, pathSolicitado) {
  return {
    aceita: false,
    path: atual,
    manterTela: true,
    aplicarRotaSegura: false,
    repararUrl: atual !== pathSolicitado,
  };
}

function cairNaRotaSegura(path) {
  return { aceita: false, path, manterTela: false, aplicarRotaSegura: true, repararUrl: true };
}

/**
 * Interpreta o retorno de aplicarRota. Quando manterTela é true, NÃO usa a
 * URL solicitada: devolve o path da tela atualmente renderizada (replace).
 * Se esse path não for determinável com segurança, pede aplicar a rota
 * segura do perfil (e só então gravar essa URL).
 */
export function resolverResultadoAplicarRota({
  resultado,
  pathSolicitado,
  pathAtualEfetivo,
  rotaSegura,
} = {}) {
  const r = resultado || {};
  if (!r.manterTela && typeof r.path === "string" && r.path) {
    return {
      aceita: !!r.aceita,
      path: r.path,
      manterTela: false,
      aplicarRotaSegura: false,
      repararUrl: r.path !== pathSolicitado,
      bloqueadaPlano: !!r.bloqueadaPlano,
    };
  }
  const atual = validarRotaNavegacaoInterna(pathAtualEfetivo);
  if (atual) return manterTelaAtual(atual, pathSolicitado);
  // Com manterTela só serve rota segura em texto; sem ele, qualquer valor preenchido.
  const segura = r.manterTela
    ? (typeof rotaSegura === "string" && rotaSegura ? rotaSegura : null)
    : (rotaSegura || null);
  return cairNaRotaSegura(segura);
}

/**
 * Como gravar a URL quando o estado autenticado muda.
 * - primeiraSync: substitui /login (ou a URL atual) pela primeira rota autenticada;
 *   NÃO empilha. F5 na mesma URL é noop — não duplica a entrada.
 * - popstate: noop (o browser já moveu o ponteiro; correção sai de decidirCorrecaoUrlAposRota).
 * - demais mudanças de path: push (navegação normal Dashboard → Cozinha).
 */
export function decidirEscritaHistorico({ pathAtual, pathNovo, primeiraSync = false, veioDePopstate = false } = {}) {
  if (veioDePopstate || !pathNovo || pathNovo === pathAtual) return { metodo: "noop" };
  return { metodo: primeiraSync ? "replace" : "push", path: pathNovo };
}

/**
 * URL solicitada divergiu da tela efetiva (permissão, plano, perfil, deep-link).
 * Sempre replace — nunca push — para não empilhar a rota negada nem loopar.
 */
export function decidirCorrecaoUrlAposRota({ pathSolicitado, pathEfetivo } = {}) {
  if (!pathEfetivo || pathSolicitado === pathEfetivo) return { metodo: "noop" };
  return { metodo: "replace", path: pathEfetivo };
}

/** Voltar/Avançar nunca encerra nem descarta a sessão. */
function popstate(acao, aplicarRota, metodo, extra) {
  return { acao, encerrarSessao: false, preservarSessao: true, aplicarRota, metodo, ...extra };
}

/**
 * Decisão de popstate. Nunca encerra sessão só porque o usuário voltou.
 * /login ou "/" com sessão ativa → replace para a rota segura (sem nova entrada).
 * Rota protegida → aplicar a URL já visitada (correção de negativa é replace depois).
 * Outra rota pública → ignorar (não captura o Voltar globalmente).
 */
export function decidirPopstate({ pathname, search = "", autenticado, rotaSegura } = {}) {
  if (!autenticado) return popstate("forcar_login", false, "replace", { path: "/login" });
  if (ehRotaLogin(pathname) || ehRotaRaiz(pathname)) {
    return popstate("restaurar_rota_segura", true, "replace", { path: rotaSegura || "/admin/dashboard" });
  }
  if (ehRotaProtegida(pathname)) return popstate("aplicar_rota", true, "noop", { pathname, search });
  return popstate("ignorar", false, "noop", { pathname, search });
}

export function aplicarEscritaHistorico(historyApi, decisao, state = STATE_APP) {
  if (!historyApi || !decisao || !decisao.path) return;
  if (decisao.metodo === "replace") historyApi.replaceState(state, "", decisao.path);
  else if (decisao.metodo === "push") historyApi.pushState(state, "", decisao.path);
}

/** Corrige a URL (sempre replace) para a tela que ficou de fato. */
function corrigirUrl(historyApi, pathSolicitado, pathEfetivo) {
  const correcao = decidirCorrecaoUrlAposRota({ pathSolicitado, pathEfetivo });
  aplicarEscritaHistorico(historyApi, correcao);
  return correcao;
}

/** Chama o aplicarRota do App; sem função ou sem resposta, a tela atual fica. */
function pedirTela(aplicarRota, pathname, search) {
  const resposta = typeof aplicarRota === "function" ? aplicarRota(pathname, search) : null;
  return resposta || { aceita: false, path: null, manterTela: true };
}

/** Aplica a tela segura do perfil (se o App souber) e devolve o path que valeu. */
function pousarNaSegura(aplicarRotaSegura, pathReserva) {
  const aplicado = typeof aplicarRotaSegura === "function" ? aplicarRotaSegura() : null;
  return aplicado || pathReserva;
}

/**
 * Aplica a decisão de popstate na History API + callback de tela.
 * Nunca usa pushState. Nunca pede logout.
 *
 * manterTela: replace para o pathAtualEfetivo (tela que permaneceu).
 * /app e /app/: o aplicarRota do App aplica a rota segura (Policy A) e
 * este executor só corrige a URL por replace.
 */
export function executarPopstate({
  historyApi,
  pathname,
  search = "",
  autenticado,
  rotaSegura,
  aplicarRota,
  pathAtualEfetivo,
  aplicarRotaSegura,
} = {}) {
  const decisao = decidirPopstate({ pathname, search, autenticado, rotaSegura });
  if (decisao.acao === "ignorar") return { ...decisao, aplicado: false };
  if (decisao.acao === "forcar_login") {
    aplicarEscritaHistorico(historyApi, decisao);
    return { ...decisao, aplicado: true };
  }

  let alvo = { pathname, search };
  let resultado;
  if (decisao.acao === "restaurar_rota_segura") {
    aplicarEscritaHistorico(historyApi, decisao);
    alvo = parseRota(decisao.path);
    // Sem aplicarRota, a própria rota segura conta como aceita.
    resultado = typeof aplicarRota === "function"
      ? pedirTela(aplicarRota, alvo.pathname, alvo.search)
      : { aceita: true, path: decisao.path };
  } else {
    resultado = pedirTela(aplicarRota, pathname, search);
  }

  const pathSolicitado = juntarPath(alvo.pathname, alvo.search);
  const resolvido = resolverResultadoAplicarRota({ resultado, pathSolicitado, pathAtualEfetivo, rotaSegura });
  const path = resolvido.aplicarRotaSegura
    ? pousarNaSegura(aplicarRotaSegura, resolvido.path)
    : resolvido.path;
  const correcao = corrigirUrl(historyApi, pathSolicitado, path);
  return { ...decisao, resultado, resolvido, correcao, path, aplicado: true };
}

/**
 * NotificationBell: destino permitido gera push normal; destino negado nunca
 * grava a URL protegida — espelha só a rota segura (push se a tela mudou).
 */
export function decidirNavegacaoNotificacao({ rotaAtual, rotaDestino, destinoAceito, rotaSegura } = {}) {
  return decidirEscritaHistorico({ pathAtual: rotaAtual, pathNovo: destinoAceito ? rotaDestino : rotaSegura });
}

/**
 * Adaptador do listener pp-navegar-interna. Valida o payload (qualquer
 * script da página pode emitir o CustomEvent), chama aplicarRota só se a
 * rota for canônica, e alinha History API à tela efetiva.
 *
 * Inválido: nenhuma chamada a aplicarRota, nenhum push/replace, nenhum logout.
 */
export function processarNavegacaoInterna({
  rotaBruta,
  historyApi,
  pathAtual,
  pathAtualEfetivo,
  rotaSegura,
  aplicarRota,
  aplicarRotaSegura,
} = {}) {
  const rota = validarRotaNavegacaoInterna(rotaBruta);
  if (!rota) {
    return {
      aceito: false,
      aplicarRotaChamada: false,
      manterTela: false,
      path: null,
      metodo: "noop",
      encerrarSessao: false,
    };
  }

  const { pathname, search } = parseRota(rota);
  const resultado = pedirTela(aplicarRota, pathname, search);
  const resolvido = resolverResultadoAplicarRota({ resultado, pathSolicitado: rota, pathAtualEfetivo, rotaSegura });
  const base = { aceito: true, aplicarRotaChamada: true, manterTela: resolvido.manterTela, encerrarSessao: false };

  if (resolvido.manterTela) {
    const correcao = corrigirUrl(historyApi, pathAtual, resolvido.path);
    return { ...base, path: resolvido.path, metodo: correcao.metodo, correcao, resolvido };
  }
  if (resolvido.aplicarRotaSegura) {
    const path = pousarNaSegura(aplicarRotaSegura, resolvido.path);
    const correcao = corrigirUrl(historyApi, pathAtual, path);
    return { ...base, aplicarRotaSegura: true, path, metodo: correcao.metodo, correcao };
  }
  // Aceito ou não, a URL passa a espelhar o path que o App devolveu.
  const decisao = decidirEscritaHistorico({ pathAtual, pathNovo: resolvido.path });
  aplicarEscritaHistorico(historyApi, decisao);
  return { ...base, path: resolvido.path, metodo: decisao.metodo, decisao, resolvido };
}

export function solicitarNavegacaoInterna(rota) {
  const canonica = validarRotaNavegacaoInterna(rota);
  if (canonica && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVENTO_NAVEGAR_INTERNA, { detail: { rota: canonica } }));
  }
  return canonica;
}

export function decidirHistoricoLogout(pathAtual) {
  if (pathAtual === "/login") return { metodo: "noop" };
  return { metodo: "replace", path: "/login" };
}

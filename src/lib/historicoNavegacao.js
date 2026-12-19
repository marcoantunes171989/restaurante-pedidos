import { ADMIN_COZINHA_NAV } from "./adminCozinhaNav.js";
import { idRelatorioPorSlug, RELATORIOS_NAV, rotaRelatorioPorId } from "./relatoriosNav.js";

// Regras sobre o endereço do app: botão Voltar, F5, deep-link e navegação
// interna. São quase todas funções puras; apenas aplicarEscritaHistorico
// escreve de fato na History API.

const ESTADO_HISTORICO = { ppApp: true };

// Origem fictícia que serve só para o `new URL` entender caminhos relativos.
const ORIGEM_FICTICIA = "https://pp.invalid";

/** Evento disparado pelo sino de notificações para navegar sem depender do popstate. */
export const EVENTO_NAVEGAR_INTERNA = "pp-navegar-interna";

// Seções do painel administrativo, separadas por assunto apenas para leitura.
const GRUPOS_SECOES_ADMIN = {
  atendimento: [
    "dashboard", "copiloto", "relatorios", "mesas", "comandas-gestao", "comandas", "chamados",
    "whatsapp", "whatsapp-crm", "whatsapp-captacao", "whatsapp-agente", "whatsapp-config",
  ],
  operacao: [
    "setores", "setor-impressoras", "impressoes", "operacaomobile", "acessosop", "products", "categorias",
  ],
  fiscal: [
    "painel-fiscal", "monitor-sefaz", "notas-fiscais", "vendas-sem-nota", "cancelamento-nfce", "cancelamento-nfe",
    "xmls-fiscais", "dados-fiscais-empresa", "emissao-fiscal", "tributos-ibpt", "testes-fiscais",
    "como-funciona-fiscal", "fiscal", "config-fiscal",
  ],
  comercial: [
    "promocoes", "cupons", "crm", "fidelidade", "cardapioqr", "cardapioext", "entregadores", "ifood",
  ],
  financeiro: [
    "financeiro", "lancamentos", "contas-receber", "contas-pagar", "convenio", "caixa", "pagamento", "fiscal-caixa",
  ],
  conta: [
    "config", "plano", "minhaempresa", "versoes", "users", "cargos", "access", "link",
    "controle-acessos", "audiencia-landing", "auditoria",
  ],
  plataforma: [
    "lojas", "central-fiscal", "licencas", "ambientes", "manutencao", "atualizar-producao",
    "monitoramento-banco", "integracoes",
  ],
};

/**
 * Seções do painel administrativo que existem no menu. Um /admin/qualquer-coisa
 * só é aceito se constar aqui. A Cozinha não entra: ela tem rota própria
 * (/admin/cozinha).
 */
export const SECOES_ADMIN_RECONHECIDAS = Object.freeze(Object.values(GRUPOS_SECOES_ADMIN).flat());

const SECOES_ADMIN_VALIDAS = new Set(SECOES_ADMIN_RECONHECIDAS);

// Para cada caminho canônico, o único parâmetro de busca aceito: [nome, formato].
// Todo o resto da busca é descartado.
const PARAMETRO_DESTACAR = ["destacar", /^[A-Za-z0-9._-]{1,80}$/];
const PARAMETRO_POR_CAMINHO = new Map([
  ["/admin/cozinha", ["setorId", /^\d{1,10}$/]],
  ["/operacional/pedidos", PARAMETRO_DESTACAR],
  ["/operacional/caixa", PARAMETRO_DESTACAR],
  ["/operacional/cozinha", PARAMETRO_DESTACAR],
  ["/operacional/bar", PARAMETRO_DESTACAR],
]);

// Caminhos válidos somente quando escritos exatamente assim.
const CLASSE_DE_CAMINHO_EXATO = new Map([
  ["/admin", { tipo: "admin_raiz" }],
  ["/admin/", { tipo: "admin_raiz" }],
  [ADMIN_COZINHA_NAV.rota, { tipo: "admin_cozinha" }],
  ["/operacional", { tipo: "operacional", sub: "central" }],
  ["/operacional/", { tipo: "operacional", sub: "central" }],
  ["/app", { tipo: "app_raiz" }],
  ["/app/", { tipo: "app_raiz" }],
]);

// Telas que ocupam uma rota inteira, sem subcaminho.
const ROTA_DE_TELA_UNICA = { panel: "/app/painel", cashier: "/app/caixa", tablet: "/app/tablet" };

export const ehRotaLogin = (pathname) => pathname === "/login";

export const ehRotaRaiz = (pathname) => pathname === "/" || pathname === "";

export const ehRotaProtegida = (pathname) => /^\/(admin|app|operacional)(\/|$)/.test(pathname || "");

/** Divide "caminho?busca" em { pathname, search }; a busca conserva o "?". */
export function parseRota(rota) {
  const texto = String(rota || "");
  const indiceInterrogacao = texto.indexOf("?");
  if (indiceInterrogacao === -1) return { pathname: texto || "/", search: "" };
  return {
    pathname: texto.slice(0, indiceInterrogacao) || "/",
    search: texto.slice(indiceInterrogacao),
  };
}

/** Junta caminho e busca; aceita busca sem "?" e um "?" isolado. */
export function juntarPath(pathname, search = "") {
  const caminho = pathname || "";
  if (!search || search === "?") return caminho;
  return search.startsWith("?") ? caminho + search : `${caminho}?${search}`;
}

function caminhoDoRelatorio(id) {
  return rotaRelatorioPorId(id) || RELATORIOS_NAV.geral.path;
}

/**
 * Transforma a tela exibida em caminho de URL. Só a aba do celular mexe no
 * subcaminho de /operacional. O relatório (5º argumento) só vale na seção
 * "relatorios"; id desconhecido cai na Visão geral, sem inventar caminho.
 */
export function rotaDoEstado(tab, section, setorId, opmobileTab, relatorioSub) {
  switch (tab) {
    case "admin":
      if (section === "relatorios" && relatorioSub) return caminhoDoRelatorio(relatorioSub);
      return "/admin/" + (section || "dashboard");
    case "kitchen":
      return ADMIN_COZINHA_NAV.rota + (setorId == null ? "" : "?setorId=" + setorId);
    case "opmobile":
      return opmobileTab && opmobileTab !== "central" ? "/operacional/" + opmobileTab : "/operacional";
    default:
      return ROTA_DE_TELA_UNICA[tab] ?? "/login";
  }
}

/**
 * Rota para abrir logo após o login. Administrador sempre começa no
 * dashboard, nunca numa seção herdada de sessão anterior.
 */
export function pathRotaSegura(tabInicial, { section = "dashboard", setorId = null, opmobileTab = null } = {}) {
  if (tabInicial === "admin") return rotaDoEstado("admin", "dashboard");
  return rotaDoEstado(tabInicial, section, setorId, opmobileTab);
}

/**
 * Descobre a que tela pertence um caminho autenticado (sem a busca). Só vale
 * correspondência exata: segmentos extras são recusados.
 *
 * /app e /app/ viram "app_raiz", que não é uma tela. Quem chama deve abrir a
 * rota segura do perfil e trocar a URL por replace, em vez de manter a tela
 * anterior com um endereço que não combina com ela.
 */
export function classificarPathname(pathname) {
  const desconhecida = { tipo: "desconhecida" };
  if (typeof pathname !== "string" || pathname === "") return desconhecida;
  if (pathname.includes("//") || pathname.includes("..")) return desconhecida;

  const classeExata = CLASSE_DE_CAMINHO_EXATO.get(pathname);
  if (classeExata) return { ...classeExata };

  const relatorio = /^\/admin\/relatorios\/([a-z0-9-]+)$/.exec(pathname);
  if (relatorio) {
    const id = idRelatorioPorSlug(relatorio[1]);
    return id ? { tipo: "admin", secao: "relatorios", sub: id } : desconhecida;
  }

  const admin = /^\/admin\/([a-z0-9-]+)$/.exec(pathname);
  if (admin && SECOES_ADMIN_VALIDAS.has(admin[1])) {
    return { tipo: "admin", secao: admin[1] };
  }

  const operacional = /^\/operacional\/(pedidos|cozinha|bar|caixa|entregas)$/.exec(pathname);
  if (operacional) return { tipo: "operacional", sub: operacional[1] };

  const app = /^\/app\/(painel|caixa|tablet|operacao)$/.exec(pathname);
  if (app) return { tipo: "app", seg: app[1] };

  return desconhecida;
}

/** Caminho oficial de uma classe; null quando ela não corresponde a uma tela concreta. */
function caminhoOficial({ tipo, secao, sub, seg }) {
  switch (tipo) {
    case "admin_raiz":
      return "/admin/dashboard";
    case "admin_cozinha":
      return ADMIN_COZINHA_NAV.rota;
    case "admin":
      return secao === "relatorios" && sub ? caminhoDoRelatorio(sub) : "/admin/" + secao;
    case "operacional":
      return sub === "central" ? "/operacional" : "/operacional/" + sub;
    case "app":
      return seg === "operacao" ? "/operacional" : "/app/" + seg;
    default:
      return null;
  }
}

function buscaPermitida(caminho, parametros) {
  const regra = PARAMETRO_POR_CAMINHO.get(caminho);
  if (!regra) return "";
  const [nome, formato] = regra;
  const valor = parametros.get(nome);
  if (valor == null || !formato.test(valor)) return "";
  return "?" + new URLSearchParams({ [nome]: valor });
}

/** Interpreta o texto como URL sobre a origem fictícia; null se não for uma URL válida. */
function lerEnderecoRelativo(texto) {
  try {
    return new URL(texto, ORIGEM_FICTICIA);
  } catch {
    return null;
  }
}

/**
 * Valida a rota recebida pelo evento pp-navegar-interna e devolve sua forma
 * canônica, ou null. Só passa texto iniciado por uma única "/" cujo caminho
 * seja de tela autenticada conhecida; endereço absoluto, "//host",
 * javascript:, data:, telas públicas e desconhecidas são recusados. Da busca
 * restam apenas destacar e setorId, e somente no formato válido.
 */
export function validarRotaNavegacaoInterna(rota) {
  if (typeof rota !== "string") return null;
  const texto = rota.trim();
  // Uma barra inicial única já barra protocolo explícito e "//host".
  if (!texto.startsWith("/") || texto.startsWith("//")) return null;
  if (/[\s\\#]/.test(texto)) return null;

  const endereco = lerEnderecoRelativo(texto);
  if (!endereco) return null;
  const { pathname } = parseRota(texto);
  // Se o parser de URL mexeu no caminho (".", "..", codificações), recusa.
  if (endereco.origin !== ORIGEM_FICTICIA || endereco.pathname !== pathname) return null;

  const oficial = caminhoOficial(classificarPathname(pathname));
  if (!oficial) return null;
  return juntarPath(oficial, buscaPermitida(oficial, endereco.searchParams));
}

/** Pedido recusado: a tela aberta permanece (a URL só é trocada se diferir da pedida). */
function ficarNaTelaAtual(atual, solicitado) {
  return {
    aceita: false,
    path: atual,
    manterTela: true,
    aplicarRotaSegura: false,
    repararUrl: atual !== solicitado,
  };
}

/** Sem tela confiável para manter: segue para a rota segura do perfil e corrige a URL. */
function irParaRotaSegura(path) {
  return { aceita: false, path, manterTela: false, aplicarRotaSegura: true, repararUrl: true };
}

/**
 * Lê a resposta do aplicarRota do App. Com manterTela, a URL pedida é
 * ignorada e vale o caminho da tela que continua aberta; se esse caminho não
 * for confiável, usa-se a rota segura do perfil.
 */
export function resolverResultadoAplicarRota({
  resultado,
  pathSolicitado,
  pathAtualEfetivo,
  rotaSegura,
} = {}) {
  const resposta = resultado || {};
  const trouxeCaminho = typeof resposta.path === "string" && resposta.path !== "";
  if (!resposta.manterTela && trouxeCaminho) {
    return {
      aceita: !!resposta.aceita,
      path: resposta.path,
      manterTela: false,
      aplicarRotaSegura: false,
      repararUrl: resposta.path !== pathSolicitado,
      bloqueadaPlano: !!resposta.bloqueadaPlano,
    };
  }

  const telaAtual = validarRotaNavegacaoInterna(pathAtualEfetivo);
  if (telaAtual) return ficarNaTelaAtual(telaAtual, pathSolicitado);

  // Ao manter a tela, só serve rota segura em texto; nos demais casos, qualquer valor preenchido.
  const rotaSeguraEmTexto = typeof rotaSegura === "string" && rotaSegura !== "";
  if (resposta.manterTela) return irParaRotaSegura(rotaSeguraEmTexto ? rotaSegura : null);
  return irParaRotaSegura(rotaSegura || null);
}

/**
 * Define como gravar a URL quando a tela muda:
 * - primeira sincronização: troca /login pela primeira rota autenticada
 *   (replace), sem empilhar; repetir a mesma URL no F5 não faz nada;
 * - popstate: nada a gravar, o navegador já moveu o ponteiro;
 * - demais mudanças de caminho: push (ex.: Dashboard para Cozinha).
 */
export function decidirEscritaHistorico({ pathAtual, pathNovo, primeiraSync = false, veioDePopstate = false } = {}) {
  if (veioDePopstate || !pathNovo || pathNovo === pathAtual) return { metodo: "noop" };
  return { metodo: primeiraSync ? "replace" : "push", path: pathNovo };
}

/**
 * Se a URL pedida difere da tela que prevaleceu (permissão, plano, perfil ou
 * deep-link), a correção é sempre replace, para não empilhar a rota negada.
 */
export function decidirCorrecaoUrlAposRota({ pathSolicitado, pathEfetivo } = {}) {
  if (!pathEfetivo || pathSolicitado === pathEfetivo) return { metodo: "noop" };
  return { metodo: "replace", path: pathEfetivo };
}

/** Monta a decisão de popstate; Voltar e Avançar jamais encerram a sessão. */
function montarDecisaoPopstate(acao, aplicarRota, metodo, extra) {
  return { acao, encerrarSessao: false, preservarSessao: true, aplicarRota, metodo, ...extra };
}

/**
 * Escolhe a ação de um popstate sem nunca encerrar a sessão:
 * - sem login: força /login;
 * - /login ou "/" com sessão: replace para a rota segura;
 * - rota protegida: aplica a URL visitada (eventual correção vem depois);
 * - qualquer outra rota pública: ignora, para não capturar o Voltar do site inteiro.
 */
export function decidirPopstate({ pathname, search = "", autenticado, rotaSegura } = {}) {
  if (!autenticado) return montarDecisaoPopstate("forcar_login", false, "replace", { path: "/login" });
  if (ehRotaLogin(pathname) || ehRotaRaiz(pathname)) {
    return montarDecisaoPopstate("restaurar_rota_segura", true, "replace", {
      path: rotaSegura || "/admin/dashboard",
    });
  }
  const extra = { pathname, search };
  if (ehRotaProtegida(pathname)) return montarDecisaoPopstate("aplicar_rota", true, "noop", extra);
  return montarDecisaoPopstate("ignorar", false, "noop", extra);
}

/** Escreve a decisão na History API; sem API, sem decisão ou sem caminho, nada acontece. */
export function aplicarEscritaHistorico(historyApi, decisao, state = ESTADO_HISTORICO) {
  if (!historyApi || !decisao || !decisao.path) return;
  if (decisao.metodo === "replace") historyApi.replaceState(state, "", decisao.path);
  else if (decisao.metodo === "push") historyApi.pushState(state, "", decisao.path);
}

/** Acerta a URL (sempre por replace) para a tela que de fato ficou. */
function ajustarUrl(historyApi, pathSolicitado, pathEfetivo) {
  const correcao = decidirCorrecaoUrlAposRota({ pathSolicitado, pathEfetivo });
  aplicarEscritaHistorico(historyApi, correcao);
  return correcao;
}

/** Pede a tela ao App; sem função ou sem resposta, a tela atual fica. */
function pedirTelaAoApp(aplicarRota, pathname, search) {
  const resposta = typeof aplicarRota === "function" ? aplicarRota(pathname, search) : null;
  return resposta || { aceita: false, path: null, manterTela: true };
}

/** Abre a tela segura do perfil, se o App souber fazê-lo; devolve o caminho que prevaleceu. */
function abrirTelaSegura(aplicarRotaSegura, caminhoReserva) {
  const aberto = typeof aplicarRotaSegura === "function" ? aplicarRotaSegura() : null;
  return aberto || caminhoReserva;
}

/**
 * Executa a decisão de popstate na History API e no App, sem pushState e sem
 * pedir logout.
 *
 * Se a tela permanece, a URL é corrigida (replace) para o caminho efetivo.
 * Em /app e /app/, quem abre a rota segura é o aplicarRota do App; aqui só
 * se acerta a URL.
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

  let destino = { pathname, search };
  let resultado;
  if (decisao.acao === "restaurar_rota_segura") {
    aplicarEscritaHistorico(historyApi, decisao);
    destino = parseRota(decisao.path);
    // Sem aplicarRota, a própria rota segura conta como aceita.
    resultado = typeof aplicarRota === "function"
      ? pedirTelaAoApp(aplicarRota, destino.pathname, destino.search)
      : { aceita: true, path: decisao.path };
  } else {
    resultado = pedirTelaAoApp(aplicarRota, pathname, search);
  }

  const pathSolicitado = juntarPath(destino.pathname, destino.search);
  const resolvido = resolverResultadoAplicarRota({ resultado, pathSolicitado, pathAtualEfetivo, rotaSegura });
  const path = resolvido.aplicarRotaSegura
    ? abrirTelaSegura(aplicarRotaSegura, resolvido.path)
    : resolvido.path;
  const correcao = ajustarUrl(historyApi, pathSolicitado, path);
  return { ...decisao, resultado, resolvido, correcao, path, aplicado: true };
}

/**
 * Clique no sino de notificações: destino aceito gera push comum. Destino
 * negado nunca grava a URL protegida; mostra só a rota segura (com push
 * apenas se a tela mudou).
 */
export function decidirNavegacaoNotificacao({ rotaAtual, rotaDestino, destinoAceito, rotaSegura } = {}) {
  return decidirEscritaHistorico({
    pathAtual: rotaAtual,
    pathNovo: destinoAceito ? rotaDestino : rotaSegura,
  });
}

// Desfecho de uma navegação interna recusada: nada é aplicado, gravado ou encerrado.
const NAVEGACAO_INTERNA_RECUSADA = Object.freeze({
  aceito: false,
  aplicarRotaChamada: false,
  manterTela: false,
  path: null,
  metodo: "noop",
  encerrarSessao: false,
});

/**
 * Processa o evento pp-navegar-interna. Qualquer script da página pode
 * emiti-lo, por isso o conteúdo é validado primeiro: rota inválida não chama
 * aplicarRota, não grava na History API e não encerra a sessão.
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
  if (!rota) return { ...NAVEGACAO_INTERNA_RECUSADA };

  const { pathname, search } = parseRota(rota);
  const resultado = pedirTelaAoApp(aplicarRota, pathname, search);
  const resolvido = resolverResultadoAplicarRota({ resultado, pathSolicitado: rota, pathAtualEfetivo, rotaSegura });
  const base = { aceito: true, aplicarRotaChamada: true, manterTela: resolvido.manterTela, encerrarSessao: false };

  // Desfecho 1: a tela atual continua aberta.
  if (resolvido.manterTela) {
    const correcao = ajustarUrl(historyApi, pathAtual, resolvido.path);
    return { ...base, path: resolvido.path, metodo: correcao.metodo, correcao, resolvido };
  }
  // Desfecho 2: abre-se a rota segura do perfil.
  if (resolvido.aplicarRotaSegura) {
    const path = abrirTelaSegura(aplicarRotaSegura, resolvido.path);
    const correcao = ajustarUrl(historyApi, pathAtual, path);
    return { ...base, aplicarRotaSegura: true, path, metodo: correcao.metodo, correcao };
  }
  // Desfecho 3: aceita ou não, a URL passa a refletir o caminho devolvido pelo App.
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

/** Ao sair, a URL volta para /login (sem repetir se já estiver lá). */
export function decidirHistoricoLogout(pathAtual) {
  if (pathAtual === "/login") return { metodo: "noop" };
  return { metodo: "replace", path: "/login" };
}

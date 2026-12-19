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
  const corte = texto.indexOf("?");
  const caminho = corte === -1 ? texto : texto.slice(0, corte);
  return { pathname: caminho || "/", search: corte === -1 ? "" : texto.slice(corte) };
}

/** Junta caminho e busca; aceita busca sem "?" e um "?" isolado. */
export function juntarPath(pathname, search = "") {
  const caminho = pathname || "";
  const semBusca = !search || search === "?";
  if (semBusca) return caminho;
  const buscaComMarca = search.startsWith("?") ? search : `?${search}`;
  return caminho + buscaComMarca;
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
const CAMINHO_OFICIAL_POR_TIPO = {
  admin_raiz: () => "/admin/dashboard",
  admin_cozinha: () => ADMIN_COZINHA_NAV.rota,
  admin: ({ secao, sub }) => (secao === "relatorios" && sub ? caminhoDoRelatorio(sub) : "/admin/" + secao),
  operacional: ({ sub }) => (sub === "central" ? "/operacional" : "/operacional/" + sub),
  app: ({ seg }) => (seg === "operacao" ? "/operacional" : "/app/" + seg),
};

function caminhoOficial(classe) {
  const montar = Object.hasOwn(CAMINHO_OFICIAL_POR_TIPO, classe.tipo) ? CAMINHO_OFICIAL_POR_TIPO[classe.tipo] : null;
  return montar ? montar(classe) : null;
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

/** O App respondeu com um caminho próprio e não pediu para manter a tela: vale a resposta dele. */
function seguirCaminhoDoApp(resposta, pathSolicitado) {
  return {
    aceita: !!resposta.aceita,
    path: resposta.path,
    manterTela: false,
    aplicarRotaSegura: false,
    repararUrl: resposta.path !== pathSolicitado,
    bloqueadaPlano: !!resposta.bloqueadaPlano,
  };
}

const ehTextoPreenchido = (valor) => typeof valor === "string" && valor !== "";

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
  if (!resposta.manterTela && ehTextoPreenchido(resposta.path)) {
    return seguirCaminhoDoApp(resposta, pathSolicitado);
  }

  const telaAtual = validarRotaNavegacaoInterna(pathAtualEfetivo);
  if (telaAtual) return ficarNaTelaAtual(telaAtual, pathSolicitado);

  // Ao manter a tela, só serve rota segura em texto; nos demais casos, qualquer valor preenchido.
  if (resposta.manterTela) return irParaRotaSegura(ehTextoPreenchido(rotaSegura) ? rotaSegura : null);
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
  const nadaAGravar = veioDePopstate || !pathNovo || pathNovo === pathAtual;
  if (nadaAGravar) return { metodo: "noop" };
  return { metodo: primeiraSync ? "replace" : "push", path: pathNovo };
}

/**
 * Se a URL pedida difere da tela que prevaleceu (permissão, plano, perfil ou
 * deep-link), a correção é sempre replace, para não empilhar a rota negada.
 */
export function decidirCorrecaoUrlAposRota({ pathSolicitado, pathEfetivo } = {}) {
  const jaCorreta = !pathEfetivo || pathSolicitado === pathEfetivo;
  return jaCorreta ? { metodo: "noop" } : { metodo: "replace", path: pathEfetivo };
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

  const voltouParaEntrada = ehRotaLogin(pathname) || ehRotaRaiz(pathname);
  if (voltouParaEntrada) {
    const destino = rotaSegura || "/admin/dashboard";
    return montarDecisaoPopstate("restaurar_rota_segura", true, "replace", { path: destino });
  }

  const visitada = { pathname, search };
  return ehRotaProtegida(pathname)
    ? montarDecisaoPopstate("aplicar_rota", true, "noop", visitada)
    : montarDecisaoPopstate("ignorar", false, "noop", visitada);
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
 * Popstate que volta para /login ou "/" com sessão ativa: grava a rota segura
 * por replace e pede essa mesma rota ao App. Sem aplicarRota, ela conta como aceita.
 */
function restaurarRotaSegura({ historyApi, decisao, aplicarRota }) {
  aplicarEscritaHistorico(historyApi, decisao);
  const destino = parseRota(decisao.path);
  const resultado = typeof aplicarRota === "function"
    ? pedirTelaAoApp(aplicarRota, destino.pathname, destino.search)
    : { aceita: true, path: decisao.path };
  return { destino, resultado };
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

  const { destino, resultado } = decisao.acao === "restaurar_rota_segura"
    ? restaurarRotaSegura({ historyApi, decisao, aplicarRota })
    : { destino: { pathname, search }, resultado: pedirTelaAoApp(aplicarRota, pathname, search) };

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
  const pathNovo = destinoAceito ? rotaDestino : rotaSegura;
  return decidirEscritaHistorico({ pathAtual: rotaAtual, pathNovo });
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

/** Desfecho 1 da navegação interna: a tela atual continua aberta. */
function desfechoManterTela({ base, resolvido, historyApi, pathAtual }) {
  const correcao = ajustarUrl(historyApi, pathAtual, resolvido.path);
  return { ...base, path: resolvido.path, metodo: correcao.metodo, correcao, resolvido };
}

/** Desfecho 2 da navegação interna: abre-se a rota segura do perfil. */
function desfechoRotaSegura({ base, resolvido, historyApi, pathAtual, aplicarRotaSegura }) {
  const path = abrirTelaSegura(aplicarRotaSegura, resolvido.path);
  const correcao = ajustarUrl(historyApi, pathAtual, path);
  return { ...base, aplicarRotaSegura: true, path, metodo: correcao.metodo, correcao };
}

/** Desfecho 3 da navegação interna: a URL passa a refletir o caminho devolvido pelo App. */
function desfechoCaminhoDoApp({ base, resolvido, historyApi, pathAtual }) {
  const decisao = decidirEscritaHistorico({ pathAtual, pathNovo: resolvido.path });
  aplicarEscritaHistorico(historyApi, decisao);
  return { ...base, path: resolvido.path, metodo: decisao.metodo, decisao, resolvido };
}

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

  const pedida = parseRota(rota);
  const resultado = pedirTelaAoApp(aplicarRota, pedida.pathname, pedida.search);
  const resolvido = resolverResultadoAplicarRota({ resultado, pathSolicitado: rota, pathAtualEfetivo, rotaSegura });
  const base = { aceito: true, aplicarRotaChamada: true, manterTela: resolvido.manterTela, encerrarSessao: false };
  const contexto = { base, resolvido, historyApi, pathAtual, aplicarRotaSegura };

  if (resolvido.manterTela) return desfechoManterTela(contexto);
  if (resolvido.aplicarRotaSegura) return desfechoRotaSegura(contexto);
  return desfechoCaminhoDoApp(contexto);
}

export function solicitarNavegacaoInterna(rota) {
  const canonica = validarRotaNavegacaoInterna(rota);
  const podeDisparar = canonica && typeof window !== "undefined";
  if (podeDisparar) {
    window.dispatchEvent(new CustomEvent(EVENTO_NAVEGAR_INTERNA, { detail: { rota: canonica } }));
  }
  return canonica;
}

/** Ao sair, a URL volta para /login (sem repetir se já estiver lá). */
export function decidirHistoricoLogout(pathAtual) {
  return pathAtual === "/login" ? { metodo: "noop" } : { metodo: "replace", path: "/login" };
}

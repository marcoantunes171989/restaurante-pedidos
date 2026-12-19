import { ADMIN_COZINHA_NAV } from "./adminCozinhaNav.js";
import { idRelatorioPorSlug, RELATORIOS_NAV, rotaRelatorioPorId } from "./relatoriosNav.js";

// Decisões sobre a URL do app: botão Voltar, F5, deep-link e navegação interna.
// Quase tudo aqui é função pura; só aplicarEscritaHistorico toca na History API.

const ESTADO_HISTORICO = { ppApp: true };

// Endereço de mentira, usado apenas para o `new URL` conseguir interpretar caminhos relativos.
const BASE_FALSA = "https://pp.invalid";

/** Nome do evento que o sino de notificações dispara para navegar sem passar pelo popstate. */
export const EVENTO_NAVEGAR_INTERNA = "pp-navegar-interna";

// Seções do painel administrativo, agrupadas por assunto só para facilitar a leitura.
const SECOES_DE_ATENDIMENTO = [
  "dashboard", "copiloto", "relatorios", "mesas", "comandas-gestao", "comandas", "chamados",
  "whatsapp", "whatsapp-crm", "whatsapp-captacao", "whatsapp-agente", "whatsapp-config",
];
const SECOES_DE_OPERACAO = [
  "setores", "setor-impressoras", "impressoes", "operacaomobile", "acessosop", "products", "categorias",
];
const SECOES_FISCAIS = [
  "painel-fiscal", "monitor-sefaz", "notas-fiscais", "vendas-sem-nota", "cancelamento-nfce", "cancelamento-nfe",
  "xmls-fiscais", "dados-fiscais-empresa", "emissao-fiscal", "tributos-ibpt", "testes-fiscais",
  "como-funciona-fiscal", "fiscal", "config-fiscal",
];
const SECOES_COMERCIAIS = [
  "promocoes", "cupons", "crm", "fidelidade", "cardapioqr", "cardapioext", "entregadores", "ifood",
];
const SECOES_FINANCEIRAS = [
  "financeiro", "lancamentos", "contas-receber", "contas-pagar", "convenio", "caixa", "pagamento", "fiscal-caixa",
];
const SECOES_DA_CONTA = [
  "config", "plano", "minhaempresa", "versoes", "users", "cargos", "access", "link",
  "controle-acessos", "audiencia-landing", "auditoria",
];
const SECOES_DA_PLATAFORMA = [
  "lojas", "central-fiscal", "licencas", "ambientes", "manutencao", "atualizar-producao",
  "monitoramento-banco", "integracoes",
];

/**
 * Seções do painel administrativo que existem de verdade no menu. Um
 * caminho /admin/qualquer-coisa não vale: precisa estar nesta lista. A
 * Cozinha fica de fora porque tem rota própria (/admin/cozinha).
 */
export const SECOES_ADMIN_RECONHECIDAS = Object.freeze([
  ...SECOES_DE_ATENDIMENTO,
  ...SECOES_DE_OPERACAO,
  ...SECOES_FISCAIS,
  ...SECOES_COMERCIAIS,
  ...SECOES_FINANCEIRAS,
  ...SECOES_DA_CONTA,
  ...SECOES_DA_PLATAFORMA,
]);

const CONJUNTO_SECOES_ADMIN = new Set(SECOES_ADMIN_RECONHECIDAS);

// Parâmetro de busca que cada caminho canônico aceita: [nome, formato válido].
// Qualquer outro parâmetro é descartado.
const PARAM_DESTACAR = ["destacar", /^[A-Za-z0-9._-]{1,80}$/];
const PARAMS_POR_CAMINHO = new Map([
  ["/admin/cozinha", ["setorId", /^\d{1,10}$/]],
  ["/operacional/pedidos", PARAM_DESTACAR],
  ["/operacional/caixa", PARAM_DESTACAR],
  ["/operacional/cozinha", PARAM_DESTACAR],
  ["/operacional/bar", PARAM_DESTACAR],
]);

// Caminhos que só valem escritos exatamente assim.
const CAMINHOS_EXATOS = new Map([
  ["/admin", { tipo: "admin_raiz" }],
  ["/admin/", { tipo: "admin_raiz" }],
  [ADMIN_COZINHA_NAV.rota, { tipo: "admin_cozinha" }],
  ["/operacional", { tipo: "operacional", sub: "central" }],
  ["/operacional/", { tipo: "operacional", sub: "central" }],
  ["/app", { tipo: "app_raiz" }],
  ["/app/", { tipo: "app_raiz" }],
]);

export const ehRotaLogin = (pathname) => pathname === "/login";

export const ehRotaRaiz = (pathname) => pathname === "/" || pathname === "";

export const ehRotaProtegida = (pathname) => /^\/(admin|app|operacional)(\/|$)/.test(pathname || "");

/** Separa "caminho?busca" em { pathname, search }; a busca mantém o "?". */
export function parseRota(rota) {
  const texto = String(rota || "");
  const posicaoDaBusca = texto.indexOf("?");
  if (posicaoDaBusca < 0) return { pathname: texto || "/", search: "" };
  return { pathname: texto.slice(0, posicaoDaBusca) || "/", search: texto.slice(posicaoDaBusca) };
}

/** Une caminho e busca, tolerando busca sem "?" e "?" sozinho. */
export function juntarPath(pathname, search = "") {
  const caminho = pathname || "";
  const semBusca = !search || search === "?";
  if (semBusca) return caminho;
  return search.startsWith("?") ? caminho + search : `${caminho}?${search}`;
}

function caminhoDoRelatorio(id) {
  return rotaRelatorioPorId(id) || RELATORIOS_NAV.geral.path;
}

/**
 * Converte a tela mostrada em caminho de URL. Só a aba do celular altera o
 * subcaminho de /operacional. O relatório (5º argumento) só conta quando a
 * seção é "relatorios"; um id desconhecido cai na Visão geral e nunca vira
 * um caminho inventado.
 */
export function rotaDoEstado(tab, section, setorId, opmobileTab, relatorioSub) {
  if (tab === "admin") {
    if (section === "relatorios" && relatorioSub) return caminhoDoRelatorio(relatorioSub);
    return "/admin/" + (section || "dashboard");
  }
  if (tab === "kitchen") {
    const consulta = setorId == null ? "" : "?setorId=" + setorId;
    return ADMIN_COZINHA_NAV.rota + consulta;
  }
  if (tab === "opmobile") {
    return opmobileTab && opmobileTab !== "central" ? "/operacional/" + opmobileTab : "/operacional";
  }
  return ROTAS_FIXAS_POR_TELA[tab] ?? "/login";
}

// Telas de uma rota só, sem subcaminho.
const ROTAS_FIXAS_POR_TELA = { panel: "/app/painel", cashier: "/app/caixa", tablet: "/app/tablet" };

/**
 * Rota segura para abrir depois do login. O administrador sempre cai no
 * dashboard, nunca numa seção que ficou de uma sessão anterior.
 */
export function pathRotaSegura(tabInicial, { section = "dashboard", setorId = null, opmobileTab = null } = {}) {
  if (tabInicial === "admin") return rotaDoEstado("admin", "dashboard");
  return rotaDoEstado(tabInicial, section, setorId, opmobileTab);
}

/**
 * Diz a que tela pertence um caminho autenticado (sem a busca). Só vale a
 * correspondência exata: segmentos a mais não são aceitos.
 *
 * /app e /app/ viram "app_raiz" porque não são uma tela. Quem chama deve
 * abrir a rota segura do perfil e trocar a URL (replace), em vez de manter a
 * tela anterior com um endereço que não combina com ela.
 */
export function classificarPathname(pathname) {
  const desconhecida = { tipo: "desconhecida" };
  if (typeof pathname !== "string" || pathname === "") return desconhecida;
  if (pathname.includes("//") || pathname.includes("..")) return desconhecida;

  const exata = CAMINHOS_EXATOS.get(pathname);
  if (exata) return { ...exata };

  const casoRelatorio = /^\/admin\/relatorios\/([a-z0-9-]+)$/.exec(pathname);
  if (casoRelatorio) {
    const id = idRelatorioPorSlug(casoRelatorio[1]);
    return id ? { tipo: "admin", secao: "relatorios", sub: id } : desconhecida;
  }

  const casoAdmin = /^\/admin\/([a-z0-9-]+)$/.exec(pathname);
  if (casoAdmin && CONJUNTO_SECOES_ADMIN.has(casoAdmin[1])) {
    return { tipo: "admin", secao: casoAdmin[1] };
  }

  const casoOperacional = /^\/operacional\/(pedidos|cozinha|bar|caixa|entregas)$/.exec(pathname);
  if (casoOperacional) return { tipo: "operacional", sub: casoOperacional[1] };

  const casoApp = /^\/app\/(painel|caixa|tablet|operacao)$/.exec(pathname);
  if (casoApp) return { tipo: "app", seg: casoApp[1] };

  return desconhecida;
}

/** Caminho oficial de uma classe; null quando ela não é uma tela concreta. */
function caminhoOficial({ tipo, secao, sub, seg }) {
  if (tipo === "admin_raiz") return "/admin/dashboard";
  if (tipo === "admin_cozinha") return ADMIN_COZINHA_NAV.rota;
  if (tipo === "admin") {
    return secao === "relatorios" && sub ? caminhoDoRelatorio(sub) : "/admin/" + secao;
  }
  if (tipo === "operacional") return sub === "central" ? "/operacional" : "/operacional/" + sub;
  if (tipo === "app") return seg === "operacao" ? "/operacional" : "/app/" + seg;
  return null;
}

function buscaPermitida(caminho, parametros) {
  const regra = PARAMS_POR_CAMINHO.get(caminho);
  if (!regra) return "";
  const [nome, formato] = regra;
  const valor = parametros.get(nome);
  const valorValido = valor != null && formato.test(valor);
  return valorValido ? "?" + new URLSearchParams({ [nome]: valor }) : "";
}

/** URL já interpretada em cima do endereço falso; null se o texto não for uma URL válida. */
function lerEnderecoRelativo(texto) {
  try {
    return new URL(texto, BASE_FALSA);
  } catch {
    return null;
  }
}

/**
 * Valida a rota pedida pelo evento pp-navegar-interna e devolve a forma
 * canônica, ou null. Aceita só texto que comece com uma única "/" e cujo
 * caminho seja de uma tela autenticada conhecida; recusa endereço absoluto,
 * "//host", javascript:, data:, telas públicas e desconhecidas. Da busca
 * sobram apenas destacar e setorId, e só no formato válido.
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
  // Se o interpretador de URL alterou o caminho (".", "..", codificações), recusa.
  if (endereco.origin !== BASE_FALSA || endereco.pathname !== pathname) return null;

  const oficial = caminhoOficial(classificarPathname(pathname));
  if (!oficial) return null;
  return juntarPath(oficial, buscaPermitida(oficial, endereco.searchParams));
}

/** O pedido não valeu: a tela aberta continua (a URL só é trocada se for diferente). */
function ficarNaTelaAtual(atual, solicitado) {
  return {
    aceita: false,
    path: atual,
    manterTela: true,
    aplicarRotaSegura: false,
    repararUrl: atual !== solicitado,
  };
}

/** Nada confiável para manter: vai para a rota segura do perfil e a URL é corrigida. */
function irParaRotaSegura(path) {
  return { aceita: false, path, manterTela: false, aplicarRotaSegura: true, repararUrl: true };
}

/**
 * Interpreta a resposta do aplicarRota do App. Com manterTela a URL pedida é
 * ignorada e vale o caminho da tela que continua aberta; se esse caminho não
 * for confiável, cai na rota segura do perfil.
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

  // Mantendo a tela, só uma rota segura em texto serve; nos outros casos, qualquer valor preenchido.
  const rotaSeguraEmTexto = typeof rotaSegura === "string" && rotaSegura !== "";
  const segura = resposta.manterTela ? (rotaSeguraEmTexto ? rotaSegura : null) : (rotaSegura || null);
  return irParaRotaSegura(segura);
}

/**
 * Decide como gravar a URL quando a tela muda:
 * - primeira sincronização: troca /login pela primeira rota autenticada
 *   (replace), sem empilhar; repetir a mesma URL no F5 não faz nada;
 * - popstate: não grava nada, pois o navegador já moveu o ponteiro;
 * - qualquer outra mudança de caminho: push (ex.: Dashboard → Cozinha).
 */
export function decidirEscritaHistorico({ pathAtual, pathNovo, primeiraSync = false, veioDePopstate = false } = {}) {
  const semMudanca = veioDePopstate || !pathNovo || pathNovo === pathAtual;
  if (semMudanca) return { metodo: "noop" };
  return { metodo: primeiraSync ? "replace" : "push", path: pathNovo };
}

/**
 * Quando a URL pedida difere da tela que valeu (permissão, plano, perfil ou
 * deep-link), corrige sempre com replace, para a rota negada não ser empilhada.
 */
export function decidirCorrecaoUrlAposRota({ pathSolicitado, pathEfetivo } = {}) {
  if (!pathEfetivo || pathSolicitado === pathEfetivo) return { metodo: "noop" };
  return { metodo: "replace", path: pathEfetivo };
}

/** Monta a decisão de popstate. Voltar ou Avançar nunca encerra a sessão. */
function montarDecisaoPopstate(acao, aplicarRota, metodo, extra) {
  return { acao, encerrarSessao: false, preservarSessao: true, aplicarRota, metodo, ...extra };
}

/**
 * Escolhe o que fazer num popstate, sem nunca encerrar a sessão:
 * - sem login: força /login;
 * - /login ou "/" com sessão: replace para a rota segura;
 * - rota protegida: aplica a URL visitada (a correção, se houver, vem depois);
 * - qualquer outra rota pública: ignora, para não capturar o Voltar do site todo.
 */
export function decidirPopstate({ pathname, search = "", autenticado, rotaSegura } = {}) {
  if (!autenticado) return montarDecisaoPopstate("forcar_login", false, "replace", { path: "/login" });
  if (ehRotaLogin(pathname) || ehRotaRaiz(pathname)) {
    const destino = rotaSegura || "/admin/dashboard";
    return montarDecisaoPopstate("restaurar_rota_segura", true, "replace", { path: destino });
  }
  if (ehRotaProtegida(pathname)) return montarDecisaoPopstate("aplicar_rota", true, "noop", { pathname, search });
  return montarDecisaoPopstate("ignorar", false, "noop", { pathname, search });
}

/** Grava a decisão na History API; sem API, sem decisão ou sem caminho, não faz nada. */
export function aplicarEscritaHistorico(historyApi, decisao, state = ESTADO_HISTORICO) {
  if (!historyApi || !decisao || !decisao.path) return;
  switch (decisao.metodo) {
    case "replace":
      historyApi.replaceState(state, "", decisao.path);
      break;
    case "push":
      historyApi.pushState(state, "", decisao.path);
      break;
    default:
  }
}

/** Ajusta a URL, sempre por replace, para a tela que de fato ficou. */
function ajustarUrl(historyApi, pathSolicitado, pathEfetivo) {
  const correcao = decidirCorrecaoUrlAposRota({ pathSolicitado, pathEfetivo });
  aplicarEscritaHistorico(historyApi, correcao);
  return correcao;
}

/** Pede a tela ao App; sem função ou sem resposta, a tela atual permanece. */
function pedirTelaAoApp(aplicarRota, pathname, search) {
  const resposta = typeof aplicarRota === "function" ? aplicarRota(pathname, search) : null;
  return resposta || { aceita: false, path: null, manterTela: true };
}

/** Abre a tela segura do perfil, se o App souber; devolve o caminho que valeu. */
function abrirTelaSegura(aplicarRotaSegura, caminhoReserva) {
  const aberto = typeof aplicarRotaSegura === "function" ? aplicarRotaSegura() : null;
  return aberto || caminhoReserva;
}

/**
 * Executa a decisão de popstate na History API e no App. Nunca usa pushState
 * e nunca pede logout.
 *
 * Se a tela permanece, a URL é corrigida (replace) para o caminho efetivo.
 * Em /app e /app/, quem abre a rota segura é o aplicarRota do App; aqui só se
 * acerta a URL.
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
    // Sem aplicarRota, a própria rota segura é tratada como aceita.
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
 * Clique no sino de notificações: destino aceito vira um push normal. Destino
 * negado nunca grava a URL protegida; a URL passa a mostrar só a rota segura
 * (com push apenas se a tela mudou).
 */
export function decidirNavegacaoNotificacao({ rotaAtual, rotaDestino, destinoAceito, rotaSegura } = {}) {
  const pathNovo = destinoAceito ? rotaDestino : rotaSegura;
  return decidirEscritaHistorico({ pathAtual: rotaAtual, pathNovo });
}

// Resultado de uma navegação interna recusada: nada é aplicado, gravado ou encerrado.
const NAVEGACAO_INTERNA_RECUSADA = Object.freeze({
  aceito: false,
  aplicarRotaChamada: false,
  manterTela: false,
  path: null,
  metodo: "noop",
  encerrarSessao: false,
});

/**
 * Trata o evento pp-navegar-interna. Qualquer script da página pode emitir
 * esse evento, então o conteúdo é validado antes de tudo: rota inválida não
 * chama aplicarRota, não grava na History API e não encerra a sessão.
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

  // Três desfechos: a tela atual continua, abre-se a rota segura ou vale o caminho devolvido.
  if (resolvido.manterTela) {
    const correcao = ajustarUrl(historyApi, pathAtual, resolvido.path);
    return { ...base, path: resolvido.path, metodo: correcao.metodo, correcao, resolvido };
  }
  if (resolvido.aplicarRotaSegura) {
    const path = abrirTelaSegura(aplicarRotaSegura, resolvido.path);
    const correcao = ajustarUrl(historyApi, pathAtual, path);
    return { ...base, aplicarRotaSegura: true, path, metodo: correcao.metodo, correcao };
  }
  // Aceita ou não, a URL passa a refletir o caminho devolvido pelo App.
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

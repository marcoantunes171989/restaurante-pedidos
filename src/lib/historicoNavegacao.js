import {
  ADMIN_COZINHA_NAV,
} from "./adminCozinhaNav.js";
import {
  RELATORIOS_NAV,
  idRelatorioPorSlug,
  rotaRelatorioPorId,
} from "./relatoriosNav.js";

// Regras sobre o endereço do app: botão Voltar, F5, deep-link e navegação
// interna. São quase todas funções puras; apenas aplicarEscritaHistorico
// escreve de fato na History API.

const ESTADO_HISTORICO = { ppApp: true };

// Origem fictícia que serve só para o `new URL` entender caminhos relativos.
const ORIGEM_FICTICIA = "https://pp.invalid";

/** Nome do evento que o sino de notificações emite para trocar de tela sem passar pelo popstate. */
export const EVENTO_NAVEGAR_INTERNA =
  "pp-navegar-interna";

// Seções do painel administrativo, separadas por assunto apenas para leitura.
const GRUPOS_SECOES_ADMIN = {
  atendimento: [
    "dashboard", "analise-gerencial", "copiloto", "relatorios", "mesas", "comandas-gestao", "comandas", "chamados",
    "whatsapp", "whatsapp-crm", "whatsapp-desempenho", "whatsapp-oportunidades", "whatsapp-funil", "whatsapp-config",
  ],
  operacao: [
    "setores", "setor-impressoras", "impressoes", "operacaomobile", "acessosop", "products", "categorias",
  ],
  fiscal: [
    "painel-fiscal", "monitor-sefaz", "atualizacoes-fiscais", "notas-fiscais", "vendas-sem-nota", "cancelamento-nfce", "cancelamento-nfe",
    "xmls-fiscais", "dados-fiscais-empresa", "emissao-fiscal", "tributos-ibpt", "testes-fiscais",
    "como-funciona-fiscal", "fiscal", "config-fiscal",
  ],
  comercial: [
    "promocoes", "cupons", "crm", "fidelidade", "cardapioqr", "cardapioext", "entregadores", "ifood",
  ],
  financeiro: [
    "financeiro", "lancamentos", "contas-receber", "contas-pagar", "fornecedores", "convenio-empresas", "convenio", "auditoria-recebimentos", "caixa", "caixa-historico", "caixa-tesouraria", "caixa-pdvs", "caixa-operadores", "pagamento", "fiscal-caixa",
  ],
  conta: [
    "config", "plano", "minhaempresa", "documentacao-melhorias", "versoes", "users", "cargos", "access", "link",
    "controle-acessos", "audiencia-landing", "auditoria",
  ],
  plataforma: [
    "lojas", "central-fiscal", "licencas", "ambientes", "manutencao", "atualizar-producao",
    "monitoramento-banco", "integracoes",
  ],
};

// Lista das seções que o menu do painel administrativo realmente oferece.
// Qualquer /admin/xxx fora dela é recusado. A Cozinha fica de fora porque
// responde por uma rota separada, /admin/cozinha.
export const SECOES_ADMIN_RECONHECIDAS = Object.freeze(Object.values(GRUPOS_SECOES_ADMIN).flat());

const SECOES_ADMIN_VALIDAS = new Set(SECOES_ADMIN_RECONHECIDAS);

// Onde se confere a tesouraria: a tela própria (migration 401), quando ela existe nesta versão, ou o Histórico de Caixas.
export const TELA_DA_TESOURARIA = SECOES_ADMIN_VALIDAS.has("caixa-tesouraria") ? "caixa-tesouraria" : "caixa-historico";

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

/** Separa "caminho?busca" em { pathname, search }, mantendo o "?" na busca. */
export function parseRota(rotaInformada) {
  const texto = String(rotaInformada || "");
  const corte = texto.indexOf("?");
  const caminho = corte === -1 ? texto : texto.slice(0, corte);
  return { pathname: caminho || "/", search: corte === -1 ? "" : texto.slice(corte) };
}

/** Recompõe caminho + busca; tolera busca sem "?" e "?" sozinho (que vira vazio). */
export function juntarPath(caminhoBase, busca = "") {
  const caminho = caminhoBase || "";
  const semBusca = !busca || busca === "?";
  if (semBusca) return caminho;
  const buscaComMarca = busca.startsWith("?") ? busca : `?${busca}`;
  return caminho + buscaComMarca;
}

function caminhoDoRelatorio(id) {
  return rotaRelatorioPorId(id) || RELATORIOS_NAV.geral.path;
}

// Converte a tela em exibição no caminho de URL correspondente. Apenas a aba
// do celular altera o subcaminho de /operacional. O quinto argumento
// (relatório) conta só dentro da seção "relatorios"; um id que não existe
// resulta na Visão geral, nunca num caminho inventado.
export function rotaDoEstado(aba, secao, setorId, subAbaMobile, relatorioSub) {
  switch (aba) {
    case "admin":
      if (secao === "relatorios" && relatorioSub) return caminhoDoRelatorio(relatorioSub);
      return "/admin/" + (secao || "dashboard");
    case "kitchen":
      return ADMIN_COZINHA_NAV.rota + (setorId == null ? "" : "?setorId=" + setorId);
    case "opmobile":
      return subAbaMobile && subAbaMobile !== "central" ? "/operacional/" + subAbaMobile : "/operacional";
    default:
      return ROTA_DE_TELA_UNICA[aba] ?? "/login";
  }
}

// Primeira rota depois do login. O administrador sempre abre no dashboard,
// jamais numa seção que sobrou de uma sessão anterior.
export function pathRotaSegura(
  tabInicial,
  { section = "dashboard", setorId = null, opmobileTab = null } = {},
) {
  if (tabInicial === "admin") return rotaDoEstado("admin", "dashboard");
  return rotaDoEstado(tabInicial, section, setorId, opmobileTab);
}

// Identifica a qual tela um caminho autenticado (já sem a busca) pertence.
// Só a correspondência exata vale; segmentos a mais são recusados.
//
// "/app" e "/app/" resultam em "app_raiz", que não é uma tela de verdade:
// quem recebe esse tipo abre a rota segura do perfil e troca a URL com
// replace, para não deixar a tela antiga sob um endereço que não é o dela.
export function classificarPathname(caminho) {
  const desconhecida = { tipo: "desconhecida" };
  if (typeof caminho !== "string" || caminho === "") return desconhecida;
  if (caminho.includes("//") || caminho.includes("..")) return desconhecida;

  const classeExata = CLASSE_DE_CAMINHO_EXATO.get(caminho);
  if (classeExata) return { ...classeExata };

  const relatorio = /^\/admin\/relatorios\/([a-z0-9-]+)$/.exec(caminho);
  if (relatorio) {
    const id = idRelatorioPorSlug(relatorio[1]);
    return id ? { tipo: "admin", secao: "relatorios", sub: id } : desconhecida;
  }

  const admin = /^\/admin\/([a-z0-9-]+)$/.exec(caminho);
  if (admin && SECOES_ADMIN_VALIDAS.has(admin[1])) {
    return { tipo: "admin", secao: admin[1] };
  }

  const operacional = /^\/operacional\/(pedidos|cozinha|bar|caixa|entregas)$/.exec(caminho);
  if (operacional) return { tipo: "operacional", sub: operacional[1] };

  const app = /^\/app\/(painel|caixa|tablet|operacao)$/.exec(caminho);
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

/** Lê o texto como URL relativa à origem fictícia; devolve null quando não dá para interpretá-lo. */
function lerEnderecoRelativo(texto) {
  try {
    return new URL(texto, ORIGEM_FICTICIA);
  } catch {
    return null;
  }
}

// Confere a rota trazida pelo evento pp-navegar-interna e devolve a forma
// canônica dela, ou null. Passa apenas texto que comece com uma única "/" e
// aponte para uma tela autenticada conhecida; endereço absoluto, "//host",
// javascript:, data:, telas públicas e caminhos desconhecidos caem fora. Da
// busca sobram somente destacar e setorId, e só no formato esperado.
export function validarRotaNavegacaoInterna(rotaInformada) {
  if (typeof rotaInformada !== "string") return null;
  const texto = rotaInformada.trim();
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
  const recusa = { aceita: false, path: atual };
  return { ...recusa, manterTela: true, aplicarRotaSegura: false, repararUrl: atual !== solicitado };
}

/** Sem tela confiável para manter: segue para a rota segura do perfil e corrige a URL. */
function irParaRotaSegura(path) {
  return { aceita: false, path, manterTela: false, aplicarRotaSegura: true, repararUrl: true };
}

/** O App respondeu com um caminho próprio e não pediu para manter a tela: vale a resposta dele. */
function seguirCaminhoDoApp(resposta, pathSolicitado) {
  const aceitacao = { aceita: !!resposta.aceita, path: resposta.path };
  const manutencao = { manterTela: false, aplicarRotaSegura: false };
  const decisao = {
    ...aceitacao,
    ...manutencao,
    repararUrl: resposta.path !== pathSolicitado,
    bloqueadaPlano: !!resposta.bloqueadaPlano,
  };
  return decisao;
}

const ehTextoPreenchido = (valor) => typeof valor === "string" && valor !== "";

// Interpreta o que o aplicarRota do App respondeu. Se ele pede para manter a
// tela, a URL solicitada é descartada e vale o caminho da tela ainda aberta;
// quando esse caminho não é confiável, entra a rota segura do perfil.
export function resolverResultadoAplicarRota(opcoes = {}) {
  const { resultado, pathSolicitado, pathAtualEfetivo, rotaSegura } = opcoes;
  const resposta = resultado || {};

  const appDeuCaminho = !resposta.manterTela && ehTextoPreenchido(resposta.path);
  if (appDeuCaminho) return seguirCaminhoDoApp(resposta, pathSolicitado);

  const telaAtual = validarRotaNavegacaoInterna(pathAtualEfetivo);
  if (telaAtual) return ficarNaTelaAtual(telaAtual, pathSolicitado);

  // Mantendo a tela, só texto serve como rota segura; sem isso, qualquer valor preenchido vale.
  const rotaSeguraUsavel = resposta.manterTela
    ? (ehTextoPreenchido(rotaSegura) ? rotaSegura : null)
    : (rotaSegura || null);
  return irParaRotaSegura(rotaSeguraUsavel);
}

// Decide de que jeito a URL é gravada quando a tela troca:
// - primeira sincronização: replace da /login pela primeira rota autenticada,
//   sem empilhar; repetir a mesma URL (F5) não grava nada;
// - popstate: nada a gravar, pois o navegador já moveu o ponteiro;
// - qualquer outra troca de caminho: push (por exemplo, Dashboard para Cozinha).
export function decidirEscritaHistorico(entrada = {}) {
  const { pathAtual, pathNovo, primeiraSync = false, veioDePopstate = false } = entrada;
  const nadaAGravar = veioDePopstate || !pathNovo || pathNovo === pathAtual;
  if (nadaAGravar) return { metodo: "noop" };
  return { metodo: primeiraSync ? "replace" : "push", path: pathNovo };
}

// Quando a URL pedida é diferente da tela que acabou prevalecendo (por
// permissão, plano, perfil ou deep-link), corrige-se sempre com replace, de
// modo que a rota negada não fique empilhada no histórico.
export function decidirCorrecaoUrlAposRota(entrada = {}) {
  const { pathSolicitado, pathEfetivo } = entrada;
  const jaCorreta = !pathEfetivo || pathSolicitado === pathEfetivo;
  return jaCorreta ? { metodo: "noop" } : { metodo: "replace", path: pathEfetivo };
}

/** Monta a decisão do popstate; Voltar e Avançar nunca encerram a sessão. */
function montarDecisaoPopstate(acao, aplicarRota, metodo, extra) {
  return { acao, encerrarSessao: false, preservarSessao: true, aplicarRota, metodo, ...extra };
}

// Define o que fazer num popstate, sem nunca encerrar a sessão:
// - sem login: obriga /login;
// - /login ou "/" com sessão ativa: replace para a rota segura;
// - rota protegida: aplica a URL visitada (se preciso, corrige depois);
// - qualquer rota pública: ignora, para não sequestrar o Voltar do site todo.
export function decidirPopstate(entrada = {}) {
  const { pathname, search = "", autenticado, rotaSegura } = entrada;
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

/** Grava a decisão na History API; sem API, sem decisão ou sem caminho, não faz nada. */
export function aplicarEscritaHistorico(historyApi, veredito, state = ESTADO_HISTORICO) {
  if (!historyApi || !veredito || !veredito.path) return;
  if (veredito.metodo === "replace") historyApi.replaceState(state, "", veredito.path);
  else if (veredito.metodo === "push") historyApi.pushState(state, "", veredito.path);
}

/** Ajusta a URL, sempre via replace, para a tela que de fato permaneceu. */
function ajustarUrl(apiDoHistorico, pathSolicitado, pathEfetivo) {
  const correcao = decidirCorrecaoUrlAposRota({ pathSolicitado, pathEfetivo });
  aplicarEscritaHistorico(apiDoHistorico, correcao);
  return correcao;
}

/** Pede a tela ao App; sem função ou sem resposta, a tela atual fica. */
function pedirTelaAoApp(aplicarRota, pathname, search) {
  const resposta = typeof aplicarRota === "function" ? aplicarRota(pathname, search) : null;
  return resposta || { aceita: false, path: null, manterTela: true };
}

/** Pede ao App a tela segura do perfil, quando ele sabe abri-la; devolve o caminho que ficou valendo. */
function abrirTelaSegura(aplicarRotaSegura, caminhoReserva) {
  const aberto = typeof aplicarRotaSegura === "function" ? aplicarRotaSegura() : null;
  return aberto || caminhoReserva;
}

/**
 * Popstate que retorna a /login ou "/" com a sessão ativa: grava a rota
 * segura por replace e a pede ao App. Se não houver aplicarRota, considera-se
 * que ela foi aceita.
 */
function restaurarRotaSegura({ historyApi, decisao: veredito, aplicarRota }) {
  aplicarEscritaHistorico(historyApi, veredito);
  const destino = parseRota(veredito.path);
  const resultado = typeof aplicarRota === "function"
    ? pedirTelaAoApp(aplicarRota, destino.pathname, destino.search)
    : { aceita: true, path: veredito.path };
  return { destino, resultado };
}

// Põe em prática a decisão do popstate, tanto na History API quanto no App,
// sem usar pushState e sem pedir logout.
//
// Se a tela continua a mesma, a URL é corrigida (replace) para o caminho
// efetivo. Em /app e /app/, a rota segura é aberta pelo aplicarRota do App;
// neste ponto só a URL é acertada.
export function executarPopstate(entrada = {}) {
  const { historyApi, pathname, search = "", autenticado } = entrada;
  const { rotaSegura, aplicarRota, pathAtualEfetivo, aplicarRotaSegura } = entrada;
  const veredito = decidirPopstate({ pathname, search, autenticado, rotaSegura });
  if (veredito.acao === "ignorar") return { ...veredito, aplicado: false };
  if (veredito.acao === "forcar_login") {
    aplicarEscritaHistorico(historyApi, veredito);
    return { ...veredito, aplicado: true };
  }

  const { destino, resultado } = veredito.acao === "restaurar_rota_segura"
    ? restaurarRotaSegura({ historyApi, decisao: veredito, aplicarRota })
    : { destino: { pathname, search }, resultado: pedirTelaAoApp(aplicarRota, pathname, search) };

  const pathSolicitado = juntarPath(destino.pathname, destino.search);
  const resolvido = resolverResultadoAplicarRota({ resultado, pathSolicitado, pathAtualEfetivo, rotaSegura });
  const path = resolvido.aplicarRotaSegura
    ? abrirTelaSegura(aplicarRotaSegura, resolvido.path)
    : resolvido.path;
  const correcao = ajustarUrl(historyApi, pathSolicitado, path);
  return { ...veredito, resultado, resolvido, correcao, path, aplicado: true };
}

// Clique no sino de notificações: se o destino é aceito, faz um push normal.
// Se é negado, a URL protegida jamais é gravada; aparece só a rota segura
// (com push apenas quando a tela de fato mudou).
export function decidirNavegacaoNotificacao(entrada = {}) {
  const { rotaAtual, rotaDestino, destinoAceito, rotaSegura } = entrada;
  const pathNovo = destinoAceito ? rotaDestino : rotaSegura;
  return decidirEscritaHistorico({ pathAtual: rotaAtual, pathNovo });
}

// Resultado fixo de uma navegação interna recusada: nada é aplicado, gravado nem encerrado.
const NAVEGACAO_INTERNA_RECUSADA = Object.freeze({
  aceito: false, aplicarRotaChamada: false, manterTela: false,
  path: null, metodo: "noop", encerrarSessao: false,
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
  const veredito = decidirEscritaHistorico({ pathAtual, pathNovo: resolvido.path });
  aplicarEscritaHistorico(historyApi, veredito);
  return { ...base, path: resolvido.path, metodo: veredito.metodo, decisao: veredito, resolvido };
}

// Trata o evento pp-navegar-interna. Como qualquer script da página consegue
// emiti-lo, o conteúdo é validado antes de tudo: uma rota inválida não chama
// aplicarRota, não escreve na History API e não encerra a sessão.
export function processarNavegacaoInterna(entrada = {}) {
  const { rotaBruta, historyApi, pathAtual } = entrada;
  const { pathAtualEfetivo, rotaSegura, aplicarRota, aplicarRotaSegura } = entrada;
  const rotaInformada = validarRotaNavegacaoInterna(rotaBruta);
  if (!rotaInformada) return { ...NAVEGACAO_INTERNA_RECUSADA };

  const pedida = parseRota(rotaInformada);
  const resultado = pedirTelaAoApp(aplicarRota, pedida.pathname, pedida.search);
  const resolvido = resolverResultadoAplicarRota({ resultado, pathSolicitado: rotaInformada, pathAtualEfetivo, rotaSegura });
  const base = { aceito: true, aplicarRotaChamada: true, manterTela: resolvido.manterTela, encerrarSessao: false };
  const contexto = { base, resolvido, historyApi, pathAtual, aplicarRotaSegura };

  if (resolvido.manterTela) return desfechoManterTela(contexto);
  if (resolvido.aplicarRotaSegura) return desfechoRotaSegura(contexto);
  return desfechoCaminhoDoApp(contexto);
}

/** Valida a rota e, se ela passa, avisa o App pelo evento; devolve a rota canônica ou null. */
export function solicitarNavegacaoInterna(rotaInformada) {
  const rotaValidada = validarRotaNavegacaoInterna(rotaInformada);
  const podeDisparar = rotaValidada && typeof window !== "undefined";
  if (podeDisparar) {
    const aviso = new CustomEvent(EVENTO_NAVEGAR_INTERNA, { detail: { rota: rotaValidada } });
    window.dispatchEvent(aviso);
  }
  return rotaValidada;
}

/** No logout a URL vai para /login, a menos que já esteja nela. */
export function decidirHistoricoLogout(caminhoAtual) {
  if (caminhoAtual !== "/login") return { metodo: "replace", path: "/login" };
  return { metodo: "noop" };
}

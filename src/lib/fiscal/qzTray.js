// ════════════════════════════════════════════════════════════════════════
//  QZ Tray — impressão de verdade "sem diálogo", escolhendo a impressora
//  pelo NOME exato do sistema operacional (o mesmo texto que vai no campo
//  "Destino do driver" de Setor Impressoras).
//
//  Por que isso existe: nenhum site/app web consegue mandar o navegador
//  escolher uma impressora específica e imprimir sem abrir o diálogo do
//  sistema — é um bloqueio de segurança do próprio navegador, não uma
//  limitação deste projeto. O QZ Tray é um programinha gratuito que roda
//  na máquina do caixa (ws://localhost:8181) e fala com o Windows/CUPS
//  diretamente — só com ele instalado e aberto é que a impressão sai
//  sozinha na impressora certa, sem perguntar nada.
//
//  Sem o QZ Tray rodando nesta máquina, toda função aqui falha "limpo"
//  (ok:false, motivo "QZ_INDISPONIVEL") — quem chama decide o que fazer
//  (normalmente: cair para o jeito antigo de abrir a janela/imprimir, e
//  avisar o operador com uma mensagem amigável, nunca travar a venda).
// ════════════════════════════════════════════════════════════════════════
import qz from "qz-tray";
import { supabase } from "../supabase.js";

let conexaoEmAndamento = null;
let segurancaJaConfigurada = false;
// Nome real já resolvido por busca (nome cadastrado → nome exato do Windows/CUPS), só nesta aba.
// Evita chamar qz.printers.find() de novo a cada impressão — cada chamada é um pedido "acessar
// impressoras conectadas" que o QZ Tray trata à parte do pedido de imprimir (dialogo próprio, ver
// Configurações → QZ Tray), então resolver uma vez só já evita metade dos diálogos repetidos.
const nomesReaisResolvidos = new Map();

const URL_ASSINATURA_QZ = "/api/access-event?scope=qz-sign";
const URL_CERTIFICADO_QZ = "/qz-digital-certificate.txt";
const ALGORITMO_ASSINATURA_QZ = "SHA512";
/** Pulso ESC/POS padrão de abertura de gaveta: ESC p 0 25 250 ("liga o pino 2"). */
const COMANDO_ABRIR_GAVETA = "\x1B\x70\x00\x19\xFA";

/**
 * Assina o site com um certificado próprio (gerado uma vez, chave privada
 * só no servidor — ver api/access-event.js?scope=qz-sign). Sem isso, o QZ
 * Tray mostra o diálogo manual "Action Required" (Untrusted website) em
 * TODA impressão, porque trata qualquer site sem certificado como anônimo —
 * aí nunca sai "sozinho", sempre depende de alguém clicar Allow a tempo.
 * Com o certificado confiado (uma vez, no primeiro uso desta máquina — ver
 * Configurações → QZ Tray), a assinatura elimina esse diálogo para sempre.
 */
async function assinarNoServidor(textoParaAssinar) {
  const { data } = (await supabase?.auth?.getSession?.()) || {};
  const token = data?.session?.access_token;
  // Sem login, o pedido segue sem assinatura: o QZ Tray pergunta "Allow" e a impressão não trava.
  if (!token) return "";
  const resposta = await fetch(URL_ASSINATURA_QZ, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ toSign: textoParaAssinar }),
  });
  if (resposta.status === 401) return "";
  const corpo = await resposta.json();
  if (!corpo?.signature) throw new Error(corpo?.error || "QZ_SEM_ASSINATURA");
  return corpo.signature;
}

/** Ensina o QZ Tray a pedir o certificado público (arquivo do site) e a assinatura (servidor) a cada operação. */
function configurarSeguranca() {
  if (segurancaJaConfigurada) return;
  segurancaJaConfigurada = true;
  qz.security.setCertificatePromise((resolve, reject) => {
    fetch(URL_CERTIFICADO_QZ)
      .then((resposta) => resposta.text())
      .then(resolve, reject);
  });
  qz.security.setSignatureAlgorithm(ALGORITMO_ASSINATURA_QZ);
  qz.security.setSignaturePromise((textoParaAssinar) => (resolve, reject) => {
    assinarNoServidor(textoParaAssinar).then(resolve, reject);
  });
}

function conectadoAgora() {
  try { return qz.websocket.isActive(); } catch { return false; }
}

/** Garante a conexão com o QZ Tray local, sem abrir mais de uma tentativa ao mesmo tempo. */
async function garantirConexao() {
  if (conectadoAgora()) return true;
  configurarSeguranca();
  if (!conexaoEmAndamento) {
    conexaoEmAndamento = qz.websocket.connect({ retries: 0 })
      .catch(() => false)
      .finally(() => { conexaoEmAndamento = null; });
  }
  try { await conexaoEmAndamento; } catch { /* segue para o check abaixo */ }
  return conectadoAgora();
}

/** true se o QZ Tray está instalado, aberto e alcançável nesta máquina agora. */
export async function qzDisponivel() {
  if (typeof window === "undefined") return false;
  return garantirConexao();
}

/** O objeto qz já conectado (com a mesma assinatura do site), ou null — usado pela leitura da balança. */
export async function qzConectado() {
  if (typeof window === "undefined") return null;
  return (await garantirConexao()) ? qz : null;
}

/** Nomes reais das impressoras que o Windows/CUPS desta máquina enxerga (via QZ Tray). */
export async function listarImpressorasDoSistema() {
  const ok = await garantirConexao();
  if (!ok) return [];
  try { return await qz.printers.find(); } catch { return []; }
}

/**
 * Resolve o nome cadastrado ("Destino do driver", digitado de memória, ex.: "MP-4200 TH")
 * pro nome EXATO que o Windows/CUPS usa (ex.: "Bematech MP-4200 TH (Cópia 1)") — `qz.print`
 * exige o nome exato, então sem essa busca por trecho (`qz.printers.find(busca)`) ia falhar
 * com "Cannot find printer with name" mesmo com a impressora certa instalada. Cacheada em
 * `nomesReaisResolvidos` (ver comentário na declaração do Map): usada tanto por imprimirViaQz
 * quanto por abrirGavetaViaQz, pra nunca resolver o mesmo nome duas vezes nesta aba.
 */
async function resolverNomeReal(nome) {
  let nomeReal = nomesReaisResolvidos.get(nome);
  if (nomeReal) return nomeReal;
  let encontrada;
  try {
    encontrada = await qz.printers.find(nome);
  } catch (e) {
    // Erro de assinatura/certificado (QZ Tray não aceitou a confiança configurada em
    // Configurações → QZ Tray) é bem diferente de impressora não encontrada — mostrar o
    // motivo real aqui evita confundir com "confira o nome cadastrado" quando o problema é
    // outro, já que o cadastro pode estar certo.
    const msg = String(e?.message || e || "");
    if (/sign|certificat|certificado/i.test(msg)) {
      throw new Error(`QZ Tray recusou a assinatura do certificado (${msg}) — confira em Configurações → QZ Tray.`, { cause: e });
    }
    throw new Error(`Nenhuma impressora deste sistema contém "${nome}" no nome — confira o "Destino do driver" em Setor Impressoras.`, { cause: e });
  }
  // Em algumas versões do QZ Tray, nenhuma correspondência não dá erro: devolve lista vazia —
  // sinal claro e definitivo de "não achei nada com esse trecho". Caindo pro próprio nome
  // digitado (não confirmado) e cacheando isso, toda impressão seguinte na mesma aba (inclusive
  // a térmica de 80mm) ia tentar imprimir num nome que nunca existiu no Windows/CUPS, falhando
  // calada e sem nunca mais repetir a mensagem clara de "confira o Destino do driver". Por isso
  // lista vazia falha aqui, sem cachear nada, e deixa o próximo clique tentar de novo.
  if (Array.isArray(encontrada) && encontrada.length === 0) {
    throw new Error(`Nenhuma impressora deste sistema contém "${nome}" no nome — confira o "Destino do driver" em Setor Impressoras.`);
  }
  nomeReal = Array.isArray(encontrada) ? (encontrada[0] || nome) : (encontrada || nome);
  nomesReaisResolvidos.set(nome, nomeReal);
  return nomeReal;
}

/**
 * Imprime um HTML (cupom térmico ou DANFE) direto na impressora `nomeImpressora`
 * (nome igual ao que o Windows/CUPS usa — o campo "Destino do driver").
 * Sem diálogo nenhum: se o QZ Tray estiver rodando e a impressora existir, sai sozinha.
 * @param {string} nomeImpressora
 * @param {string} html
 * @param {{ larguraMm?: number }} [opcoes] larguraMm: só pra térmicas (ex.: 80) — A4/NF-e usa o padrão da impressora.
 * @returns {Promise<{ok: boolean, erro?: string}>}
 */
export async function imprimirViaQz(nomeImpressora, html, opcoes = {}) {
  const nome = String(nomeImpressora || "").trim();
  if (!nome) return { ok: false, erro: "QZ_SEM_IMPRESSORA" };
  const ok = await garantirConexao();
  if (!ok) return { ok: false, erro: "QZ_INDISPONIVEL" };
  try {
    const nomeReal = await resolverNomeReal(nome);
    // Térmica: papel com a largura informada, em mm; sem largura, vale o padrão da impressora.
    const tamanhoDoPapel = opcoes.larguraMm ? { units: "mm", size: { width: opcoes.larguraMm } } : undefined;
    const config = qz.configs.create(nomeReal, tamanhoDoPapel);
    await qz.print(config, [{ type: "pixel", format: "html", flavor: "plain", data: html }]);
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: e?.message || "Não foi possível enviar para a impressora pelo QZ Tray." };
  }
}

/**
 * Abre a gaveta de dinheiro ligada (por cabo RJ11/RJ12) à impressora `nomeImpressora`,
 * mandando o pulso ESC/POS padrão de abertura (ESC p 0 25 250 — "liga o pino 2"), o mesmo
 * usado por praticamente toda impressora térmica com gaveta (seção 6, Ctrl+G, achado
 * testando em homologação: o atalho não fazia nada — não existia nenhum jeito de abrir a
 * gaveta neste projeto; por decisão do usuário, implementado de verdade via QZ Tray).
 * Sem impressora com gaveta cabeada ou sem QZ Tray rodando, falha "limpo" como as demais
 * funções daqui — quem chama decide a mensagem pro operador.
 */
export async function abrirGavetaViaQz(nomeImpressora) {
  const nome = String(nomeImpressora || "").trim();
  if (!nome) return { ok: false, erro: "QZ_SEM_IMPRESSORA" };
  const ok = await garantirConexao();
  if (!ok) return { ok: false, erro: "QZ_INDISPONIVEL" };
  try {
    const nomeReal = await resolverNomeReal(nome);
    const config = qz.configs.create(nomeReal);
    await qz.print(config, [{ type: "raw", format: "command", data: COMANDO_ABRIR_GAVETA }]);
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: e?.message || "Não foi possível abrir a gaveta pelo QZ Tray." };
  }
}

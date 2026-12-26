// ════════════════════════════════════════════════════════════════════════
//  Conexão com a balança Toledo Prix ligada no computador do caixa.
//
//  O navegador sozinho não fala com porta serial (COM). Há três caminhos:
//    • "qz"        — QZ Tray (o mesmo programa que já imprime sem diálogo).
//                    Funciona em qualquer navegador; a porta é escolhida
//                    pelo nome (COM3, COM4…). Caminho recomendado.
//    • "webserial" — o próprio Chrome/Edge (Web Serial). Sem instalar nada,
//                    mas na primeira vez o operador escolhe a porta numa
//                    janelinha do navegador.
//    • "simulada"  — balança de mentira, só fora de produção, para treinar
//                    e testar o fluxo sem a balança.
//
//  A configuração é POR COMPUTADOR (cada caixa tem a sua porta), então fica
//  no localStorage desta máquina, separada por loja.
// ════════════════════════════════════════════════════════════════════════
import { ENQ, ETX, STX, VELOCIDADE_PADRAO, interpretarRespostaToledo } from "./protocoloToledo.js";
import { criarEmuladorPrix } from "./emuladorPrix.js";
import { qzConectado } from "../fiscal/qzTray.js";

export const CONFIG_BALANCA_PADRAO = {
  ativa: false,
  conexao: "qz",
  porta: "COM3",
  velocidade: VELOCIDADE_PADRAO,
  taraKg: 0,
  // Tipos de prato/recipiente com tara ({ id, nome, taraKg }) e o escolhido (ver recipientes.js).
  recipientes: [],
  recipienteId: null,
  produtoId: null,
  // Lança o prato na comanda sozinho quando o peso parar (sem apertar Enter).
  autoLancar: true,
};

const chave = (lojaId) => `pedidoPrime:balanca:${lojaId || "geral"}`;

// Cópia em memória: se o navegador não deixar gravar (Safari anônimo, armazenamento cheio),
// a configuração vale até fechar a aba, em vez de quebrar a tela.
const configEmMemoria = new Map();

export function lerConfigBalanca(lojaId) {
  try {
    const salvo = localStorage.getItem(chave(lojaId));
    if (salvo) return { ...CONFIG_BALANCA_PADRAO, ...JSON.parse(salvo) };
  } catch { /* segue para a memória */ }
  return { ...CONFIG_BALANCA_PADRAO, ...(configEmMemoria.get(chave(lojaId)) || {}) };
}

export function salvarConfigBalanca(lojaId, config) {
  const limpo = { ...CONFIG_BALANCA_PADRAO, ...config };
  configEmMemoria.set(chave(lojaId), limpo);
  try { localStorage.setItem(chave(lojaId), JSON.stringify(limpo)); } catch { /* fica só na memória */ }
  return limpo;
}

/**
 * A balança simulada só existe fora do site de produção.
 * Produção = exatamente pedidoprime.com.br / www.pedidoprime.com.br. Achado testando em HML:
 * a regra antiga ("termina em pedidoprime.com.br") escondia a simulação também em
 * homologacao.pedidoprime.com.br, onde ela é justamente necessária.
 */
export function simulacaoPermitida(host = typeof window !== "undefined" ? window.location.hostname : "") {
  return !/^(www\.)?pedidoprime\.com\.br$/i.test(String(host || "").trim());
}

// ── Balança simulada = emulador da Prix ──────────────────────────────────
// Não é um atalho: o caixa manda o byte ENQ para o emulador (emuladorPrix.js)
// e recebe de volta os bytes STX + peso + ETX, exatamente como pelo cabo.
// Funciona em qualquer navegador (não usa porta serial nem programa instalado).
// A tela de pesagem tem o simulador (simuladorBalanca.js) para o testador mexer no peso.
const CAPACIDADE_KG = 15;
const emulador = criarEmuladorPrix({ pesoKg: 0, capacidadeKg: CAPACIDADE_KG });

/**
 * Coloca algo na balança emulada:
 *  • um peso em kg (opcional: `leiturasInstaveis` = quantas leituras o prato ainda balança antes de parar);
 *  • "INSTAVEL" (nunca para de mexer), "NEGATIVO" ou "SOBRECARGA".
 */
export function definirPesoSimulado(valor, leiturasInstaveis = 0) {
  if (valor === "INSTAVEL") emulador.colocar(emulador.pesoAtual, 1e6);
  else if (valor === "NEGATIVO") emulador.colocar(-0.1);
  else if (valor === "SOBRECARGA") emulador.colocar(CAPACIDADE_KG + 1);
  else emulador.colocar(Math.max(0, Number(valor) || 0), leiturasInstaveis);
}

/** Muda o peso em cima da balança emulada, que oscila por `oscilaMs` antes de assentar. */
export function mexerNaBalancaSimulada(pesoKg, oscilaMs = 0) {
  emulador.colocar(Number(pesoKg) || 0, 0, oscilaMs);
}

/** O que a balança emulada está sentindo agora (só para o visor do simulador; não é uma leitura). */
export function estadoDaBalancaSimulada() {
  return { pesoKg: emulador.pesoAtual, oscilando: emulador.oscilando, capacidadeKg: emulador.capacidadeKg };
}

/** Quantas vezes o caixa já pediu o peso ao emulador (mostra na tela de teste). */
export function pedidosAoEmulador() {
  return emulador.pedidos;
}

function transporteSimulado() {
  const codificar = new TextEncoder();
  const decodificar = new TextDecoder();
  return {
    async pedirPeso() {
      await new Promise((ok) => setTimeout(ok, 120)); // tempo de resposta de uma balança real
      const resposta = emulador.receber(codificar.encode(ENQ));
      return decodificar.decode(resposta);
    },
    async fechar() {},
  };
}

// ── QZ Tray ──────────────────────────────────────────────────────────────
async function transporteQz(config, { timeoutMs }) {
  const qz = await qzConectado();
  if (!qz) {
    const e = new Error("O QZ Tray não está aberto neste computador. Abra o QZ Tray e tente de novo.");
    e.codigo = "QZ_INDISPONIVEL";
    throw e;
  }
  const porta = String(config.porta || "").trim();
  if (!porta) {
    const e = new Error("Escolha a porta da balança nas configurações (ex.: COM3).");
    e.codigo = "SEM_PORTA";
    throw e;
  }
  let esperando = null;
  qz.serial.setSerialCallbacks((evt) => {
    if (!esperando || String(evt?.portName || "").toUpperCase() !== porta.toUpperCase()) return;
    if (evt.type === "ERROR") esperando.falhou(new Error(String(evt.exception || "Erro na porta da balança.")));
    else if (evt.output != null) esperando.chegou(String(evt.output));
  });
  try {
    await qz.serial.openPort(porta, {
      baudRate: Number(config.velocidade) || VELOCIDADE_PADRAO,
      dataBits: 8, stopBits: 1, parity: "NONE", flowControl: "NONE",
      rx: { start: STX, end: ETX },
    });
  } catch (err) {
    // Porta que ficou aberta de uma leitura anterior desta mesma aba: segue usando.
    if (!/already open|ja esta aberta|já está aberta/i.test(String(err?.message || err))) {
      const e = new Error(`Não foi possível abrir a porta ${porta}. Confira a porta nas configurações da balança.`);
      e.codigo = "PORTA_FALHOU";
      throw e;
    }
  }
  return {
    pedirPeso() {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { esperando = null; resolve(""); }, timeoutMs);
        esperando = {
          chegou: (txt) => { clearTimeout(timer); esperando = null; resolve(txt); },
          falhou: (err) => { clearTimeout(timer); esperando = null; reject(err); },
        };
        qz.serial.sendData(porta, { type: "PLAIN", data: ENQ }).catch((err) => esperando?.falhou(err));
      });
    },
    async fechar() {
      try { await qz.serial.closePort(porta); } catch { /* já fechada */ }
    },
  };
}

// ── Web Serial (Chrome/Edge) ─────────────────────────────────────────────
export function webSerialDisponivel() {
  return typeof navigator !== "undefined" && !!navigator.serial;
}

// Mensagens que o operador entende — nunca o erro cru do navegador em inglês
// (ex.: "Failed to execute 'requestPort' on 'Serial': No port selected by the user.").
export const MENSAGENS_PORTA = {
  WEBSERIAL_INDISPONIVEL:
    "Este navegador não acessa a balança. No computador do caixa, use o Google Chrome ou o Microsoft Edge — ou escolha \"QZ Tray\" em \"Como a balança se conecta\". Celular, iPhone e iPad não leem a balança.",
  NENHUMA_PORTA:
    "Nenhuma porta escolhida. Ligue a balança no cabo COM/USB do computador e escolha a porta na lista.",
  PORTA_BLOQUEADA:
    "O navegador bloqueou o acesso à porta da balança. Permita o acesso (cadeado ao lado do endereço do site) ou use o QZ Tray.",
  PORTA_OCUPADA:
    "A porta da balança está sendo usada por outro programa (outro sistema de caixa, o programa da Toledo ou outra aba). Feche esse programa e tente de novo.",
  PORTA_DESCONECTADA:
    "A balança foi desligada ou o cabo saiu. Confira o cabo COM/USB e escolha a porta de novo.",
  SEM_PORTA:
    "Escolha a porta da balança nas configurações (botão \"Escolher porta da balança\").",
};

function erroPorta(codigo, causa) {
  const e = new Error(MENSAGENS_PORTA[codigo]);
  e.codigo = codigo;
  if (causa) e.cause = causa;
  return e;
}

/**
 * Traduz um erro do Web Serial para uma mensagem clara em português.
 * `etapa`: "escolher" (requestPort) ou "abrir" (port.open).
 */
export function traduzirErroSerial(err, etapa = "abrir") {
  if (err?.codigo && MENSAGENS_PORTA[err.codigo]) return err;
  const nome = err?.name || "";
  const texto = String(err?.message || err || "");
  if (nome === "NotFoundError" || /no port selected/i.test(texto)) return erroPorta("NENHUMA_PORTA", err);
  if (nome === "SecurityError" || nome === "NotAllowedError") return erroPorta("PORTA_BLOQUEADA", err);
  if (etapa === "abrir" && (nome === "NetworkError" || /failed to open|access denied|in use|busy/i.test(texto))) return erroPorta("PORTA_OCUPADA", err);
  if (nome === "NetworkError" || /device has been lost|disconnected/i.test(texto)) return erroPorta("PORTA_DESCONECTADA", err);
  const e = new Error("Não foi possível falar com a balança pela porta escolhida. Confira o cabo e a velocidade da porta e tente de novo.");
  e.codigo = "PORTA_FALHOU";
  e.cause = err;
  return e;
}

/** Nome amigável de uma porta autorizada (o Web Serial não informa "COM3"). */
export function descreverPorta(port) {
  const info = port?.getInfo?.() || {};
  if (info.usbVendorId != null) {
    const hex = (n) => Number(n).toString(16).toUpperCase().padStart(4, "0");
    return `cabo USB-serial (${hex(info.usbVendorId)}:${hex(info.usbProductId ?? 0)})`;
  }
  return "porta COM do computador";
}

const opcoesPorta = (velocidade) => ({ baudRate: Number(velocidade) || VELOCIDADE_PADRAO, dataBits: 8, stopBits: 1, parity: "none" });

/** Confere se a porta abre (não está presa a outro programa) e a deixa fechada de novo. */
async function testarPorta(port, velocidade) {
  if (port.readable) return; // já aberta por esta aba
  try {
    await port.open(opcoesPorta(velocidade));
  } catch (err) {
    if (err?.name === "InvalidStateError") return; // já aberta (leitura em andamento nesta aba)
    throw traduzirErroSerial(err, "abrir");
  }
  try { await port.close(); } catch { /* nada a fazer */ }
}

/**
 * Escolhe a porta da balança no Chrome/Edge (precisa ser chamado por um clique).
 *  • Se este computador já autorizou uma porta, reaproveita sem abrir a janelinha do navegador.
 *  • `trocar: true` abre a janelinha para escolher outra; as antigas são esquecidas.
 *  • Confere que a porta abre (outro programa pode estar com ela presa).
 * Erros já vêm traduzidos (err.codigo em MENSAGENS_PORTA).
 * @returns {Promise<{ port: SerialPort, reaproveitada: boolean, descricao: string }>}
 */
export async function escolherPortaWebSerial({ trocar = false, velocidade = VELOCIDADE_PADRAO } = {}) {
  if (!webSerialDisponivel()) throw erroPorta("WEBSERIAL_INDISPONIVEL");
  let antigas = [];
  try { antigas = await navigator.serial.getPorts(); } catch { /* sem portas autorizadas */ }
  let port = trocar ? null : antigas[0] || null;
  const reaproveitada = !!port;
  if (!port) {
    try {
      port = await navigator.serial.requestPort();
    } catch (err) {
      throw traduzirErroSerial(err, "escolher");
    }
  }
  await testarPorta(port, velocidade);
  // A leitura usa a primeira porta autorizada: esquece as outras para não ler a porta errada.
  for (const p of antigas) {
    if (p !== port) { try { await p.forget?.(); } catch { /* navegador sem forget */ } }
  }
  return { port, reaproveitada, descricao: descreverPorta(port) };
}

/** Porta já autorizada neste computador (sem abrir janela), ou null. */
export async function portaAutorizadaWebSerial() {
  if (!webSerialDisponivel()) return null;
  try { return (await navigator.serial.getPorts())[0] || null; } catch { return null; }
}

async function transporteWebSerial(config, { timeoutMs }) {
  if (!webSerialDisponivel()) throw erroPorta("WEBSERIAL_INDISPONIVEL");
  let port;
  try { [port] = await navigator.serial.getPorts(); } catch { port = null; }
  if (!port) throw erroPorta("SEM_PORTA");
  if (!port.readable) {
    try {
      await port.open(opcoesPorta(config.velocidade));
    } catch (err) {
      if (err?.name !== "InvalidStateError") throw traduzirErroSerial(err, "abrir");
    }
  }
  const decoder = new TextDecoder();
  return {
    async pedirPeso() {
      // Cabo solto / balança desligada: a porta perde os fluxos — avisa em português.
      if (!port.writable || !port.readable) throw erroPorta("PORTA_DESCONECTADA");
      try {
        const writer = port.writable.getWriter();
        try { await writer.write(new Uint8Array([0x05])); } finally { writer.releaseLock(); }
      } catch (err) {
        throw traduzirErroSerial(err, "ler");
      }
      const reader = port.readable.getReader();
      const timer = setTimeout(() => reader.cancel().catch(() => {}), timeoutMs);
      let texto = "";
      try {
        while (!texto.includes(ETX)) {
          const { value, done } = await reader.read();
          if (done) break;
          texto += decoder.decode(value, { stream: true });
        }
      } catch (err) {
        throw traduzirErroSerial(err, "ler");
      } finally {
        clearTimeout(timer);
        reader.releaseLock();
      }
      return texto;
    },
    async fechar() {
      try { await port.close(); } catch { /* já fechada */ }
    },
  };
}

export async function abrirTransporte(config, opcoes = {}) {
  const timeoutMs = opcoes.timeoutMs ?? 1500;
  if (config.conexao === "simulada") {
    if (!simulacaoPermitida()) throw new Error("A balança simulada não pode ser usada no site de produção.");
    return transporteSimulado();
  }
  if (config.conexao === "webserial") return transporteWebSerial(config, { timeoutMs });
  return transporteQz(config, { timeoutMs });
}

/**
 * Pede o peso até ele ficar parado (a balança responde "instável" enquanto o
 * prato balança). Desiste depois de `tentativas` leituras.
 * @returns {Promise<{ ok: true, pesoKg: number } | { ok: false, motivo: string, erro?: string }>}
 */
export async function lerPesoEstavel(config, { tentativas = 12, intervaloMs = 250, timeoutMs = 1500, transporte } = {}) {
  let t = transporte;
  try {
    if (!t) t = await abrirTransporte(config, { timeoutMs });
  } catch (err) {
    return { ok: false, motivo: err.codigo || "SEM_RESPOSTA", erro: err.message };
  }
  try {
    let ultimo = { ok: false, motivo: "SEM_RESPOSTA" };
    for (let i = 0; i < tentativas; i += 1) {
      let resposta;
      try {
        resposta = await t.pedirPeso();
      } catch (err) {
        return { ok: false, motivo: "SEM_RESPOSTA", erro: err?.message };
      }
      ultimo = interpretarRespostaToledo(resposta);
      if (ultimo.ok) return ultimo;
      if (ultimo.motivo !== "INSTAVEL") return ultimo;
      await new Promise((ok) => setTimeout(ok, intervaloMs));
    }
    return ultimo;
  } finally {
    if (!transporte) await t.fechar();
  }
}

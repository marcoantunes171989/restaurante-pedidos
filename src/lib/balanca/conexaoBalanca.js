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
// A tela de pesagem tem um campo para o testador mudar o peso.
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

/** Abre a janelinha do navegador para o operador escolher a porta (precisa ser chamado por um clique). */
export async function escolherPortaWebSerial() {
  if (!webSerialDisponivel()) throw new Error("Este navegador não acessa a porta da balança. Use o Chrome ou o Edge, ou o QZ Tray.");
  return navigator.serial.requestPort();
}

async function transporteWebSerial(config, { timeoutMs }) {
  if (!webSerialDisponivel()) {
    const e = new Error("Este navegador não acessa a porta da balança. Use o Chrome ou o Edge, ou o QZ Tray.");
    e.codigo = "WEBSERIAL_INDISPONIVEL";
    throw e;
  }
  const [port] = await navigator.serial.getPorts();
  if (!port) {
    const e = new Error("Escolha a porta da balança nas configurações (botão \"Escolher porta\").");
    e.codigo = "SEM_PORTA";
    throw e;
  }
  if (!port.readable) await port.open({ baudRate: Number(config.velocidade) || VELOCIDADE_PADRAO, dataBits: 8, stopBits: 1, parity: "none" });
  const decoder = new TextDecoder();
  return {
    async pedirPeso() {
      const writer = port.writable.getWriter();
      await writer.write(new Uint8Array([0x05]));
      writer.releaseLock();
      const reader = port.readable.getReader();
      const timer = setTimeout(() => reader.cancel().catch(() => {}), timeoutMs);
      let texto = "";
      try {
        while (!texto.includes(ETX)) {
          const { value, done } = await reader.read();
          if (done) break;
          texto += decoder.decode(value, { stream: true });
        }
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

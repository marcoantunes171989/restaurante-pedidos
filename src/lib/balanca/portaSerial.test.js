// Porta COM da balança pelo Chrome/Edge (Web Serial), com um navigator.serial simulado que
// se comporta como o real: requestPort fechado sem escolher → NotFoundError; porta presa
// por outro programa → NetworkError ao abrir; cabo solto → porta sem readable/writable.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MENSAGENS_PORTA, descreverPorta, escolherPortaWebSerial, lerPesoEstavel, traduzirErroSerial,
} from "./conexaoBalanca.js";

vi.mock("qz-tray", () => ({ default: {} }));

const erroDom = (name, message) => Object.assign(new Error(message), { name });
const SEM_PORTA_CHROME = () => erroDom("NotFoundError", "Failed to execute 'requestPort' on 'Serial': No port selected by the user.");

// Porta COM virtual que responde como a Toledo Prix (ENQ → STX peso ETX).
function portaVirtual({ ocupada = false, usb = true, pesoTexto = "01234" } = {}) {
  const porta = {
    readable: null, writable: null, esquecida: false, aberturas: 0,
    getInfo: () => (usb ? { usbVendorId: 0x1a86, usbProductId: 0x7523 } : {}),
    async open() {
      if (ocupada) throw erroDom("NetworkError", "Failed to open serial port.");
      if (this.readable) throw erroDom("InvalidStateError", "The port is already open.");
      this.aberturas += 1;
      let pedido = false;
      this.writable = { getWriter: () => ({ write: async () => { pedido = true; }, releaseLock() {} }) };
      this.readable = {
        getReader: () => ({
          read: async () => (pedido ? (pedido = false, { value: new TextEncoder().encode(`\x02${pesoTexto}\x03`), done: false }) : { done: true }),
          cancel: async () => {}, releaseLock() {},
        }),
      };
    },
    async close() { this.readable = null; this.writable = null; },
    async forget() { this.esquecida = true; },
  };
  return porta;
}

function instalarSerial({ autorizadas = [], escolha = null } = {}) {
  const serial = {
    autorizadas: [...autorizadas],
    requestPort: vi.fn(async () => {
      if (!escolha) throw SEM_PORTA_CHROME();
      if (!serial.autorizadas.includes(escolha)) serial.autorizadas.push(escolha);
      return escolha;
    }),
    getPorts: vi.fn(async () => serial.autorizadas.filter((p) => !p.esquecida)),
  };
  vi.stubGlobal("navigator", { serial });
  return serial;
}

afterEach(() => vi.unstubAllGlobals());

describe("Escolher porta da balança (Web Serial)", () => {
  it("cancelar a janelinha do navegador NÃO mostra o erro em inglês", async () => {
    instalarSerial({ escolha: null });
    const err = await escolherPortaWebSerial().catch((e) => e);
    expect(err.codigo).toBe("NENHUMA_PORTA");
    expect(err.message).toBe(MENSAGENS_PORTA.NENHUMA_PORTA);
    expect(err.message).toMatch(/Nenhuma porta escolhida/);
    expect(err.message).not.toMatch(/requestPort|Failed|selected/i);
  });

  it("escolhe a porta COM, confere que abre e devolve fechada", async () => {
    const porta = portaVirtual();
    const serial = instalarSerial({ escolha: porta });
    const r = await escolherPortaWebSerial();
    expect(serial.requestPort).toHaveBeenCalledTimes(1);
    expect(r.reaproveitada).toBe(false);
    expect(r.descricao).toBe("cabo USB-serial (1A86:7523)");
    expect(porta.aberturas).toBe(1);
    expect(porta.readable).toBeNull();
  });

  it("porta já autorizada é reaproveitada sem abrir a janelinha de novo", async () => {
    const porta = portaVirtual({ usb: false });
    const serial = instalarSerial({ autorizadas: [porta] });
    const r = await escolherPortaWebSerial();
    expect(serial.requestPort).not.toHaveBeenCalled();
    expect(r.reaproveitada).toBe(true);
    expect(r.descricao).toBe("porta COM do computador");
  });

  it("trocar porta abre a janelinha e esquece a porta antiga (não lê a porta errada)", async () => {
    const antiga = portaVirtual();
    const nova = portaVirtual();
    const serial = instalarSerial({ autorizadas: [antiga], escolha: nova });
    const r = await escolherPortaWebSerial({ trocar: true });
    expect(serial.requestPort).toHaveBeenCalledTimes(1);
    expect(r.port).toBe(nova);
    expect(antiga.esquecida).toBe(true);
    expect((await navigator.serial.getPorts())[0]).toBe(nova);
  });

  it("porta presa por outro programa explica isso em português", async () => {
    instalarSerial({ escolha: portaVirtual({ ocupada: true }) });
    const err = await escolherPortaWebSerial().catch((e) => e);
    expect(err.codigo).toBe("PORTA_OCUPADA");
    expect(err.message).toMatch(/outro programa/);
  });

  it("navegador sem Web Serial (Safari/iPhone) pede Chrome/Edge no computador ou QZ Tray", async () => {
    vi.stubGlobal("navigator", {});
    const err = await escolherPortaWebSerial().catch((e) => e);
    expect(err.codigo).toBe("WEBSERIAL_INDISPONIVEL");
    expect(err.message).toMatch(/Chrome/);
    expect(err.message).toMatch(/Edge/);
    expect(err.message).toMatch(/QZ Tray/);
  });
});

describe("Leitura pela porta COM", () => {
  const cfg = { conexao: "webserial", velocidade: 2400 };

  it("lê o peso pela porta autorizada (protocolo Toledo)", async () => {
    instalarSerial({ autorizadas: [portaVirtual({ pesoTexto: "01234" })] });
    const r = await lerPesoEstavel(cfg, { tentativas: 1 });
    expect(r).toMatchObject({ ok: true });
    expect(r.pesoKg).toBeCloseTo(1.234, 3);
  });

  it("sem porta autorizada: pede para escolher a porta", async () => {
    instalarSerial({ autorizadas: [] });
    const r = await lerPesoEstavel(cfg, { tentativas: 1 });
    expect(r).toMatchObject({ ok: false, motivo: "SEM_PORTA" });
    expect(r.erro).toMatch(/Escolher porta da balança/);
  });

  it("porta ocupada na hora de pesar: mensagem em português", async () => {
    instalarSerial({ autorizadas: [portaVirtual({ ocupada: true })] });
    const r = await lerPesoEstavel(cfg, { tentativas: 1 });
    expect(r).toMatchObject({ ok: false, motivo: "PORTA_OCUPADA" });
    expect(r.erro).toMatch(/outro programa/);
  });
});

describe("traduzirErroSerial", () => {
  it.each([
    [SEM_PORTA_CHROME(), "escolher", "NENHUMA_PORTA"],
    [erroDom("SecurityError", "Access denied by permissions policy"), "escolher", "PORTA_BLOQUEADA"],
    [erroDom("NetworkError", "Failed to open serial port."), "abrir", "PORTA_OCUPADA"],
    [erroDom("NetworkError", "The device has been lost."), "ler", "PORTA_DESCONECTADA"],
    [new Error("qualquer coisa"), "abrir", "PORTA_FALHOU"],
  ])("%s → %s", (err, etapa, codigo) => {
    const t = traduzirErroSerial(err, etapa);
    expect(t.codigo).toBe(codigo);
    expect(t.message).not.toMatch(/Failed|requestPort|device has been lost/i);
  });

  it("descreverPorta sem informação USB", () => {
    expect(descreverPorta({})).toBe("porta COM do computador");
  });
});

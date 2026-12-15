import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chaveNcmDosProdutos, intervaloPedidos, repetirLeitura } from "./releituras";

function documentoFalso() {
  const ouvintes = new Set();
  return {
    visibilityState: "visible",
    addEventListener: (_, f) => ouvintes.add(f),
    removeEventListener: (_, f) => ouvintes.delete(f),
    mudar(estado) { this.visibilityState = estado; ouvintes.forEach((f) => f()); },
    ouvintes,
  };
}

describe("intervaloPedidos", () => {
  it("relê mais rápido sem Realtime e mais devagar com a aba escondida", () => {
    expect(intervaloPedidos({ oculto: false, conectado: true })).toBe(10000);
    expect(intervaloPedidos({ oculto: false, conectado: false })).toBe(3000);
    expect(intervaloPedidos({ oculto: true, conectado: true })).toBe(30000);
    expect(intervaloPedidos({ oculto: true, conectado: false })).toBe(10000);
  });
});

describe("repetirLeitura", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("usa o intervalo da visibilidade e relê na hora quando a aba volta", async () => {
    const doc = documentoFalso();
    const ler = vi.fn(async () => {});
    const parar = repetirLeitura(ler, (oculto) => (oculto ? 30000 : 10000), { imediato: true, doc });
    await vi.advanceTimersByTimeAsync(10000);
    expect(ler).toHaveBeenCalledTimes(2);
    doc.mudar("hidden");
    await vi.advanceTimersByTimeAsync(29999);
    expect(ler).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(ler).toHaveBeenCalledTimes(3);
    doc.mudar("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(ler).toHaveBeenCalledTimes(4);
    parar();
    await vi.advanceTimersByTimeAsync(60000);
    expect(ler).toHaveBeenCalledTimes(4);
    expect(doc.ouvintes.size).toBe(0);
  });

  it("com pausaOculto não lê nada enquanto a aba está escondida", async () => {
    const doc = documentoFalso();
    const ler = vi.fn(async () => {});
    const parar = repetirLeitura(ler, () => 1000, { pausaOculto: true, doc });
    doc.mudar("hidden");
    await vi.advanceTimersByTimeAsync(5000);
    expect(ler).not.toHaveBeenCalled();
    doc.mudar("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(ler).toHaveBeenCalledTimes(1);
    parar();
  });

  it("não sobrepõe leituras e segue depois de um erro", async () => {
    const doc = documentoFalso();
    let soltar;
    const ler = vi.fn()
      .mockImplementationOnce(() => new Promise((_, falhar) => { soltar = falhar; }))
      .mockResolvedValue();
    const parar = repetirLeitura(ler, () => 1000, { imediato: true, doc });
    doc.mudar("visible");
    await vi.advanceTimersByTimeAsync(5000);
    expect(ler).toHaveBeenCalledTimes(1);
    soltar(new Error("rede"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(ler).toHaveBeenCalledTimes(2);
    parar();
  });
});

describe("chaveNcmDosProdutos", () => {
  it("lista só os NCMs dos produtos da empresa, sem repetir", () => {
    const produtos = [
      { lojaId: 8, ncmId: 20 }, { lojaId: 8, ncmId: 3 }, { lojaId: 8, ncmId: 20 },
      { lojaId: 8, ncmId: null }, { lojaId: 9, ncmId: 99 },
    ];
    expect(chaveNcmDosProdutos(produtos, 8)).toBe("3,20");
    expect(chaveNcmDosProdutos([], 8)).toBe("");
  });
});

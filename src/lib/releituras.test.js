import { afterEach as depoisDeCada, beforeEach as antesDeCada, describe as grupo, expect as esperar, it as caso, vi } from "vitest";
import { chaveNcmDosProdutos as chaveNcm, intervaloPedidos as intervalo, repetirLeitura as repetir } from "./releituras";

/** `document` simulado: guarda os ouvintes e permite trocar a visibilidade da aba. */
function criarDocumentoSimulado() {
  const registrados = new Set();
  return {
    visibilityState: "visible",
    addEventListener: (_evento, funcao) => registrados.add(funcao),
    removeEventListener: (_evento, funcao) => registrados.delete(funcao),
    mudar(novoEstado) {
      this.visibilityState = novoEstado;
      registrados.forEach((funcao) => funcao());
    },
    ouvintes: registrados,
  };
}

grupo("intervalo de releitura dos pedidos", () => {
  caso("é menor sem Realtime e maior com a aba escondida", () => {
    esperar(intervalo({ oculto: false, conectado: true })).toBe(10000);
    esperar(intervalo({ oculto: false, conectado: false })).toBe(3000);
    esperar(intervalo({ oculto: true, conectado: true })).toBe(30000);
    esperar(intervalo({ oculto: true, conectado: false })).toBe(10000);
  });
});

grupo("repetição da leitura", () => {
  antesDeCada(() => vi.useFakeTimers());
  depoisDeCada(() => vi.useRealTimers());

  caso("respeita o intervalo conforme a visibilidade e relê assim que a aba reaparece", async () => {
    const documento = criarDocumentoSimulado();
    const leitura = vi.fn(async () => {});
    const encerrar = repetir(leitura, (oculto) => (oculto ? 30000 : 10000), { imediato: true, doc: documento });
    await vi.advanceTimersByTimeAsync(10000);
    esperar(leitura).toHaveBeenCalledTimes(2);
    documento.mudar("hidden");
    await vi.advanceTimersByTimeAsync(29999);
    esperar(leitura).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    esperar(leitura).toHaveBeenCalledTimes(3);
    documento.mudar("visible");
    await vi.advanceTimersByTimeAsync(0);
    esperar(leitura).toHaveBeenCalledTimes(4);
    encerrar();
    await vi.advanceTimersByTimeAsync(60000);
    esperar(leitura).toHaveBeenCalledTimes(4);
    esperar(documento.ouvintes.size).toBe(0);
  });

  caso("com pausaOculto, nenhuma leitura ocorre enquanto a aba está escondida", async () => {
    const documento = criarDocumentoSimulado();
    const leitura = vi.fn(async () => {});
    const encerrar = repetir(leitura, () => 1000, { pausaOculto: true, doc: documento });
    documento.mudar("hidden");
    await vi.advanceTimersByTimeAsync(5000);
    esperar(leitura).not.toHaveBeenCalled();
    documento.mudar("visible");
    await vi.advanceTimersByTimeAsync(0);
    esperar(leitura).toHaveBeenCalledTimes(1);
    encerrar();
  });

  caso("evita leituras sobrepostas e continua após uma falha", async () => {
    const documento = criarDocumentoSimulado();
    let rejeitarPrimeira;
    const leitura = vi.fn()
      .mockImplementationOnce(() => new Promise((_ok, rejeitar) => { rejeitarPrimeira = rejeitar; }))
      .mockResolvedValue();
    const encerrar = repetir(leitura, () => 1000, { imediato: true, doc: documento });
    documento.mudar("visible");
    await vi.advanceTimersByTimeAsync(5000);
    esperar(leitura).toHaveBeenCalledTimes(1);
    rejeitarPrimeira(new Error("rede"));
    await vi.advanceTimersByTimeAsync(1000);
    esperar(leitura).toHaveBeenCalledTimes(2);
    encerrar();
  });
});

grupo("chave dos NCMs dos produtos", () => {
  caso("reúne apenas os NCMs da empresa, sem duplicar", () => {
    const catalogo = [
      { lojaId: 8, ncmId: 20 }, { lojaId: 8, ncmId: 3 }, { lojaId: 8, ncmId: 20 },
      { lojaId: 8, ncmId: null }, { lojaId: 9, ncmId: 99 },
    ];
    esperar(chaveNcm(catalogo, 8)).toBe("3,20");
    esperar(chaveNcm([], 8)).toBe("");
  });
});

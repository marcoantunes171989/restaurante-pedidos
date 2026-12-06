// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("./supabase", () => ({ supabase: { functions: { invoke } } }));

import { whatsappAutomaticoApi } from "./whatsappAutomatico";

describe("whatsappAutomaticoApi.status — cache curto", () => {
  // Cada teste usa IDs de loja próprios (nunca repetidos entre casos): o
  // cache é um Map no módulo, que persiste entre os `it()` do arquivo — IDs
  // distintos evitam que um teste "herde" a entrada deixada por outro.
  beforeEach(() => { invoke.mockReset(); invoke.mockResolvedValue({ data: { config: { status: "conectado" } }, error: null }); });

  it("duas chamadas seguidas (mesma loja) usam a mesma rede — só 1 invoke", async () => {
    await whatsappAutomaticoApi.status(101);
    await whatsappAutomaticoApi.status(101);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("lojas diferentes nunca compartilham o cache", async () => {
    await whatsappAutomaticoApi.status(102);
    await whatsappAutomaticoApi.status(103);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("qualquer ação que não seja status invalida o cache na hora", async () => {
    await whatsappAutomaticoApi.status(104);
    await whatsappAutomaticoApi.desconectar(104);
    await whatsappAutomaticoApi.status(104);
    // status, desconectar, status de novo = 3 chamadas reais (nenhuma reaproveitada após a ação).
    expect(invoke).toHaveBeenCalledTimes(3);
  });

  it("uma falha não fica presa no cache — a próxima chamada tenta de novo", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: { message: "fora do ar" } });
    await expect(whatsappAutomaticoApi.status(105)).rejects.toThrow("fora do ar");
    invoke.mockResolvedValueOnce({ data: { config: { status: "conectado" } }, error: null });
    await expect(whatsappAutomaticoApi.status(105)).resolves.toMatchObject({ config: { status: "conectado" } });
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("duas chamadas simultâneas (antes da resposta chegar) compartilham a mesma rede", async () => {
    let resolver;
    invoke.mockReturnValueOnce(new Promise((r) => { resolver = r; }));
    const p1 = whatsappAutomaticoApi.status(106);
    const p2 = whatsappAutomaticoApi.status(106);
    resolver({ data: { config: { status: "conectado" } }, error: null });
    await Promise.all([p1, p2]);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("o TTL conta a partir de quando a resposta chega, não de quando foi pedida", async () => {
    vi.useFakeTimers();
    try {
      await whatsappAutomaticoApi.status(107);
      await vi.advanceTimersByTimeAsync(10000); // 10s depois da resposta, ainda dentro do TTL (15s)
      await whatsappAutomaticoApi.status(107);
      expect(invoke).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(6000); // agora 16s depois da resposta — TTL já passou
      await whatsappAutomaticoApi.status(107);
      expect(invoke).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

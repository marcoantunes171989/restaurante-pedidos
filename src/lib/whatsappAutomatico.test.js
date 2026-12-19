// @vitest-environment jsdom
import { describe as grupo, expect as esperar, it as caso, vi, beforeEach as antesDeCada } from "vitest";

const invocarFuncao = vi.hoisted(() => vi.fn());
vi.mock("./supabase", () => ({ supabase: { functions: { invoke: invocarFuncao } } }));

import { whatsappAutomaticoApi as api } from "./whatsappAutomatico";

const RESPOSTA_CONECTADO = { data: { config: { status: "conectado" } }, error: null };

grupo("whatsappAutomaticoApi.status: cache de curta duração", () => {
  // Cada caso usa ids de loja só seus (nunca repetidos): o cache é um Map no
  // módulo e sobrevive entre os testes do arquivo; ids distintos impedem que
  // um caso aproveite a entrada deixada por outro.
  antesDeCada(() => { invocarFuncao.mockReset(); invocarFuncao.mockResolvedValue(RESPOSTA_CONECTADO); });

  caso("duas consultas seguidas da mesma loja compartilham uma única chamada de rede", async () => {
    await api.status(101);
    await api.status(101);
    esperar(invocarFuncao).toHaveBeenCalledTimes(1);
  });

  caso("lojas diferentes não dividem o cache", async () => {
    await api.status(102);
    await api.status(103);
    esperar(invocarFuncao).toHaveBeenCalledTimes(2);
  });

  caso("qualquer ação diferente de status descarta o cache imediatamente", async () => {
    await api.status(104);
    await api.desconectar(104);
    await api.status(104);
    // status, desconectar e novo status = 3 chamadas reais (nada reaproveitado depois da ação).
    esperar(invocarFuncao).toHaveBeenCalledTimes(3);
  });

  caso("um erro não fica preso no cache: a consulta seguinte tenta de novo", async () => {
    invocarFuncao.mockResolvedValueOnce({ data: null, error: { message: "fora do ar" } });
    await esperar(api.status(105)).rejects.toThrow("fora do ar");
    invocarFuncao.mockResolvedValueOnce(RESPOSTA_CONECTADO);
    await esperar(api.status(105)).resolves.toMatchObject({ config: { status: "conectado" } });
    esperar(invocarFuncao).toHaveBeenCalledTimes(2);
  });

  caso("consultas simultâneas, antes da resposta chegar, dividem a mesma chamada", async () => {
    let concluir;
    invocarFuncao.mockReturnValueOnce(new Promise((resolve) => { concluir = resolve; }));
    const primeira = api.status(106);
    const segunda = api.status(106);
    concluir(RESPOSTA_CONECTADO);
    await Promise.all([primeira, segunda]);
    esperar(invocarFuncao).toHaveBeenCalledTimes(1);
  });

  caso("o prazo do cache conta da chegada da resposta, e não do momento do pedido", async () => {
    vi.useFakeTimers();
    try {
      await api.status(107);
      await vi.advanceTimersByTimeAsync(10000); // 10s após a resposta: ainda dentro do prazo (15s)
      await api.status(107);
      esperar(invocarFuncao).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(6000); // 16s após a resposta: prazo vencido
      await api.status(107);
      esperar(invocarFuncao).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

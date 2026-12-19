// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { canalDaConta, useCupomDoCaixa } from "./useCupomDoCaixa";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, tela;
afterEach(() => act(() => root?.unmount()));

async function montar(validarCupom) {
  const notify = vi.fn();
  function Tela() {
    const [total, setTotal] = useState(100);
    const [mapa, setCupomPorConta] = useState({});
    const [status, setStatus] = useState({ status: "vazio" });
    const [emProcessamento, setProcessando] = useState(false); // sinaliza validação do cupom em andamento
    const conta = { key: "Mesa 01" };
    const acoes = useCupomDoCaixa({
      conta, cupom: mapa[conta.key] || null, total, validarCupom, notify,
      setCupomPorConta, setStatus, setProcessando, setBufferEntrada: () => {},
    });
    tela = { ...acoes, setTotal, mapa, status, processando: emProcessamento };
    return null;
  }
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Tela />));
  return notify;
}

describe("cupom no caixa", () => {
  it("aplica com o código em maiúsculas e avisa o desconto", async () => {
    const validar = vi.fn(async () => ({ ok: true, id: 7, desconto: 5, restantes: 2 }));
    const notify = await montar(validar);
    const fechar = vi.fn();
    await act(async () => tela.aplicarCupom(" prime10 ", fechar));
    expect(validar).toHaveBeenCalledWith({ codigo: "PRIME10", valorConta: 100, canal: "interno" });
    expect(tela.mapa["Mesa 01"]).toEqual({ id: 7, codigo: "PRIME10", desconto: 5, restantes: 2, base: 100 });
    expect(notify).toHaveBeenCalledWith("success", expect.stringContaining("2 restante(s)"));
    expect(fechar).toHaveBeenCalled();
    expect(tela.processando).toBe(false);
  });

  it("quando a conta muda, confere de novo e retira o que deixou de valer", async () => {
    const validar = vi.fn()
      .mockResolvedValueOnce({ ok: true, id: 7, desconto: 5 })
      .mockResolvedValueOnce({ ok: true, desconto: 8 })
      .mockResolvedValueOnce({ ok: false, motivo: "Consumo mínimo" });
    const notify = await montar(validar);
    await act(async () => tela.aplicarCupom("X10"));
    await act(async () => tela.setTotal(120));
    expect(tela.mapa["Mesa 01"]).toMatchObject({ desconto: 8, base: 120 });
    await act(async () => tela.setTotal(40));
    expect(tela.mapa).toEqual({});
    expect(notify).toHaveBeenLastCalledWith("error", "Consumo mínimo");
  });

  it("enquanto digita, só consulta a partir de 3 letras, e remover limpa", async () => {
    const validar = vi.fn(async () => ({ ok: false }));
    await montar(validar);
    await act(async () => tela.prevalidarCupomDigitado("ab"));
    expect(validar).not.toHaveBeenCalled();
    expect(tela.status.status).toBe("digitando");
    await act(async () => tela.prevalidarCupomDigitado("abc"));
    expect(tela.status.status).toBe("nao_encontrado");
    await act(async () => tela.removerCupom());
    expect(tela.status.status).toBe("vazio");
  });

  it("conta externa vale como canal externo", () => {
    expect([canalDaConta({ externo: true }), canalDaConta(null)]).toEqual(["externo", "interno"]);
  });
});

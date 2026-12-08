// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { decidirAtualizacao, tentativaRecente, registrarTentativa, useAtualizacaoAutomatica, ESPERA_REPETIR_MS } from "./atualizacaoAutomatica.js";
import { motivosVendaEmAndamento, vendaEmAndamento, janelaAbertaNaTela } from "../pages/pdv/pdvVendaEmAndamento.js";
import { marcarAtualizacao, atualizacaoConcluida, esquecerAtualizacao } from "./versaoApp.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("decidir quando o caixa pode se atualizar sozinho", () => {
  it("sem versão nova: nada", () => {
    expect(decidirAtualizacao({ desatualizada: false, emAndamento: false, inativoMs: 999999 })).toBe("nada");
  });
  it("versão nova com venda em andamento: só espera, mesmo parado há muito tempo", () => {
    expect(decidirAtualizacao({ desatualizada: true, emAndamento: true, inativoMs: 999999 })).toBe("aguardando");
  });
  it("versão nova, sem venda, mas alguém mexeu há pouco: espera", () => {
    expect(decidirAtualizacao({ desatualizada: true, emAndamento: false, inativoMs: 5000, ociosoMs: 20000 })).toBe("aguardando");
  });
  it("versão nova, sem venda e tela parada: pronto para a contagem", () => {
    expect(decidirAtualizacao({ desatualizada: true, emAndamento: false, inativoMs: 20000, ociosoMs: 20000 })).toBe("pronto");
  });
  it("já tentou recarregar para esta versão há pouco: não entra em laço", () => {
    expect(decidirAtualizacao({ desatualizada: true, emAndamento: false, inativoMs: 999999, suspensa: true })).toBe("aguardando");
  });
});

describe("proteção contra recarregar em laço", () => {
  beforeEach(() => sessionStorage.clear());
  it("guarda a tentativa por versão e libera depois de 10 minutos", () => {
    registrarTentativa("bbbbbbb", 1000);
    expect(tentativaRecente("bbbbbbb", 1000 + 60_000)).toBe(true);
    expect(tentativaRecente("ccccccc", 1000 + 60_000)).toBe(false); // outra versão nova: pode tentar
    expect(tentativaRecente("bbbbbbb", 1000 + ESPERA_REPETIR_MS + 1)).toBe(false);
  });
  it("sessionStorage quebrado não derruba nada", () => {
    const ruim = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(tentativaRecente("b", 0, ruim)).toBe(false);
    expect(() => registrarTentativa("b", 0, ruim)).not.toThrow();
  });
});

describe("venda em andamento no caixa", () => {
  it("caixa parado, sem nada digitado nem janela: livre", () => {
    expect(motivosVendaEmAndamento({ pagamentosPorConta: { a: [] }, cupomPorConta: {}, ajustePorConta: { a: {} }, busca: "  ", passo: 0 })).toEqual([]);
  });
  it("pagamento parcial, cupom, desconto, passo de pagamento, pesagem/janela, digitação e emissão: bloqueiam", () => {
    expect(vendaEmAndamento({ pagamentosPorConta: { a: [{ valor: 10 }] } })).toBe(true);
    expect(vendaEmAndamento({ cupomPorConta: { a: { codigo: "X" } } })).toBe(true);
    expect(vendaEmAndamento({ ajustePorConta: { a: { desconto: 5 } } })).toBe(true);
    expect(vendaEmAndamento({ passo: 1 })).toBe(true);
    expect(vendaEmAndamento({ modal: "incluir" })).toBe(true);
    expect(vendaEmAndamento({ bufferEntrada: "12,5" })).toBe(true);
    expect(vendaEmAndamento({ busca: "coca" })).toBe(true);
    expect(vendaEmAndamento({ emissaoFiscalModal: { codigo: 1 } })).toBe(true);
    expect(vendaEmAndamento({ processando: true })).toBe(true);
    expect(vendaEmAndamento({ campoComTexto: true })).toBe(true);
  });
});

function Sonda({ props, saida }) {
  const r = useAtualizacaoAutomatica(props);
  useEffect(() => { saida.guardar(r); });
  return null;
}
const novaSaida = () => { const s = { atual: null }; s.guardar = (r) => { s.atual = r; }; return s; };

describe("useAtualizacaoAutomatica (relógio falso)", () => {
  let div, root;
  beforeEach(() => { vi.useFakeTimers(); sessionStorage.clear(); div = document.createElement("div"); document.body.appendChild(div); root = createRoot(div); });
  afterEach(() => { act(() => root.unmount()); div.remove(); vi.useRealTimers(); });
  const montar = (props, saida) => act(() => root.render(<Sonda props={props} saida={saida} />));
  // Avança de meio em meio segundo, deixando o React renderizar entre os tiques (como no navegador).
  const passar = (ms) => { for (let t = 0; t < ms; t += 500) act(() => { vi.advanceTimersByTime(Math.min(500, ms - t)); }); };

  it("sem venda: espera ficar ocioso, conta e recarrega uma vez só", () => {
    const atualizar = vi.fn(); const saida = novaSaida();
    const props = { desatualizada: true, publicada: "bbbbbbb", emAndamento: false, ociosoMs: 5000, contagemSeg: 3, atualizar };
    montar(props, saida);
    passar(2000);
    expect(saida.atual.estado).toBe("aguardando");
    passar(4000);
    expect(saida.atual.estado).toBe("contagem");
    passar(4000);
    expect(atualizar).toHaveBeenCalledTimes(1);
    passar(10000);
    expect(atualizar).toHaveBeenCalledTimes(1);
    expect(tentativaRecente("bbbbbbb")).toBe(true);
  });

  it("toque na tela durante a contagem adia; venda começando cancela", () => {
    const atualizar = vi.fn(); const saida = novaSaida();
    const base = { desatualizada: true, publicada: "bbbbbbb", emAndamento: false, ociosoMs: 3000, contagemSeg: 5, atualizar };
    montar(base, saida);
    passar(4000);
    expect(saida.atual.estado).toBe("contagem");
    act(() => { window.dispatchEvent(new Event("pointerdown")); });
    passar(1000);
    expect(saida.atual.estado).toBe("aguardando");
    passar(4000);
    expect(saida.atual.estado).toBe("contagem");
    montar({ ...base, emAndamento: true }, saida); // operador abriu uma venda
    expect(saida.atual.estado).toBe("aguardando");
    passar(60000);
    expect(atualizar).not.toHaveBeenCalled();
    montar({ ...base, emAndamento: false }, saida);
    passar(10000);
    expect(atualizar).toHaveBeenCalledTimes(1);
  });

  it("já tentou para esta versão: não recarrega de novo sozinho (fica só o aviso)", () => {
    registrarTentativa("bbbbbbb");
    const atualizar = vi.fn(); const saida = novaSaida();
    montar({ desatualizada: true, publicada: "bbbbbbb", emAndamento: false, ociosoMs: 1000, contagemSeg: 1, atualizar }, saida);
    passar(30000);
    expect(saida.atual.suspensa).toBe(true);
    expect(atualizar).not.toHaveBeenCalled();
  });

  it("sem versão nova: nunca recarrega", () => {
    const atualizar = vi.fn(); const saida = novaSaida();
    montar({ desatualizada: false, publicada: null, emAndamento: false, ociosoMs: 1000, contagemSeg: 1, atualizar }, saida);
    passar(60000);
    expect(saida.atual.estado).toBe("nada");
    expect(atualizar).not.toHaveBeenCalled();
  });
});

describe("redes de segurança da Venda PDV e 'Sistema atualizado'", () => {
  beforeEach(() => { sessionStorage.clear(); document.body.innerHTML = ""; });
  it("janela aberta na página (role=dialog/aria-modal/dialog aberto) conta como venda em andamento", () => {
    expect(janelaAbertaNaTela()).toBe(false);
    document.body.innerHTML = '<div role="dialog">Fechamento</div>';
    expect(janelaAbertaNaTela()).toBe(true);
    expect(vendaEmAndamento({ janelaNaTela: true })).toBe(true);
    expect(vendaEmAndamento({ notaEmitindo: true })).toBe(true);
  });
  it("mostra 'atualizado' só quando a aba voltou numa versão diferente, dentro de 10 min", () => {
    marcarAtualizacao("aaaaaaa", 1000);
    expect(atualizacaoConcluida("aaaaaaa", 2000)).toBeNull(); // continuou antiga
    expect(atualizacaoConcluida("bbbbbbb", 2000)).toEqual({ de: "aaaaaaa", para: "bbbbbbb" });
    expect(atualizacaoConcluida("bbbbbbb", 1000 + 11 * 60 * 1000)).toBeNull(); // marca velha
    expect(atualizacaoConcluida("local", 2000)).toBeNull();
    esquecerAtualizacao();
    expect(atualizacaoConcluida("bbbbbbb", 2000)).toBeNull();
  });
});

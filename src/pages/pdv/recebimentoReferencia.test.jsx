// @vitest-environment jsdom
// Referência do recebimento (migration 396) e ajuste acima do limite com autorização do supervisor (migration 395).
// O comportamento no banco é provado em supabase/tests/recebimentos-395-396-integration.sql.
import { readdirSync, readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { autorizarAjuste } from "../../lib/supervisorPdv.js";
import DetalheDaVenda from "../admin/relatorios/DetalheDaVenda.jsx";
import { impedimentoDoFechamento, dadosDaVendaConcluida, montarBaixa } from "./pdvFechamento.js";
import { motivoSemPagamentoParcial } from "./pdvFechamentoApoio.js";
import { comprovanteDaVenda } from "./pdvImpressoes.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

describe("desconto acima do limite", () => {
  const conta = { recebido: 70, totalCobrar: 70, desconto: 30, limiteDesconto: 10, acrescimo: 0, limiteAcrescimo: 5, motivo: "cliente antigo" };
  it("só fecha com a autorização, e até o valor autorizado", () => {
    expect(impedimentoDoFechamento(conta).erro).toContain("Desconto acima do limite");
    expect(impedimentoDoFechamento({ ...conta, autorizado: { desconto: 30 } })).toBeNull();
    expect(impedimentoDoFechamento({ ...conta, desconto: 30.01, autorizado: { desconto: 30 } }).erro).toContain("Desconto acima do limite");
    expect(impedimentoDoFechamento({ ...conta, autorizado: { acrescimo: 30 } }).erro).toContain("Desconto acima do limite");
  });
  const banco = (r) => ({ rpc: vi.fn().mockResolvedValue(r) });
  const pedido = { pedidoIds: ["P1"], tipo: "desconto", valor: 30, motivo: "cliente antigo", pin: "4321" };
  it("o banco confere o PIN e responde quem autorizou", async () => {
    const s = banco({ data: { ok: true, autorizadoPor: "Marta" }, error: null });
    expect(await autorizarAjuste(s, pedido)).toEqual({ ok: true, autorizadoPor: "Marta" });
    expect(s.rpc).toHaveBeenCalledWith("app_ajuste_autorizar", { p_pedido_ids: ["P1"], p_tipo: "desconto", p_valor: 30, p_motivo: "cliente antigo", p_pin: "4321" });
  });
  it("PIN errado, bloqueio, falha e banco sem a 395", async () => {
    expect((await autorizarAjuste(banco({ data: { ok: false, code: "INVALID_PIN" }, error: null }), pedido)).motivo).toBe("PIN incorreto.");
    expect((await autorizarAjuste(banco({ data: { ok: false, code: "TOO_MANY_ATTEMPTS" }, error: null }), pedido)).motivo).toContain("Muitas tentativas");
    expect((await autorizarAjuste(banco({ data: null, error: { message: "Failed to fetch" } }), pedido)).ok).toBe(false);
    expect(await autorizarAjuste(banco({ data: null, error: { code: "PGRST202" } }), pedido)).toEqual({ ok: true, ausente: true });
  });
});

describe("pagamento parcial sem caixa", () => {
  const base = { conta: {}, pedidos: [{}], caixaAberto: null, restante: 10 };
  it("só na loja que não controla o caixa", () => {
    expect(motivoSemPagamentoParcial(base)).toContain("Abra o caixa");
    expect(motivoSemPagamentoParcial({ ...base, semControle: true })).toBeNull();
  });
});

describe("referência", () => {
  const conta = { mesa: "Mesa 1", comandas: ["C1"] };
  const valores = { subtotal: 50, taxaValor: 0, taxaRemovida: true, acrescimo: 0, descontoManual: 0, total: 50, descontoCupom: 0, taxaEntrega: 0, totalCobrar: 50 };
  const info = montarBaixa({ conta, pedidos: [{ id: "P1", items: [] }], pagamentos: [{ forma: "PIX", valor: 20, pagador: "João", referencia: "REC-000007" }, { forma: "Dinheiro", valor: 30 }], parciais: [], parcelasLocais: [], valores, troco: 0, motivo: "", cupom: null });
  const venda = (baixa) => dadosDaVendaConcluida({ conta, pedidos: [], info, valores, pontosGanhos: 0, codigo: "PAG-123456", baixa });
  it.each(["completo", "simplificado", "entrega"])("sai no comprovante %s", (variante) => {
    expect(comprovanteDaVenda({ dados: venda({ referencia: "REC-000008" }), variante }).html).toContain("REC-000008");
  });
  it("o parcial mostra a dele; banco sem a 396 mantém o código antigo", () => {
    expect(comprovanteDaVenda({ dados: venda({ referencia: "REC-000008" }) }).html).toContain("REC-000007");
    expect(comprovanteDaVenda({ dados: venda({}) }).html).toContain("PAG-123456");
  });
  it("detalhe da venda mostra referência, caixa e quem autorizou o desconto", async () => {
    const dados = { venda: { id: 3, total: 70, vendido_em: "2026-12-26T18:00:00Z", pedidos_ids: ["P1"], canal: "mesa", formas: [], origem: "venda" }, itens: [], notas: [], estoque: [], pontos: [], estorno: null,
      recebimento: { referencia: "REC-000001", caixaId: null, pdv: null }, autorizacoes: [{ tipo: "desconto", valor: 30, por: "Marta", pediu: "Ana", quando: "2026-12-26T17:00:00Z" }] };
    el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
    await act(async () => root.render(<DetalheDaVenda supabase={{ rpc: async () => ({ data: dados, error: null }) }} vendaId={3} onFechar={() => {}} />));
    const t = document.body.textContent;
    expect(t).toContain("REC-000001");
    expect(t).toContain("Recebido sem caixa");
    expect(t).toContain("Desconto autorizado porMarta");
    expect(t).toContain("pedido por Ana");
  });
});

describe("migrations", () => {
  it.each([["395", "app_ajuste_autorizar"], ["396", "tg_recebimento_referencia"]])("%s é única e fecha a função ao visitante", (numero, funcao) => {
    const arquivos = readdirSync("supabase/migrations").filter((a) => a.startsWith(`${numero}_`));
    expect(arquivos).toHaveLength(1);
    const sql = readFileSync(`supabase/migrations/${arquivos[0]}`, "utf8");
    expect(sql).toMatch(new RegExp(`revoke all on function public\\.${funcao}\\([^)]*\\) from public, anon`));
  });
});

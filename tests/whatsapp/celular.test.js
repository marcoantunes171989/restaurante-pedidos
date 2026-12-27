import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { conversaDoCliente, formasDoCelular, pesquisasDoCliente } from "../../supabase/functions/whatsapp-evolution/celular.js";

const fonte = readFileSync("supabase/functions/whatsapp-evolution/index.ts", "utf8");

describe("formasDoCelular", () => {
  it("acha o mesmo celular com e sem o 9", () => {
    expect(formasDoCelular("31996992216")).toEqual(["31996992216", "3196992216"]);
    expect(formasDoCelular("3196992216")).toEqual(["3196992216", "31996992216"]);
  });
  it("não junta celular com o telefone fixo de outra pessoa", () => {
    expect(formasDoCelular("11934567890")).toEqual(["11934567890"]);
    expect(formasDoCelular("1134567890")).toEqual(["1134567890"]);
  });
  it("vazio não procura nada", () => expect(formasDoCelular(null)).toEqual([]));
});

/** Consulta falsa: guarda os filtros e devolve `linhas`. */
function consultaFalsa(linhas = []) {
  const filtros = [];
  const q = { filtros };
  for (const m of ["select", "eq", "in", "or", "order"]) q[m] = (...a) => { filtros.push([m, ...a]); return q; };
  q.limit = async () => ({ data: linhas });
  return q;
}

describe("conversaDoCliente", () => {
  it("reaproveita a conversa que o WhatsApp abriu sem o 9, só na mesma loja", async () => {
    const q = consultaFalsa([{ jid: "553196992216@s.whatsapp.net", telefone: "553196992216" }]);
    const conversaDe = vi.fn().mockResolvedValue({ id: 7 });
    const r = await conversaDoCliente({ db: { from: () => q }, conversaDe, lojaId: 9, telefone: "5531996992216", nome: "Ana" });
    expect(r).toEqual({ id: 7 });
    expect(conversaDe).toHaveBeenCalledWith(9, "553196992216@s.whatsapp.net", "553196992216", "Ana");
    expect(q.filtros).toContainEqual(["eq", "loja_id", 9]);
    expect(q.filtros).toContainEqual(["in", "telefone", ["5531996992216", "553196992216"]]);
  });
  it("sem conversa anterior, cria com o telefone do pedido", async () => {
    const conversaDe = vi.fn().mockResolvedValue({ id: 8 });
    await conversaDoCliente({ db: { from: () => consultaFalsa() }, conversaDe, lojaId: 9, telefone: "5531996992216" });
    expect(conversaDe).toHaveBeenCalledWith(9, "5531996992216@s.whatsapp.net", "5531996992216", "");
  });
});

describe("pesquisasDoCliente", () => {
  it("acha a pesquisa da conversa ou do mesmo celular, presa à loja", () => {
    const q = pesquisasDoCliente(consultaFalsa(), { lojaId: 9, conversaId: 5, telefone: "3196992216" });
    expect(q.filtros).toEqual([["eq", "loja_id", 9], ["or", "conversa_id.eq.5,telefone.in.(3196992216,31996992216)"]]);
  });
  it("telefone oculto: só pela conversa", () => {
    const q = pesquisasDoCliente(consultaFalsa(), { lojaId: 9, conversaId: 5, telefone: null });
    expect(q.filtros).toEqual([["eq", "loja_id", 9], ["eq", "conversa_id", 5]]);
  });
});

describe("robô usa as duas formas do celular", () => {
  it("comprovante do Pix e pedidos do cliente", () => {
    expect(fonte).not.toMatch(/\.eq\("cliente_telefone"/);
    expect(fonte.match(/\.eq\("loja_id", lojaId\)\.in\("cliente_telefone", formasDoCelular\(/g)).toHaveLength(2);
  });
  it("avisos do pedido e pesquisa reaproveitam a conversa", () => {
    expect(fonte.match(/await conversaDoCliente\(/g)).toHaveLength(5);
  });
});

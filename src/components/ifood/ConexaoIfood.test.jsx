// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import ConexaoIfood from "./ConexaoIfood.jsx";
import { semFormaIfood } from "../../lib/ifood";
import { validarConexao } from "../../../server/ifood/servico.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = null; vi.unstubAllGlobals(); });

const ID = "1a2b3c4d-1111-2222-3333-444455556666";
const banco = (dono = null) => ({ lojaDoMerchant: async () => dono });
const ifood = (lojas = [{ id: ID, name: "Burger Station" }]) => ({ token: async () => "t", lojas: async () => lojas, eventos: async () => [] });

describe("teste da ligação com o iFood", () => {
  it("passa por chaves, acesso, loja autorizada e busca de pedidos", async () => {
    const itens = await validarConexao({ banco: banco(), ifood: ifood() }, 9, ID, { confirmado: true });
    expect(itens.map((i) => [i.id, i.ok])).toEqual([["chaves", true], ["acesso", true], ["loja", true], ["confirmacao", true], ["pedidos", true]]);
    expect(itens[2].titulo).toContain("Burger Station");
  });

  it("sem a confirmação do suporte não mostra o nome da loja nem busca pedidos", async () => {
    const itens = await validarConexao({ banco: banco(), ifood: ifood() }, 9, ID);
    expect(itens.at(-1)).toMatchObject({ id: "confirmacao", ok: false });
    expect(JSON.stringify(itens)).not.toContain("Burger Station");
  });

  it("para no que falta: sem chaves, loja não autorizada ou ID de outra loja (sem revelar o nome)", async () => {
    expect((await validarConexao({ banco: banco(), ifood: null }, 9, ID)).map((i) => i.ok)).toEqual([false]);
    expect((await validarConexao({ banco: banco(), ifood: ifood([]) }, 9, ID)).at(-1)).toMatchObject({ id: "loja", ok: false });
    const outra = (await validarConexao({ banco: banco(3), ifood: ifood() }, 9, ID)).at(-1);
    expect(outra).toMatchObject({ id: "loja", ok: false });
    expect(JSON.stringify(outra)).not.toContain("Burger Station");
  });

  it("a finalizadora iFood não é opção de recebimento", () => {
    expect(semFormaIfood([{ nome: "PIX", tipo: "pix" }, { nome: "iFood", tipo: "ifood" }]).map((f) => f.nome)).toEqual(["PIX"]);
  });

  it("a tela pede só o ID da loja e não oferece iFood para dinheiro e cartão", async () => {
    const formas = [{ id: 1, nome: "Dinheiro", tipo: "dinheiro" }, { id: 2, nome: "iFood", tipo: "ifood" }];
    const onSalvar = vi.fn();
    el = document.body.appendChild(document.createElement("div"));
    await act(async () => {
      root = createRoot(el);
      root.render(<ConexaoIfood lojaId={9} config={{ merchantId: ID, ativo: true }} formas={formas} credenciais onFechar={() => {}} onSalvar={onSalvar} onSimular={() => {}} />);
    });
    const texto = document.body.textContent;
    expect(texto).toContain("Onde encontro esse ID?");
    expect(document.querySelectorAll("input[type=password]")).toHaveLength(0);
    expect([...document.querySelectorAll("option")].map((o) => o.textContent)).not.toContain("iFood");
    await act(async () => { [...document.querySelectorAll("button")].find((b) => b.textContent === "Salvar").click(); });
    expect(onSalvar.mock.calls[0][0]).toMatchObject({ merchantId: ID, formaDinheiroId: 1 });
  });
});

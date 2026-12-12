// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CadastroComandasManual from "./CadastroComandasManual";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz, el;
afterEach(() => { act(() => raiz?.unmount()); el?.remove(); raiz = el = null; });
const q = (id) => document.querySelector(`[data-testid="${id}"]`);
async function digitar(campo, valor) {
  const proto = campo.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : campo.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value").set.call(campo, valor);
    campo.dispatchEvent(new Event(campo.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
}
const CADASTRO = [{ codigo: "HAM-000001", lojaId: 9 }, { codigo: "HAM-000002", lojaId: 9 }];

async function montar() {
  const onCadastrar = vi.fn(async () => {});
  el = document.createElement("div"); document.body.appendChild(el);
  raiz = createRoot(el);
  await act(async () => raiz.render(<CadastroComandasManual prefixoLoja="HAM" comandasRegistradas={CADASTRO} onCadastrar={onCadastrar} />));
  return { onCadastrar };
}

describe("Cadastrar comandas manualmente", () => {
  it("uma a uma: número vira HAM-000007, já cadastrada aparece marcada e não é gravada de novo", async () => {
    const { onCadastrar } = await montar();
    await digitar(q("cadastro-uma-campo"), "7");
    await act(async () => { q("cadastro-uma-adicionar").click(); });
    await digitar(q("cadastro-uma-campo"), "HAM-000001");
    await act(async () => { q("cadastro-uma-adicionar").click(); });
    expect(q("cadastro-previa").textContent).toContain("HAM-000007");
    expect(q("cadastro-previa").textContent).toMatch(/1 já cadastrada/);
    expect(q("cadastro-qtd-novas").textContent).toBe("1 nova(s)");
    await act(async () => { q("cadastro-salvar").click(); });
    expect(onCadastrar).toHaveBeenCalledWith(["HAM-000007"]);
    expect(q("cadastro-resultado").textContent).toMatch(/1 comanda\(s\) cadastrada\(s\) · 1 já existia/);
  });

  it("zeros à esquerda não criam outra comanda: 2, 02, 0002 e HAM-0002 já existem; 12345 passa de 4 dígitos", async () => {
    const { onCadastrar } = await montar();
    for (const t of ["2", "02", "0002", "HAM-0002", "12"]) {
      await digitar(q("cadastro-uma-campo"), t);
      await act(async () => { q("cadastro-uma-adicionar").click(); });
    }
    expect(q("cadastro-qtd-novas").textContent).toBe("1 nova(s)"); // só a 12
    expect(q("cadastro-previa").textContent).toMatch(/1 já cadastrada/);
    await digitar(q("cadastro-uma-campo"), "12345");
    await act(async () => { q("cadastro-uma-adicionar").click(); });
    expect(document.body.textContent).toMatch(/de 1 a 9999/);
    expect(q("cadastro-qtd-novas").textContent).toBe("1 nova(s)");
    await act(async () => { q("cadastro-salvar").click(); });
    expect(onCadastrar).toHaveBeenCalledWith(["HAM-000012"]);
  });

  it("código de outra loja é recusado com explicação", async () => {
    await montar();
    await digitar(q("cadastro-uma-campo"), "BUR-000001");
    await act(async () => { q("cadastro-uma-adicionar").click(); });
    expect(document.body.textContent).toMatch(/não é uma comanda desta loja/);
    expect(q("cadastro-qtd-novas").textContent).toBe("0 nova(s)");
  });

  it("faixa: 1 a 5 → 3 novas (1 e 2 já existem)", async () => {
    const { onCadastrar } = await montar();
    await act(async () => { q("cadastro-modo-faixa").click(); });
    await digitar(q("cadastro-faixa-de"), "1");
    await digitar(q("cadastro-faixa-ate"), "5");
    expect(q("cadastro-qtd-novas").textContent).toBe("3 nova(s)");
    await act(async () => { q("cadastro-salvar").click(); });
    expect(onCadastrar).toHaveBeenCalledWith(["HAM-000003", "HAM-000004", "HAM-000005"]);
  });

  it("lista colada: inválidos são mostrados e ficam de fora", async () => {
    const { onCadastrar } = await montar();
    await act(async () => { q("cadastro-modo-lista").click(); });
    await digitar(q("cadastro-lista-campo"), "HAM-000101\n102\nxyz");
    expect(q("cadastro-invalidos").textContent).toContain("xyz");
    await act(async () => { q("cadastro-salvar").click(); });
    expect(onCadastrar).toHaveBeenCalledWith(["HAM-000101", "HAM-000102"]);
  });

  it("sem câmera no aparelho, o leitor aceita digitar e adiciona à lista", async () => {
    await montar();
    await act(async () => { q("cadastro-camera").click(); });
    expect(q("leitor-erro").textContent).toMatch(/não acessa a câmera/);
    await digitar(q("leitor-digitar"), "33");
    await act(async () => { q("leitor-usar").click(); });
    expect(q("leitor-lidos").textContent).toContain("HAM-000033");
    await act(async () => { q("leitor-concluir").click(); });
    expect(q("leitor-comanda-camera")).toBeNull();
    expect(q("cadastro-previa").textContent).toContain("HAM-000033");
  });
});

// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LimiteDeQuebra, QuebraDoCaixa } from "./QuebraDeCaixa.jsx";
import { htmlDaPromissoria, htmlDoTitulo, imprimirVia, valorPorExtenso } from "../../lib/quebraDeCaixa.js";
import { jaEhVenda } from "../../lib/financeiro.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let container; let root;
beforeEach(() => { container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });
const montar = async (tela) => { await act(async () => { root.render(tela); }); await act(async () => {}); };
const porTeste = (id) => container.querySelector(`[data-testid="${id}"]`);
const botao = (nome) => [...container.querySelectorAll("button")].find((b) => b.textContent.includes(nome));

const rpc = (respostas) => ({ rpc: vi.fn(async (nome) => respostas[nome] ?? { data: null, error: null }) });
const titulo = { numero: 7, valor: 50, limite: 20, operador: "Maria <Caixa>", emitidoEm: "2026-12-30", vencimento: "2027-01-29", situacao: "pendente", caixa: "FC-0004-01", empresa: "Casa", documento: null };

describe("valor por extenso", () => {
  it.each([
    [0.01, "um centavo"], [1, "um real"], [50, "cinquenta reais"], [100, "cem reais"], [123.45, "cento e vinte e três reais e quarenta e cinco centavos"],
    [1000, "mil reais"], [1050, "mil e cinquenta reais"], [1200, "mil e duzentos reais"], [1234, "mil duzentos e trinta e quatro reais"],
    [1000000, "um milhão de reais"], [2000001, "dois milhões e um reais"],
  ])("%s", (v, texto) => expect(valorPorExtenso(v)).toBe(texto));
});

describe("vias para imprimir", () => {
  it("a promissória leva valor, vencimento e emitente, sem interpretar o nome como HTML", () => {
    const html = htmlDaPromissoria(titulo);
    expect(html).toContain("NOTA PROMISSÓRIA");
    expect(html).toContain("cinquenta reais");
    expect(html).toContain("29/01/2027");
    expect(html).toContain("Maria &lt;Caixa&gt;");
    expect(html).not.toContain("Maria <Caixa>");
  });
  it("o título diz que não é boleto", () => expect(htmlDoTitulo(titulo)).toContain("Não é boleto bancário"));
  it("avisa quando a janela é bloqueada", () => expect(imprimirVia("x", () => null)).toBe(false));
});

describe("na conferência", () => {
  const com = (data) => rpc({ app_quebra_do_caixa: { data, error: null } });
  const tela = (dados, conferido, diferenca) => <QuebraDoCaixa supabase={com(dados)} caixaId={4} conferido={conferido} diferenca={diferenca} />;

  it("avisa antes de concluir quando a falta passa do limite", async () => {
    await montar(tela({ limite: 20, operador: "Maria", titulo: null }, false, -50));
    expect(porTeste("quebra-aviso").textContent).toContain("Maria");
  });
  it.each([["falta igual ao limite", -20], ["sobra", 30]])("não avisa com %s", async (_, diferenca) => {
    await montar(tela({ limite: 20, operador: "Maria", titulo: null }, false, diferenca));
    expect(porTeste("quebra-aviso")).toBeNull();
  });
  it("mostra o título com as duas impressões", async () => {
    await montar(tela({ limite: 20, operador: "Maria", titulo }, true, -50));
    expect(porTeste("quebra-titulo").textContent).toContain("QC-7");
    expect(botao("Imprimir promissória")).toBeDefined();
    expect(botao("Imprimir título")).toBeDefined();
  });
});

describe("casos que a revisão apontou", () => {
  const tela = (dados, conferido) => <QuebraDoCaixa supabase={rpc({ app_quebra_do_caixa: { data: dados, error: null } })} caixaId={4} conferido={conferido} diferenca={-50} />;
  it("janela bloqueada não esconde o título", async () => {
    const abrir = vi.spyOn(window, "open").mockReturnValue(null);
    await montar(tela({ limite: 20, operador: "Maria", titulo }, true));
    await act(async () => { botao("Imprimir promissória").click(); });
    expect(container.textContent).toContain("bloqueou");
    expect(botao("Imprimir título")).toBeDefined();
    abrir.mockRestore();
  });
  it("título cancelado: avisa no conferido e volta a alertar no reaberto", async () => {
    const dados = { limite: 20, operador: "Maria", titulo: { ...titulo, situacao: "cancelado" } };
    await montar(tela(dados, true));
    expect(porTeste("quebra-cancelado")).not.toBeNull();
    await montar(tela(dados, false));
    expect(porTeste("quebra-aviso").textContent).toContain("Maria");
  });
  it("sem operador identificado, diz que não gera", async () => {
    await montar(tela({ limite: 20, operador: null, titulo: null }, false));
    expect(porTeste("quebra-aviso").textContent).toContain("nenhum título");
  });
});

describe("parâmetro", () => {
  it("grava o limite digitado", async () => {
    const supabase = rpc({ app_quebra_config: { data: { limite: null }, error: null }, app_quebra_definir_limite: { data: { limite: 20 }, error: null } });
    await montar(<LimiteDeQuebra supabase={supabase} lojaId={1} />);
    const campo = container.querySelector("input");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, "20,00");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { botao("Gravar limite").click(); });
    expect(supabase.rpc).toHaveBeenCalledWith("app_quebra_definir_limite", { p_loja_id: 1, p_limite: 20 });
    expect(container.textContent).toContain("Ligado: falta acima de");
  });
  it("some quando o banco não tem a função", async () => {
    await montar(<LimiteDeQuebra supabase={rpc({ app_quebra_config: { data: null, error: { code: "PGRST202", message: "Could not find the function" } } })} lojaId={1} />);
    expect(container.textContent).toBe("");
  });
});

describe("resultado financeiro", () => {
  it("o recebimento da quebra não conta de novo como receita", () => {
    expect(jaEhVenda({ tipo: "receita", categoria: "Quebra de caixa" })).toBe(true);
    expect(jaEhVenda({ tipo: "receita", categoria: "Outros" })).toBe(false);
  });
});

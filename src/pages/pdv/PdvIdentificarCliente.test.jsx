// @vitest-environment jsdom
// Janela "Identificar cliente" do PDV: o telefone é a chave, o cadastro existente aparece sozinho
// e a confirmação entrega { nome, telefone (só dígitos), jaCadastrado }.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import ModalIdentificarCliente from "./PdvIdentificarCliente.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const clientes = [
  { telefone: "(11) 91234-5678", nome: "Ana", pontos: 120 },
  { telefone: "11987654321", nome: "Beto", pontos: 0 },
  { telefone: "1133334444", nome: "", pontos: null },
  { telefone: "98765432", nome: "Caio", pontos: 5 }, // telefone de 8 dígitos: o menor que a busca aceita
];

const montados = [];

afterEach(() => {
  montados.splice(0).forEach(({ root, el }) => {
    act(() => root.unmount());
    el.remove();
  });
});

/** Renderiza a janela e devolve consultas sobre o que o caixa está vendo. */
async function abrir(props = {}) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  montados.push({ root, el });
  await act(async () => { root.render(<ModalIdentificarCliente clientes={clientes} {...props} />); });

  const botao = (texto) => [...el.querySelectorAll("button")].find((b) => b.textContent.includes(texto));
  return {
    el,
    telefone: () => el.querySelector("#pdv-cli-telefone"),
    nome: () => el.querySelector("#pdv-cli-nome"),
    botao,
    botaoConfirmar: () => botao("Usar este cliente") || botao("Cadastrar cliente") || botao("Salvando"),
    textoDoAviso: () => [...el.querySelectorAll("p")].map((p) => p.textContent).find((t) => /cadastr/i.test(t) && !/^Cliente identificado/.test(t)) ?? null,
    digitarTelefone: (v) => escrever(el.querySelector("#pdv-cli-telefone"), v),
    digitarNome: (v) => escrever(el.querySelector("#pdv-cli-nome"), v),
    clicar: async (n) => { await act(async () => { n.click(); }); },
  };
}

/** Digita no campo como o navegador faz (setter nativo + evento input). */
async function escrever(campo, valor) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  await act(async () => {
    setter.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("PdvIdentificarCliente — o que a janela mostra ao abrir", () => {
  it("tem aparência de janela modal acessível, com cabeçalho, rodapé e confirmar verde", async () => {
    const tela = await abrir();
    const dialogo = tela.el.querySelector('[role="dialog"]');

    expect(dialogo.getAttribute("aria-modal")).toBe("true");
    expect(dialogo.getAttribute("aria-label")).toBe("Identificar cliente");
    expect(tela.el.querySelector("h2").textContent).toBe("Identificar cliente");
    expect(tela.el.textContent).toContain("Cliente identificado acumula pontos nesta compra e pode usá-los nas próximas.");
    expect(tela.telefone().getAttribute("placeholder")).toBe("(11) 90000-0000");
    expect(tela.telefone().getAttribute("inputmode")).toBe("numeric");
    expect(tela.nome().getAttribute("placeholder")).toBe("Nome do cliente");
    expect(tela.botaoConfirmar().className).toContain("btn-verde");
    expect(tela.el.querySelector('button[aria-label="Fechar"]')).not.toBeNull();
    expect(tela.botao("Cancelar").textContent).toBe("Cancelar");
    expect(tela.el.firstChild.className).toContain("z-[118]");
  });

  it.each([
    {
      cenario: "sem nenhum dado",
      props: {},
      telefone: "", nome: "", aviso: null, botao: "Cadastrar cliente", habilitado: false,
      pontos: "100 pontos equivalem a R$ 1,00",
    },
    {
      cenario: "telefone de cliente cadastrado com pontos",
      props: { telefoneInicial: "11912345678" },
      telefone: "(11) 91234-5678", nome: "Ana", aviso: "Cliente já cadastrado · Ana120 pts",
      botao: "Usar este cliente", habilitado: true,
    },
    {
      cenario: "cadastro vence o nome inicial e saldo zero não mostra pontos",
      props: { telefoneInicial: "11987654321", nomeInicial: "Zé" },
      telefone: "(11) 98765-4321", nome: "Beto", aviso: "Cliente já cadastrado · Beto",
      botao: "Usar este cliente", habilitado: true,
    },
    {
      cenario: "cadastro sem nome e sem pontos (nome vazio impede confirmar)",
      props: { telefoneInicial: "1133334444" },
      telefone: "(11) 3333-4444", nome: "", aviso: "Cliente já cadastrado",
      botao: "Usar este cliente", habilitado: false,
    },
    {
      cenario: "telefone sem cadastro, salvando",
      props: { telefoneInicial: "11900000000", nomeInicial: "Carla", salvando: true },
      telefone: "(11) 90000-0000", nome: "Carla", aviso: "Telefone sem cadastro — será cadastrado ao confirmar.",
      botao: "Salvando…", habilitado: false,
    },
    {
      cenario: "telefone curto demais para consultar a base, nome inicial nulo",
      props: { telefoneInicial: "119", nomeInicial: null },
      telefone: "(11) 9", nome: "", aviso: null, botao: "Cadastrar cliente", habilitado: false,
    },
    {
      cenario: "sem lista de clientes e outra taxa de pontos",
      props: { clientes: undefined, pontosPorReal: 10 },
      telefone: "", nome: "", aviso: null, botao: "Cadastrar cliente", habilitado: false,
      pontos: "10 pontos equivalem a R$ 1,00",
    },
  ])("mostra o estado certo: $cenario", async ({ props, telefone, nome, aviso, botao, habilitado, pontos }) => {
    const tela = await abrir(props);

    expect(tela.telefone().value).toBe(telefone);
    expect(tela.nome().value).toBe(nome);
    expect(tela.textoDoAviso()).toBe(aviso);
    expect(tela.botaoConfirmar().textContent).toBe(botao);
    expect(tela.botaoConfirmar().disabled).toBe(!habilitado);
    if (pontos) expect(tela.el.textContent).toContain(pontos);
  });
});

describe("PdvIdentificarCliente — aviso de cadastro", () => {
  it("cliente já cadastrado usa o aviso verde; telefone novo usa o aviso neutro", async () => {
    const tela = await abrir();
    const aviso = () => [...tela.el.querySelectorAll("p")].find((p) => /cadastr/i.test(p.textContent) && !/^Cliente identificado/.test(p.textContent));

    await tela.digitarTelefone("11912345678");
    expect(aviso().className).toContain("bg-[#F2FBF5]");
    expect(aviso().className).toContain("text-[var(--pp-success-text)]");

    await tela.digitarTelefone("11900000000");
    expect(aviso().className).toContain("bg-[var(--pp-bg)]");
    expect(aviso().className).not.toContain("text-[var(--pp-success-text)]");
  });
});

describe("PdvIdentificarCliente — digitação, confirmação e fechamento", () => {
  it("máscara do telefone: só consulta a base a partir de 8 dígitos e limita a 11 dígitos", async () => {
    const tela = await abrir();

    for (const [digitado, mostrado, consultou] of [
      ["1", "1", false],
      ["11", "11", false],
      ["1191234", "(11) 9123-4", false],
      ["11912345", "(11) 9123-45", true],
      ["11912345678", "(11) 91234-5678", true],
      ["1133334444", "(11) 3333-4444", true],
      ["119555566667", "(11) 95555-6666", true],
    ]) {
      await tela.digitarTelefone(digitado);
      expect(tela.telefone().value).toBe(mostrado);
      expect(tela.textoDoAviso() !== null).toBe(consultou);
    }
  });

  it("a busca na base já vale a partir de 8 dígitos", async () => {
    const tela = await abrir();

    await tela.digitarTelefone("98765432");

    expect(tela.textoDoAviso()).toBe("Cliente já cadastrado · Caio5 pts");
    expect(tela.nome().value).toBe("Caio");
  });

  it.each([
    ["9 dígitos (incompleto)", "119555566", true],
    ["10 dígitos (fixo)", "1155556666", false],
    ["11 dígitos (celular)", "11955556666", false],
  ])("telefone com %s: o botão fica desabilitado? %s", async (_descricao, digitos, desabilitado) => {
    const tela = await abrir();

    await tela.digitarTelefone(digitos);
    await tela.digitarNome("Maria");

    expect(tela.botaoConfirmar().disabled).toBe(desabilitado);
  });

  it("o nome do cadastro entra sozinho, mas o que o caixa digita passa a valer", async () => {
    const tela = await abrir();

    await tela.digitarTelefone("11912345678");
    expect(tela.nome().value).toBe("Ana");

    await tela.digitarNome("Outro nome");
    expect(tela.nome().value).toBe("Outro nome");
    expect(tela.botaoConfirmar().disabled).toBe(false);

    await tela.digitarNome("A");
    expect(tela.botaoConfirmar().disabled).toBe(true);
  });

  it("confirma o cadastro novo e o cliente existente entregando telefone só com dígitos e nome aparado", async () => {
    const onConfirmar = vi.fn();
    const onFechar = vi.fn();
    const tela = await abrir({ onConfirmar, onFechar, pontosPorReal: 50 });

    await tela.digitarTelefone("11955556666");
    await tela.digitarNome("  Maria  ");
    await tela.clicar(tela.botao("Cadastrar cliente"));
    expect(onConfirmar).toHaveBeenLastCalledWith({ nome: "Maria", telefone: "11955556666", jaCadastrado: false });

    await tela.digitarTelefone("11912345678");
    await tela.clicar(tela.botao("Usar este cliente"));
    expect(onConfirmar).toHaveBeenLastCalledWith({ nome: "Maria", telefone: "11912345678", jaCadastrado: true });
    expect(onConfirmar).toHaveBeenCalledTimes(2);
    expect(onFechar).not.toHaveBeenCalled();
  });

  it("Cancelar e o X chamam onFechar, e nada além disso é registrado", async () => {
    const onConfirmar = vi.fn();
    const onFechar = vi.fn();
    const tela = await abrir({ onConfirmar, onFechar });

    await tela.clicar(tela.botao("Cancelar"));
    await tela.clicar(tela.el.querySelector('button[aria-label="Fechar"]'));

    expect(onFechar).toHaveBeenCalledTimes(2);
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it("enquanto salva, o botão fica bloqueado e não confirma", async () => {
    const onConfirmar = vi.fn();
    const tela = await abrir({ salvando: true, telefoneInicial: "11912345678", onConfirmar });

    expect(tela.botaoConfirmar().disabled).toBe(true);
    expect(tela.botaoConfirmar().textContent).toBe("Salvando…");
    await tela.clicar(tela.botaoConfirmar());
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it("confirmar sem o callback onConfirmar não quebra", async () => {
    const tela = await abrir({ telefoneInicial: "11912345678" });

    await expect(tela.clicar(tela.botao("Usar este cliente"))).resolves.toBeUndefined();
  });
});

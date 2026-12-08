import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  catalogoFuncoes, filtrarFuncoes, funcaoPorCodigo, agruparFuncoes, teclaAbrePaleta, normalizarBusca,
  teclaReservada, lerAtalhoFuncoes, salvarAtalhoFuncoes, ATALHO_FUNCOES_PADRAO, CHAVE_ATALHO_FUNCOES,
} from "./pdvFuncoes";

// Ambiente node (sem jsdom): stub mínimo de localStorage só pra estes testes.
function stubLocalStorage() {
  const dados = new Map();
  globalThis.localStorage = {
    getItem: (k) => (dados.has(k) ? dados.get(k) : null),
    setItem: (k, v) => dados.set(k, String(v)),
    removeItem: (k) => dados.delete(k),
  };
}

const acao = () => vi.fn();
const TODAS = ["incluirProduto", "buscar", "pesagemComanda", "transferir", "separar", "observacoes", "historico", "dividir", "desconto", "acrescimo", "alternarTaxa", "cupom", "pontos", "registrarParcial", "identificarCliente", "cpfNaNota", "nfe", "preConta", "comprovante", "cozinha", "reimprimirNfce", "notasEmitidas", "cancelarNfce", "xmls", "cancelarNfe", "fecharConta", "resumoTurno", "mesas", "ajuda", "atalhos"];
const acoes = () => Object.fromEntries(TODAS.map((k) => [k, acao()]));
const estado = (extra = {}) => ({ temConta: true, emiteNota: true, nfeDisponivel: true, temItensParaSeparar: true, temUltimaNota: true, souAdmin: true, ...extra });

describe("catálogo de funções", () => {
  it("todas as funções do PDV atual existem, com código único de 2 dígitos", () => {
    const f = catalogoFuncoes({ a: acoes(), e: estado() });
    expect(f).toHaveLength(TODAS.length);
    const codigos = f.map((x) => x.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
    expect(codigos.every((c) => /^\d{2}$/.test(c))).toBe(true);
    for (const nome of ["Incluir produto", "Dividir pagamento", "Desconto", "Acréscimo", "Cupom de desconto", "Pré-conta", "Comprovante", "Cupom da cozinha", "Transferir mesa", "Separar itens", "Observações da conta", "Histórico da conta", "Fechar conta", "CPF/CNPJ na nota", "NF-e para empresa"]) {
      expect(f.map((x) => x.nome), nome).toContain(nome);
    }
  });
  it("função sem ação não aparece", () => {
    const a = acoes(); delete a.xmls;
    expect(catalogoFuncoes({ a, e: estado() }).some((f) => f.codigo === "42")).toBe(false);
  });
  it("atalhos de teclado ficam indicados conforme a seção 6 da V3, já com o remapeamento F5–F9 (mockup 04/12/2026)", () => {
    const f = catalogoFuncoes({ a: acoes(), e: estado() });
    const por = (c) => f.find((x) => x.codigo === c).atalho;
    expect([por("02"), por("10"), por("11"), por("12"), por("14"), por("30"), por("50"), por("52"), por("90")])
      .toEqual(["F2", "F8", "F5", "F6", "F7", "F10", "F12", "Alt+M", "F1"]);
    expect(por("01")).toBeFalsy(); // "incluir produto" não tem tecla fixa própria (abre pelo "Adicionar item" da tela)
    expect(por("16")).toBeFalsy(); // "registrar valor parcial" não tem mais tecla fixa própria (F5 agora é Desconto)
  });
  it("sem conta: as que dependem de conta ficam bloqueadas com o motivo; as gerais seguem livres", () => {
    const f = catalogoFuncoes({ a: acoes(), e: estado({ temConta: false }) });
    const g = (c) => f.find((x) => x.codigo === c);
    expect(g("11")).toMatchObject({ disponivel: false, bloqueio: "Escolha uma conta primeiro" });
    expect(g("50").disponivel).toBe(false);
    expect(g("02").disponivel).toBe(true); // buscar
    expect(g("40").disponivel).toBe(true); // notas emitidas
    expect(g("90").disponivel).toBe(true); // ajuda
  });
  it("motivos específicos: conta externa, sem itens para separar, sem pontos, nota desligada, sem última NFC-e", () => {
    const g = (extra, c) => catalogoFuncoes({ a: acoes(), e: estado(extra) }).find((x) => x.codigo === c);
    expect(g({ externo: true }, "03").bloqueio).toMatch(/Só para contas de mesa/);
    expect(g({ temItensParaSeparar: false }, "04").bloqueio).toMatch(/Não há itens/);
    expect(g({ semPontos: true }, "15").bloqueio).toMatch(/Fidelidade/);
    expect(g({ emiteNota: false }, "21").bloqueio).toMatch(/desligada/);
    expect(g({ nfeDisponivel: false }, "22").bloqueio).toMatch(/NF-e não habilitada/);
    expect(g({ temUltimaNota: false }, "33").bloqueio).toMatch(/Nenhuma NFC-e/);
    expect(g({ semRestante: true }, "10").bloqueio).toBe("Nada a receber");
  });
  it("taxa de serviço muda o nome conforme está aplicada ou removida", () => {
    const g = (extra) => catalogoFuncoes({ a: acoes(), e: estado(extra) }).find((x) => x.codigo === "13").nome;
    expect(g({ taxaRemovida: false })).toBe("Taxa de serviço (remover)");
    expect(g({ taxaRemovida: true })).toBe("Taxa de serviço (aplicar)");
  });
  it("as funções novas (reimprimir NFC-e, cancelar NFC-e, XMLs, cancelar NF-e) vêm marcadas", () => {
    expect(catalogoFuncoes({ a: acoes(), e: estado() }).filter((f) => f.novo).map((f) => f.codigo)).toEqual(["09", "33", "41", "42", "43"]);
  });
  it("cancelar NF-e só fica disponível com NF-e habilitada", () => {
    const g = (extra) => catalogoFuncoes({ a: acoes(), e: estado(extra) }).find((x) => x.codigo === "43");
    expect(g({}).disponivel).toBe(true);
    expect(g({ nfeDisponivel: false }).bloqueio).toMatch(/NF-e não habilitada/);
  });
  it("as telas fiscais externas 40, 42 e 43 só ficam disponíveis para administrador", () => {
    const g = (extra) => catalogoFuncoes({ a: acoes(), e: estado(extra) });
    for (const codigo of ["40", "42", "43"]) {
      expect(g({}).find((x) => x.codigo === codigo).disponivel, `código ${codigo} com souAdmin:true`).toBe(true);
      const bloqueado = g({ souAdmin: false }).find((x) => x.codigo === codigo);
      expect(bloqueado.disponivel, `código ${codigo} com souAdmin:false`).toBe(false);
      expect(bloqueado.bloqueio).toBe("Somente administrador");
    }
    // NF-e desligada continua bloqueando o código 43 mesmo sendo administrador.
    expect(g({ souAdmin: true, nfeDisponivel: false }).find((x) => x.codigo === "43").bloqueio).toMatch(/NF-e não habilitada/);
  });
  it("41 Cancelar NFC-e também fica disponível para o caixa (janela no PDV com PIN do supervisor, migration 304)", () => {
    const g = (extra) => catalogoFuncoes({ a: acoes(), e: estado(extra) }).find((x) => x.codigo === "41");
    expect(g({}).disponivel).toBe(true);
    const caixa = g({ souAdmin: false });
    expect(caixa.disponivel).toBe(true);
    expect(caixa.descricao).toMatch(/PIN do supervisor/);
  });
  it("09 Pesagem por comanda: disponível com produto vendido por peso; bloqueado sem nenhum", () => {
    const g = (extra) => catalogoFuncoes({ a: acoes(), e: estado(extra) }).find((x) => x.codigo === "09");
    expect(g({ temProdutoPorPeso: true }).disponivel).toBe(true);
    expect(g({ temProdutoPorPeso: false }).bloqueio).toMatch(/Nenhum produto vendido por peso/);
  });
  it("executar chama a ação real", () => {
    const a = acoes();
    catalogoFuncoes({ a, e: estado() }).find((f) => f.codigo === "30").executar();
    expect(a.preConta).toHaveBeenCalledTimes(1);
  });
});

describe("busca na paleta", () => {
  const f = catalogoFuncoes({ a: acoes(), e: estado() });
  it("por código (começa com), por nome e por descrição, sem diferenciar acento", () => {
    expect(filtrarFuncoes(f, "1").map((x) => x.codigo)).toEqual(["10", "11", "12", "13", "14", "15", "16"]);
    expect(filtrarFuncoes(f, "11").map((x) => x.nome)).toEqual(["Desconto"]);
    expect(filtrarFuncoes(f, "acrescimo").map((x) => x.codigo)).toEqual(["12"]);
    expect(filtrarFuncoes(f, "COZINHA").map((x) => x.codigo)).toContain("32");
    expect(filtrarFuncoes(f, "cupom").map((x) => x.codigo)).toEqual(expect.arrayContaining(["14", "32"].slice(0, 1)));
    expect(filtrarFuncoes(f, "pontos").map((x) => x.codigo)).toContain("15");
    expect(filtrarFuncoes(f, "zzzz")).toEqual([]);
  });
  it("vazio devolve tudo na ordem do catálogo", () => {
    expect(filtrarFuncoes(f, "  ")).toHaveLength(f.length);
  });
  it("código completo de 2 dígitos acha a função; outro texto não", () => {
    expect(funcaoPorCodigo(f, "11").nome).toBe("Desconto");
    expect(funcaoPorCodigo(f, " 50 ").nome).toBe("Fechar conta");
    expect(funcaoPorCodigo(f, "1")).toBeNull();
    expect(funcaoPorCodigo(f, "99")).toBeNull();
    expect(funcaoPorCodigo(f, "des")).toBeNull();
  });
  it("agrupa na ordem Conta, Pagamento, Cliente e nota, Impressão, Fiscal, Caixa, Ajuda", () => {
    expect(agruparFuncoes(f).map((g) => g.grupo)).toEqual(["Conta", "Pagamento", "Cliente e nota", "Impressão", "Fiscal", "Caixa", "Ajuda"]);
    expect(normalizarBusca("  AÇÃO ")).toBe("acao");
  });
});

describe("tecla que abre a paleta", () => {
  const ev = (key, extra = {}) => ({ key, target: { tagName: "DIV" }, ...extra });
  it("* e Ctrl+K abrem (F12 agora é a tecla fixa Finalizar, seção 6 da V3 — não abre mais a paleta)", () => {
    expect(teclaAbrePaleta(ev("*"))).toBe(true);
    expect(teclaAbrePaleta(ev("F12"))).toBe(false);
    expect(teclaAbrePaleta(ev("k", { ctrlKey: true }))).toBe(true);
    expect(teclaAbrePaleta(ev("K", { ctrlKey: true }))).toBe(true);
  });
  it("* não abre quando o operador está digitando em um campo", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) expect(teclaAbrePaleta(ev("*", { target: { tagName } }))).toBe(false);
    expect(teclaAbrePaleta(ev("*", { target: { tagName: "DIV", isContentEditable: true } }))).toBe(false);
    expect(teclaAbrePaleta(ev("k", { ctrlKey: true, target: { tagName: "INPUT" } }))).toBe(true); // Ctrl+K vale em qualquer lugar
  });
  it("outras teclas e combinações não abrem", () => {
    expect(teclaAbrePaleta(ev("a"))).toBe(false);
    expect(teclaAbrePaleta(ev("*", { ctrlKey: true }))).toBe(false);
    expect(teclaAbrePaleta(ev("k"))).toBe(false);
    expect(teclaAbrePaleta(null)).toBe(false);
  });
  it("atalho configurável (ex.: \"f\") também abre, com a mesma guarda de campo de texto; sem atalho configurado, não muda nada", () => {
    expect(teclaAbrePaleta(ev("f"), "f")).toBe(true);
    expect(teclaAbrePaleta(ev("F"), "f")).toBe(true); // maiúscula/minúscula não importa
    expect(teclaAbrePaleta(ev("f", { target: { tagName: "INPUT" } }), "f")).toBe(false); // digitando num campo, não abre
    expect(teclaAbrePaleta(ev("g"), "f")).toBe(false); // tecla diferente da configurada
    expect(teclaAbrePaleta(ev("f"))).toBe(false); // sem atalho configurado (2º argumento ausente) = comportamento antigo
  });
});

describe("atalho configurável da paleta (localStorage no aparelho)", () => {
  beforeEach(() => { stubLocalStorage(); });
  it("teclas reservadas (F1–F6, F12, Esc, Enter, Tab, setas) nunca podem virar o atalho", () => {
    for (const t of ["F1", "f5", "F12", "Escape", "Enter", "Tab", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"]) {
      expect(teclaReservada(t)).toBe(true);
    }
    expect(teclaReservada("f")).toBe(false);
    expect(teclaReservada("x")).toBe(false);
  });
  it("sem nada salvo, o padrão é \"f\"", () => {
    expect(lerAtalhoFuncoes()).toBe(ATALHO_FUNCOES_PADRAO);
  });
  it("salvar e ler faz o round-trip (minúsculo, sem acento)", () => {
    expect(salvarAtalhoFuncoes("G")).toBe(true);
    expect(lerAtalhoFuncoes()).toBe("g");
    expect(localStorage.getItem(CHAVE_ATALHO_FUNCOES)).toBe("g");
  });
  it("recusa tecla reservada, vazia ou de mais de 1 caractere — não salva nem apaga o que já estava", () => {
    salvarAtalhoFuncoes("g");
    expect(salvarAtalhoFuncoes("F1")).toBe(false);
    expect(salvarAtalhoFuncoes("")).toBe(false);
    expect(salvarAtalhoFuncoes("ab")).toBe(false);
    expect(lerAtalhoFuncoes()).toBe("g"); // continua o que já estava salvo
  });
  it("valor salvo inválido (de uma versão antiga, por exemplo) cai no padrão ao ler", () => {
    localStorage.setItem(CHAVE_ATALHO_FUNCOES, "F1");
    expect(lerAtalhoFuncoes()).toBe(ATALHO_FUNCOES_PADRAO);
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

const estado = { ativo: false, connectMock: vi.fn(), printMock: vi.fn() };
vi.mock("qz-tray", () => ({
  default: {
    websocket: { isActive: () => estado.ativo, connect: (...a) => estado.connectMock(...a).then(() => { estado.ativo = true; }) },
    configs: { create: (printer) => ({ printer }) },
    print: (...a) => estado.printMock(...a),
  },
}));

afterEach(() => { estado.ativo = false; estado.connectMock.mockReset().mockResolvedValue(undefined); estado.printMock.mockReset().mockResolvedValue(undefined); });

describe("montarComandoAcbr", () => {
  it("monta ESCPOS.Metodo(\"param\") terminado em linha só com ponto", async () => {
    const { montarComandoAcbr } = await import("./acbrEscPos.js");
    expect(montarComandoAcbr("Ativar")).toBe('ESCPOS.Ativar()\r\n.\r\n');
    expect(montarComandoAcbr("SetPorta", "COM4")).toBe('ESCPOS.SetPorta("COM4")\r\n.\r\n');
  });
  it("escapa aspas duplas e barras no parâmetro", async () => {
    const { montarComandoAcbr } = await import("./acbrEscPos.js");
    expect(montarComandoAcbr("Imprimir", 'linha com "aspas"')).toBe('ESCPOS.Imprimir("linha com \\"aspas\\"")\r\n.\r\n');
  });
});

describe("htmlParaAcbrTexto", () => {
  it("converte .c em <ce> e .b em <n>, cada linha numa linha de texto", async () => {
    const { htmlParaAcbrTexto } = await import("./acbrEscPos.js");
    const html = `<div class="c b">TITULO</div><div>linha normal</div>`;
    expect(htmlParaAcbrTexto(html)).toBe("<ce><n>TITULO</n></ce>\nlinha normal");
  });
  it("converte .sep em </linha_simples> e .sep2 em </linha_dupla>", async () => {
    const { htmlParaAcbrTexto } = await import("./acbrEscPos.js");
    expect(htmlParaAcbrTexto(`<div class="sep"></div>`)).toBe("</linha_simples>");
    expect(htmlParaAcbrTexto(`<div class="sep2"></div>`)).toBe("</linha_dupla>");
  });
  it("converte .row (duas colunas) numa linha só, com a 2ª coluna alinhada à direita", async () => {
    const { htmlParaAcbrTexto } = await import("./acbrEscPos.js");
    const html = `<div class="row"><span>Total</span><span>R$ 10,00</span></div>`;
    const linha = htmlParaAcbrTexto(html, { largura: 20 });
    expect(linha).toBe(`Total${" ".repeat(7)}R$ 10,00`);
    expect(linha.length).toBe(20);
  });
  it("converte tabela em linhas com a última coluna alinhada à direita", async () => {
    const { htmlParaAcbrTexto } = await import("./acbrEscPos.js");
    const html = `<table><tr><th>Item</th><th>Total</th></tr><tr><td>Burger</td><td>R$ 10,00</td></tr></table>`;
    const linhas = htmlParaAcbrTexto(html, { largura: 20 }).split("\n");
    expect(linhas[1]).toBe(`Burger${" ".repeat(6)}R$ 10,00`);
  });
  // Achado validando com o emulador de impressora 80mm (06/12/2026): um wrapper div (ex.: ".item"
  // em pdvCuponsTermicos.js) cujos filhos são OUTRAS divs (nome do produto + cada modificador em
  // sua própria div, ver modsHtml) saía tudo concatenado numa linha só, sem separador nenhum.
  it("div-embrulho com filhos que também são div (ex.: item + modificadores): cada filho vira sua própria linha, não concatena", async () => {
    const { htmlParaAcbrTexto } = await import("./acbrEscPos.js");
    const html = `<div class="item"><div class="b">2x X-Burger</div><div class="mod">+ Bacon extra</div><div class="mod">- Sem Cebola</div><div class="mod">Obs: Bem passado</div></div>`;
    const linhas = htmlParaAcbrTexto(html).split("\n");
    expect(linhas).toEqual([
      "<n>2x X-Burger</n>",
      "+ Bacon extra",
      "- Sem Cebola",
      "Obs: Bem passado",
    ]);
  });
  it("div-embrulho sem filho-bloco continua numa linha só (span não conta como bloco)", async () => {
    const { htmlParaAcbrTexto } = await import("./acbrEscPos.js");
    const html = `<div class="box">Mesa: <span class="xxl">07</span></div>`;
    expect(htmlParaAcbrTexto(html)).toBe("Mesa: 07");
  });
  it("bloco simples respeita .big, data-ind, espaço em branco e quebra por palavra", async () => {
    const { htmlParaAcbrTexto } = await import("./acbrEscPos.js");
    expect(htmlParaAcbrTexto(`<div class="c b big">LOJA</div>`)).toBe("<ce><n><a>LOJA</a></n></ce>");
    expect(htmlParaAcbrTexto(`<div data-ind="3">+ Bacon bem passado</div>`, { largura: 14 }).split("\n"))
      .toEqual(["   + Bacon bem", "   passado"]);
    expect(htmlParaAcbrTexto(`<div>a</div><div class="esp">&nbsp;</div><div>b</div>`).split("\n")).toEqual(["a", "", "b"]);
  });
  it("tabela de várias colunas sai alinhada, com linha sob o cabeçalho e antes do total", async () => {
    const { htmlParaAcbrTexto } = await import("./acbrEscPos.js");
    const html = `<table><thead><tr><th>Forma</th><th>Sis.</th><th>Dif.</th></tr></thead><tbody><tr><td>PIX</td><td>1.200,00</td><td>0</td></tr></tbody><tfoot><tr><td>TOTAL</td><td>9,00</td><td>-5</td></tr></tfoot></table>`;
    expect(htmlParaAcbrTexto(html, { largura: 20 }).split("\n")).toEqual([
      "<n>Forma      Sis. Dif.</n>",
      "</linha_simples>",
      "PIX    1.200,00    0",
      "</linha_simples>",
      "<n>TOTAL      9,00   -5</n>",
    ]);
  });
});

describe("imprimirViaAcbr / abrirGavetaViaAcbr", () => {
  it("sem conteúdo no html, não tenta conectar", async () => {
    const { imprimirViaAcbr } = await import("./acbrEscPos.js");
    const r = await imprimirViaAcbr("");
    expect(r).toEqual({ ok: false, erro: "ACBR_SEM_CONTEUDO" });
    expect(estado.connectMock).not.toHaveBeenCalled();
  });

  it("sem QZ Tray disponível, falha limpo sem lançar exceção", async () => {
    estado.connectMock.mockRejectedValue(new Error("ECONNREFUSED"));
    const { imprimirViaAcbr } = await import("./acbrEscPos.js");
    const r = await imprimirViaAcbr("<div>texto</div>");
    expect(r).toEqual({ ok: false, erro: "QZ_INDISPONIVEL" });
  });

  it("imprime: Ativar seguido de Imprimir com o texto e corte total, no host:porta do ACBrMonitor", async () => {
    const { imprimirViaAcbr } = await import("./acbrEscPos.js");
    const r = await imprimirViaAcbr(`<div class="c">OK</div>`, { host: "localhost", porta: 3434 });
    expect(r).toEqual({ ok: true });
    expect(estado.printMock).toHaveBeenCalledTimes(2);
    const [configAtivar, dadosAtivar] = estado.printMock.mock.calls[0];
    expect(configAtivar.printer).toEqual({ host: "localhost", port: 3434 });
    expect(dadosAtivar[0].data).toBe('ESCPOS.Ativar()\r\n.\r\n');
    const [, dadosImprimir] = estado.printMock.mock.calls[1];
    expect(dadosImprimir[0].data).toContain("<ce>OK</ce>");
    expect(dadosImprimir[0].data).toContain("</corte_total>");
  });

  it("com destino informado, troca a porta (ESCPOS.SetPorta) antes de ativar", async () => {
    const { imprimirViaAcbr } = await import("./acbrEscPos.js");
    await imprimirViaAcbr(`<div>x</div>`, { destino: "COM4" });
    expect(estado.printMock).toHaveBeenCalledTimes(3);
    expect(estado.printMock.mock.calls[0][1][0].data).toBe('ESCPOS.SetPorta("COM4")\r\n.\r\n');
  });

  it("abrirGavetaViaAcbr manda Ativar seguido de Imprimir(</abre_gaveta>)", async () => {
    const { abrirGavetaViaAcbr } = await import("./acbrEscPos.js");
    const r = await abrirGavetaViaAcbr();
    expect(r).toEqual({ ok: true });
    expect(estado.printMock.mock.calls[1][1][0].data).toBe('ESCPOS.Imprimir("</abre_gaveta>")\r\n.\r\n');
  });

  it("linha em negrito/grande mantém o alinhamento e nome comprido quebra sem perder o valor", async () => {
    const { htmlParaAcbrTexto } = await import("./acbrEscPos.js");
    expect(htmlParaAcbrTexto(`<div class="row b big"><span>TOTAL</span><span>R$ 9,00</span></div>`, { largura: 20 }))
      .toBe("<n><a>TOTAL        R$ 9,00</a></n>");
    expect(htmlParaAcbrTexto(`<div class="row"><span>2x Hambúrguer artesanal duplo</span><span>R$ 9,00</span></div>`, { largura: 20 }).split("\n"))
      .toEqual(["2x Hambúrguer", "artesanal duplo", "             R$ 9,00"]);
  });
  it("moldura vira linhas duplas e título de seção ganha linha", async () => {
    const { htmlParaAcbrTexto } = await import("./acbrEscPos.js");
    expect(htmlParaAcbrTexto(`<div class="destaque"><div class="row"><span>A</span><span>B</span></div></div>`, { largura: 5 }).split("\n"))
      .toEqual(["</linha_dupla>", "A   B", "</linha_dupla>"]);
    expect(htmlParaAcbrTexto(`<div class="row grupo b"><span>A</span><span>B</span></div>`, { largura: 5 }))
      .toBe("<n>A   B</n>\n</linha_simples>");
  });
});

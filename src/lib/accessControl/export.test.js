/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  exportarEventosExcel,
  exportarEventosPdf,
  exportarSessoesExcel,
  exportarSessoesPdf,
} from "./export.js";

const BOM = "﻿";

const sessaoEncerrada = {
  status: "closed",
  usuarioNome: "Ana",
  usuarioEmail: "ana@x.com",
  usuarioPerfil: "admin",
  lojaNome: "Loja",
  loginAt: "2026-08-10T12:00:00.000Z",
  logoutAt: "2026-08-10T13:00:00.000Z",
  lastActivityAt: "2026-08-10T13:00:00.000Z",
  deviceType: "Desktop",
  os: "Windows",
  browser: "Chrome",
  ipAddress: "177.23.45.67",
  city: "Curitiba",
  state: "PR",
  country: "BR",
};

const eventoHorarioIncomum = {
  createdAt: "2026-08-10T03:00:00.000Z",
  eventType: "UNUSUAL_HOUR",
  usuarioNome: "Bob",
  description: "Login em horário incomum",
};

describe("accessControl/export — download dos arquivos", () => {
  let cliqueNoLink;
  let criarUrlDoBlob;

  beforeEach(() => {
    cliqueNoLink = vi.fn();
    criarUrlDoBlob = vi.fn(() => "blob:mock");
    vi.stubGlobal("URL", { createObjectURL: criarUrlDoBlob, revokeObjectURL: vi.fn() });
    vi.spyOn(document, "createElement").mockImplementation((tag) => {
      if (tag === "a") return { href: "", download: "", click: cliqueNoLink };
      return document.createElement(tag);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("baixa o histórico de sessões como um Blob, clicando no link de download", () => {
    exportarSessoesExcel([sessaoEncerrada], { aba: "historico" });

    expect(criarUrlDoBlob).toHaveBeenCalled();
    expect(criarUrlDoBlob.mock.calls[0][0]).toBeInstanceOf(Blob);
    expect(cliqueNoLink).toHaveBeenCalled();
  });

  it("baixa os eventos de segurança clicando no link de download", () => {
    exportarEventosExcel([eventoHorarioIncomum]);

    expect(cliqueNoLink).toHaveBeenCalled();
  });
});

describe("accessControl/export — conteúdo gerado", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Executa a exportação e devolve o texto que seria gravado no arquivo CSV. */
  function textoDoCsv(exportar) {
    let partes;
    vi.stubGlobal("Blob", class { constructor(p) { partes = p; } });
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    exportar();
    return partes[0];
  }

  /** Executa a exportação e devolve o HTML escrito na janela de impressão. */
  function htmlDoPdf(exportar) {
    let html = "";
    const janela = { document: { write: (conteudo) => { html = conteudo; }, close: () => {} } };
    vi.spyOn(window, "open").mockReturnValue(janela);
    expect(exportar()).toBe(true);
    return html;
  }

  it("CSV de eventos tem BOM, cabeçalho, aspas escapadas e quebra de linha CRLF", () => {
    const csv = textoDoCsv(() => exportarEventosExcel([
      { eventType: "LOGOUT", metadata: { email: "a@x" }, description: 'saiu "agora"' },
    ]));

    const esperado = [
      '"Quando";"Evento";"Usuário";"Descrição"',
      '"—";"Logout";"a@x";"saiu ""agora"""',
    ].join("\r\n");
    expect(csv).toBe(BOM + esperado);
  });

  it("CSV de sessões tem 14 colunas, na ordem esperada", () => {
    const csv = textoDoCsv(() => exportarSessoesExcel([{ browser: "Chrome", browserVersion: "1" }]));
    const [cabecalho, linha] = csv.slice(1).split("\r\n");

    expect(cabecalho.split(";")).toHaveLength(14);
    const colunasEsperadas = [
      "offline", "", "", "", "", "—", "", "1min", "", "—", "", "Chrome 1", "—", "—",
    ];
    expect(linha).toBe(colunasEsperadas.map((c) => `"${c}"`).join(";"));
  });

  it("PDF escapa o conteúdo das células, imprime ao carregar e avisa quando não há registros", () => {
    const html = htmlDoPdf(() => exportarEventosPdf([{ description: "<b>&" }], { empresa: "Loja" }));

    expect(html).toContain("<title>Alertas de segurança — Loja</title>");
    expect(html).toContain("<td>&lt;b&gt;&amp;</td>");
    expect(html).toContain("window.onload=function(){window.print();}");

    const htmlVazio = htmlDoPdf(() => exportarSessoesPdf([]));
    expect(htmlVazio).toContain('<tr><td colspan="10">Nenhum registro</td></tr>');
  });

  it("PDF não deixa o nome da empresa virar marcação HTML (título e cabeçalho)", () => {
    const html = htmlDoPdf(() => exportarEventosPdf([], { empresa: "<img src=x onerror=alert(1)>" }));

    expect(html).not.toContain("<img");
    expect(html).toContain("<h1>Alertas de segurança — &lt;img src=x onerror=alert(1)&gt;</h1>");
  });

  it("PDF devolve false quando o navegador bloqueia o pop-up", () => {
    vi.spyOn(window, "open").mockReturnValue(null);

    expect(exportarSessoesPdf([])).toBe(false);
  });
});

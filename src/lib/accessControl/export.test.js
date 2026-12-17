/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  exportarSessoesExcel,
  exportarEventosExcel,
  exportarSessoesPdf,
  exportarEventosPdf,
} from "./export.js";

describe("accessControl/export", () => {
  let clickSpy;
  let createObjectURL;
  let revokeObjectURL;

  beforeEach(() => {
    clickSpy = vi.fn();
    createObjectURL = vi.fn(() => "blob:mock");
    revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    vi.spyOn(document, "createElement").mockImplementation((tag) => {
      if (tag === "a") {
        return { href: "", download: "", click: clickSpy };
      }
      return document.createElement(tag);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("exporta sessões CSV com BOM e separador ;", () => {
    exportarSessoesExcel([
      {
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
      },
    ], { aba: "historico" });
    expect(createObjectURL).toHaveBeenCalled();
    const blob = createObjectURL.mock.calls[0][0];
    expect(blob).toBeInstanceOf(Blob);
    expect(clickSpy).toHaveBeenCalled();
  });

  it("exporta eventos de segurança", () => {
    exportarEventosExcel([
      {
        createdAt: "2026-08-10T03:00:00.000Z",
        eventType: "UNUSUAL_HOUR",
        usuarioNome: "Bob",
        description: "Login em horário incomum",
      },
    ]);
    expect(clickSpy).toHaveBeenCalled();
  });
});

describe("accessControl/export — conteúdo", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function capturarCsv(exportar) {
    let partes;
    vi.stubGlobal("Blob", class { constructor(p) { partes = p; } });
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    exportar();
    return partes[0];
  }

  function capturarPdf(exportar) {
    let html = "";
    vi.spyOn(window, "open").mockReturnValue({ document: { write: (h) => { html = h; }, close: () => {} } });
    expect(exportar()).toBe(true);
    return html;
  }

  it("CSV de eventos: BOM, cabeçalho, aspas escapadas e CRLF", () => {
    const csv = capturarCsv(() => exportarEventosExcel([
      { eventType: "LOGOUT", metadata: { email: "a@x" }, description: 'saiu "agora"' },
    ]));
    expect(csv).toBe('﻿"Quando";"Evento";"Usuário";"Descrição"\r\n"—";"Logout";"a@x";"saiu ""agora"""');
  });

  it("CSV de sessões: 14 colunas na ordem", () => {
    const csv = capturarCsv(() => exportarSessoesExcel([{ browser: "Chrome", browserVersion: "1" }]));
    const [cab, linha] = csv.slice(1).split("\r\n");
    expect(cab.split(";")).toHaveLength(14);
    expect(linha).toBe('"offline";"";"";"";"";"—";"";"1min";"";"—";"";"Chrome 1";"—";"—"');
  });

  it("PDF: células escapadas e aviso quando vazio", () => {
    const html = capturarPdf(() => exportarEventosPdf([{ description: "<b>&" }], { empresa: "Loja" }));
    expect(html).toContain("<title>Alertas de segurança — Loja</title>");
    expect(html).toContain("<td>&lt;b&gt;&amp;</td>");
    expect(html).toContain("window.onload=function(){window.print();}");
    expect(capturarPdf(() => exportarSessoesPdf([]))).toContain('<tr><td colspan="10">Nenhum registro</td></tr>');
  });

  it("PDF: nome da empresa com HTML não vira marcação no título nem no cabeçalho", () => {
    const html = capturarPdf(() => exportarEventosPdf([], { empresa: "<img src=x onerror=alert(1)>" }));
    expect(html).not.toContain("<img");
    expect(html).toContain("<h1>Alertas de segurança — &lt;img src=x onerror=alert(1)&gt;</h1>");
  });

  it("PDF devolve false quando o pop-up é bloqueado", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    expect(exportarSessoesPdf([])).toBe(false);
  });
});

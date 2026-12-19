/** @vitest-environment jsdom */
import { afterEach as depoisDeCada, beforeEach as antesDeCada, describe as grupo, expect as esperar, it as caso, vi } from "vitest";
import {
  exportarEventosExcel as eventosEmCsv,
  exportarEventosPdf as eventosEmPdf,
  exportarSessoesExcel as sessoesEmCsv,
  exportarSessoesPdf as sessoesEmPdf,
} from "./export.js";

const MARCA_DE_ORDEM_DE_BYTES = "\uFEFF";

const SESSAO_ENCERRADA = {
  status: "closed", usuarioNome: "Ana", usuarioEmail: "ana@x.com", usuarioPerfil: "admin",
  lojaNome: "Loja", loginAt: "2026-08-10T12:00:00.000Z", logoutAt: "2026-08-10T13:00:00.000Z",
  lastActivityAt: "2026-08-10T13:00:00.000Z", deviceType: "Desktop", os: "Windows",
  browser: "Chrome", ipAddress: "177.23.45.67", city: "Curitiba", state: "PR", country: "BR",
};

const EVENTO_HORARIO_INCOMUM = {
  createdAt: "2026-08-10T03:00:00.000Z", eventType: "UNUSUAL_HOUR", usuarioNome: "Bob",
  description: "Login em horário incomum",
};

grupo("exportação do controle de acesso: download dos arquivos", () => {
  let espiaoClique;
  let espiaoCriarUrl;

  antesDeCada(() => {
    espiaoClique = vi.fn();
    espiaoCriarUrl = vi.fn(() => "blob:mock");
    vi.stubGlobal("URL", { createObjectURL: espiaoCriarUrl, revokeObjectURL: vi.fn() });
    vi.spyOn(document, "createElement").mockImplementation((etiqueta) => {
      if (etiqueta === "a") return { href: "", download: "", click: espiaoClique };
      return document.createElement(etiqueta);
    });
  });

  depoisDeCada(() => {
    vi.restoreAllMocks();
  });

  caso("o histórico de sessões é baixado como Blob por meio de um clique no link", () => {
    sessoesEmCsv([SESSAO_ENCERRADA], { aba: "historico" });

    esperar(espiaoCriarUrl).toHaveBeenCalled();
    esperar(espiaoCriarUrl.mock.calls[0][0]).toBeInstanceOf(Blob);
    esperar(espiaoClique).toHaveBeenCalled();
  });

  caso("os eventos de segurança são baixados por meio de um clique no link", () => {
    eventosEmCsv([EVENTO_HORARIO_INCOMUM]);

    esperar(espiaoClique).toHaveBeenCalled();
  });
});

grupo("exportação do controle de acesso: conteúdo dos arquivos", () => {
  depoisDeCada(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Dispara a exportação e devolve o texto que iria para o arquivo CSV. */
  function capturarCsv(disparar) {
    let conteudo;
    vi.stubGlobal("Blob", class { constructor(pedacos) { conteudo = pedacos; } });
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    disparar();
    return conteudo[0];
  }

  /** Dispara a exportação e devolve o HTML enviado à janela de impressão. */
  function capturarHtmlDoPdf(disparar) {
    let htmlGravado = "";
    const janelaFalsa = { document: { write: (texto) => { htmlGravado = texto; }, close: () => {} } };
    vi.spyOn(window, "open").mockReturnValue(janelaFalsa);
    esperar(disparar()).toBe(true);
    return htmlGravado;
  }

  caso("o CSV de eventos leva BOM, cabeçalho, aspas duplicadas e linhas separadas por CRLF", () => {
    const csv = capturarCsv(() => eventosEmCsv([
      { eventType: "LOGOUT", metadata: { email: "a@x" }, description: 'saiu "agora"' },
    ]));

    const corpoEsperado = [
      '"Quando";"Evento";"Usuário";"Descrição"',
      '"—";"Logout";"a@x";"saiu ""agora"""',
    ].join("\r\n");
    esperar(csv).toBe(MARCA_DE_ORDEM_DE_BYTES + corpoEsperado);
  });

  caso("o CSV de sessões tem 14 colunas na ordem prevista", () => {
    const csv = capturarCsv(() => sessoesEmCsv([{ browser: "Chrome", browserVersion: "1" }]));
    const [cabecalho, linhaDeDados] = csv.slice(1).split("\r\n");

    esperar(cabecalho.split(";")).toHaveLength(14);
    const valoresPrevistos = [
      "offline", "", "", "", "", "—", "", "1min", "", "—", "", "Chrome 1", "—", "—",
    ];
    esperar(linhaDeDados).toBe(valoresPrevistos.map((valor) => `"${valor}"`).join(";"));
  });

  caso("o PDF escapa as células, imprime ao abrir e informa quando está vazio", () => {
    const html = capturarHtmlDoPdf(() => eventosEmPdf([{ description: "<b>&" }], { empresa: "Loja" }));

    esperar(html).toContain("<title>Alertas de segurança — Loja</title>");
    esperar(html).toContain("<td>&lt;b&gt;&amp;</td>");
    esperar(html).toContain("window.onload=function(){window.print();}");

    const htmlSemRegistros = capturarHtmlDoPdf(() => sessoesEmPdf([]));
    esperar(htmlSemRegistros).toContain('<tr><td colspan="10">Nenhum registro</td></tr>');
  });

  caso("o nome da empresa nunca vira marcação HTML no PDF (título e cabeçalho)", () => {
    const html = capturarHtmlDoPdf(() => eventosEmPdf([], { empresa: "<img src=x onerror=alert(1)>" }));

    esperar(html).not.toContain("<img");
    esperar(html).toContain("<h1>Alertas de segurança — &lt;img src=x onerror=alert(1)&gt;</h1>");
  });

  caso("o PDF retorna false se o navegador bloquear o pop-up", () => {
    vi.spyOn(window, "open").mockReturnValue(null);

    esperar(sessoesEmPdf([])).toBe(false);
  });
});

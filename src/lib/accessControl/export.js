import {
  formatarDataHora,
  formatarDuracao,
  duracaoSessaoMs,
  classificarPresenca,
} from "./sessionDuration.js";
import {
  formatarLocalizacao,
  formatarMarcaModelo,
  mascararIp,
  rotuloDispositivo,
} from "./deviceInfo.js";
import { rotuloEventoAcesso } from "./constants.js";

// Cada coluna é [cabeçalho, função que tira o valor da linha]. Assim o
// cabeçalho e o valor de uma coluna nunca saem de ordem.

const COLUNAS_SESSAO_CSV = [
  ["Status", (s) => classificarPresenca(s)],
  ["Usuário", (s) => s.usuarioNome || ""],
  ["E-mail", (s) => s.usuarioEmail || ""],
  ["Perfil", (s) => s.usuarioPerfil || ""],
  ["Estabelecimento", (s) => s.lojaNome || ""],
  ["Login", (s) => formatarDataHora(s.loginAt)],
  ["Saída", (s) => (s.logoutAt ? formatarDataHora(s.logoutAt) : "")],
  ["Tempo", (s) => formatarDuracao(duracaoSessaoMs(s))],
  ["Tipo", (s) => s.deviceType || ""],
  ["Marca e modelo", (s) => formatarMarcaModelo(s)],
  ["SO", (s) => s.os || ""],
  ["Navegador", (s) => [s.browser, s.browserVersion].filter(Boolean).join(" ")],
  ["IP (mascarado)", (s) => mascararIp(s.ipAddress)],
  ["Localização", (s) => formatarLocalizacao(s)],
];

const COLUNAS_EVENTO_CSV = [
  ["Quando", (e) => formatarDataHora(e.createdAt)],
  ["Evento", (e) => rotuloEventoAcesso(e.eventType)],
  ["Usuário", (e) => e.usuarioNome || e.metadata?.email || ""],
  ["Descrição", (e) => e.description || ""],
];

const COLUNAS_SESSAO_PDF = [
  ["Status", (s) => classificarPresenca(s)],
  ["Usuário", (s) => s.usuarioNome || "—"],
  ["Perfil", (s) => s.usuarioPerfil || "—"],
  ["Loja", (s) => s.lojaNome || "—"],
  ["Login", (s) => formatarDataHora(s.loginAt)],
  ["Saída", (s) => (s.logoutAt ? formatarDataHora(s.logoutAt) : "—")],
  ["Tempo", (s) => formatarDuracao(duracaoSessaoMs(s))],
  ["Marca/modelo", (s) => formatarMarcaModelo(s)],
  ["Dispositivo", (s) => rotuloDispositivo(s)],
  ["Local", (s) => formatarLocalizacao(s)],
];

const COLUNAS_EVENTO_PDF = [
  ["Quando", (e) => formatarDataHora(e.createdAt)],
  ["Evento", (e) => rotuloEventoAcesso(e.eventType)],
  ["Usuário", (e) => e.usuarioNome || e.metadata?.email || "—"],
  ["Descrição", (e) => e.description || "—"],
];

const BOM = "\uFEFF";

function escCsv(valor) {
  return `"${String(valor ?? "").replace(/"/g, '""')}"`;
}

function escHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function dataDoArquivo() {
  return new Date().toISOString().slice(0, 10);
}

/** Dispara o download de um texto como arquivo. */
function baixarTexto(conteudo, nomeArquivo, mime) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nomeArquivo;
  link.click();
  URL.revokeObjectURL(url);
}

/** CSV com `;`, linhas CRLF e BOM — o Excel abre com acentos corretos. */
function baixarCsv(colunas, linhas, nomeArquivo) {
  const montar = (celulas) => celulas.map(escCsv).join(";");
  const corpo = [
    montar(colunas.map(([titulo]) => titulo)),
    ...linhas.map((linha) => montar(colunas.map(([, valor]) => valor(linha)))),
  ];
  baixarTexto(`${BOM}${corpo.join("\r\n")}`, nomeArquivo, "text/csv;charset=utf-8;");
}

/** Exporta sessões como CSV (separador `;`, BOM) — abre no Excel. */
export function exportarSessoesExcel(sessoes = [], { aba = "historico" } = {}) {
  baixarCsv(COLUNAS_SESSAO_CSV, sessoes, `controle-acessos-${aba}-${dataDoArquivo()}.csv`);
}

/** Exporta eventos de segurança como CSV (Excel). */
export function exportarEventosExcel(eventos = []) {
  baixarCsv(COLUNAS_EVENTO_CSV, eventos, `controle-acessos-seguranca-${dataDoArquivo()}.csv`);
}

const ESTILO_PDF = `
    @page { size: A4 landscape; margin: 12mm; } * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color:#012E46; margin:0; }
    h1 { font-size: 18px; margin: 0 0 4px; color:#012E46; }
    p.sub { color:#6B7280; font-size: 11px; margin: 0 0 14px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { text-align: left; text-transform: uppercase; letter-spacing: .4px; font-size: 9px;
         color: #6B7280; border-bottom: 2px solid #D1D5DB; padding: 6px 8px; }
    td { padding: 7px 8px; border-bottom: 1px solid #F3F4F6; color:#111111; }
  `;

/** Abre uma janela de impressão com a tabela; false se o navegador bloqueou o pop-up. */
function abrirPdf({ titulo, subtitulo, colunas, linhas, vazio }) {
  const cabecalho = colunas.map(([nome]) => `<th>${nome}</th>`).join("");
  const corpo = linhas
    .map((linha) => `<tr>${colunas.map(([, valor]) => `<td>${escHtml(valor(linha))}</td>`).join("")}</tr>`)
    .join("");
  // Título e subtítulo trazem o nome da empresa: sempre escapados.
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>${escHtml(titulo)}</title>
  <style>${ESTILO_PDF}</style></head><body>
    <h1>${escHtml(titulo)}</h1>
    <p class="sub">${escHtml(subtitulo)}</p>
    <table><thead><tr>${cabecalho}</tr></thead><tbody>${corpo || vazio}</tbody></table>
    <script>window.onload=function(){window.print();}</script>
  </body></html>`;

  const janela = window.open("", "_blank", "width=1100,height=800");
  if (!janela) return false;
  janela.document.write(html);
  janela.document.close();
  return true;
}

function geradoEm() {
  return formatarDataHora(new Date().toISOString());
}

/** PDF via janela de impressão (estrutura fase 2). */
export function exportarSessoesPdf(sessoes = [], { aba = "historico", empresa = "Pedido Prime" } = {}) {
  return abrirPdf({
    titulo: `Controle de Acessos — ${empresa}`,
    subtitulo: `${sessoes.length} sessão(ões) · aba ${aba} · gerado em ${geradoEm()}`,
    colunas: COLUNAS_SESSAO_PDF,
    linhas: sessoes,
    vazio: `<tr><td colspan="10">Nenhum registro</td></tr>`,
  });
}

export function exportarEventosPdf(eventos = [], { empresa = "Pedido Prime" } = {}) {
  return abrirPdf({
    titulo: `Alertas de segurança — ${empresa}`,
    subtitulo: `${eventos.length} evento(s) · gerado em ${geradoEm()}`,
    colunas: COLUNAS_EVENTO_PDF,
    linhas: eventos,
    vazio: `<tr><td colspan="4">Nenhum registro</td></tr>`,
  });
}

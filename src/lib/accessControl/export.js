import { rotuloDispositivo, mascararIp, formatarMarcaModelo, formatarLocalizacao } from "./deviceInfo.js";
import { estiloFonteImpressao } from "../fonteImpressao.js";
import { rotuloEventoAcesso } from "./constants.js";
import { formatarDataHora, formatarDuracao, classificarPresenca, duracaoSessaoMs } from "./sessionDuration.js";

// Cada coluna é [cabeçalho, função que tira o valor da linha]. Assim o
// cabeçalho e o valor de uma coluna nunca saem de ordem. O CSV deixa a célula
// vazia quando não há dado; o PDF mostra um traço.

const VAZIO_NO_CSV = "";
const VAZIO_NO_PDF = "—";

/** Lê uma propriedade da linha; se estiver vazia, usa o texto de "sem dado". */
const campoOu = (propriedade, vazio) => (linha) => linha[propriedade] || vazio;

/** Data de saída: só aparece quando a sessão já terminou. */
const saidaOu = (vazio) => (s) => (s.logoutAt ? formatarDataHora(s.logoutAt) : vazio);

/** Nome de quem fez o evento: o cadastrado ou, na falta, o e-mail digitado. */
const usuarioDoEvento = (vazio) => (e) => e.usuarioNome || e.metadata?.email || vazio;

const statusDaSessao = (s) => classificarPresenca(s);
const tempoDaSessao = (s) => formatarDuracao(duracaoSessaoMs(s));
const loginDaSessao = (s) => formatarDataHora(s.loginAt);
const quandoDoEvento = (e) => formatarDataHora(e.createdAt);
const nomeDoEvento = (e) => rotuloEventoAcesso(e.eventType);

const COLUNAS_SESSAO_CSV = [
  ["Status", statusDaSessao],
  ["Usuário", campoOu("usuarioNome", VAZIO_NO_CSV)],
  ["E-mail", campoOu("usuarioEmail", VAZIO_NO_CSV)],
  ["Perfil", campoOu("usuarioPerfil", VAZIO_NO_CSV)],
  ["Estabelecimento", campoOu("lojaNome", VAZIO_NO_CSV)],
  ["Login", loginDaSessao],
  ["Saída", saidaOu(VAZIO_NO_CSV)],
  ["Tempo", tempoDaSessao],
  ["Tipo", campoOu("deviceType", VAZIO_NO_CSV)],
  ["Marca e modelo", formatarMarcaModelo],
  ["SO", campoOu("os", VAZIO_NO_CSV)],
  ["Navegador", (s) => [s.browser, s.browserVersion].filter(Boolean).join(" ")],
  ["IP (mascarado)", (s) => mascararIp(s.ipAddress)],
  ["Localização", formatarLocalizacao],
];

const COLUNAS_EVENTO_CSV = [
  ["Quando", quandoDoEvento],
  ["Evento", nomeDoEvento],
  ["Usuário", usuarioDoEvento(VAZIO_NO_CSV)],
  ["Descrição", campoOu("description", VAZIO_NO_CSV)],
];

const COLUNAS_SESSAO_PDF = [
  ["Status", statusDaSessao],
  ["Usuário", campoOu("usuarioNome", VAZIO_NO_PDF)],
  ["Perfil", campoOu("usuarioPerfil", VAZIO_NO_PDF)],
  ["Loja", campoOu("lojaNome", VAZIO_NO_PDF)],
  ["Login", loginDaSessao],
  ["Saída", saidaOu(VAZIO_NO_PDF)],
  ["Tempo", tempoDaSessao],
  ["Marca/modelo", formatarMarcaModelo],
  ["Dispositivo", rotuloDispositivo],
  ["Local", formatarLocalizacao],
];

const COLUNAS_EVENTO_PDF = [
  ["Quando", quandoDoEvento],
  ["Evento", nomeDoEvento],
  ["Usuário", usuarioDoEvento(VAZIO_NO_PDF)],
  ["Descrição", campoOu("description", VAZIO_NO_PDF)],
];

const BOM = "\uFEFF";

function escCsv(valor) {
  return `"${String(valor ?? "").replace(/"/g, '""')}"`;
}

const ENTIDADES_HTML = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };

function escHtml(valor) {
  return String(valor ?? "").replace(/[&<>]/g, (caractere) => ENTIDADES_HTML[caractere]);
}

const dataDoArquivo = () => new Date().toISOString().split("T")[0];

/** Dispara o download de um texto como arquivo. */
function salvarTextoComoArquivo(conteudo, nomeArquivo, mime) {
  const arquivo = new Blob([conteudo], { type: mime });
  const url = URL.createObjectURL(arquivo);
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
  salvarTextoComoArquivo(`${BOM}${corpo.join("\r\n")}`, nomeArquivo, "text/csv;charset=utf-8;");
}

/** Nome do arquivo: controle-acessos-<tipo>-<AAAA-MM-DD>.csv */
function nomeDoCsv(tipo) {
  return `controle-acessos-${tipo}-${dataDoArquivo()}.csv`;
}

// Sessões em CSV (separador `;`, BOM), para abrir no Excel.
export function exportarSessoesExcel(sessoes = [], opcoes = {}) {
  const { aba = "historico" } = opcoes;
  baixarCsv(COLUNAS_SESSAO_CSV, sessoes, nomeDoCsv(aba));
}

// Eventos de segurança em CSV, também para o Excel.
export const exportarEventosExcel = (eventos = []) => baixarCsv(COLUNAS_EVENTO_CSV, eventos, nomeDoCsv("seguranca"));

const ESTILO_PDF = [
  "",
  "    @page { size: A4 landscape; margin: 12mm; } * { box-sizing: border-box; }",
  "    body { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; color:#012E46; margin:0; }",
  "    h1 { font-size: 18px; margin: 0 0 4px; color:#012E46; }",
  "    p.sub { color:#6B7280; font-size: 11px; margin: 0 0 14px; }",
  "    table { width: 100%; border-collapse: collapse; font-size: 11px; }",
  "    th { text-align: left; text-transform: uppercase; letter-spacing: .4px; font-size: 9px;",
  "         color: #6B7280; border-bottom: 2px solid #D1D5DB; padding: 6px 8px; }",
  "    td { padding: 7px 8px; border-bottom: 1px solid #F3F4F6; color:#111111; }",
  "  ",
].join("\n");

/** Página HTML da impressão. Título e subtítulo trazem o nome da empresa: sempre escapados. */
function montarHtmlPdf({ titulo, subtitulo, colunas, linhas, vazio }) {
  const cabecalho = colunas.map(([nome]) => `<th>${nome}</th>`).join("");
  const celulas = (linha) => colunas.map(([, valor]) => `<td>${escHtml(valor(linha))}</td>`).join("");
  const corpo = linhas.map((linha) => `<tr>${celulas(linha)}</tr>`).join("");
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>${escHtml(titulo)}</title>
  <style>${ESTILO_PDF}</style></head><body>
    <h1>${escHtml(titulo)}</h1>
    <p class="sub">${escHtml(subtitulo)}</p>
    <table><thead><tr>${cabecalho}</tr></thead><tbody>${corpo || vazio}</tbody></table>
    <script>window.onload=function(){window.print();}</script>
  </body></html>`;
}

/** Abre uma janela de impressão com a tabela; false se o navegador bloqueou o pop-up. */
function abrirPdf(tabela) {
  const html = montarHtmlPdf(tabela);
  const janela = window.open("", "_blank", "width=1100,height=800");
  if (janela) {
    janela.document.write(html);
    janela.document.close();
  }
  return Boolean(janela);
}

function geradoEm() {
  return formatarDataHora(new Date().toISOString());
}

/** Linha única da tabela vazia, ocupando todas as colunas. */
const semRegistros = (colunas) => `<tr><td colspan="${colunas.length}">Nenhum registro</td></tr>`;

// Impressão das sessões numa janela do navegador (devolve false se o pop-up foi bloqueado).
export function exportarSessoesPdf(sessoes = [], opcoes = {}) {
  const { aba = "historico", empresa = "Pedido Prime" } = opcoes;
  return abrirPdf({
    titulo: `Controle de Acessos — ${empresa}`,
    subtitulo: `${sessoes.length} sessão(ões) · aba ${aba} · gerado em ${geradoEm()}`,
    colunas: COLUNAS_SESSAO_PDF,
    linhas: sessoes,
    vazio: semRegistros(COLUNAS_SESSAO_PDF),
  });
}

export function exportarEventosPdf(eventos = [], opcoes = {}) {
  const { empresa = "Pedido Prime" } = opcoes;
  return abrirPdf({
    titulo: `Alertas de segurança — ${empresa}`,
    subtitulo: `${eventos.length} evento(s) · gerado em ${geradoEm()}`,
    colunas: COLUNAS_EVENTO_PDF,
    linhas: eventos,
    vazio: semRegistros(COLUNAS_EVENTO_PDF),
  });
}

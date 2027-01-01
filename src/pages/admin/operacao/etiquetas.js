// Comandas com QR: código, imagem do QR, folha de impressão e busca. Sem tela aqui.
import QRCode from "qrcode";
import { MAX_NUMERO_COMANDA, numeroDaComanda } from "../../../lib/comandaCadastro";
import { estiloFonteImpressao } from "../../../lib/fonteImpressao.js";

export const PREFIXO_PADRAO = "CMD";
export const MAX_COMANDAS_POR_LOTE = 120;
export const PREFIXO_MAX_LETRAS = 5;

/** "CMD" + 123 -> "CMD-000123". */
export function gerarCodigo(prefixo = PREFIXO_PADRAO, numero) {
  return prefixo + "-" + String(numero).padStart(6, "0");
}

/** Número inteiro de um código "PREFIXO-000123" (123), ou null quando não há número. */
export function numeroDoCodigo(codigo = "") {
  const numero = parseInt(String(codigo).split("-")[1], 10);
  return Number.isFinite(numero) ? numero : null;
}

// "alta" usa correção de erro H (QR maior); "media" usa M. Cor: petróleo da paleta.
export async function gerarQR(texto, densidade = "alta") {
  const alta = densidade === "alta";
  const opcoesDoQr = {
    width: alta ? 420 : 300,
    margin: 1,
    color: { light: "#ffffff", dark: "#012E46" },
    errorCorrectionLevel: alta ? "H" : "M",
  };
  return QRCode.toDataURL(texto, opcoesDoQr);
}

export const TAMANHOS_DE_IMPRESSAO = [
  { id: "58x80", label: "58 × 80 mm", w: 58 },
  { id: "80x120", label: "80 × 120 mm", w: 80 },
  { id: "a4", label: "Folha A4", w: 0 },
];

const escaparHtml = (texto) => String(texto ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

// Cartão de uma comanda dentro da folha de impressão.
function htmlDoCartao({ codigo, qrUrl }, { nomeEmpresa, chamada, logoTag, instrucaoTag }) {
  return `
    <div class="card">
      <div class="top">${logoTag}<div class="emp">${escaparHtml(nomeEmpresa) || "Restaurante"}</div><div class="tag">Comanda do cliente</div></div>
      <img class="qr" src="${qrUrl}" alt="${escaparHtml(codigo)}" />
      <div class="num">${escaparHtml(codigo)}</div>
      ${chamada ? `<div class="cta">${escaparHtml(chamada)}</div>` : ""}
      ${instrucaoTag}
    </div>`;
}

// Documento HTML completo da impressão: térmica de uma coluna ou A4 em grade.
function montarHtmlDeImpressao(comandas, opcoes) {
  const {
    nomeEmpresa = "Restaurante", logoUrl = "", chamada = "", colunas = 3,
    tamanho = "a4", instrucao = false, layout = "padrao",
  } = opcoes;
  const termica = tamanho !== "a4";
  const larguraMm = termica ? (TAMANHOS_DE_IMPRESSAO.find((t) => t.id === tamanho)?.w || 58) : 0;
  const colunasDaGrade = termica ? 1 : colunas;
  const compacto = layout === "compacto";
  const padding = compacto ? 8 : 14;
  const logoTag = !logoUrl ? "" : `<img class="logo" src="${logoUrl}" alt="logo" />`;
  const instrucaoTag = instrucao ? `<div class="instr">1. Aponte a câmera no QR · 2. Peça pelo cardápio · 3. Envie</div>` : "";
  const cartoes = comandas.map((c) => htmlDoCartao(c, { nomeEmpresa, chamada, logoTag, instrucaoTag })).join("");
  const regraDePagina = termica ? `@page{size:${larguraMm}mm auto;margin:4mm}` : `@page{size:A4;margin:8mm}`;
  const ladoDoQr = termica ? 130 : 150;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/>${estiloFonteImpressao()}
  <title>Comandas — ${escaparHtml(nomeEmpresa)}</title>
  <style>
    ${regraDePagina}*{box-sizing:border-box;margin:0;padding:0}
    body{font-family: 'Inter', 'Segoe UI', Arial, sans-serif;color:#012E46;background:#fff}
    .grade{display:grid;grid-template-columns:repeat(${colunasDaGrade},1fr);gap:${compacto ? 6 : 8}px}
    .card{position:relative;border:1.5px dashed #cbd5e1;border-radius:14px;padding:${padding}px 10px ${padding - 2}px;display:flex;flex-direction:column;align-items:center;text-align:center;break-inside:avoid;page-break-inside:avoid;overflow:hidden}
    .card::before{content:"";position:absolute;top:0;left:0;right:0;background:#012E46;height:6px}
    .top{display:flex;flex-direction:column;align-items:center;margin-top:4px}
    .logo{width:44px;height:44px;object-fit:contain;border-radius:10px;margin-bottom:4px}
    .emp{font-size:15px;font-weight:800;letter-spacing:.3px;line-height:1.1;color:#2D3436}
    .tag{font-size:8px;color:#8A7D73;text-transform:uppercase;letter-spacing:2.5px;margin-top:2px}
    .qr{width:${ladoDoQr}px;height:${ladoDoQr}px;margin:8px 0 6px}
    .num{font-family:'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif;font-size:18px;font-weight:800;letter-spacing:3px;color:#2D3436}
    .cta{font-size:9.5px;color:#5b6b6f;margin-top:5px}
    .instr{margin-top:6px;font-size:8px;color:#8A7D73;line-height:1.3}
  </style></head><body>
  <div class="grade">${cartoes}</div>
  <script>window.onload=function(){setTimeout(function(){window.print();},250)}</script>
  </body></html>`;
}

export function imprimirComandas(comandas, opcoes = {}) {
  if (!comandas.length) return true;
  const html = montarHtmlDeImpressao(comandas, opcoes);
  const janela = window.open("", "_blank");
  if (!janela) return false;
  janela.document.write(html);
  janela.document.close();
  return true;
}


// Indicadores 100% derivados do banco (tab_comandas: codigo, ativo).
export function calcularIndicadores(comandasRegistradas, prefixoLoja) {
  const total = comandasRegistradas.length;
  const ativas = comandasRegistradas.filter((c) => c.ativo !== false).length;
  const numeros = comandasRegistradas
    .map((c) => numeroDoCodigo(c.codigo))
    .filter((n) => n != null)
    .sort((a, b) => a - b);
  const maiorValido = Math.max(0, ...numeros.filter((n) => n <= MAX_NUMERO_COMANDA));
  return {
    total,
    ativas,
    inativas: total - ativas,
    // Já chegou ao último número: não há próximo livre e a numeração volta a sugerir o 1.
    proximoNumero: maiorValido < MAX_NUMERO_COMANDA ? maiorValido + 1 : 1,
    proximo: maiorValido < MAX_NUMERO_COMANDA ? gerarCodigo(prefixoLoja, maiorValido + 1) : "nenhum",
  };
}

// Filtra as comandas pelo texto: só dígitos procuram o NÚMERO da comanda
// ("2", "02" e "0002" são a mesma), qualquer outro texto procura no código.
export function filtrarComandas(comandasRegistradas, busca) {
  const termo = busca.trim().toLowerCase();
  if (!termo) return comandasRegistradas;
  if (/^\d+$/.test(termo)) {
    const numero = numeroDaComanda(termo);
    return numero == null ? [] : comandasRegistradas.filter((c) => numeroDaComanda(c.codigo) === numero);
  }
  return comandasRegistradas.filter((c) => c.codigo.toLowerCase().includes(termo));
}

// Gera os QR de um lote numerado, um após o outro.
export async function gerarLoteDeQR({ prefixo, inicio, quantidade, densidade }) {
  const lote = [];
  for (let i = 0; i < quantidade; i++) {
    const numero = inicio + i;
    const codigo = gerarCodigo(prefixo, numero);
    lote.push({ codigo, qrUrl: await gerarQR(codigo, densidade) });
  }
  return lote;
}

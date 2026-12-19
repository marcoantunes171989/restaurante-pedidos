// Manual do PDV impresso: capa, índice numerado e todos os tópicos.
// Abre uma janela e chama a impressão; o PDF sai pelo "Salvar como PDF" do navegador.

import { PDV_DOC_ATUALIZADO_EM, PDV_DOC_VERSAO } from "./pdvDocumentacao";

const escapar = (valor) => String(valor ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const ESTILO = `
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Inter, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #1F2933; margin: 0; font-size: 11pt; line-height: 1.55; }
  h1, h2, h3, th, b, td:first-child { font-weight: 600; }
  .capa { text-align: center; padding: 40mm 0 18mm; border-bottom: 3px solid #F38525; margin-bottom: 10mm; }
  .capa h1 { margin: 0; font-size: 26pt; color: #012E46; }
  .capa p { margin: 6px 0 0; color: #667085; }
  .capa .selo { display: inline-block; margin-top: 12px; padding: 5px 12px; border: 1px solid #E5E7EB; border-radius: 999px; color: #012E46; font-weight: 600; font-size: 10pt; }
  h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; font-size: 14pt; color: #012E46; }
  .num { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 6px; background: #012E46; color: #fff; font-size: 10pt; }
  h3 { margin: 12px 0 4px; font-size: 10pt; text-transform: uppercase; letter-spacing: .08em; color: #667085; }
  .resumo { margin: 0 0 8px; color: #667085; }
  .topico { margin-bottom: 9mm; page-break-inside: avoid; }
  .indice { page-break-after: always; }
  .indice ul { list-style: none; margin: 0; padding: 0; }
  .indice li { display: flex; align-items: center; gap: 8px; margin: 0; padding: 5px 0; border-bottom: 1px dotted #E5E7EB; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0; page-break-inside: avoid; }
  th, td { padding: 6px 8px; border: 1px solid #E5E7EB; text-align: left; vertical-align: top; font-size: 10pt; }
  th { background: #F7F8FA; font-size: 9pt; text-transform: uppercase; color: #667085; }
  ol, ul { margin: 4px 0 8px; padding-left: 18px; }
  li { margin: 3px 0; }
  .caixa { margin: 8px 0; padding: 8px 10px; border-left: 4px solid #F38525; background: #FFFBEB; page-break-inside: avoid; }
  .caixa.dica { border-left-color: #1F7A3D; background: #F2FBF5; }
  .caixa b { display: block; margin-bottom: 2px; }
  .rodape { margin-top: 12mm; padding-top: 6px; border-top: 1px solid #E5E7EB; font-size: 9pt; color: #667085; text-align: center; }
`;

const marcar = (tag, itens) => itens.map((item) => `<${tag}>${escapar(item)}</${tag}>`).join("");
const subtitulo = (titulo) => (titulo ? `<h3>${escapar(titulo)}</h3>` : "");

const BLOCOS = {
  p: (b) => `<p>${escapar(b.texto)}</p>`,
  lista: (b) => `${subtitulo(b.titulo)}<ul>${marcar("li", b.itens)}</ul>`,
  passos: (b) => `${subtitulo(b.titulo)}<ol>${marcar("li", b.itens)}</ol>`,
  tabela: (b) => `<table><thead><tr>${marcar("th", b.cabecalho)}</tr></thead><tbody>${
    b.linhas.map((linha) => `<tr>${marcar("td", linha)}</tr>`).join("")
  }</tbody></table>`,
  aviso: (b) => caixa("", b),
  dica: (b) => caixa(" dica", b),
};

function caixa(classe, b) {
  return `<div class="caixa${classe}">${b.titulo ? `<b>${escapar(b.titulo)}</b>` : ""}${escapar(b.texto)}</div>`;
}

const TITULO_DO_MANUAL = `Pedido Prime — Manual do PDV v${PDV_DOC_VERSAO}`;
const RODAPE_DO_MANUAL = "Pedido Prime · documentação gerada pela própria tela do PDV — sempre na versão em uso.";

const numeroDoTopico = (posicao) => `<span class="num">${posicao + 1}</span>`;

const itemDoIndice = (secao, posicao) => `<li>${numeroDoTopico(posicao)} <span>${escapar(secao.titulo)}</span></li>`;

const blocosHtml = (blocos) => blocos.map((bloco) => BLOCOS[bloco.tipo]?.(bloco) ?? "").join("");

function topicoDoManual(secao, posicao) {
  const resumo = secao.resumo ? `<p class="resumo">${escapar(secao.resumo)}</p>` : "";
  return `<section class="topico"><h2>${numeroDoTopico(posicao)} ${escapar(secao.titulo)}</h2>${resumo}${blocosHtml(secao.blocos)}</section>`;
}

export function htmlDoManual(secoes, contexto = {}) {
  const indice = secoes.map(itemDoIndice).join("");
  const topicos = secoes.map(topicoDoManual).join("");

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
<title>${TITULO_DO_MANUAL}</title>
<style>${ESTILO}</style></head><body>
<div class="capa"><h1>Manual do PDV</h1><p>${escapar(contexto.nomeLoja || "Pedido Prime")}</p>
<span class="selo">Versão ${PDV_DOC_VERSAO} · atualizado em ${PDV_DOC_ATUALIZADO_EM}</span></div>
<div class="indice"><h2>Índice</h2><ul>${indice}</ul></div>
${topicos}
<p class="rodape">${RODAPE_DO_MANUAL}</p>
<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script>
</body></html>`;
}

/** Abre uma janela com o manual e dispara a impressão (o navegador oferece "Salvar como PDF"). */
export function imprimirManual(secoes, contexto) {
  const novaJanela = window.open("", "_blank", "width=980,height=720");
  if (!novaJanela) return;
  novaJanela.document.write(htmlDoManual(secoes, contexto));
  novaJanela.document.close();
}

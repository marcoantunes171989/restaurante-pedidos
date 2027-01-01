// Excel e PDF do que foi pesquisado. O Excel sai com números de verdade; o PDF abre a janela de impressão ("Salvar como PDF").
import { estiloFonteImpressao } from "../../../lib/fonteImpressao.js";
import { escHtml } from "../../../lib/relatorios/exportacao.js";
import { chaveDia } from "../../../lib/relatorios/analiseVendas.js";
import { textoDe, tipoDe, valorDe } from "./formatos.js";
import { naTela } from "./pesquisa.js";

const LARGURA_MAXIMA = 48;
const nomeDoArquivo = (titulo) => `${titulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${chaveDia(new Date())}`;

function celula(coluna, linha) {
  const v = valorDe(coluna, linha);
  const { z } = tipoDe(coluna);
  if (v == null || v === "") return null;
  return z ? { t: "n", v: Math.round(v * 1000) / 1000, z } : { t: "s", v: String(v) };
}

/** Unidade no título quando o número vai sem ela: "Margem (%)". */
const UNIDADES = { reais: "R$", pct: "%", mudanca: "%", minutos: "min", kg: "kg", gramas: "g", dias: "dias" };
const tituloNoExcel = (c) => (UNIDADES[c.tipo] ? `${c.titulo} (${UNIDADES[c.tipo]})` : c.titulo);

/** @param folhas [{ nome, colunas, linhas, total }] */
export function montarPlanilha(XLSX, folhas) {
  const livro = XLSX.utils.book_new();
  folhas.forEach(({ nome, colunas, linhas, total }) => {
    const corpo = linhas.map((l) => colunas.map((c) => celula(c, l)));
    const rodape = total ? [colunas.map((c, i) => (i ? celula({ ...c, de: undefined }, total) : { t: "s", v: "Total" }))] : [];
    const titulos = colunas.map(tituloNoExcel);
    const folha = XLSX.utils.aoa_to_sheet([titulos, ...corpo, ...rodape]);
    folha["!cols"] = colunas.map((c, i) => ({ wch: Math.min(LARGURA_MAXIMA, Math.max(titulos[i].length, ...corpo.slice(0, 200).map((l) => String(l[i]?.v ?? "").length)) + 2) }));
    if (linhas.length) folha["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: linhas.length, c: colunas.length - 1 } }) };
    XLSX.utils.book_append_sheet(livro, folha, nome.slice(0, 31));
  });
  return livro;
}

const INFO = [{ id: "nome", titulo: "Informação" }, { id: "valor", titulo: "Valor" }];
/** A última folha diz de onde vieram os dados: empresa, período e o que foi pesquisado. */
export const folhaDeInformacoes = (pares) => ({ nome: "Sobre", colunas: INFO, linhas: pares.map(([nome, valor]) => ({ nome, valor })) });

export async function baixarExcel(titulo, folhas, pares) {
  const XLSX = await import("xlsx");
  XLSX.writeFile(montarPlanilha(XLSX, [...folhas, folhaDeInformacoes(pares)]), `${nomeDoArquivo(titulo)}.xlsx`);
}

const ESTILO = `
  @page{size:A4 DEITADO;margin:14mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{margin:0;font-family:'Inter','Segoe UI',Arial,sans-serif;font-size:11px;line-height:1.45;color:#22323D}
  h1{margin:0;font-size:20px;color:#012E46}.loja{margin:2px 0 0;color:#5B6577}
  dl{display:flex;flex-wrap:wrap;gap:10px 32px;margin:16px 0 14px;padding:12px 16px;border-radius:10px;background:#F0F4F6}
  dt{font-size:10px;color:#5B6577}dd{margin:0;font-weight:600;color:#012E46}
  table{width:100%;border-collapse:collapse}th,td{padding:6px;text-align:left;font-weight:400;vertical-align:top;border-top:1px solid #DDE5E9}
  thead th{border:0;font-size:10px;color:#5B6577}.n{text-align:right;white-space:nowrap}
  tfoot td{font-weight:600;color:#012E46;border-top:1px solid #012E46}thead{display:table-header-group}tr{break-inside:avoid}
  .pe{margin-top:14px;font-size:10px;color:#5B6577}`;

export function htmlDaPesquisa({ titulo, loja, pares, colunas, linhas, total, agora = new Date() }) {
  const visiveis = naTela(colunas);
  const classe = (c) => (tipoDe(c).z ? ' class="n"' : "");
  const corpo = linhas.map((l) => `<tr>${visiveis.map((c) => `<td${classe(c)}>${escHtml(textoDe(c, l))}</td>`).join("")}</tr>`).join("");
  const rodape = total ? `<tfoot><tr>${visiveis.map((c, i) => `<td${classe(c)}>${i ? (total[c.id] == null ? "" : escHtml(tipoDe(c).texto(total[c.id]))) : "Total"}</td>`).join("")}</tr></tfoot>` : "";
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>${escHtml(titulo)}, ${escHtml(loja)}</title><style>${ESTILO.replace("DEITADO", visiveis.length > 7 ? "landscape" : "portrait")}</style></head><body>
<h1>${escHtml(titulo)}</h1><p class="loja">${escHtml(loja)}</p>
<dl>${pares.map(([nome, valor]) => `<div><dt>${escHtml(nome)}</dt><dd>${escHtml(valor)}</dd></div>`).join("")}</dl>
<table><thead><tr>${visiveis.map((c) => `<th${classe(c)}>${escHtml(c.titulo)}</th>`).join("")}</tr></thead><tbody>${corpo}</tbody>${rodape}</table>
<p class="pe">Gerado em ${agora.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}. Documento sem valor fiscal.</p>
<script>window.onload=function(){window.print()}</script></body></html>`;
}

/** false = o navegador bloqueou a janela. */
export function abrirPdf(dados) {
  const janela = window.open("", "_blank", "width=1000,height=800");
  if (!janela) return false;
  janela.document.write(htmlDaPesquisa(dados));
  janela.document.close();
  return true;
}

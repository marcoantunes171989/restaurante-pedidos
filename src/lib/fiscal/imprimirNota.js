// ════════════════════════════════════════════════════════════
//  Imprimir a nota fiscal (E8): NFC-e em cupom de 80 mm ou NF-e em A4.
//  A janela abre NA HORA do clique (bloqueio de pop-up) e é preenchida
//  quando o servidor devolve os dados tirados do XML guardado.
//
//  QZ Tray (quando instalado/aberto na máquina): imprime direto na
//  impressora pelo nome do Windows/CUPS, sem abrir janela nem diálogo
//  nenhum — ver `impressorasQz` abaixo. Sem ele, cai no caminho de sempre
//  (janela + window.print()).
// ════════════════════════════════════════════════════════════

import { qrCodeDataUrl, escreverDanfeNfce, htmlDanfeNfce, CSS_DANFE_NFCE, dadosSegundaViaNaoFiscal, documentoCupomSemValorFiscal } from "./danfeNfceHtml.js";
import { escreverDanfeNfe, htmlDanfeNfe, CSS_DANFE_NFE } from "./danfeNfeHtml.js";
import { imprimirViaQz } from "./qzTray.js";

/**
 * 2ª via "cupom não fiscal" da venda (mesmo layout do DANFE NFC-e, com aviso de que não é
 * documento fiscal e campo de assinatura) — fica com o estabelecimento como prova do consumo,
 * pra cobrar o cliente depois caso precise comprovar algo. Abre em janela própria, separada da
 * nota — nunca bloqueia nem atrasa a impressão da NFC-e em si.
 */
export function imprimirSegundaViaNaoFiscal(danfeAutorizado, { cliente = null, abrir = (...a) => window.open(...a) } = {}) {
  let j;
  try { j = abrir("", "_blank", "width=420,height=760"); } catch { j = null; }
  if (!j) return false;
  try {
    j.document.open();
    j.document.write(documentoCupomSemValorFiscal(dadosSegundaViaNaoFiscal(danfeAutorizado, { cliente }), { imprimir: true }));
    j.document.close();
  } catch { return false; }
  return true;
}

/**
 * Abre JÁ a janela de impressão da nota (precisa ser no clique do operador: o navegador bloqueia pop-up aberto depois, fora do clique).
 * Ela fica mostrando "Emitindo…" e é preenchida/impressa assim que a SEFAZ autoriza (imprimirNotaFiscal com `janela`), ou fechada se não houver nota.
 * @returns {Window|null} null se o navegador bloqueou o pop-up
 */
export function abrirJanelaDeImpressao({ abrir = (...a) => window.open(...a), texto = "Emitindo a nota fiscal…" } = {}) {
  let j;
  try { j = abrir("", "_blank", "width=420,height=760"); } catch { j = null; }
  if (!j) return null;
  try { j.document.write('<p style="font-family:Arial;padding:16px">' + texto + "</p>"); } catch { /* janela fechada */ }
  return j;
}
export function fecharJanelaDeImpressao(j) { try { j?.close(); } catch { /* já fechada */ } }
/** Mesma coisa, pra várias janelas de uma vez (uma por impressora marcada) — aceita array ou null/undefined. */
export function fecharJanelasDeImpressao(janelas) { (janelas || []).forEach(fecharJanelaDeImpressao); }

/**
 * @returns {Promise<{ok:boolean, erro?:string}>} `janela`/`janelas`: janela(s) já aberta(s) no
 * clique — fallback de sempre (window.print(), com diálogo do sistema se a máquina não estiver em
 * modo kiosk). `impressorasQz`: lista alinhada por posição com `janelas` — o NOME exato da
 * impressora no Windows/CUPS para aquela cópia; quando o QZ Tray está instalado e aberto nesta
 * máquina, essa cópia sai direto nela, SEM diálogo nenhum, e a janela correspondente (que nunca
 * chega a ser usada) é só fechada. Posição sem nome em `impressorasQz` (ou QZ indisponível/falhou
 * para ela) cai no caminho de sempre, pela janela.
 * `imprimir`: false mostra o DANFE/cupom só para visualização, com um botão "Imprimir" na tela em
 * vez do diálogo de impressão abrir sozinho (nunca se aplica ao caminho QZ, que não tem "visualizar").
 * `extras` (só pro cupom de 80mm, NFC-e — nunca faz parte do XML/protocolo autorizado pela SEFAZ,
 * são só informações de controle do estabelecimento impressas junto): `pdv` (identificação do ponto
 * de venda), `operadorNome`/`operadorCodigo` (quem fechou a venda) e `numeroCupom` (nº de controle
 * interno, distinto do nº da NFC-e). A data/hora da impressão é sempre gerada aqui, no momento real
 * da impressão/reimpressão — nunca a mesma do `dhEmi` (emissão).
 */
export async function imprimirNotaFiscal({
  documentoId, buscar, abrir = (...a) => window.open(...a), gerarQr,
  janela = null, janelas = null, impressorasQz = null,
  imprimir = true, extras = null, segundaViaNaoFiscal = null,
} = {}) {
  let listaJanelas = janelas && janelas.length ? janelas.slice() : [janela];
  let listaQz = impressorasQz && impressorasQz.length ? impressorasQz.slice() : listaJanelas.map(() => null);
  const n = Math.max(listaJanelas.length, listaQz.length);
  while (listaJanelas.length < n) listaJanelas.push(null);
  while (listaQz.length < n) listaQz.push(null);

  // Nenhuma janela pré-aberta nem impressora QZ: comportamento antigo — abre uma agora (só funciona
  // se esta chamada ainda estiver "no clique"; é o caminho do botão manual "Imprimir nota fiscal").
  if (!listaJanelas.some(Boolean) && !listaQz.some(Boolean)) {
    const j = abrir("", "_blank", "width=900,height=760");
    if (!j) return { ok: false, erro: "Permita pop-ups para imprimir a nota fiscal." };
    listaJanelas = [j]; listaQz = [null];
  }

  listaJanelas.forEach((j) => { if (!j) return; try { j.document.write('<p style="font-family:Arial;padding:16px">Preparando a nota fiscal…</p>'); } catch { /* janela fechada */ } });

  const r = await buscar({ acao: "danfe", documentoId });
  if (!r?.ok || !r.danfe) { fecharJanelasDeImpressao(listaJanelas); return { ok: false, erro: r?.erro || "Não foi possível montar a nota para impressão." }; }

  const ehNfe = Number(r.modelo) === 55;
  let qr = "";
  if (!ehNfe) {
    try { qr = await qrCodeDataUrl(r.danfe.qrCode, gerarQr); } catch { qr = ""; }
    if (!qr) { fecharJanelasDeImpressao(listaJanelas); return { ok: false, erro: "Não foi possível gerar o QR Code da nota." }; }
  }
  const danfeComExtras = (!ehNfe && extras)
    ? { ...r.danfe, pdv: extras.pdv || "", operadorNome: extras.operadorNome || "", operadorCodigo: extras.operadorCodigo || "", numeroCupom: extras.numeroCupom || "", dataImpressao: new Date().toISOString() }
    : r.danfe;

  // Mesmo corpo (DANFE/cupom) em HTML "puro" — sem o script de auto-print nem a barra de
  // "Imprimir" (isso é só pra janela de navegador); o QZ Tray imprime esse HTML direto.
  const corpoHtmlQz = ehNfe
    ? `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><style>${CSS_DANFE_NFE}</style></head><body>${htmlDanfeNfe(r.danfe)}</body></html>`
    : `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><style>${CSS_DANFE_NFCE}</style></head><body>${htmlDanfeNfce(danfeComExtras, { qrDataUrl: qr })}</body></html>`;

  const resolvidoPorQz = new Array(n).fill(false);
  const indicesQz = listaQz.map((destino, i) => (destino ? i : -1)).filter((i) => i >= 0);
  if (indicesQz.length) {
    const resultados = await Promise.all(indicesQz.map((i) => imprimirViaQz(listaQz[i], corpoHtmlQz, ehNfe ? {} : { larguraMm: 80 })));
    resultados.forEach((res, k) => { if (res.ok) resolvidoPorQz[indicesQz[k]] = true; });
  }

  // Cada janela: se a cópia dela já saiu pelo QZ, só fecha (nunca chegou a ser escrita). Senão,
  // cai no caminho de sempre (abre o diálogo de impressão do navegador).
  listaJanelas.forEach((j, i) => {
    if (!j) return;
    if (resolvidoPorQz[i]) { fecharJanelaDeImpressao(j); return; }
    if (ehNfe) escreverDanfeNfe(j, r.danfe, { imprimir });
    else escreverDanfeNfce(j, danfeComExtras, qr, { imprimir });
  });

  // 2ª via "cupom não fiscal" (assinatura do cliente) — só na impressão de verdade (nunca na
  // prévia de "visualizar antes de imprimir") e nunca atrasa/derruba a impressão da NFC-e. Uma
  // via só, mesmo com várias impressoras marcadas — não é por impressora, é por venda.
  if (imprimir && segundaViaNaoFiscal) {
    try { imprimirSegundaViaNaoFiscal(r.danfe, { cliente: segundaViaNaoFiscal.cliente || null, abrir }); } catch { /* 2ª via é um extra — não falha a impressão da nota por causa dela */ }
  }
  return { ok: true };
}

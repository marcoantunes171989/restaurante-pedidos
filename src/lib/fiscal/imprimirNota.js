// ════════════════════════════════════════════════════════════
//  Imprimir a nota fiscal (E8): NFC-e em cupom de 80 mm ou NF-e em A4.
//  A janela abre NA HORA do clique (bloqueio de pop-up) e é preenchida
//  quando o servidor devolve os dados tirados do XML guardado.
// ════════════════════════════════════════════════════════════

import { qrCodeDataUrl, escreverDanfeNfce, dadosSegundaViaNaoFiscal, documentoCupomSemValorFiscal } from "./danfeNfceHtml.js";
import { escreverDanfeNfe } from "./danfeNfeHtml.js";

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
 * @returns {Promise<{ok:boolean, erro?:string}>} `janela`: janela já aberta no clique (impressão
 * imediata após a autorização) — pra UMA impressora. `janelas`: o mesmo, mas pra VÁRIAS impressoras
 * marcadas "imprime sozinho" ao mesmo tempo (Setor Impressoras agora aceita mais de uma por tipo de
 * documento) — a nota é buscada/montada UMA vez só e escrita em cada janela, que imprime na hora.
 * `imprimir`: false mostra o DANFE/cupom só para visualização, com um botão "Imprimir" na tela em
 * vez do diálogo de impressão abrir sozinho.
 * `extras` (só pro cupom de 80mm, NFC-e — nunca faz parte do XML/protocolo autorizado pela SEFAZ,
 * são só informações de controle do estabelecimento impressas junto): `pdv` (identificação do ponto
 * de venda), `operadorNome`/`operadorCodigo` (quem fechou a venda) e `numeroCupom` (nº de controle
 * interno, distinto do nº da NFC-e). A data/hora da impressão é sempre gerada aqui, no momento real
 * da impressão/reimpressão — nunca a mesma do `dhEmi` (emissão).
 */
export async function imprimirNotaFiscal({ documentoId, buscar, abrir = (...a) => window.open(...a), gerarQr, janela = null, janelas = null, imprimir = true, extras = null, segundaViaNaoFiscal = null } = {}) {
  const alvos = (janelas && janelas.length ? janelas : [janela]).filter(Boolean);
  if (!alvos.length) alvos.push(abrir("", "_blank", "width=900,height=760"));
  if (!alvos[0]) return { ok: false, erro: "Permita pop-ups para imprimir a nota fiscal." };
  const escrever = (j, html) => { try { j.document.write(html); } catch { /* janela fechada */ } };
  alvos.forEach((j) => escrever(j, '<p style="font-family:Arial;padding:16px">Preparando a nota fiscal…</p>'));
  const fechar = () => alvos.forEach((j) => { try { j.close(); } catch { /* já fechada */ } });
  const r = await buscar({ acao: "danfe", documentoId });
  if (!r?.ok || !r.danfe) { fechar(); return { ok: false, erro: r?.erro || "Não foi possível montar a nota para impressão." }; }
  if (Number(r.modelo) === 55) {
    try { alvos.forEach((j) => escreverDanfeNfe(j, r.danfe, { imprimir })); } catch (e) { fechar(); return { ok: false, erro: e?.message || "Não foi possível montar o DANFE." }; }
    return { ok: true };
  }
  let qr;
  try { qr = await qrCodeDataUrl(r.danfe.qrCode, gerarQr); } catch { qr = ""; }
  if (!qr) { fechar(); return { ok: false, erro: "Não foi possível gerar o QR Code da nota." }; }
  const danfeComExtras = extras
    ? { ...r.danfe, pdv: extras.pdv || "", operadorNome: extras.operadorNome || "", operadorCodigo: extras.operadorCodigo || "", numeroCupom: extras.numeroCupom || "", dataImpressao: new Date().toISOString() }
    : r.danfe;
  alvos.forEach((j) => escreverDanfeNfce(j, danfeComExtras, qr, { imprimir }));
  // 2ª via "cupom não fiscal" (assinatura do cliente) — só na impressão de verdade (nunca na
  // prévia de "visualizar antes de imprimir") e nunca atrasa/derruba a impressão da NFC-e. Uma
  // via só, mesmo com várias impressoras marcadas — não é por impressora, é por venda.
  if (imprimir && segundaViaNaoFiscal) {
    try { imprimirSegundaViaNaoFiscal(r.danfe, { cliente: segundaViaNaoFiscal.cliente || null, abrir }); } catch { /* 2ª via é um extra — não falha a impressão da nota por causa dela */ }
  }
  return { ok: true };
}

// ════════════════════════════════════════════════════════════
//  Imprimir a nota fiscal (E8): NFC-e em cupom de 80 mm ou NF-e em A4.
//  A janela abre NA HORA do clique (bloqueio de pop-up) e é preenchida
//  quando o servidor devolve os dados tirados do XML guardado.
// ════════════════════════════════════════════════════════════

import { qrCodeDataUrl, escreverDanfeNfce } from "./danfeNfceHtml.js";
import { escreverDanfeNfe } from "./danfeNfeHtml.js";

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

/**
 * @returns {Promise<{ok:boolean, erro?:string}>} `janela`: janela já aberta no clique (impressão
 * imediata após a autorização). `imprimir`: false mostra o DANFE/cupom só para visualização, com um
 * botão "Imprimir" na tela em vez do diálogo de impressão abrir sozinho.
 * `extras` (só pro cupom de 80mm, NFC-e — nunca faz parte do XML/protocolo autorizado pela SEFAZ,
 * são só informações de controle do estabelecimento impressas junto): `pdv` (identificação do ponto
 * de venda), `operadorNome`/`operadorCodigo` (quem fechou a venda) e `numeroCupom` (nº de controle
 * interno, distinto do nº da NFC-e). A data/hora da impressão é sempre gerada aqui, no momento real
 * da impressão/reimpressão — nunca a mesma do `dhEmi` (emissão).
 */
export async function imprimirNotaFiscal({ documentoId, buscar, abrir = (...a) => window.open(...a), gerarQr, janela = null, imprimir = true, extras = null } = {}) {
  // Sem "width=/height=" na string de features: o navegador abre uma ABA cheia (não uma janelinha de
  // popup) — importa sobretudo para "visualizar antes de imprimir", onde o operador precisa ver a
  // folha inteira do DANFE/cupom, não um recorte pequeno da tela.
  const j = janela || abrir("", "_blank");
  if (!j) return { ok: false, erro: "Permita pop-ups para imprimir a nota fiscal." };
  try { j.document.write('<p style="font-family:Arial;padding:16px">Preparando a nota fiscal…</p>'); } catch { /* janela fechada */ }
  const fechar = () => { try { j.close(); } catch { /* já fechada */ } };
  const r = await buscar({ acao: "danfe", documentoId });
  if (!r?.ok || !r.danfe) { fechar(); return { ok: false, erro: r?.erro || "Não foi possível montar a nota para impressão." }; }
  if (Number(r.modelo) === 55) {
    try { escreverDanfeNfe(j, r.danfe, { imprimir }); } catch (e) { fechar(); return { ok: false, erro: e?.message || "Não foi possível montar o DANFE." }; }
    return { ok: true };
  }
  let qr;
  try { qr = await qrCodeDataUrl(r.danfe.qrCode, gerarQr); } catch { qr = ""; }
  if (!qr) { fechar(); return { ok: false, erro: "Não foi possível gerar o QR Code da nota." }; }
  const danfeComExtras = extras
    ? { ...r.danfe, pdv: extras.pdv || "", operadorNome: extras.operadorNome || "", operadorCodigo: extras.operadorCodigo || "", numeroCupom: extras.numeroCupom || "", dataImpressao: new Date().toISOString() }
    : r.danfe;
  escreverDanfeNfce(j, danfeComExtras, qr, { imprimir });
  return { ok: true };
}

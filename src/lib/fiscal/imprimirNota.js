// ════════════════════════════════════════════════════════════
//  Imprimir a nota fiscal (E8): NFC-e em cupom de 80 mm ou NF-e em A4.
//
//  A janela abre NA HORA do clique (bloqueio de pop-up) e é preenchida quando
//  o servidor devolve os dados tirados do XML guardado.
//
//  QZ Tray (quando instalado/aberto na máquina): imprime direto na impressora
//  pelo nome do Windows/CUPS, sem abrir janela nem diálogo nenhum — ver
//  `impressorasQz` em imprimirNotaFiscal. Sem ele, cai no caminho de sempre
//  (janela + window.print()).
// ════════════════════════════════════════════════════════════

import { qrCodeDataUrl, escreverDanfeNfce, htmlDanfeNfce, CSS_DANFE_NFCE, dadosSegundaViaNaoFiscal, documentoCupomSemValorFiscal } from "./danfeNfceHtml.js";
import { escreverDanfeNfe, htmlDanfeNfe, CSS_DANFE_NFE } from "./danfeNfeHtml.js";
import { imprimirViaQz } from "./qzTray.js";

const MODELO_NFE = 55;
const TAMANHO_JANELA_CUPOM = "width=420,height=760";
const TAMANHO_JANELA_MANUAL = "width=900,height=760";
const LARGURA_CUPOM_MM = 80;
const ESTILO_AVISO_NA_JANELA = "font-family:Arial;padding:16px";

/** Abre a janela padrão do navegador; usado quando quem chama não injeta o seu próprio `abrir`. */
const abrirJanelaDoNavegador = (...argumentos) => window.open(...argumentos);

const paragrafoDeAviso = (texto) => `<p style="${ESTILO_AVISO_NA_JANELA}">${texto}</p>`;

/** Escreve um aviso curto na janela; a janela pode já ter sido fechada pelo operador, e isso não é erro. */
function escreverAviso(janela, texto) {
  try {
    janela.document.write(paragrafoDeAviso(texto));
  } catch {
    /* janela fechada */
  }
}

/** Abre uma janela; null se o navegador bloquear o pop-up (ou lançar). */
function abrirOuNulo(abrir, tamanho) {
  try {
    return abrir("", "_blank", tamanho) || null;
  } catch {
    return null;
  }
}

// ─── 2ª via "cupom não fiscal" ───────────────────────────────

/** Imprime a 2ª via "cupom não fiscal" da venda. O layout é o do DANFE NFC-e, com o aviso de
 * que não é documento fiscal e um campo para assinatura. O estabelecimento a guarda como
 * comprovante do consumo, caso precise cobrar o cliente depois. Usa uma janela própria,
 * separada da nota, para nunca bloquear nem atrasar a impressão da NFC-e. */
export function imprimirSegundaViaNaoFiscal(danfeAutorizado, { cliente = null, abrir = abrirJanelaDoNavegador } = {}) {
  const janela = abrirOuNulo(abrir, TAMANHO_JANELA_CUPOM);
  if (!janela) return false;
  const gravar = () => {
    const dados = dadosSegundaViaNaoFiscal(danfeAutorizado, { cliente });
    const montarPagina = () => documentoCupomSemValorFiscal(dados, { imprimir: true });
    janela.document.open();
    janela.document.write(montarPagina());
    janela.document.close();
  };
  // Qualquer falha na montagem ou na gravação da página resulta apenas em "false".
  return executarSemFalhar(gravar);
}

function executarSemFalhar(acao) {
  try { acao(); return true; } catch { return false; }
}

// ─── Janelas de impressão ────────────────────────────────────

/** Abre a janela de impressão da nota imediatamente. Isso precisa acontecer dentro do clique
 * do operador, porque o navegador bloqueia pop-ups abertos depois dele.
 * A janela exibe "Emitindo…" até a SEFAZ autorizar; então é preenchida e impressa por
 * imprimirNotaFiscal (parâmetro `janela`) ou, sem nota, é fechada.
 * @returns {Window|null} null se o navegador bloqueou o pop-up */
export function abrirJanelaDeImpressao({ abrir = abrirJanelaDoNavegador, texto = "Emitindo a nota fiscal…" } = {}) {
  const janela = abrirOuNulo(abrir, TAMANHO_JANELA_CUPOM);
  if (!janela) return null;
  escreverAviso(janela, texto);
  return janela;
}

export function fecharJanelaDeImpressao(janela) {
  try {
    janela?.close();
  } catch {
    /* já fechada */
  }
}

/** Mesma coisa, pra várias janelas de uma vez (uma por impressora marcada) — aceita array ou null/undefined. */
export function fecharJanelasDeImpressao(janelas) {
  (janelas || []).forEach(fecharJanelaDeImpressao);
}

// ─── Impressão da nota ───────────────────────────────────────

/**
 * Alinha por posição a lista de janelas com a de impressoras QZ (as duas ficam com o mesmo tamanho;
 * a posição sem janela ou sem impressora vira null).
 */
function alinharDestinos(janela, janelas, impressorasQz) {
  const listaJanelas = janelas && janelas.length ? janelas.slice() : [janela];
  const listaQz = impressorasQz && impressorasQz.length ? impressorasQz.slice() : listaJanelas.map(() => null);
  const total = Math.max(listaJanelas.length, listaQz.length);
  while (listaJanelas.length < total) listaJanelas.push(null);
  while (listaQz.length < total) listaQz.push(null);
  return { listaJanelas, listaQz };
}

/** Informações de controle do estabelecimento impressas junto do cupom (nunca fazem parte do XML autorizado). */
function danfeComExtras(danfe, extras) {
  return {
    ...danfe,
    pdv: extras.pdv || "",
    operadorNome: extras.operadorNome || "",
    operadorCodigo: extras.operadorCodigo || "",
    numeroCupom: extras.numeroCupom || "",
    dataImpressao: new Date().toISOString(),
  };
}

/**
 * Mesmo corpo (DANFE/cupom) em HTML "puro" — sem o script de auto-print nem a barra de
 * "Imprimir" (isso é só pra janela de navegador); o QZ Tray imprime esse HTML direto.
 */
function htmlParaQz({ ehNfe, danfe, danfeNfce, qr }) {
  const cabecalho = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">';
  if (ehNfe) return `${cabecalho}<style>${CSS_DANFE_NFE}</style></head><body>${htmlDanfeNfe(danfe)}</body></html>`;
  return `${cabecalho}<style>${CSS_DANFE_NFCE}</style></head><body>${htmlDanfeNfce(danfeNfce, { qrDataUrl: qr })}</body></html>`;
}

/** Manda as cópias que têm impressora QZ; devolve, por posição, se a cópia já saiu por lá. */
async function imprimirCopiasPeloQz(listaQz, html, ehNfe) {
  const saiuPeloQz = new Array(listaQz.length).fill(false);
  const posicoes = listaQz.map((destino, i) => (destino ? i : -1)).filter((i) => i >= 0);
  if (!posicoes.length) return saiuPeloQz;
  const opcoes = ehNfe ? {} : { larguraMm: LARGURA_CUPOM_MM };
  const resultados = await Promise.all(posicoes.map((i) => imprimirViaQz(listaQz[i], html, opcoes)));
  resultados.forEach((resultado, k) => {
    if (resultado.ok) saiuPeloQz[posicoes[k]] = true;
  });
  return saiuPeloQz;
}

/** 2ª via "cupom não fiscal" direto na impressora QZ, sem abrir janela. */
async function imprimirSegundaViaPeloQz(destino, danfe, cliente) {
  try {
    const html = documentoCupomSemValorFiscal(dadosSegundaViaNaoFiscal(danfe, { cliente }));
    await imprimirViaQz(destino, html, { larguraMm: LARGURA_CUPOM_MM });
  } catch {
    /* a 2ª via é um extra: a nota já saiu */
  }
}

/** @returns {Promise<{ok:boolean, erro?:string}>}
 * Parâmetros:
 * - `semJanela`: impressão automática, sem o operador ter pedido. Só usa `impressorasQz`; nenhuma
 *   janela é aberta (nem para a 2ª via) e, se a impressora não responder, volta o erro.
 * - `janela` / `janelas`: janelas já abertas no clique. É o caminho padrão (window.print(),
 *   com o diálogo do sistema quando a máquina não está em modo kiosk).
 * - `impressorasQz`: lista alinhada por posição com `janelas`, com o NOME exato da impressora
 *   no Windows/CUPS de cada cópia. Se o QZ Tray estiver instalado e aberto nesta máquina, a
 *   cópia sai direto nessa impressora, sem diálogo, e a janela correspondente (que não chega a
 *   ser usada) apenas é fechada. Posição sem nome, ou com QZ indisponível ou falho, segue
 *   pelo caminho padrão da janela.
 * - `imprimir`: com false, o DANFE/cupom é só exibido, com o botão "Imprimir" na tela no lugar
 *   do diálogo automático. Não vale para o QZ, que não tem modo de visualização.
 * - `extras`: usado apenas no cupom de 80mm da NFC-e. Não integra o XML nem o protocolo
 *   autorizado pela SEFAZ; são dados de controle do estabelecimento impressos junto:
 *   `pdv` (identifica o ponto de venda), `operadorNome`/`operadorCodigo` (quem fechou a
 *   venda) e `numeroCupom` (número de controle interno, diferente do da NFC-e).
 *   A data e hora da impressão são geradas aqui, no instante da impressão ou reimpressão, e
 *   nunca coincidem com o `dhEmi` (emissão). */
export async function imprimirNotaFiscal({
  documentoId,
  buscar,
  abrir = abrirJanelaDoNavegador,
  gerarQr,
  janela = null,
  janelas = null,
  impressorasQz = null,
  imprimir = true,
  extras = null,
  segundaViaNaoFiscal = null,
  semJanela = false,
} = {}) {
  let { listaJanelas, listaQz } = alinharDestinos(janela, janelas, impressorasQz);

  // Nenhuma janela pré-aberta nem impressora QZ: comportamento antigo — abre uma agora (só funciona
  // se esta chamada ainda estiver "no clique"; é o caminho do botão manual "Imprimir nota fiscal").
  if (!semJanela && !listaJanelas.some(Boolean) && !listaQz.some(Boolean)) {
    const janelaNova = abrir("", "_blank", TAMANHO_JANELA_MANUAL);
    if (!janelaNova) return { ok: false, erro: "Permita pop-ups para imprimir a nota fiscal." };
    listaJanelas = [janelaNova];
    listaQz = [null];
  }

  for (const aberta of listaJanelas) {
    if (aberta) escreverAviso(aberta, "Preparando a nota fiscal…");
  }

  const resposta = await buscar({ acao: "danfe", documentoId });
  if (!resposta?.ok || !resposta.danfe) {
    fecharJanelasDeImpressao(listaJanelas);
    return { ok: false, erro: resposta?.erro || "Não foi possível montar a nota para impressão." };
  }

  const ehNfe = Number(resposta.modelo) === MODELO_NFE;
  let qr = "";
  if (!ehNfe) {
    try {
      qr = await qrCodeDataUrl(resposta.danfe.qrCode, gerarQr);
    } catch {
      qr = "";
    }
    if (!qr) {
      fecharJanelasDeImpressao(listaJanelas);
      return { ok: false, erro: "Não foi possível gerar o QR Code da nota." };
    }
  }
  const danfeNfce = !ehNfe && extras ? danfeComExtras(resposta.danfe, extras) : resposta.danfe;

  const html = htmlParaQz({ ehNfe, danfe: resposta.danfe, danfeNfce, qr });
  const saiuPeloQz = await imprimirCopiasPeloQz(listaQz, html, ehNfe);
  if (semJanela) {
    const destino = listaQz[saiuPeloQz.indexOf(true)];
    if (!destino) return { ok: false, erro: "A impressora da nota não respondeu. Use \"Sim, visualizar\" para ver e imprimir." };
    if (segundaViaNaoFiscal) await imprimirSegundaViaPeloQz(destino, resposta.danfe, segundaViaNaoFiscal.cliente || null);
    return { ok: true };
  }

  // Cada janela: se a cópia dela já saiu pelo QZ, só fecha (nunca chegou a ser escrita). Senão,
  // cai no caminho de sempre (abre o diálogo de impressão do navegador).
  listaJanelas.forEach((aberta, i) => {
    if (!aberta) return;
    if (saiuPeloQz[i]) {
      fecharJanelaDeImpressao(aberta);
    } else if (ehNfe) {
      escreverDanfeNfe(aberta, resposta.danfe, { imprimir });
    } else {
      escreverDanfeNfce(aberta, danfeNfce, qr, { imprimir });
    }
  });

  // 2ª via "cupom não fiscal" (com assinatura do cliente): só sai na impressão real, nunca na
  // prévia de "visualizar antes de imprimir", e sem poder atrasar ou derrubar a da NFC-e.
  // É uma por venda, mesmo com várias impressoras marcadas.
  if (segundaViaNaoFiscal && imprimir) {
    try {
      imprimirSegundaViaNaoFiscal(resposta.danfe, { cliente: segundaViaNaoFiscal.cliente || null, abrir });
    } catch {
      /* 2ª via é um extra — não falha a impressão da nota por causa dela */
    }
  }
  return { ok: true };
}

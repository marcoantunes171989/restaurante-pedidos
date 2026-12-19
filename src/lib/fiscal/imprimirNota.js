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

/**
 * 2ª via "cupom não fiscal" da venda (mesmo layout do DANFE NFC-e, com aviso de que não é
 * documento fiscal e campo de assinatura) — fica com o estabelecimento como prova do consumo,
 * pra cobrar o cliente depois caso precise comprovar algo. Abre em janela própria, separada da
 * nota — nunca bloqueia nem atrasa a impressão da NFC-e em si.
 */
export function imprimirSegundaViaNaoFiscal(danfeAutorizado, { cliente = null, abrir = abrirJanelaDoNavegador } = {}) {
  const janela = abrirOuNulo(abrir, TAMANHO_JANELA_CUPOM);
  if (!janela) return false;
  try {
    const dados = dadosSegundaViaNaoFiscal(danfeAutorizado, { cliente });
    janela.document.open();
    janela.document.write(documentoCupomSemValorFiscal(dados, { imprimir: true }));
    janela.document.close();
  } catch {
    return false;
  }
  return true;
}

// ─── Janelas de impressão ────────────────────────────────────

/**
 * Abre JÁ a janela de impressão da nota (precisa ser no clique do operador: o navegador bloqueia pop-up aberto depois, fora do clique).
 * Ela fica mostrando "Emitindo…" e é preenchida/impressa assim que a SEFAZ autoriza (imprimirNotaFiscal com `janela`), ou fechada se não houver nota.
 * @returns {Window|null} null se o navegador bloqueou o pop-up
 */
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
} = {}) {
  let { listaJanelas, listaQz } = alinharDestinos(janela, janelas, impressorasQz);

  // Nenhuma janela pré-aberta nem impressora QZ: comportamento antigo — abre uma agora (só funciona
  // se esta chamada ainda estiver "no clique"; é o caminho do botão manual "Imprimir nota fiscal").
  if (!listaJanelas.some(Boolean) && !listaQz.some(Boolean)) {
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

  // 2ª via "cupom não fiscal" (assinatura do cliente) — só na impressão de verdade (nunca na
  // prévia de "visualizar antes de imprimir") e nunca atrasa/derruba a impressão da NFC-e. Uma
  // via só, mesmo com várias impressoras marcadas — não é por impressora, é por venda.
  if (imprimir && segundaViaNaoFiscal) {
    try {
      imprimirSegundaViaNaoFiscal(resposta.danfe, { cliente: segundaViaNaoFiscal.cliente || null, abrir });
    } catch {
      /* 2ª via é um extra — não falha a impressão da nota por causa dela */
    }
  }
  return { ok: true };
}

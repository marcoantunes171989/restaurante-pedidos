// ════════════════════════════════════════════════════════════
//  XML da nota fiscal: buscar no servidor, ler como lista de tags, pesquisar
//  dentro das tags e baixar.
//
//  Funções puras (exceto baixar, que usa o navegador). O XML é lido com o
//  DOMParser do navegador (ou com o `parser` injetado, nos testes).
// ════════════════════════════════════════════════════════════

const MODELO_NFE = 55;
const TAMANHO_CHAVE_ACESSO = 44;
const PRAZO_REVOGAR_URL_MS = 1000;

// ─── Busca no servidor ───────────────────────────────────────

/** Pede o XML guardado da nota ao servidor. @returns {Promise<{ok:boolean, xml?:string, erro?:string, [k:string]:any}>} */
export async function buscarXmlDaNota({ documentoId, buscar }) {
  const resposta = await buscar({ acao: "xml", documentoId });
  if (!resposta?.ok || !resposta.xml) {
    return { ok: false, erro: resposta?.erro || "Não foi possível obter o XML desta nota." };
  }
  return resposta;
}

// ─── Dados lidos direto do XML guardado ──────────────────────

/**
 * Quem está identificado na nota (grupo <dest>): CPF ou CNPJ do consumidor. Lido do próprio XML guardado, então mostra o que
 * REALMENTE foi enviado à SEFAZ. Sem <dest>, a nota é de consumidor não identificado.
 * @returns {{ tipo:'CPF'|'CNPJ', documento:string }|null}
 */
export function consumidorDoXml(xml) {
  const grupoDest = /<dest>([\s\S]*?)<\/dest>/.exec(String(xml || ""));
  if (!grupoDest) return null;
  const identificacao = /<(CPF|CNPJ)>([^<]+)<\/\1>/.exec(grupoDest[1]);
  return identificacao ? { tipo: identificacao[1], documento: identificacao[2].trim() } : null;
}

/** 52998224725 → 529.982.247-25 · 11222333000181 → 11.222.333/0001-81 (outro formato volta como veio). */
export function mascaraDocumentoFiscal(documento) {
  const texto = String(documento ?? "");
  if (/^\d{11}$/.test(texto)) return texto.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (/^\d{14}$/.test(texto)) return texto.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return texto;
}

/** Nome do arquivo: a chave de acesso (padrão que contadores e sistemas contábeis reconhecem) ou modelo-série-número. */
export function nomeArquivoXml({ chave, modelo, serie, numero } = {}) {
  const chaveLimpa = String(chave || "").replace(/[^0-9A-Za-z]/g, "");
  const ehNfe = Number(modelo) === MODELO_NFE;
  if (chaveLimpa.length === TAMANHO_CHAVE_ACESSO) return `${chaveLimpa}-${ehNfe ? "nfe" : "nfce"}.xml`;
  return `${ehNfe ? "NFe" : "NFCe"}-${serie ?? 0}-${numero ?? 0}.xml`;
}

// ─── Busca sem acento ────────────────────────────────────────

// Marcas de acento combinantes (U+0300 a U+036F), montadas por código para o arquivo não ter caracteres invisíveis.
const FAIXA_DE_ACENTOS = `[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`;
const TODOS_OS_ACENTOS = new RegExp(FAIXA_DE_ACENTOS, "g");
const UM_ACENTO = new RegExp(FAIXA_DE_ACENTOS);

/** Minúsculo e sem acento: a pesquisa não depende de maiúscula nem de acento. */
export function normalizarBusca(valor) {
  return String(valor ?? "").normalize("NFD").replace(TODOS_OS_ACENTOS, "").toLowerCase().trim();
}

// ─── XML → linhas (uma por tag) ──────────────────────────────

/** Atributos do nó como texto (`a="1" b="2"`), sem as declarações de namespace (xmlns). */
function atributosComoTexto(no) {
  return [...(no.attributes || [])]
    .filter((atributo) => !/^xmlns(:|$)/.test(atributo.name))
    .map((atributo) => `${atributo.name}="${atributo.value}"`)
    .join(" ");
}

/** Sufixo `[n]` para tags repetidas entre irmãos (itens da nota); vazio quando a tag é única. */
function sufixoDeRepeticao(no) {
  const irmaos = no.parentNode ? [...no.parentNode.children].filter((irmao) => irmao.tagName === no.tagName) : [no];
  return irmaos.length > 1 ? `[${irmaos.indexOf(no) + 1}]` : "";
}

/**
 * Lê o XML e devolve uma linha por tag, na ordem do documento.
 * @returns {{ id:number, caminho:string, tag:string, valor:string, atributos:string, nivel:number, folha:boolean }[]}
 *  `caminho` = NFe › infNFe › det[2] › prod › xProd (itens repetidos recebem [n]); `valor` só em tags que têm texto.
 */
export function xmlParaLinhas(xml, parser = () => new DOMParser()) {
  const documento = parser().parseFromString(String(xml || ""), "application/xml");
  if (documento.getElementsByTagName("parsererror").length || !documento.documentElement) {
    throw new Error("O XML guardado não pôde ser lido.");
  }
  const linhas = [];
  const visitar = (no, caminhoDoPai, nivel) => {
    const nome = no.localName || no.tagName;
    const nomeComSufixo = `${nome}${sufixoDeRepeticao(no)}`;
    const caminho = caminhoDoPai ? `${caminhoDoPai} › ${nomeComSufixo}` : nomeComSufixo;
    const filhos = [...no.children];
    const folha = filhos.length === 0;
    const valor = folha ? (no.textContent || "").trim() : "";
    linhas.push({ id: linhas.length, caminho, tag: nome, valor, atributos: atributosComoTexto(no), nivel, folha });
    for (const filho of filhos) visitar(filho, caminho, nivel + 1);
  };
  visitar(documento.documentElement, "", 0);
  return linhas;
}

// ─── Pesquisa dentro das tags ────────────────────────────────

/** Uma palavra da pesquisa casa com a linha? `tag=valor` exige a tag exata e o valor contendo o trecho. */
function palavraCasaComLinha(palavra, linha, textoDaLinha) {
  const posicaoIgual = palavra.indexOf("=");
  if (posicaoIgual > 0) {
    const tagPedida = palavra.slice(0, posicaoIgual);
    const valorPedido = palavra.slice(posicaoIgual + 1);
    return normalizarBusca(linha.tag) === tagPedida && normalizarBusca(linha.valor).includes(valorPedido);
  }
  return textoDaLinha.includes(palavra);
}

/**
 * Pesquisa dentro das tags. Várias palavras = todas precisam aparecer (E). Cada palavra procura no caminho/nome da tag, no valor e nos atributos.
 * Formato `tag=valor` restringe: `xProd=burger` só acha a tag xProd cujo valor contém "burger".
 */
export function filtrarLinhas(linhas, termo) {
  const termoNormalizado = normalizarBusca(termo);
  if (!termoNormalizado) return linhas;
  const palavras = termoNormalizado.split(/\s+/).filter(Boolean);
  return linhas.filter((linha) => {
    const textoDaLinha = normalizarBusca(`${linha.caminho} ${linha.valor} ${linha.atributos}`);
    return palavras.every((palavra) => palavraCasaComLinha(palavra, linha, textoDaLinha));
  });
}

/** Palavras a destacar: para `tag=valor` destaca só o valor. */
function palavrasParaDestacar(termo) {
  return normalizarBusca(termo)
    .split(/\s+/)
    .map((palavra) => (palavra.includes("=") ? palavra.slice(palavra.indexOf("=") + 1) : palavra))
    .filter(Boolean);
}

/** Trechos para destacar a pesquisa dentro de um texto: [{ texto, achou }]. */
export function trechosDestacados(texto, termo) {
  const original = String(texto ?? "");
  const palavras = palavrasParaDestacar(termo);
  if (!palavras.length || !original) return [{ texto: original, achou: false }];

  // A normalização remove acentos sem mudar o tamanho das letras base; marca posição por posição.
  const decomposto = original.normalize("NFD");
  const letrasSemAcento = [];
  const posicaoNoOriginal = [];
  for (let i = 0; i < decomposto.length; i++) {
    if (UM_ACENTO.test(decomposto[i])) continue;
    letrasSemAcento.push(decomposto[i].toLowerCase());
    posicaoNoOriginal.push(i);
  }
  const textoPlano = letrasSemAcento.join("");

  const marcado = new Array(decomposto.length).fill(false);
  for (const palavra of palavras) {
    let posicao = textoPlano.indexOf(palavra);
    while (posicao >= 0) {
      for (let k = posicao; k < posicao + palavra.length; k++) marcado[posicaoNoOriginal[k]] = true;
      posicao = textoPlano.indexOf(palavra, posicao + palavra.length);
    }
  }

  // Junta letras vizinhas com a mesma marcação; o acento acompanha a letra anterior.
  const trechos = [];
  for (let i = 0; i < decomposto.length; i++) {
    const achou = marcado[i] || (UM_ACENTO.test(decomposto[i]) && i > 0 && marcado[i - 1]);
    const ultimo = trechos[trechos.length - 1];
    if (ultimo && ultimo.achou === achou) ultimo.texto += decomposto[i];
    else trechos.push({ texto: decomposto[i], achou });
  }
  return trechos.map((trecho) => ({ ...trecho, texto: trecho.texto.normalize("NFC") }));
}

// ─── Resumo e visualização ───────────────────────────────────

/** Resumo para o topo do painel (o que mais se procura): lê direto das linhas. */
export function resumoDoXml(linhas) {
  const valorDaTag = (tag, trechoDoCaminho) => linhas.find((linha) => linha.tag === tag && (!trechoDoCaminho || linha.caminho.includes(trechoDoCaminho)))?.valor || "";
  const idDaNota = linhas.find((linha) => linha.tag === "infNFe")?.atributos.match(/Id="NFe(\w+)"/) || [];
  return {
    chave: idDaNota[1] || "",
    protocolo: valorDaTag("nProt"),
    emissao: valorDaTag("dhEmi"),
    valorNota: valorDaTag("vNF"),
    emitente: valorDaTag("xNome", "emit"),
    destinatario: valorDaTag("xNome", "dest"),
    itens: linhas.filter((linha) => linha.tag === "det").length,
  };
}

const escaparTextoXml = (texto) => texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Escreve o nó (e os filhos) em `saida`, uma linha por tag, com dois espaços de recuo por nível. */
function escreverNoIndentado(no, nivel, saida) {
  const recuo = "  ".repeat(nivel);
  const atributos = [...no.attributes].map((a) => ` ${a.name}="${a.value.replace(/"/g, "&quot;")}"`).join("");
  const filhos = [...no.children];
  if (filhos.length === 0) {
    const texto = (no.textContent || "").trim();
    saida.push(texto ? `${recuo}<${no.tagName}${atributos}>${escaparTextoXml(texto)}</${no.tagName}>` : `${recuo}<${no.tagName}${atributos}/>`);
    return;
  }
  saida.push(`${recuo}<${no.tagName}${atributos}>`);
  filhos.forEach((filho) => escreverNoIndentado(filho, nivel + 1, saida));
  saida.push(`${recuo}</${no.tagName}>`);
}

/** XML com recuo (fácil de ler); se não conseguir, devolve o texto original. */
export function xmlIndentado(xml, parser = () => new DOMParser()) {
  try {
    const documento = parser().parseFromString(String(xml || ""), "application/xml");
    if (documento.getElementsByTagName("parsererror").length) return String(xml || "");
    const saida = [];
    escreverNoIndentado(documento.documentElement, 0, saida);
    return saida.join("\n");
  } catch {
    return String(xml || "");
  }
}

// ─── Download ────────────────────────────────────────────────

/** Baixa o texto como arquivo .xml (no navegador). */
export function baixarXml(xml, nome, { doc = globalThis.document, url = globalThis.URL } = {}) {
  const arquivo = new Blob([xml], { type: "application/xml;charset=utf-8" });
  const endereco = url.createObjectURL(arquivo);
  const ancora = doc.createElement("a");
  ancora.href = endereco;
  ancora.download = nome;
  ancora.rel = "noopener";
  doc.body.appendChild(ancora);
  ancora.click();
  ancora.remove();
  setTimeout(() => url.revokeObjectURL(endereco), PRAZO_REVOGAR_URL_MS);
}

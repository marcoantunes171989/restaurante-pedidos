// ════════════════════════════════════════════════════════════
//  Leitura das páginas PÚBLICAS de publicações fiscais. Só funções puras: recebem o HTML e devolvem
//  [{ chave, titulo, ementa, link, publicadoEm }]. Se o leiaute mudar, a lista fica VAZIA e a tela mostra
//  "fonte não lida": nunca "nenhuma novidade".
// ════════════════════════════════════════════════════════════

const NOMEADAS = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", ordm: "º", ordf: "ª", ndash: "–", mdash: "—",
  aacute: "á", agrave: "à", acirc: "â", atilde: "ã", eacute: "é", ecirc: "ê", iacute: "í", oacute: "ó", ocirc: "ô", otilde: "õ", uacute: "ú", ccedil: "ç",
  Aacute: "Á", Agrave: "À", Acirc: "Â", Atilde: "Ã", Eacute: "É", Ecirc: "Ê", Iacute: "Í", Oacute: "Ó", Ocirc: "Ô", Otilde: "Õ", Uacute: "Ú", Ccedil: "Ç" };

export function textoLimpo(html) {
  return String(html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-zA-Z]+);/g, (_, n) => NOMEADAS[n] ?? " ")
    .replace(/\s+/g, " ")
    .trim();
}

function dataIso(s) {
  const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(String(s || ""));
  if (!m) return "";
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : "";
}

function linkSeguro(href, base) {
  try {
    const u = new URL(textoLimpo(href), base);
    return u.protocol === "https:" && u.hostname === new URL(base).hostname ? u.href : base;
  } catch { return base; }
}

/** Mesma nota técnica nas duas fontes, com grafias diferentes ("v.1.00", "v1.00"): uma chave só. */
export function chaveNotaTecnica(titulo) {
  const m = /(\d{4})\.0*(\d{1,3})\b/.exec(titulo);
  if (!m) return "";
  const v = /\bv(?:ers[aã]o)?\s*\.?\s*(\d+)\.(\d+)\s*([a-z]?)\b/i.exec(titulo);
  return `nt:${m[1]}.${m[2].padStart(3, "0")}:${v ? `${v[1]}.${v[2].padEnd(2, "0")}${v[3].toLowerCase()}` : "1.00"}`;
}

/** Tabela oficial de NCM (API pública do Siscomex): só os códigos completos, de 8 dígitos. */
export function lerNcmSiscomex(json) {
  let d;
  try { d = JSON.parse(json); } catch { return []; }
  return (Array.isArray(d?.Nomenclaturas) ? d.Nomenclaturas : [])
    .map((n) => ({ codigo: String(n?.Codigo || "").replace(/\D/g, ""), descricao: textoLimpo(n?.Descricao).replace(/^[-\s]+/, ""), inicio: dataIso(n?.Data_Inicio), fim: dataIso(n?.Data_Fim) }))
    .filter((n) => n.codigo.length === 8 && n.descricao);
}

/** Pacote de schemas da nota ("Pacote de Liberação nº 010i v.1.03"): cada versão é uma novidade. Pacotes só de evento ficam de fora. */
export function chavePacote(titulo) {
  const m = /Pacote de Libera[cç][aã]o\s*(?:n[º°o]\s*)?(\d{3}[a-z])[\s_]*v\.?\s*(\d+\.\d+)/i.exec(titulo);
  return m ? `xsd:${m[1].toLowerCase()}:${m[2]}` : "";
}

/** Portal Nacional da NF-e: lista de notas técnicas (padrão) ou de pacotes de schemas, com o link do arquivo. */
export function lerPortalNfe(html, base, chaveDe = chaveNotaTecnica) {
  const itens = [];
  for (const m of String(html || "").split(/<\/body>/i)[0].matchAll(/<p>\s*<a[^>]*href="([^"]+)"[^>]*>\s*<span class="tituloConteudo">([\s\S]*?)<\/span>\s*<\/a>([\s\S]*?)(?=<p>\s*<a[^>]*href="[^"]+"[^>]*>\s*<span class="tituloConteudo">|$)/gi)) {
    const bruto = textoLimpo(m[2]);
    const chave = chaveDe(bruto);
    if (!chave) continue;
    // A ementa é o primeiro bloco depois do link; o que vem adiante já é outra parte da página.
    itens.push({ chave, titulo: bruto.replace(/\s*[-–]?\s*\(?Publicad[ao] em.*$/i, ""), ementa: textoLimpo(m[3].split(/<\/div>\s*<\/p>/i)[0]), link: linkSeguro(m[1], base), publicadoEm: dataIso(bruto) });
  }
  return itens;
}

const artigosSvrs = (html) => [...String(html || "").matchAll(/<article class="conteudo-lista__item[\s\S]*?<\/article>/gi)].map(([a]) => ({
  bruto: a,
  publicadoEm: dataIso(textoLimpo(/<time[^>]*>([\s\S]*?)<\/time>/i.exec(a)?.[1])),
  titulo: textoLimpo(/<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(a)?.[1]),
  ementa: textoLimpo(a.slice(a.search(/<\/header>/i))),
}));

/** Portal DF-e da SEFAZ RS: só a seção "Notas Técnicas". O PDF abre por script, então o link é o da própria página. */
export function lerNotasSvrs(html, base) {
  const partes = String(html || "").split(/(?=<h1 class="artigo__titulo">)/i);
  const secao = partes.find((p) => /^notas t[eé]cnicas/i.test(textoLimpo(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(p)?.[1])));
  return artigosSvrs(secao).map((a) => ({ chave: chaveNotaTecnica(a.titulo), titulo: a.titulo, ementa: a.ementa, link: base, publicadoEm: a.publicadoEm })).filter((x) => x.chave);
}

/** Avisos do portal DF-e da SEFAZ RS. */
export function lerAvisosSvrs(html, base) {
  return artigosSvrs(html).map((a) => {
    const id = /<a id="#(\d+)"/i.exec(a.bruto)?.[1];
    return { chave: id ? `svrs-aviso:${id}` : "", titulo: a.titulo, ementa: a.ementa, link: base, publicadoEm: a.publicadoEm };
  }).filter((x) => x.chave && x.titulo);
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Atos conjuntos (e técnicos conjuntos) do Comitê Gestor do IBS com a Receita. */
export function lerAtosCgibs(html, base, tipo) {
  const itens = [];
  for (const painel of String(html || "").split(/(?=<h4 class="panel-title">)/i)) {
    const titulo = textoLimpo(/<h4[^>]*>([\s\S]*?)<\/h4>/i.exec(painel)?.[1]).replace(/\.$/, "");
    const m = /N[º°o]?\s*(\d+)\s*,?\s*DE\s+(\d{1,2})[º°]?\s+DE\s+([A-ZÇ]+)\s+DE\s+(\d{4})/i.exec(titulo);
    if (!m) continue;
    const mes = MESES.indexOf(m[3].toLowerCase()) + 1;
    const assinado = mes ? dataIso(`${m[2].padStart(2, "0")}/${String(mes).padStart(2, "0")}/${m[4]}`) : "";
    const corpo = painel.slice(painel.search(/<\/h4>/i));
    const publicado = dataIso(/publicado[^<]*?(\d{2}\/\d{2}\/\d{4})/i.exec(corpo)?.[1]);
    const arquivo = /<a\s[^>]*href="(\/upload\/[^"]+)"/i.exec(corpo)?.[1];
    const ementa = textoLimpo(corpo.replace(/<a\s[\s\S]*?<\/a>/gi, " ")).replace(/\s*Publicado (e disponibilizado|somente)[\s\S]*$/i, "");
    itens.push({ chave: `cgibs:${tipo}:${m[4]}:${Number(m[1])}`, titulo, ementa, link: arquivo ? linkSeguro(arquivo, base) : base, publicadoEm: publicado || assinado });
  }
  return itens;
}

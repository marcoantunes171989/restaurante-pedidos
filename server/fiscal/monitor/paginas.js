// ════════════════════════════════════════════════════════════
//  Leitura das páginas PÚBLICAS de disponibilidade (sem certificado):
//   - portal nacional da NF-e e do CT-e (tabela com bolinhas por autorizador);
//   - portal DF-e da SVRS (NFC-e e NF-e: SEFAZ-RS e SEFAZ Virtual do RS);
//   - página inicial do portal da NF-e (contingência SVC-AN ativada/agendada).
//  Só funções puras: recebem o HTML, devolvem dados. Se o leiaute mudar, o
//  resultado fica VAZIO (vira "sem dados" na tela) — nunca "operando".
// ════════════════════════════════════════════════════════════

import { UFS_SEFAZ } from "../../../src/lib/fiscal/sefazMapa.js";

const ENTIDADES = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&ccedil;": "ç", "&atilde;": "ã", "&aacute;": "á", "&eacute;": "é", "&ecirc;": "ê", "&iacute;": "í", "&oacute;": "ó", "&otilde;": "õ", "&uacute;": "ú" };

export function texto(html) {
  return String(html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&[a-z]+;/g, (e) => ENTIDADES[e] ?? " ")
    .replace(/\s+/g, " ")
    .trim();
}

const semAcento = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const PESO = { sem_dados: 0, operando: 1, instavel: 2, indisponivel: 3 };
export const pior = (a, b) => (PESO[b] > PESO[a] ? b : a);

// "dd/mm/aaaa hh:mm:ss" no horário de Brasília → ISO.
function dataBr(s) {
  const m = /(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})/.exec(String(s || ""));
  return m ? new Date(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6]}-03:00`).toISOString() : null;
}

const linhas = (html) => [...String(html).matchAll(/<tr[\s>][\s\S]*?<\/tr>/gi)].map((m) => m[0]);
const celulas = (tr) => [...tr.matchAll(/<t[dh](?:\s[^>]*)?>([\s\S]*?)<\/t[dh]>/gi)].map((m) => m[1]);

function corDaBola(celula) {
  const m = /bola_(verde|amarel[oa]|vermelh[oa])/i.exec(celula);
  if (!m) return null;
  const c = m[1].toLowerCase();
  return c === "verde" ? "operando" : c.startsWith("amarel") ? "instavel" : "indisponivel";
}

/**
 * Portal nacional (NF-e ou CT-e).
 * Vermelho na autorização ou no status = indisponível; amarelo neles, ou problema
 * em outro serviço = instável. Consulta de cadastro não afeta a emissão.
 * @returns {{ verificadoEm:string|null, autorizadores:Record<string,{status,motivo}> }}
 */
export function lerPortal(html) {
  const autorizadores = {};
  let colunas = null;
  for (const tr of linhas(html)) {
    const cs = celulas(tr);
    if (!cs.length) continue;
    const nomes = cs.map(texto);
    if (nomes[0] === "Autorizador") { colunas = nomes; continue; }
    if (!colunas || !/^(SV[A-Z-]+|[A-Z]{2})$/.test(nomes[0])) continue;
    let status = "sem_dados";
    const problemas = [];
    for (let i = 1; i < cs.length && i < colunas.length; i += 1) {
      const cor = corDaBola(cs[i]);
      const coluna = semAcento(colunas[i]);
      if (!cor || coluna.includes("cadastro")) continue;
      const essencial = /^(autorizacao|status|recepcao sinc)/.test(coluna);
      status = pior(status, essencial || cor === "operando" ? cor : "instavel");
      if (cor !== "operando") problemas.push(`${colunas[i].replace(/4$/, "")} (${cor === "instavel" ? "amarelo" : "vermelho"})`);
    }
    if (status === "sem_dados") continue;
    autorizadores[nomes[0]] = { status, motivo: problemas.length ? `Portal nacional: ${problemas.join(", ")}` : null };
  }
  const verificado = /[ÚU]ltima Verifica[^:]*:\s*(\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2})/i.exec(texto(html));
  return { verificadoEm: dataBr(verificado?.[1]), autorizadores };
}

/** Portal DF-e da SVRS: blocos "SEFAZ-RS" e "SEFAZ Virtual do RS". Homologação (HMLE) fica de fora. */
export function lerSvrs(html) {
  const autorizadores = {};
  const blocos = String(html).split(/<h4[^>]*>/i).slice(1);
  for (const bloco of blocos) {
    const titulo = texto(bloco.slice(0, bloco.indexOf("</h4>")));
    const aut = /^SEFAZ-RS$/i.test(titulo) ? "RS" : /^SEFAZ Virtual do RS$/i.test(titulo) ? "SVRS" : null;
    if (!aut) continue;
    let status = "sem_dados";
    const problemas = [];
    for (const tr of linhas(bloco.slice(0, bloco.search(/<\/table>/i) + 8))) {
      const servico = texto(/<b>([\s\S]*?)<\/b>/i.exec(tr)?.[1]);
      const detalhe = texto(/<small>([\s\S]*?)<\/small>/i.exec(tr)?.[1]);
      const icone = /<i[^>]*class="([^"]*)"/i.exec(tr)?.[1] || "";
      if (!servico || /HMLE/i.test(servico) || /cadastro/i.test(servico)) continue;
      const cStat = Number(/CStat:\s*(\d+)/i.exec(detalhe)?.[1] || 0);
      let s;
      if (cStat === 109 || /fa-(times|ban|remove|minus)/.test(icone)) s = "indisponivel";
      else if (cStat === 108 || !/fa-check/.test(icone)) s = "instavel";
      else s = "operando";
      const essencial = /autorizacao|status/.test(semAcento(servico));
      status = pior(status, essencial || s === "operando" ? s : "instavel");
      if (s !== "operando") problemas.push(`${servico.replace(/^WS |\s*\(URL\).*$/g, "")}: ${detalhe.replace(/^\d{2}:\d{2}:\d{2} - /, "")}`);
    }
    if (status === "sem_dados") continue;
    autorizadores[aut] = { status, motivo: problemas.length ? `Portal SVRS: ${problemas.join("; ")}`.slice(0, 400) : null };
  }
  const manutencao = texto(/Janela de Manuten[\s\S]{0,900}?<strong>([\s\S]*?)<\/strong>/i.exec(String(html))?.[1]);
  return { autorizadores, manutencao: manutencao || null };
}

/**
 * Contingência SVC-AN publicada na página inicial do portal da NF-e.
 * @returns {{ ativa:Array, agendada:Array } | null}  null = bloco não encontrado.
 */
export function lerContingencia(html) {
  const tabelas = [...String(html).matchAll(/<table[\s\S]*?<\/table>/gi)].map((m) => m[0]);
  const ler = (rotulo) => {
    const t = tabelas.find((x) => semAcento(texto(/<caption>([\s\S]*?)<\/caption>/i.exec(x)?.[1])).startsWith(`contingencia ${rotulo}`));
    if (!t) return null;
    return linhas(t)
      .map((tr) => celulas(tr).map(texto).filter(Boolean).join(" · "))
      .filter((l) => l && !/^n[ãa]o h[áa]/i.test(l))
      .map((l) => ({ svc: "SVC-AN", texto: l.slice(0, 300), ufs: UFS_SEFAZ.filter((uf) => new RegExp(`\\b${uf}\\b`).test(l)) }))
      // Linha de cabeçalho (sem UF) não é contingência.
      .filter((l) => l.ufs.length);
  };
  const ativa = ler("ativada");
  const agendada = ler("agendada");
  return ativa || agendada ? { ativa: ativa || [], agendada: agendada || [] } : null;
}

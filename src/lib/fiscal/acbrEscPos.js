// ════════════════════════════════════════════════════════════════════════
//  ACBrMonitor (objeto ESCPOS) — emulador de impressora NÃO FISCAL de 80mm.
//  Pedido do usuário, 06/12/2026: substitui o QZ Tray imprimindo direto numa
//  impressora do Windows por nome — agora TODA impressão de 80mm do projeto
//  manda os comandos pro ACBrMonitor (TCP, porta padrão 3434), que é quem
//  fala de verdade com a impressora física.
//
//  Por que QZ Tray continua instalado: um navegador não tem API nenhuma pra
//  abrir socket TCP cru — é um limite de segurança da própria web, não uma
//  escolha deste projeto. O QZ Tray é o único "cano" local que o navegador
//  consegue acionar (por WebSocket) capaz de falar TCP de verdade; aqui ele
//  só repassa os bytes pro ACBrMonitor, em vez de imprimir numa impressora
//  do Windows por nome como fazia antes (ver qzTray.js).
//
//  Protocolo do ACBrMonitor (reconstruído a partir da documentação oficial
//  em acbr.sourceforge.io/ACBrMonitor/ e de relatos confirmados no fórum do
//  projeto — NUNCA testado contra uma instância real, pois este ambiente de
//  desenvolvimento não tem ACBrMonitor nem impressora física. Validar numa
//  máquina com o ACBrMonitor instalado antes de confiar no fluxo):
//    - Comando: "ESCPOS.<Metodo>(<parametro>)", um por linha.
//    - Terminador: a documentação oficial não mostra o terminador do socket;
//      relatos de desenvolvedores no fórum oficial (não documentação formal)
//      usam o comando seguido de uma linha só com "." — formato adotado aqui:
//      "ESCPOS.Metodo(\"param\")\r\n.\r\n".
//    - ESCPOS.Imprimir("<tags>texto</tags>") aceita texto com as tags de
//      formatação do ACBr (ESCPOSImprimirTags.html): <n></n> negrito,
//      <ce></ce>/<ae>/<ad> alinhamento, <e></e> expandido, <a></a> altura
//      dupla, <c></c> condensado, </corte_total> corte, </abre_gaveta> abre
//      a gaveta, </linha_simples>/</linha_dupla> separadoras.
// ════════════════════════════════════════════════════════════════════════
import qz from "qz-tray";

const HOST_PADRAO = "localhost";
const PORTA_PADRAO = 3434;
const LARGURA_PADRAO = 48; // colunas de uma impressora 80mm em fonte condensada

/** Escapa aspas duplas pro parâmetro do comando ACBr ("texto" vira \"texto\"). */
function escaparParametro(v) {
  return String(v ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Monta "ESCPOS.Metodo(\"param\")\r\n.\r\n" — ver nota de protocolo no topo do arquivo. */
export function montarComandoAcbr(metodo, parametro) {
  const param = parametro === undefined ? "" : `"${escaparParametro(parametro)}"`;
  return `ESCPOS.${metodo}(${param})\r\n.\r\n`;
}

/**
 * Converte o HTML dos cupons (pdvCuponsTermicos.js — vocabulário controlado de
 * classes: .c centralizado, .b negrito, .sep/.sep2 separador, .row duas colunas,
 * table) pras tags de formatação do ACBr. Não é um parser de HTML genérico: só
 * entende o que os templates deste projeto realmente usam.
 */
export function htmlParaAcbrTexto(html, { largura = LARGURA_PADRAO } = {}) {
  if (typeof document === "undefined") return "";
  const doc = new DOMParser().parseFromString(`<div id="raiz">${html}</div>`, "text/html");
  const raiz = doc.getElementById("raiz");
  const linhas = [];

  const textoComTags = (el) => {
    let out = "";
    el.childNodes.forEach((n) => {
      // Espaços/quebras do template (e o espaço fixo do "R$") viram um espaço comum.
      if (n.nodeType === 3) { out += n.textContent.replace(/\s+/g, " "); return; }
      if (n.nodeType !== 1) return;
      const dentro = textoComTags(n);
      const negrito = n.classList?.contains("b");
      out += negrito ? `<n>${dentro}</n>` : dentro;
    });
    return out;
  };
  // Largura que sai no papel: as tags de formatação não ocupam coluna.
  const colunas = (t) => t.replace(/<\/?[a-z_]+>/g, "").length;
  const padEntre = (esquerda, direita) => {
    const falta = largura - colunas(esquerda) - colunas(direita);
    return falta > 0 ? esquerda + " ".repeat(falta) + direita : `${esquerda} ${direita}`;
  };
  /** Duas colunas; nome comprido quebra por palavra e o valor fica na última linha. */
  const linhasDuasColunas = (esquerda, direita, recuo) => {
    const margem = " ".repeat(recuo);
    if (recuo + colunas(esquerda) + 1 + colunas(direita) <= largura || esquerda.includes("<")) return [padEntre(margem + esquerda, direita)];
    const partes = [""];
    esquerda.split(" ").forEach((palavra) => {
      const atual = partes[partes.length - 1];
      if (atual && recuo + atual.length + 1 + palavra.length > largura) partes.push(palavra);
      else partes[partes.length - 1] = atual ? `${atual} ${palavra}` : palavra;
    });
    const ultima = partes.pop();
    const linhasNome = partes.map((p) => margem + p);
    if (recuo + ultima.length + 1 + colunas(direita) <= largura) return [...linhasNome, padEntre(margem + ultima, direita)];
    const linhasDoValor = quebrar(direita, largura).map((parte) => padEntre("", parte));
    return [...linhasNome, margem + ultima, ...linhasDoValor];
  };

  /** Quebra por palavra um texto simples (sem tags) que não cabe na linha. */
  const quebrar = (texto, limite) => {
    if (texto.length <= limite || texto.includes("<")) return [texto];
    const partes = [""];
    texto.split(" ").forEach((palavra) => {
      const atual = partes[partes.length - 1];
      if (atual && atual.length + 1 + palavra.length > limite) partes.push(palavra);
      else partes[partes.length - 1] = atual ? `${atual} ${palavra}` : palavra;
    });
    return partes;
  };
  /** Tabela em colunas fixas: a 1ª à esquerda, as demais à direita, cada uma na largura do maior valor. */
  const visitarTabela = (tabela) => {
    const trs = [...tabela.querySelectorAll("tr")].map((tr) => ({
      celulas: [...tr.children].map((td) => td.textContent.replace(/\s+/g, " ").trim()),
      grupo: tr.parentElement.tagName,
    }));
    const larguras = [];
    trs.forEach(({ celulas }) => celulas.forEach((c, i) => { larguras[i] = Math.max(larguras[i] || 0, c.length); }));
    trs.forEach(({ celulas, grupo }) => {
      const resto = celulas.slice(1).map((c, i) => c.padStart(larguras[i + 1])).join(" ");
      const primeira = celulas[0] || "";
      const disponivel = largura - resto.length - 1;
      let texto = celulas.length < 2 ? [primeira] : [`${primeira.padEnd(disponivel)} ${resto}`];
      if (celulas.length > 1 && primeira.length > disponivel) texto = [primeira, resto.padStart(largura)];
      if (grupo === "TFOOT") linhas.push("</linha_simples>");
      texto.forEach((l) => linhas.push(grupo === "TBODY" ? l : `<n>${l}</n>`));
      if (grupo === "THEAD") linhas.push("</linha_simples>");
    });
  };

  function visitar(el) {
    if (el.nodeType === 3) {
      const t = el.textContent.trim();
      if (t) linhas.push(t);
      return;
    }
    if (el.nodeType !== 1) return;
    const cls = el.classList;
    if (cls.contains("sep2")) { linhas.push("</linha_dupla>"); return; }
    if (cls.contains("sep")) { linhas.push("</linha_simples>"); return; }
    if (el.tagName === "TABLE") { visitarTabela(el); return; }
    // Espaço em branco de propósito (ex.: pra assinar).
    if (cls.contains("esp")) { linhas.push(""); return; }
    if (cls.contains("row")) {
      const spans = el.querySelectorAll(":scope > span");
      if (spans.length === 2) {
        const recuo = Number(el.getAttribute("data-ind")) || 0;
        linhasDuasColunas(textoComTags(spans[0]).trim(), textoComTags(spans[1]).trim(), recuo).forEach((l) => {
          let linha = l;
          if (cls.contains("big")) linha = `<a>${linha}</a>`; // altura dupla: mesma largura de colunas
          if (cls.contains("b")) linha = `<n>${linha}</n>`;
          linhas.push(linha);
        });
        if (cls.contains("grupo")) linhas.push("</linha_simples>");
        return;
      }
    }
    if (cls.contains("destaque")) {
      linhas.push("</linha_dupla>");
      el.childNodes.forEach(visitar);
      linhas.push("</linha_dupla>");
      return;
    }
    // Bloco genérico (div/p/h*): uma linha, com negrito/centralização preservados. O negrito do
    // PRÓPRIO elemento (não só dos filhos, já tratado em textoComTags) entra aqui, pra ".c .b"
    // no mesmo elemento (ex.: título do cupom) sair negrito E centralizado, não só centralizado.
    //
    // Só vira "uma linha só" quando NENHUM filho direto é ele mesmo um bloco (div/p/h*) — ex.:
    // ".item" (pdvCuponsTermicos.js) embrulha o nome do produto e cada modificador (+extra/
    // -removido/Obs) em divs IRMÃS, cada uma já pensada pra ser sua própria linha no cupom.
    // Achado validando com o emulador de impressora 80mm (06/12/2026): sem essa checagem, esses
    // filhos saíam todos concatenados numa linha só, sem separador nenhum entre eles — ilegível
    // na impressora de verdade. Com filho-bloco, o elemento é um embrulho transparente: desce
    // pra cada filho virar a sua própria linha, igual já acontecia pra tags fora do vocabulário
    // reconhecido aqui (fallback de baixo).
    const temFilhoBloco = [...el.children].some((f) => ["DIV", "P", "H1", "H2", "H3"].includes(f.tagName));
    if (!temFilhoBloco && ["DIV", "P", "H1", "H2", "H3"].includes(el.tagName)) {
      const texto = textoComTags(el).trim();
      if (!texto) return;
      const recuo = Number(el.getAttribute("data-ind")) || 0;
      quebrar(texto, largura - recuo).forEach((parte) => {
        let linha = " ".repeat(recuo) + parte;
        if (cls.contains("big")) linha = `<a>${linha}</a>`;
        if (cls.contains("b")) linha = `<n>${linha}</n>`;
        if (cls.contains("c")) linha = `<ce>${linha}</ce>`;
        linhas.push(linha);
      });
      return;
    }
    el.childNodes.forEach(visitar);
  }
  raiz.childNodes.forEach(visitar);
  return linhas.join("\n");
}

let conexaoEmAndamento = null;
function conectadoAgora() { try { return qz.websocket.isActive(); } catch { return false; } }
async function garantirConexaoQz() {
  if (conectadoAgora()) return true;
  if (!conexaoEmAndamento) {
    conexaoEmAndamento = qz.websocket.connect({ retries: 0 }).catch(() => false).finally(() => { conexaoEmAndamento = null; });
  }
  try { await conexaoEmAndamento; } catch { /* segue pro check abaixo */ }
  return conectadoAgora();
}

/**
 * Manda um comando ESCPOS pro ACBrMonitor via QZ Tray (QZ só repassa os bytes
 * pro host:porta — é o ACBrMonitor que entende o comando e fala com a impressora).
 */
async function enviarComandoAcbr(metodo, parametro, { host = HOST_PADRAO, porta = PORTA_PADRAO } = {}) {
  const ok = await garantirConexaoQz();
  if (!ok) return { ok: false, erro: "QZ_INDISPONIVEL" };
  try {
    const config = qz.configs.create({ host, port: porta });
    await qz.print(config, [{ type: "raw", format: "command", data: montarComandoAcbr(metodo, parametro) }]);
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: e?.message || "Não foi possível falar com o ACBrMonitor." };
  }
}

/**
 * Imprime um cupom de 80mm pelo ACBrMonitor: ativa a comunicação, troca a
 * porta se `destino` foi informado (nome/porta cadastrado em Setor
 * Impressoras — agora interpretado como o valor de ESCPOS.SetPorta, não mais
 * o nome de uma impressora do Windows) e manda o texto convertido em tags.
 */
export async function imprimirViaAcbr(html, { destino = "", host = HOST_PADRAO, porta = PORTA_PADRAO, largura = LARGURA_PADRAO } = {}) {
  const texto = htmlParaAcbrTexto(html, { largura });
  if (!texto.trim()) return { ok: false, erro: "ACBR_SEM_CONTEUDO" };
  const opts = { host, porta };
  if (destino) {
    const setaPorta = await enviarComandoAcbr("SetPorta", destino, opts);
    if (!setaPorta.ok) return setaPorta;
  }
  const ativa = await enviarComandoAcbr("Ativar", undefined, opts);
  if (!ativa.ok) return ativa;
  return enviarComandoAcbr("Imprimir", `${texto}\n</corte_total>`, opts);
}

/** Pulso de abrir a gaveta (Ctrl+G) pelo ACBrMonitor — tag </abre_gaveta>, igual à impressão. */
export async function abrirGavetaViaAcbr({ destino = "", host = HOST_PADRAO, porta = PORTA_PADRAO } = {}) {
  const opts = { host, porta };
  if (destino) {
    const setaPorta = await enviarComandoAcbr("SetPorta", destino, opts);
    if (!setaPorta.ok) return setaPorta;
  }
  const ativa = await enviarComandoAcbr("Ativar", undefined, opts);
  if (!ativa.ok) return ativa;
  return enviarComandoAcbr("Imprimir", "</abre_gaveta>", opts);
}

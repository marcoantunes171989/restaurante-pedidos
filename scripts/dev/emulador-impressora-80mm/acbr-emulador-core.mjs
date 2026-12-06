// ════════════════════════════════════════════════════════════════════════
//  Núcleo do emulador do ACBrMonitor (objeto ESCPOS) — impressora NÃO FISCAL
//  de 80mm. Usado tanto pelo servidor manual (servidor-acbr.mjs, pra deixar
//  rodando e ver os cupons chegarem) quanto pelo teste automatizado
//  (validar-impressao-automatica.test.mjs, que inicia uma instância efêmera
//  e confere o que foi "impresso"). Entende o mesmo protocolo que
//  src/lib/fiscal/acbrEscPos.js usa de verdade: "ESCPOS.Metodo(\"param\")"
//  terminado por uma linha só com ".".
// ════════════════════════════════════════════════════════════════════════
import net from "node:net";

export const LARGURA_PAPEL_80MM = 48; // colunas de uma térmica 80mm em fonte condensada — igual a acbrEscPos.js

function textoSemTags(linha) {
  return linha.replace(/<\/?(?:n|ce|ae|ad|e|a|c)>/g, "");
}

function alinharLinha(linhaComTags, largura) {
  const semTags = textoSemTags(linhaComTags).trim();
  if (/<ce>/.test(linhaComTags)) {
    const folga = Math.max(0, largura - semTags.length);
    return " ".repeat(Math.floor(folga / 2)) + semTags;
  }
  if (/<ad>/.test(linhaComTags)) return semTags.padStart(largura, " ");
  return semTags;
}

/** Interpreta o texto mandado em ESCPOS.Imprimir e desenha o "papel" de 80mm, como texto. */
export function renderizarCupomNoPapel(textoComTags, { largura = LARGURA_PAPEL_80MM } = {}) {
  const bordaPapel = `┌${"─".repeat(largura + 2)}┐`;
  const rodapePapel = `└${"─".repeat(largura + 2)}┘`;
  const linhasPapel = [bordaPapel];
  let houveCorte = false;
  let houveGaveta = false;

  textoComTags.split("\n").forEach((linhaBruta) => {
    let linha = linhaBruta;
    if (linha.includes("</corte_total>")) { houveCorte = true; linha = linha.replace("</corte_total>", ""); }
    if (linha.includes("</abre_gaveta>")) { houveGaveta = true; linha = linha.replace("</abre_gaveta>", ""); }
    if (linha.includes("</linha_simples>")) { linhasPapel.push(`│ ${"-".repeat(largura)} │`); linha = linha.replace("</linha_simples>", ""); }
    if (linha.includes("</linha_dupla>")) { linhasPapel.push(`│ ${"=".repeat(largura)} │`); linha = linha.replace("</linha_dupla>", ""); }
    if (!linha.trim()) return;
    const alinhada = alinharLinha(linha, largura).slice(0, largura).padEnd(largura, " ");
    linhasPapel.push(`│ ${alinhada} │`);
  });

  if (houveGaveta) linhasPapel.push(`│ ${"[GAVETA ABERTA — pulso ESC/POS]".padEnd(largura, " ")} │`);
  linhasPapel.push(rodapePapel);
  if (houveCorte) linhasPapel.push("                    ✂  CORTE TOTAL DO PAPEL");
  return { papel: linhasPapel.join("\n"), houveCorte, houveGaveta };
}

/** Parseia "ESCPOS.Metodo(\"param\")" (sem o terminador) em { metodo, param }. */
export function parsearComandoAcbr(linhaComando) {
  const m = linhaComando.match(/^ESCPOS\.(\w+)\((.*)\)\s*$/s);
  if (!m) return null;
  const [, metodo, paramBruto] = m;
  const param = paramBruto.startsWith('"')
    ? paramBruto.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\")
    : paramBruto;
  return { metodo, param };
}

/**
 * Inicia o emulador TCP. `onEvento(tipo, dados)` é chamado para cada comando entendido
 * (tipos: "set-porta", "ativar", "imprimir", "comando-nao-reconhecido"), para quem quiser
 * acompanhar/validar (log no terminal, ou um teste automatizado conferindo o conteúdo).
 */
export function iniciarEmuladorAcbr({ porta = 0, host = "127.0.0.1", largura = LARGURA_PAPEL_80MM, onEvento = () => {} } = {}) {
  let portaImpressoraAtual = "(porta física padrão da impressora)";

  function processar(linhaComando) {
    const comando = parsearComandoAcbr(linhaComando);
    if (!comando) { onEvento("comando-nao-reconhecido", { bruto: linhaComando }); return; }
    const { metodo, param } = comando;
    switch (metodo) {
      case "SetPorta":
        portaImpressoraAtual = param || portaImpressoraAtual;
        onEvento("set-porta", { porta: portaImpressoraAtual });
        break;
      case "Ativar":
        onEvento("ativar", { porta: portaImpressoraAtual });
        break;
      case "Imprimir": {
        const { papel, houveCorte, houveGaveta } = renderizarCupomNoPapel(param, { largura });
        onEvento("imprimir", { textoComTags: param, papel, houveCorte, houveGaveta, porta: portaImpressoraAtual });
        break;
      }
      default:
        onEvento("metodo-nao-emulado", { metodo, param });
    }
  }

  const servidor = net.createServer((socket) => {
    onEvento("conexao-aberta", { remoto: `${socket.remoteAddress}:${socket.remotePort}` });
    let bufer = "";
    socket.setEncoding("utf8");
    socket.on("data", (pedaco) => {
      bufer += pedaco;
      let fimComando = bufer.match(/\r?\n\.\r?\n/);
      while (fimComando !== null) {
        processar(bufer.slice(0, fimComando.index));
        bufer = bufer.slice(fimComando.index + fimComando[0].length);
        fimComando = bufer.match(/\r?\n\.\r?\n/);
      }
    });
    socket.on("close", () => onEvento("conexao-encerrada", {}));
    socket.on("error", (e) => onEvento("erro-socket", { mensagem: e.message }));
  });

  return new Promise((resolve, reject) => {
    servidor.once("error", reject);
    servidor.listen(porta, host, () => {
      const enderecoReal = servidor.address();
      resolve({
        porta: enderecoReal.port,
        host,
        fechar: () => new Promise((r) => servidor.close(r)),
      });
    });
  });
}

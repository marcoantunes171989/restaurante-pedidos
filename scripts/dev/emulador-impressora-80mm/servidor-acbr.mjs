#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════════
//  Emulador do ACBrMonitor (objeto ESCPOS) — impressora NÃO FISCAL de 80mm,
//  pra rodar manualmente e ACOMPANHAR em tempo real o que o app mandaria
//  pra uma impressora física (sem precisar de uma). Mesma porta padrão do
//  ACBrMonitor de verdade (3434) — ver nota em src/lib/fiscal/acbrEscPos.js.
//
//  Uso: node scripts/dev/emulador-impressora-80mm/servidor-acbr.mjs
//  Depois, em outro terminal: npm run dev (ou o script de teste deste
//  diretório) manda os cupons; eles aparecem aqui como papel simulado.
// ════════════════════════════════════════════════════════════════════════
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { iniciarEmuladorAcbr } from "./acbr-emulador-core.mjs";

const DIR_ATUAL = path.dirname(fileURLToPath(import.meta.url));
const DIR_LOG = path.join(DIR_ATUAL, "log");
const ARQ_LOG = path.join(DIR_LOG, "cupons-impressos.log");
const PORTA = Number(process.env.ACBR_EMULADOR_PORTA || 3434);

fs.mkdirSync(DIR_LOG, { recursive: true });

function registrar(linha) {
  const comHora = `[${new Date().toLocaleString("pt-BR")}] ${linha}`;
  console.log(comHora);
  fs.appendFileSync(ARQ_LOG, `${comHora}\n`);
}

let totalImpressos = 0;
let totalGavetas = 0;

const { host, porta, fechar } = await iniciarEmuladorAcbr({
  porta: PORTA,
  onEvento(tipo, dados) {
    switch (tipo) {
      case "conexao-aberta": registrar(`Conexão aberta (${dados.remoto})`); break;
      case "conexao-encerrada": registrar("Conexão encerrada"); break;
      case "erro-socket": registrar(`Erro no socket: ${dados.mensagem}`); break;
      case "set-porta": registrar(`ESCPOS.SetPorta("${dados.porta}") — impressora selecionada`); break;
      case "ativar": registrar(`ESCPOS.Ativar() — comunicação aberta com "${dados.porta}"`); break;
      case "imprimir": {
        totalImpressos += 1;
        if (dados.houveGaveta) totalGavetas += 1;
        registrar(`ESCPOS.Imprimir(...) — cupom nº ${totalImpressos}, destino "${dados.porta}" (gavetas abertas até agora: ${totalGavetas})`);
        console.log(`\n${dados.papel}\n`);
        fs.appendFileSync(ARQ_LOG, `${dados.papel}\n\n`);
        break;
      }
      case "comando-nao-reconhecido": registrar(`AVISO: comando não reconhecido, ignorado: ${JSON.stringify(dados.bruto)}`); break;
      default: registrar(`${tipo}: ${JSON.stringify(dados)}`);
    }
  },
});

registrar(`Emulador ACBrMonitor (ESCPOS) escutando em ${host}:${porta} — log completo em ${ARQ_LOG}`);

process.on("SIGINT", async () => { registrar("Encerrado (Ctrl+C)."); await fechar(); process.exit(0); });

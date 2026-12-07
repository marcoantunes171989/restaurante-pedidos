#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════════
//  Emulador da balança Toledo Prix numa porta COM de verdade.
//
//  Para testar o "Pesar prato" do caixa SEM a balança:
//    1. Instale o com0com (cria um par de portas virtuais, ex.: COM10 ⇄ COM11).
//    2. Rode este emulador numa ponta:   node scripts/emulador-balanca-prix.mjs COM11
//    3. No caixa (Pesar prato → Configurar), use a outra ponta: COM10, 2400.
//    4. Digite um peso aqui (ex.: 0,942) e Enter; "i" deixa o prato balançando;
//       "s" sobrecarga; "n" negativo; "q" sai.
//
//  Precisa do pacote serialport (só nesta máquina de teste, não entra no app):
//    npm install --no-save serialport
// ════════════════════════════════════════════════════════════════════════
import readline from "node:readline";
import { criarEmuladorPrix } from "../src/lib/balanca/emuladorPrix.js";

const porta = process.argv[2];
const velocidade = Number(process.argv[3]) || 2400;
if (!porta) {
  console.log("Uso: node scripts/emulador-balanca-prix.mjs <PORTA> [velocidade]   ex.: COM11 2400");
  process.exit(1);
}

let SerialPort;
try {
  ({ SerialPort } = await import("serialport"));
} catch {
  console.log("Falta o pacote serialport. Rode: npm install --no-save serialport");
  process.exit(1);
}

const balanca = criarEmuladorPrix({ pesoKg: 0 });
const serial = new SerialPort({ path: porta, baudRate: velocidade, dataBits: 8, stopBits: 1, parity: "none" });

serial.on("open", () => console.log(`Balança Prix emulada em ${porta} (${velocidade} bps). Digite o peso em kg (ex.: 0,942).`));
serial.on("error", (e) => { console.error("Erro na porta:", e.message); process.exit(1); });
serial.on("data", (bytes) => {
  const resposta = balanca.receber(bytes);
  if (resposta.length) {
    serial.write(Buffer.from(resposta));
    console.log(`  ← pedido do caixa, respondeu ${JSON.stringify(Buffer.from(resposta).toString("latin1"))}`);
  }
});

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (linha) => {
  const t = linha.trim().toLowerCase();
  if (t === "q") { serial.close(); process.exit(0); }
  if (t === "i") { balanca.colocar(balanca.pesoAtual ?? 0, 3); console.log("Prato balançando (3 leituras instáveis)."); return; }
  if (t === "s") { balanca.colocar(99); console.log("Sobrecarga."); return; }
  if (t === "n") { balanca.colocar(-0.1); console.log("Peso negativo."); return; }
  const kg = Number(t.replace(",", "."));
  if (Number.isFinite(kg)) { balanca.colocar(kg); console.log(`Na balança: ${kg.toFixed(3)} kg`); }
});

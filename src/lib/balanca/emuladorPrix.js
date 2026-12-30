// ════════════════════════════════════════════════════════════════════════
//  Emulador da balança Toledo Prix (só visor, protocolo Toledo de fábrica).
//
//  Faz o papel da balança do outro lado do cabo: recebe bytes e devolve
//  bytes, exatamente como a Prix. Usado:
//    • nos testes automáticos (ligado direto no leitor do sistema);
//    • no script scripts/emulador-balanca-prix.mjs, que abre uma porta COM
//      de verdade (com0com ou cabo) e responde como a balança.
//
//  Comportamento:
//    • ENQ (0x05) → STX + 5 dígitos do peso em gramas + ETX;
//    • prato balançando → "IIIII" nas primeiras `leiturasInstaveis` respostas
//      ou enquanto durar a oscilação (`oscilaMs`), como na balança de verdade;
//    • peso negativo → "NNNNN"; acima da capacidade → "SSSSS";
//    • qualquer outro byte é ignorado (a Prix não responde).
// ════════════════════════════════════════════════════════════════════════

const ENQ = 0x05;
const STX = 0x02;
const ETX = 0x03;

export function criarEmuladorPrix({ pesoKg = 0, capacidadeKg = 15, leiturasInstaveis = 0, agora = () => Date.now() } = {}) {
  const estado = { pesoKg, capacidadeKg, instaveisRestantes: leiturasInstaveis, oscilaAte: 0, pedidos: 0 };
  const oscilandoPorTempo = () => estado.oscilaAte > 0 && agora() < estado.oscilaAte;

  function corpo() {
    if (estado.instaveisRestantes > 0) {
      estado.instaveisRestantes -= 1;
      return "IIIII";
    }
    if (oscilandoPorTempo()) return "IIIII";
    if (estado.pesoKg < 0) return "NNNNN";
    if (estado.pesoKg > estado.capacidadeKg) return "SSSSS";
    return String(Math.round(estado.pesoKg * 1000)).padStart(5, "0");
  }

  return {
    /** Coloca um peso na balança; balança por `instavel` leituras e/ou por `oscilaMs` milissegundos. */
    colocar(peso, instavel = 0, oscilaMs = 0) {
      estado.pesoKg = Number(peso) || 0;
      estado.instaveisRestantes = instavel;
      estado.oscilaAte = oscilaMs > 0 ? agora() + oscilaMs : 0;
    },
    get oscilando() { return estado.instaveisRestantes > 0 || oscilandoPorTempo(); },
    get capacidadeKg() { return estado.capacidadeKg; },
    get pedidos() { return estado.pedidos; },
    get pesoAtual() { return estado.pesoKg; },
    /** Recebe bytes do computador; devolve os bytes que a balança responde (ou vazio). */
    receber(bytes) {
      const saida = [];
      for (const b of bytes) {
        if (b !== ENQ) continue;
        estado.pedidos += 1;
        saida.push(STX, ...[...corpo()].map((c) => c.charCodeAt(0)), ETX);
      }
      return Uint8Array.from(saida);
    },
  };
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lerPesoEstavel, mexerNaBalancaSimulada } from "./conexaoBalanca.js";
import {
  OSCILA_MS, adicionarComida, colocarPrato, escolherPrato, esvaziarPrato, estadoDoSimulador, reiniciarSimulador,
  retirarComida, servirPrato, simularFalha, sortearComida, tirarPrato,
} from "./simuladorBalanca.js";

// O simulador só mexe no que está em cima da balança: o peso é lido pelo protocolo Toledo (emulador).
const agoraLe = () => lerPesoEstavel({ conexao: "simulada" }, { tentativas: 1 });
const assentar = () => vi.advanceTimersByTimeAsync(OSCILA_MS + 1);
/** Lê com os relógios de mentira (120 ms de resposta + 250 ms de intervalo). */
async function ler() { const p = agoraLe(); await vi.advanceTimersByTimeAsync(400); return p; }

describe("simulador da balança", () => {
  beforeEach(() => { vi.useFakeTimers(); reiniciarSimulador(); });
  afterEach(() => vi.useRealTimers());

  it("comida fora da balança não pesa; colocar o prato oscila e depois assenta", async () => {
    adicionarComida(500);
    expect(await ler()).toEqual({ ok: true, pesoKg: 0 });
    colocarPrato(); // prato raso 350 g + 500 g
    expect(await ler()).toEqual({ ok: false, motivo: "INSTAVEL" });
    await assentar();
    expect(await ler()).toEqual({ ok: true, pesoKg: 0.85 });
    retirarComida(200);
    expect((await ler()).motivo).toBe("INSTAVEL");
    await assentar();
    expect(await ler()).toEqual({ ok: true, pesoKg: 0.65 });
    tirarPrato();
    await assentar();
    expect(await ler()).toEqual({ ok: true, pesoKg: 0 });
    expect(estadoDoSimulador().comidaG).toBe(300); // a comida continua no prato, fora da balança
  });

  it("cada tipo de prato tem o seu peso", async () => {
    escolherPrato({ id: "x", nome: "Travessa", gramas: 612 });
    servirPrato(100);
    await assentar();
    expect(await ler()).toEqual({ ok: true, pesoKg: 0.712 });
    esvaziarPrato();
    await assentar();
    expect(await ler()).toEqual({ ok: true, pesoKg: 0.612 });
  });

  it("erros: instável nunca assenta, sobrecarga, negativo e volta ao normal", async () => {
    servirPrato(400);
    await assentar();
    simularFalha("INSTAVEL");
    await assentar();
    expect((await ler()).motivo).toBe("INSTAVEL");
    simularFalha("SOBRECARGA");
    expect((await ler()).motivo).toBe("SOBRECARGA");
    simularFalha("NEGATIVO");
    expect((await ler()).motivo).toBe("NEGATIVO");
    simularFalha(null);
    await assentar();
    expect(await ler()).toEqual({ ok: true, pesoKg: 0.75 });
  });

  it("passar de 15 kg dá sobrecarga sozinho", async () => {
    servirPrato(16000);
    await assentar();
    expect((await ler()).motivo).toBe("SOBRECARGA");
  });

  it("não deixa a comida ficar negativa e sorteia entre 150 e 900 g", () => {
    retirarComida(100);
    expect(estadoDoSimulador().comidaG).toBe(0);
    expect(sortearComida(() => 0)).toBe(150);
    expect(sortearComida(() => 0.999999)).toBe(900);
  });

  it("mexer direto na balança sem oscilação lê na hora", async () => {
    mexerNaBalancaSimulada(0.2);
    expect(await ler()).toEqual({ ok: true, pesoKg: 0.2 });
  });
});

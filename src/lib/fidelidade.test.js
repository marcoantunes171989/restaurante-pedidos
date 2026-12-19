import { describe as grupo, expect as esperar, it as caso } from "vitest";
import { fidelidadeHabilitada as habilitada, numeroFidelidade as numero } from "./fidelidade";

grupo("programa de fidelidade", () => {
  caso("zero é um valor legítimo e não é trocado pelo padrão", () => {
    esperar(numero(0, 1)).toBe(0);
    esperar(numero("0", 100)).toBe(0);
  });

  caso("desligado quando ganho e resgate estão zerados", () => {
    esperar(habilitada({ ativo: true, valorPorPonto: 0, pontosPorReal: 0 })).toBe(false);
  });

  caso("habilitado apenas se ganho e resgate forem positivos", () => {
    esperar(habilitada({ ativo: true, valorPorPonto: 1, pontosPorReal: 100 })).toBe(true);
    esperar(habilitada({ ativo: true, valorPorPonto: 1, pontosPorReal: 0 })).toBe(false);
    esperar(habilitada({ ativo: true, valorPorPonto: 0, pontosPorReal: 100 })).toBe(false);
  });
});

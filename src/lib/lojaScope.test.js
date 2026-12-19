import { describe as grupo, expect as esperar, it as caso } from "vitest";
import { filtrarPorLojaEstrita as filtrarPorLoja } from "./lojaScope";

grupo("escopo estrito por loja", () => {
  const REGISTROS = [{ id: 1, lojaId: 10 }, { id: 2, lojaId: "20" }, { id: 3, lojaId: null }];

  caso("sem loja selecionada nada é devolvido", () => {
    esperar(filtrarPorLoja(REGISTROS, null)).toEqual([]);
  });

  caso("devolve apenas os registros ligados exatamente àquela loja", () => {
    esperar(filtrarPorLoja(REGISTROS, "20")).toEqual([{ id: 2, lojaId: "20" }]);
  });

  caso("registros globais ou sem loja nunca são atribuídos ao estabelecimento", () => {
    esperar(filtrarPorLoja(REGISTROS, 10).map((registro) => registro.id)).toEqual([1]);
  });
});

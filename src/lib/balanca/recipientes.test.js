import { beforeEach, describe, expect, it } from "vitest";
import { excluirRecipiente, listarRecipientes, recipienteAtivo, salvarRecipiente, selecionarRecipiente } from "./recipientes.js";
import { CONFIG_BALANCA_PADRAO, lerConfigBalanca, salvarConfigBalanca } from "./conexaoBalanca.js";

const aplicar = (config, r) => ({ ...config, ...(r.mudancas || r) });
const comDois = () => {
  let c = { ...CONFIG_BALANCA_PADRAO };
  c = aplicar(c, salvarRecipiente(c, { nome: "Prato raso", gramas: 350 }));
  return aplicar(c, salvarRecipiente(c, { nome: "Marmita", gramas: 40 }));
};

describe("tipos de prato com tara", () => {
  let memoria;
  beforeEach(() => {
    memoria = new Map();
    globalThis.localStorage = { getItem: (k) => memoria.get(k) ?? null, setItem: (k, v) => memoria.set(k, String(v)), removeItem: (k) => memoria.delete(k) };
  });

  it("cadastra, escolhe e copia a tara para a pesagem", () => {
    let c = comDois();
    const [raso, marmita] = listarRecipientes(c);
    expect(raso).toMatchObject({ nome: "Prato raso", taraKg: 0.35 });
    expect(raso.id).not.toBe(marmita.id);
    c = aplicar(c, selecionarRecipiente(c, marmita.id));
    expect(c.taraKg).toBe(0.04);
    expect(recipienteAtivo(c).nome).toBe("Marmita");
    c = aplicar(c, selecionarRecipiente(c, null));
    expect(c).toMatchObject({ taraKg: 0, recipienteId: null });
  });

  it("editar o prato em uso atualiza a tara; editar outro não mexe nela", () => {
    let c = comDois();
    const [raso, marmita] = listarRecipientes(c);
    c = aplicar(c, selecionarRecipiente(c, raso.id));
    c = aplicar(c, salvarRecipiente(c, { id: marmita.id, nome: "Marmita G", gramas: 55 }));
    expect(c.taraKg).toBe(0.35);
    c = aplicar(c, salvarRecipiente(c, { id: raso.id, nome: "Prato raso", gramas: 362 }));
    expect(c.taraKg).toBe(0.362);
    expect(listarRecipientes(c)).toHaveLength(2);
  });

  it("excluir o prato em uso mantém a tara como avulsa", () => {
    let c = comDois();
    const [raso] = listarRecipientes(c);
    c = aplicar(c, selecionarRecipiente(c, raso.id));
    c = aplicar(c, excluirRecipiente(c, raso.id));
    expect(c).toMatchObject({ taraKg: 0.35, recipienteId: null });
    expect(listarRecipientes(c)).toHaveLength(1);
  });

  it("recusa nome vazio, repetido e peso fora de 1 a 5000 g", () => {
    const c = comDois();
    for (const dados of [{ nome: " ", gramas: 100 }, { nome: "prato RASO", gramas: 100 }, { nome: "X", gramas: 0 }, { nome: "X", gramas: 5001 }, { nome: "X", gramas: 10.5 }, { nome: "X" }]) {
      expect(salvarRecipiente(c, dados).ok).toBe(false);
    }
  });

  it("configuração salva antes (só taraKg) continua valendo", () => {
    memoria.set("pedidoPrime:balanca:3", JSON.stringify({ ativa: true, conexao: "qz", porta: "COM4", taraKg: 0.412 }));
    const c = lerConfigBalanca(3);
    expect(c).toMatchObject({ ativa: true, porta: "COM4", taraKg: 0.412, recipientes: [], recipienteId: null });
    expect(recipienteAtivo(c)).toBeNull();
    salvarConfigBalanca(3, { ...c, ...salvarRecipiente(c, { nome: "Raso", gramas: 350 }).mudancas });
    expect(lerConfigBalanca(3)).toMatchObject({ porta: "COM4", taraKg: 0.412 });
    expect(listarRecipientes(lerConfigBalanca(3))).toHaveLength(1);
  });

  it("lista estragada no armazenamento não quebra", () => {
    expect(listarRecipientes({ recipientes: "x" })).toEqual([]);
    expect(listarRecipientes({ recipientes: [null, { id: "a", nome: "", taraKg: 1 }, { id: "b", nome: "Ok", taraKg: 0.1 }] })).toHaveLength(1);
  });
});

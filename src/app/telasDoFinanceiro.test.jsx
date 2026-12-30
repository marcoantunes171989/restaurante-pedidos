// @vitest-environment jsdom
// Financeiro no padrão clean: a quantidade do filtro bate com a lista e as ações da linha seguem a situação.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { LancamentosAdmin } from "../App.jsx";
import HistoricoCaixasAdmin from "../pages/admin/HistoricoCaixasAdmin.jsx";
import PdvsCaixaAdmin from "../pages/admin/PdvsCaixaAdmin.jsx";
import EmpresasConvenioAdmin from "../pages/admin/convenio/EmpresasConvenioAdmin.jsx";
import { emDias, hojeISO } from "../lib/periodos.js";

const base = vi.hoisted(() => ({ contas: [], empresas: [] }));
vi.mock("../lib/supabase", async (original) => ({
  ...(await original()),
  completarSeries: async () => "ok",
  fetchLancamentosCompletos: async () => base.contas,
  fetchEmpresasConvenio: async () => base.empresas,
  fetchFechamentosConvenio: async () => [], fetchClientes: async () => [], escutarEmpresasConvenio: () => () => {},
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
async function abrir(tela) {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(tela));
}
const filtros = () => [...el.querySelectorAll('[role="group"][aria-label="Situação"] button')];
const clicar = (alvo) => act(async () => alvo.click());
const hoje = hojeISO();
const conta = (id, extra) => ({ id, lojaId: 9, data: hoje, vencimento: null, descricao: `Conta ${id}`, tipo: "despesa", categoria: "", valor: 10, status: "pendente", ...extra });

it("Contas a pagar e Lançamentos: cada situação abre a quantidade que mostra", async () => {
  base.contas = [
    conta(1, { vencimento: emDias(hoje, -5) }), conta(2, { vencimento: emDias(hoje, 3) }), conta(3, { vencimento: emDias(hoje, 40) }),
    conta(4, { status: "pago", dataPagamento: hoje }), conta(5, { status: "cancelado" }), conta(6, { tipo: "receita", vencimento: emDias(hoje, 2) }),
  ];
  for (const modo of ["pagar", "todos"]) {
    await abrir(<LancamentosAdmin lojaId={9} modo={modo} />);
    const quantidades = filtros().map((b) => Number(b.querySelector("span").textContent));
    expect(Math.max(...quantidades)).toBeGreaterThan(1);
    for (let i = 0; i < quantidades.length; i++) {
      await clicar(filtros()[i]);
      expect([modo, i, el.querySelectorAll('[data-testid="lancamento"]').length]).toEqual([modo, i, quantidades[i]]);
    }
    act(() => root.unmount()); el.remove();
  }
});

it("Histórico de caixas: 20 por página e filtro por conferência", async () => {
  const caixas = Array.from({ length: 23 }, (_, i) => ({ id: i, status: "fechado", valorEsperado: 10, valorFechamento: 10, diferenca: 0, tesourariaStatus: i < 2 ? "pendente" : "conferido" }));
  await abrir(<HistoricoCaixasAdmin caixas={caixas} api={{}} />);
  expect(el.querySelectorAll("ul > li").length).toBe(20);
  await clicar(filtros()[1]);
  expect(filtros()[1].textContent).toBe("A conferir2");
  expect([...el.querySelectorAll("ul button")].map((b) => b.textContent)).toEqual(["Conferir", "Conferir"]);
});

it("PDVs: só o que não é padrão oferece Tornar padrão", async () => {
  const definirPadrao = vi.fn();
  await abrir(<PdvsCaixaAdmin lojaId={9} api={{ definirPadrao }} pdvs={[{ id: 1, numero: 1, codigo: "01", nome: "Caixa", ativo: true, lojaId: 9, padrao: true }, { id: 2, numero: 2, codigo: "02", nome: "Balcão", ativo: true, lojaId: 9 }]} />);
  const botoes = [...el.querySelectorAll("button")].filter((b) => b.textContent === "Tornar padrão");
  expect(botoes).toHaveLength(1);
  await clicar(botoes[0]);
  expect(definirPadrao).toHaveBeenCalledWith(2);
});

it("Empresas de convênio: filtro contado e edição pela linha", async () => {
  base.contas = [];
  base.empresas = [{ id: 1, lojaId: 9, razaoSocial: "Alfa", cnpj: "", diaFechamento: 10, ativo: true }, { id: 2, lojaId: 9, razaoSocial: "Beta", cnpj: "", diaFechamento: 5, ativo: false }];
  await abrir(<EmpresasConvenioAdmin lojaId={9} />);
  await clicar(filtros().at(-1));
  expect(filtros().at(-1).textContent).toBe("Inativas1");
  expect(el.querySelectorAll("ul > li").length).toBe(1);
  await clicar(el.querySelector('[aria-label="Editar Beta"]'));
  expect(document.querySelector('[role="dialog"]').textContent).toContain("Beta");
});

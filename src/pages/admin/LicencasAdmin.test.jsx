// @vitest-environment jsdom
// Página do administrativo "Licenças de Uso": situação, filtros, validade, suspensão com motivo e histórico.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchLicencaHistorico = vi.fn();
vi.mock("../../lib/supabase", () => ({ fetchLicencaHistorico: (...a) => fetchLicencaHistorico(...a) }));

import LicencasAdmin from "./LicencasAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LOJAS = [
  { id: 1, nome: "Burger Station", prefixo: "HAM", licencaValidade: "2027-03-01" },
  { id: 2, nome: "Pizzaria", prefixo: "PIZ", licencaValidade: "2026-12-10" },
  { id: 3, nome: "Café", prefixo: "CAF", licencaBloqueada: true },
  { id: 4, nome: "Lanches", prefixo: "LAN", licencaValidade: "2026-12-13" },
];
const USUARIOS = [{ lojaId: 1 }, { lojaId: 1 }, { lojaId: 1, superAdmin: true }];

let root, el, api;
const montar = async () => {
  api = { setLicencaEmpresa: vi.fn(), setValidadeLicenca: vi.fn() };
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<LicencasAdmin lojas={LOJAS} usuarios={USUARIOS} {...api} />));
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 13, 15, 0));
  fetchLicencaHistorico.mockReset().mockResolvedValue([]);
});
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; vi.useRealTimers(); });

const $ = (s) => document.querySelector(s);
const linhas = () => [...document.querySelectorAll('[data-testid="licenca-item"]')].map((l) => l.textContent);
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const digitar = async (campo, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});
const data = (nome) => $(`input[aria-label="Validade da licença de ${nome}"]`);

describe("LicencasAdmin — Licenças de Uso (admin)", () => {
  it("mostra situação, validade e usuários sem contar o administrador geral", async () => {
    await montar();
    expect(linhas()[0]).toContain("Liberada");
    expect(linhas()[0]).toContain("2 usuários · válida até 01/03/2027");
    expect(linhas()[1]).toContain("Vencida");
    expect(linhas()[2]).toContain("Suspensa");
    expect(linhas()[2]).toContain("sem data de validade");
    expect(linhas()[3]).toContain("Vence hoje");
  });

  it("filtra pela situação e busca por nome ou prefixo", async () => {
    await montar();
    await clicar(botao("Vencidas (1)"));
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toContain("Pizzaria");
    await clicar(botao("Todas (4)"));
    await digitar($('input[aria-label="Buscar empresa"]'), "caf");
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toContain("Café");
  });

  it("só grava a validade no botão, não a cada digitação", async () => {
    await montar();
    await digitar(data("Burger Station"), "0002-05-01");
    expect(botao("Salvar data").disabled).toBe(true);
    await digitar(data("Burger Station"), "2027-05-01");
    expect(api.setValidadeLicenca).not.toHaveBeenCalled();
    await clicar(botao("Salvar data"));
    expect(api.setValidadeLicenca).toHaveBeenCalledTimes(1);
    expect(api.setValidadeLicenca).toHaveBeenCalledWith(1, "2027-05-01");
  });

  it("desfaz a data digitada e remove a validade quando apagada", async () => {
    await montar();
    await digitar(data("Burger Station"), "2027-05-01");
    await clicar(botao("Desfazer"));
    expect(data("Burger Station").value).toBe("2027-03-01");
    await digitar(data("Burger Station"), "");
    await clicar(botao("Remover data"));
    expect(api.setValidadeLicenca).toHaveBeenCalledWith(1, "");
  });

  it("suspende só depois de informar o motivo", async () => {
    await montar();
    await clicar(botao("Suspender"));
    expect(document.body.textContent).toContain('A empresa "Burger Station" terá o acesso bloqueado. 2 usuário(s)');
    const confirmar = $('[data-testid="acesso-confirmar"]');
    expect(confirmar.disabled).toBe(true);
    await digitar($('input[name="motivo"]'), "  inadimplência ");
    expect(confirmar.disabled).toBe(false);
    await clicar(confirmar);
    expect(api.setLicencaEmpresa).toHaveBeenCalledWith(1, true, "inadimplência");
  });

  it("libera a empresa suspensa com confirmação, sem pedir motivo", async () => {
    await montar();
    await clicar(botao("Liberar"));
    expect($('input[name="motivo"]')).toBeNull();
    expect(api.setLicencaEmpresa).not.toHaveBeenCalled();
    await clicar($('[data-testid="acesso-confirmar"]'));
    expect(api.setLicencaEmpresa).toHaveBeenCalledWith(3, false, "");
  });

  it("abre o histórico com a data da renovação no formato brasileiro", async () => {
    fetchLicencaHistorico.mockResolvedValue([{ id: 9, acao: "renovada", motivo: "Validade definida para 2027-03-01", usuarioEmail: "admin@teste.com", criadoEm: "2026-12-01T10:00:00Z" }]);
    await montar();
    await clicar(botao("Histórico de Burger Station"));
    expect(fetchLicencaHistorico).toHaveBeenCalledWith(1);
    expect($('[data-testid="licenca-historico"]').textContent).toContain("Validade definida para 01/03/2027");
    await clicar(botao("Histórico de Burger Station"));
    expect($('[data-testid="licenca-historico"]')).toBeNull();
  });

  it("avisa quando o histórico não carrega", async () => {
    fetchLicencaHistorico.mockRejectedValue(new Error("sem rede"));
    await montar();
    await clicar(botao("Histórico de Pizzaria"));
    expect($('[data-testid="licenca-historico"]').textContent).toContain("Não foi possível carregar o histórico");
  });
});

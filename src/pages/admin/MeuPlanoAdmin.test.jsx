// @vitest-environment jsdom
// Página do administrativo "Meu Plano": resumo, módulos, gestão da assinatura (administrador geral) e clientes.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import MeuPlanoAdmin from "./MeuPlanoAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const PLANOS = [{ id: 1, slug: "x-basico", nome: "Básico", precoBase: 99 }, { id: 2, slug: "x-pro", nome: "Profissional", precoBase: 199 }];
const MODULOS = [{ planoId: 1, moduloSlug: "dashboard", podeAcessar: true }, { planoId: 1, moduloSlug: "cashier", podeAcessar: true }];
const ASSINATURA = { id: 5, lojaId: 9, planoId: 1, status: "active", dataFim: "2099-03-10", precoMensal: 99 };

let root, el;
const montar = async (props = {}) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(
    <MeuPlanoAdmin planoAtual={PLANOS[0]} assinaturaAtual={ASSINATURA} planos={PLANOS} planoModulos={MODULOS}
      lojaInfo={{ id: 9, nome: "Burger Station" }} lojaAtual={9} {...props} />,
  ));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; vi.restoreAllMocks(); });

const $ = (seletor) => document.querySelector(seletor);
const botao = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === texto);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const digitar = async (campo, valor) => act(async () => {
  const proto = campo.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(campo, valor);
  campo.dispatchEvent(new Event(campo.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});

describe("MeuPlanoAdmin — Meu Plano (admin)", () => {
  it("resume plano, situação, validade no dia certo e valor", async () => {
    await montar();
    const resumo = $('[data-testid="plano-resumo"]').textContent;
    expect(resumo).toContain("Básico");
    expect(resumo).toContain("Plano ativo");
    expect($('[data-testid="plano-validade"]').textContent).toContain("10/03/2099");
    expect($('[data-testid="plano-valor"]').textContent).toContain("99,00");
  });

  it("separa os módulos ativos dos que podem ser adquiridos à parte", async () => {
    await montar();
    expect($('[data-testid="modulos-liberados"] [data-testid="modulo-visao"]').textContent).toContain("1 de 3 telas");
    expect($('[data-testid="modulos-liberados"] [data-testid="modulo-vendas"]')).not.toBeNull();
    expect($('[data-testid="modulos-avulsos"] [data-testid="modulo-fiscal"]').textContent).toContain("Não contratado");
    expect($('[data-testid="plano-contagem"]').textContent).toMatch(/^2 de \d+ telas liberadas$/);
  });

  it("sem plano, o acesso é completo", async () => {
    await montar({ planoAtual: null, assinaturaAtual: null });
    expect(document.body.textContent).toContain("Sua empresa ainda não tem um plano vinculado");
    expect($('[data-testid="plano-contagem"]').textContent).toBe("Todos os módulos estão liberados.");
    expect($('[data-testid="modulos-avulsos"]')).toBeNull();
  });

  it("o cliente pede o módulo avulso pelo WhatsApp e não vê a gestão dos módulos", async () => {
    const abrir = vi.spyOn(window, "open").mockImplementation(() => null);
    await montar({ definirLiberacao: vi.fn() });
    expect(botao("Gerenciar")).toBeUndefined();
    expect($('[data-testid="historico-modulos"]')).toBeNull();
    await clicar([...$('[data-testid="modulo-fiscal"]').querySelectorAll("button")].find((x) => x.textContent === "Quero adquirir"));
    expect(decodeURIComponent(abrir.mock.calls[0][0])).toContain("quero adquirir o módulo Fiscal");
  });

  it("mostra demonstração ativa com a data e a encerrada como avulsa, com os registros guardados", async () => {
    await montar({ liberacoes: [
      { lojaId: 9, alvoTipo: "modulo", alvo: "fiscal", modo: "demo", demoFim: "2099-01-10" },
      { lojaId: 9, alvoTipo: "modulo", alvo: "financeiro", modo: "demo", demoFim: "2001-01-10" },
    ] });
    expect($('[data-testid="modulos-demo"] [data-testid="modulo-fiscal"]').textContent).toContain("10/01/2099");
    const encerrado = $('[data-testid="modulos-avulsos"] [data-testid="modulo-financeiro"]').textContent;
    expect(encerrado).toContain("Demonstração encerrada em 10/01/2001");
    expect(encerrado).toContain("registros estão guardados");
  });

  it("o administrador geral ajusta o módulo e a tela; remover pede confirmação", async () => {
    const definir = vi.fn().mockResolvedValue(true);
    await montar({ isSuperAdmin: true, definirLiberacao: definir });
    const gerenciar = (id) => [...$(`[data-testid="modulo-${id}"]`).querySelectorAll("button")].find((x) => x.textContent === "Gerenciar");
    await clicar(gerenciar("fiscal"));
    await clicar(botao("Demonstração de 30 dias"));
    expect(definir).toHaveBeenLastCalledWith({ lojaId: 9, alvoTipo: "modulo", alvo: "fiscal", acao: "demo", observacoes: "", valorMensal: null });
    await digitar($('input[name="valor-adicional"]'), "abc");
    await clicar(botao("Ativar como adicional"));
    expect($('[role="alert"]').textContent).toContain("só com números");
    await digitar($('input[name="valor-adicional"]'), "49.90");
    await clicar(botao("Ativar como adicional"));
    expect(definir).toHaveBeenLastCalledWith(expect.objectContaining({ valorMensal: 49.9 }));
    await digitar($('input[name="valor-adicional"]'), "1.049,90");
    await clicar(botao("Ativar como adicional"));
    expect(definir).toHaveBeenLastCalledWith(expect.objectContaining({ acao: "contratar", valorMensal: 1049.9 }));
    await clicar($('button[aria-label="Fechar"]'));
    await clicar(gerenciar("vendas"));
    const antes = definir.mock.calls.length;
    const remover = () => [...$('[data-testid="ajuste-cashier"]').querySelectorAll("button")].find((x) => /remo/i.test(x.textContent));
    await clicar(remover());
    expect(definir.mock.calls).toHaveLength(antes);
    await clicar(remover());
    expect(definir).toHaveBeenLastCalledWith(expect.objectContaining({ alvoTipo: "tela", alvo: "cashier", acao: "remover" }));
  });

  it("mostra o histórico da empresa ao administrador geral", async () => {
    const carregar = vi.fn().mockResolvedValue([{ id: 1, alvoTipo: "modulo", alvo: "fiscal", acao: "demo", demoFim: "2099-01-10", observacoes: "pedido do dono", usuario: "admin@exemplo.com", em: "2026-12-14T12:00:00Z", valorMensal: null }]);
    await montar({ isSuperAdmin: true, definirLiberacao: vi.fn(), carregarHistorico: carregar });
    await act(async () => {});
    expect(carregar).toHaveBeenCalledWith(9);
    expect($('[data-testid="historico-linha"]').textContent).toContain("Demonstração liberada · módulo Fiscal até 10/01/2099");
    expect($('[data-testid="historico-linha"]').textContent).toContain("pedido do dono");
  });

  it("upgrade e suporte abrem o WhatsApp com o nome da empresa", async () => {
    const abrir = vi.spyOn(window, "open").mockImplementation(() => null);
    await montar();
    await clicar(botao("Solicitar upgrade"));
    await clicar(botao("Falar com suporte"));
    expect(decodeURIComponent(abrir.mock.calls[0][0])).toContain("Burger Station e quero fazer upgrade");
    expect(decodeURIComponent(abrir.mock.calls[1][0])).toContain("Burger Station e preciso de suporte");
  });

  it("quem não é administrador geral não vê a gestão nem os outros clientes", async () => {
    await montar();
    expect($('[data-testid="gerenciar-assinatura"]')).toBeNull();
    expect($('[data-testid="clientes-assinaturas"]')).toBeNull();
  });

  it("salva a assinatura com o valor do plano escolhido", async () => {
    const definir = vi.fn();
    await montar({ isSuperAdmin: true, definirAssinatura: definir });
    await digitar($('select[name="plano"]'), "2");
    await clicar(botao("Salvar assinatura"));
    expect(definir).toHaveBeenCalledWith(9, { planoId: 2, status: "active", dataFim: "2099-03-10", dataTrialFim: null, precoMensal: 199, observacoes: "" });
  });

  it("não salva sem plano nem com vencimento passado, e avisa o motivo", async () => {
    const definir = vi.fn();
    await montar({ isSuperAdmin: true, definirAssinatura: definir });
    await digitar($('input[name="vencimento"]'), "2001-01-01");
    await clicar(botao("Salvar assinatura"));
    expect($('[role="alert"]').textContent).toContain("maior que a data atual");
    await digitar($('select[name="plano"]'), "");
    await clicar(botao("Salvar assinatura"));
    expect($('[role="alert"]').textContent).toContain("Selecione um plano");
    expect(definir).not.toHaveBeenCalled();
  });

  it("período de teste preenche o fim e o vencimento segue a mesma data", async () => {
    const definir = vi.fn();
    await montar({ isSuperAdmin: true, definirAssinatura: definir });
    await digitar($('select[name="status"]'), "trial");
    const trial = $('input[name="trial"]').value;
    expect(trial).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect($('input[name="vencimento"]').value).toBe(trial);
    expect($('input[name="vencimento"]').disabled).toBe(true);
    await clicar(botao("Salvar assinatura"));
    expect(definir.mock.calls[0][1]).toMatchObject({ status: "trial", dataFim: trial, dataTrialFim: trial });
  });

  it("trocar a empresa em foco recarrega o formulário", async () => {
    await montar({ isSuperAdmin: true });
    await act(async () => root.render(
      <MeuPlanoAdmin planoAtual={PLANOS[1]} assinaturaAtual={{ id: 6, lojaId: 10, planoId: 2, status: "overdue" }} planos={PLANOS}
        planoModulos={MODULOS} lojaInfo={{ id: 10, nome: "Outra" }} lojaAtual={10} isSuperAdmin />,
    ));
    expect($('select[name="plano"]').value).toBe("2");
    expect($('select[name="status"]').value).toBe("overdue");
  });

  it("lista os clientes e filtra pelo vencimento", async () => {
    await montar({
      isSuperAdmin: true,
      lojas: [{ id: 9, nome: "Burger Station" }, { id: 10, nome: "Pizzaria" }],
      assinaturas: [
        { ...ASSINATURA, dataInicio: "2025-01-15" },
        { id: 6, lojaId: 10, planoId: 2, status: "blocked", dataFim: "2030-05-20", precoMensal: 199, dataInicio: "2026-02-01" },
      ],
    });
    const linhas = () => [...document.querySelectorAll('[data-testid="assinatura-linha"]')].map((l) => l.textContent);
    expect(linhas()).toHaveLength(2);
    expect(linhas()[0]).toContain("Burger Station");
    expect(linhas()[0]).toContain("15/01/2025");
    expect(linhas()[1]).toContain("Bloqueada");
    const de = $('[data-testid="clientes-assinaturas"] input[type="date"]');
    await digitar(de, "2050-01-01");
    expect(linhas()).toHaveLength(1);
    await clicar(botao("Limpar"));
    expect(linhas()).toHaveLength(2);
  });
});

// Datas só com dia ("AAAA-MM-DD") valem pelo calendário local: o bug só aparece a oeste de UTC.
describe("MeuPlanoAdmin — datas no fuso do Brasil", () => {
  beforeAll(() => { vi.stubEnv("TZ", "America/Sao_Paulo"); });
  afterAll(() => { vi.unstubAllEnvs(); });
  afterEach(() => vi.useRealTimers());
  // Só o relógio é falso: o React continua com os timers normais.
  const relogio = (data) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(data); };

  it("no último dia do trial ainda não mostra como vencido", async () => {
    relogio(new Date(2026, 11, 15, 12));
    await montar({ isSuperAdmin: true, assinaturaAtual: { ...ASSINATURA, status: "trial", dataTrialFim: "2026-12-15" } });
    expect($('[data-testid="gerenciar-assinatura"]').textContent).toContain("Faltam 0 dia(s)");
  });

  it("aceita vencimento amanhã e recusa hoje", async () => {
    relogio(new Date(2026, 11, 15, 12));
    const definir = vi.fn();
    await montar({ isSuperAdmin: true, definirAssinatura: definir });
    await digitar($('input[name="vencimento"]'), "2026-12-15");
    await clicar(botao("Salvar assinatura"));
    expect(definir).not.toHaveBeenCalled();
    await digitar($('input[name="vencimento"]'), "2026-12-16");
    await clicar(botao("Salvar assinatura"));
    expect(definir.mock.calls[0][1]).toMatchObject({ dataFim: "2026-12-16" });
  });

  it("à noite, o fim do trial sugerido parte do dia local", async () => {
    relogio(new Date(2026, 11, 15, 22));
    await montar({ isSuperAdmin: true });
    await digitar($('select[name="status"]'), "trial");
    expect($('input[name="trial"]').value).toBe("2027-03-15");
  });

  it("conta a permanência a partir do dia de início gravado", async () => {
    relogio(new Date(2027, 2, 1, 12));
    await montar({ isSuperAdmin: true, assinaturas: [{ ...ASSINATURA, dataInicio: "2027-01-01" }] });
    expect($('[data-testid="assinatura-linha"]').textContent).toContain("2 mês(es)");
  });
});

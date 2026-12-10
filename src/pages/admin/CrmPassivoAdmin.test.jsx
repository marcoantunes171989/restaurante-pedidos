// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({ supabase: {} }));
import CrmWhatsAppAdmin from "./CrmWhatsAppAdmin";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let container;
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; });

const agora = new Date("2026-12-10T15:00:00Z");
const min = (n) => new Date(agora.getTime() - n * 60000).toISOString();
const linha = (o) => ({
  conversa_id: 1, telefone: "5518999990001", nome: "Maria Souza", status_atendimento: "aberta", entradas: 2, saidas_robo: 1, saidas_atendente: 0,
  primeira_entrada_em: min(120), primeira_resposta_em: min(119.5), ultima_direcao: "saida", ultima_msg_em: min(100), ultima_previa: "ok", precisa_equipe: false, ...o,
});
const dados = [
  linha({ conversa_id: 1, nome: "Maria Souza", ultima_direcao: "entrada", ultima_msg_em: min(45), ultima_previa: "Cadê meu pedido?" }),
  linha({ conversa_id: 2, nome: "João Lima", telefone: "5518999990002", ultima_direcao: "entrada", ultima_msg_em: min(4), ultima_previa: "Oi" }),
  linha({ conversa_id: 3, nome: "Ana Costa", telefone: "5518999990003", status_atendimento: "resolvida", saidas_atendente: 1, primeira_resposta_humana_em: min(110), responsavel_nome: "Carla", motivo: "elogio" }),
  linha({ conversa_id: 4, nome: "Loja", telefone: "5518977776666" }),
];
function apiFalsa(over = {}) {
  return {
    crmPassivo: vi.fn().mockResolvedValue(dados), crmPassivoSla: vi.fn().mockResolvedValue({ sla: 10, numero: "5518977776666", horario: { ativo: false, semana: {}, mensagem: "" } }),
    passivoSalvar: vi.fn().mockResolvedValue({ ok: true }), crmContatos: vi.fn().mockResolvedValue([]), ...over,
  };
}
async function montar(api, props = {}) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(<CrmWhatsAppAdmin lojaId={9} api={api} agora={agora} nomeUsuario="Carla" abaInicial="passivo" intervaloMs={0} {...props} />); });
  await act(async () => {});
}
const botao = (txt, esc = container) => [...esc.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
const itens = () => [...container.querySelectorAll('ul[aria-label="Conversas"] li')].map((li) => li.textContent);

describe("CRM passivo", () => {
  it("abre pela aba, mostra a fila de espera (mais tempo primeiro) e esconde o número da loja", async () => {
    await montar(apiFalsa());
    expect(container.querySelector('[data-testid="crm-passivo"]')).toBeTruthy();
    const lista = itens();
    expect(lista).toHaveLength(2);
    expect(lista[0]).toContain("Maria Souza");
    expect(lista[0]).toContain("45 min");
    expect(container.textContent).not.toContain("Loja ·");
    expect(container.textContent).toContain("1 fora da meta"); // 45 min > 10 min; João com 4 min está dentro
  });

  it("alterna entre CRM Ativo e Passivo", async () => {
    await montar(apiFalsa());
    await act(async () => { botao("CRM Ativo").click(); });
    expect(container.querySelector('[data-testid="crm-whatsapp"]')).toBeTruthy();
    await act(async () => { botao("CRM Passivo").click(); });
    expect(container.querySelector('[data-testid="crm-passivo"]')).toBeTruthy();
  });

  it("filtra por aba: resolvidas", async () => {
    await montar(apiFalsa());
    await act(async () => { [...container.querySelectorAll('[role="tab"]')].find((b) => b.textContent.startsWith("Resolvidas")).click(); });
    expect(itens()).toHaveLength(1);
    expect(itens()[0]).toContain("Ana Costa");
  });

  it("assumir conversa grava responsável e status pelo servidor", async () => {
    const api = apiFalsa();
    await montar(api);
    await act(async () => { container.querySelector('ul[aria-label="Conversas"] li button').click(); });
    const painel = container.querySelectorAll('[data-testid="passivo-painel"]')[0];
    await act(async () => { botao("Assumir esta conversa", painel).click(); });
    expect(api.passivoSalvar).toHaveBeenCalledWith(9, { conversa_id: 1, responsavel_nome: "Carla", status_atendimento: "em_atendimento" });
  });

  it("muda motivo e marca como resolvida", async () => {
    const api = apiFalsa();
    await montar(api);
    await act(async () => { container.querySelector('ul[aria-label="Conversas"] li button').click(); });
    const painel = container.querySelectorAll('[data-testid="passivo-painel"]')[0];
    const sel = painel.querySelector("select");
    await act(async () => { sel.value = "reclamacao"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(api.passivoSalvar).toHaveBeenCalledWith(9, { conversa_id: 1, motivo: "reclamacao" });
    await act(async () => { botao("Marcar como resolvida", painel).click(); });
    expect(api.passivoSalvar).toHaveBeenCalledWith(9, { conversa_id: 1, status_atendimento: "resolvida" });
  });

  it("meta de resposta é salva", async () => {
    const api = apiFalsa();
    await montar(api);
    const sel = container.querySelector('select[aria-label="Meta de resposta"]');
    await act(async () => { sel.value = "15"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(api.passivoSalvar).toHaveBeenCalledWith(9, { sla_resposta_min: 15 });
  });

  it("sem a 312 mostra o aviso e o botão de tentar de novo", async () => {
    await montar(apiFalsa({ crmPassivo: vi.fn().mockRejectedValue(new Error("Falta a atualização 312 do banco neste ambiente.")) }));
    expect(container.textContent).toContain("Falta a atualização 312");
    expect(botao("Tentar de novo")).toBeTruthy();
  });

  it("painel de horário: configura os dias, mostra a prévia e salva", async () => {
    const api = apiFalsa();
    await montar(api);
    await act(async () => { botao("Horário").click(); });
    const painel = container.querySelector('[data-testid="painel-horario"]');
    expect(painel).toBeTruthy();
    await act(async () => { painel.querySelector('input[aria-label="Segunda aberto"]').click(); });
    await act(async () => { botao("Copiar segunda para terça a sexta", painel).click(); });
    expect(painel.textContent).not.toContain("Nenhum dia aberto");
    expect(painel.querySelector('[data-testid="previa-fora-horario"]').textContent).toContain("Seg a Sex, 11:00 às 23:00");
    await act(async () => { painel.querySelector('input[type="checkbox"]').click(); }); // Controlar horário
    await act(async () => { botao("Salvar horário", painel).click(); });
    expect(api.passivoSalvar).toHaveBeenCalledWith(9, { horario: {
      ativo: true, mensagem: "",
      semana: { 1: [["11:00", "23:00"]], 2: [["11:00", "23:00"]], 3: [["11:00", "23:00"]], 4: [["11:00", "23:00"]], 5: [["11:00", "23:00"]] },
    } });
  });

  it("sem a 313 o botão de horário não aparece", async () => {
    await montar(apiFalsa({ crmPassivoSla: vi.fn().mockResolvedValue({ sla: 10, numero: "5518977776666", horario: null }) }));
    expect(botao("Horário")).toBeFalsy();
  });

  it("marca conversa que chegou fora do horário", async () => {
    const api = apiFalsa({ crmPassivoSla: vi.fn().mockResolvedValue({ sla: 10, numero: "5518977776666", horario: { ativo: true, semana: { 4: [["16:00", "23:00"]] }, mensagem: "" } }) });
    await montar(api);
    expect(container.textContent).toContain("Fora do horário");
    expect(container.textContent).toMatch(/\d+ fora do horário/);
  });
});

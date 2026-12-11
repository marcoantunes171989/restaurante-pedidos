import { describe, it, expect, vi } from "vitest";
import {
  telefoneE164, montarPessoa, montarNegocio, montarNota, leadsPendentes, statusDoEvento, criarPipedrive, sincronizarLeads, ErroPipedrive,
} from "../../supabase/functions/pipedrive-sync/pipedrive.js";

const lead = (o = {}) => ({ id: 1, nome_fantasia: "Pizzaria do Zé", telefone: "18996992216", status: "interessado", segmento: "pizzaria", cnae_principal: "5611201", municipio: "PRESIDENTE PRUDENTE", uf: "SP", cnpj: "11222333000181", origem: "cnpj_rfb", fonte_data: "2026-11-16", ...o });
const resp = (corpo, status = 200) => ({ ok: status < 400, status, json: async () => corpo });

describe("payloads", () => {
  it("telefone internacional", () => {
    expect(telefoneE164("18996992216")).toBe("+5518996992216");
    expect(telefoneE164("5518996992216")).toBe("+5518996992216");
    expect(telefoneE164("123")).toBe("");
  });
  it("pessoa, negócio e nota", () => {
    expect(montarPessoa(lead(), 7)).toMatchObject({ name: "Pizzaria do Zé", org_id: 7, phone: [{ value: "+5518996992216", primary: true }] });
    expect(montarNegocio(lead(), { pipelineId: 2, stageId: 5, personId: 9, orgId: 7 })).toEqual({ title: "Pizzaria do Zé — Pedido Prime", person_id: 9, org_id: 7, pipeline_id: 2, stage_id: 5 });
    const nota = montarNota(lead());
    expect(nota).toContain("base pública de CNPJ");
    expect(nota).toContain("Pizzaria");
    expect(nota).toContain("2026-11-16");
  });
});

describe("quem vai para o Pipedrive", () => {
  it("só respondeu/interessado, sem negócio e fora do bloqueio", () => {
    const ls = [lead({ id: 1 }), lead({ id: 2, status: "novo" }), lead({ id: 3, status: "opt_out" }), lead({ id: 4, pipedrive_deal_id: 99 }), lead({ id: 5, status: "respondeu", telefone: "18999990000" }), lead({ id: 6, telefone: "" })];
    expect(leadsPendentes(ls, new Set(["18999990000"])).map((l) => l.id)).toEqual([1]);
    expect(leadsPendentes(ls).map((l) => l.id)).toEqual([1, 5]);
  });
});

describe("webhook do Pipedrive → status do lead", () => {
  it("ganho vira convertido; perdido vira sem interesse; aberto não muda", () => {
    expect(statusDoEvento({ current: { status: "won" } }, "interessado")).toEqual({ status: "convertido" });
    expect(statusDoEvento({ data: { status: "won" } }, "interessado")).toEqual({ status: "convertido" }); // formato v2
    expect(statusDoEvento({ current: { status: "lost" } }, "interessado")).toEqual({ status: "sem_interesse" });
    expect(statusDoEvento({ current: { status: "open" } }, "interessado")).toBeNull();
  });
  it("nunca reverte opt_out nem desfaz convertido", () => {
    expect(statusDoEvento({ current: { status: "won" } }, "opt_out")).toBeNull();
    expect(statusDoEvento({ current: { status: "lost" } }, "convertido")).toBeNull();
    expect(statusDoEvento({ current: { status: "won" } }, "convertido")).toBeNull();
  });
});

describe("cliente HTTP", () => {
  it("exige token", () => expect(() => criarPipedrive({ token: "" })).toThrow(/Token/));
  it("manda o token no header e lê a resposta", async () => {
    const fetchFn = vi.fn().mockResolvedValue(resp({ success: true, data: [{ id: 2, name: "Vendas" }] }));
    const r = await criarPipedrive({ token: "abc", fetchFn }).pipelines();
    expect(r).toEqual([{ id: 2, nome: "Vendas" }]);
    const [url, opts] = fetchFn.mock.calls[0];
    expect(url).toBe("https://api.pipedrive.com/v1/pipelines");
    expect(opts.headers["x-api-token"]).toBe("abc");
    expect(url).not.toContain("abc"); // token nunca na URL
  });
  it("429 marca limite; erro da API vira ErroPipedrive", async () => {
    const f429 = vi.fn().mockResolvedValue(resp({ success: false, error: "rate" }, 429));
    await expect(criarPipedrive({ token: "t", fetchFn: f429 }).pipelines()).rejects.toMatchObject({ limite: true, status: 429 });
    const f400 = vi.fn().mockResolvedValue(resp({ success: false, error: "campo inválido" }, 400));
    await expect(criarPipedrive({ token: "t", fetchFn: f400 }).criarOrganizacao(lead())).rejects.toBeInstanceOf(ErroPipedrive);
  });
  it("pessoa por telefone usa busca exata", async () => {
    const fetchFn = vi.fn().mockResolvedValue(resp({ success: true, data: { items: [{ item: { id: 5, organization: { id: 8 } } }] } }));
    expect(await criarPipedrive({ token: "t", fetchFn }).pessoaPorTelefone("18996992216")).toEqual({ id: 5, orgId: 8 });
    expect(fetchFn.mock.calls[0][0]).toContain("exact_match=true");
  });
});

describe("sincronizarLeads", () => {
  const clienteFalso = (over = {}) => ({
    pessoaPorTelefone: vi.fn().mockResolvedValue(null), criarOrganizacao: vi.fn().mockResolvedValue(10), criarPessoa: vi.fn().mockResolvedValue(20),
    criarNegocio: vi.fn().mockResolvedValue(30), criarNota: vi.fn().mockResolvedValue(), ...over,
  });
  it("cria organização, pessoa, negócio e nota, e grava os ids", async () => {
    const cliente = clienteFalso(); const gravar = vi.fn();
    const r = await sincronizarLeads({ leads: [lead()], cliente, config: { pipelineId: 2, stageId: 5 }, gravar, agora: () => "2026-12-11T00:00:00Z" });
    expect(r).toMatchObject({ tentados: 1, enviados: 1, falhas: [] });
    expect(cliente.criarNegocio).toHaveBeenCalledWith(expect.anything(), { pipelineId: 2, stageId: 5, personId: 20, orgId: 10 });
    expect(gravar).toHaveBeenCalledWith(1, { pipedrive_person_id: 20, pipedrive_deal_id: 30, pipedrive_sync_em: "2026-12-11T00:00:00Z" });
  });
  it("reaproveita a pessoa que já existe (não duplica)", async () => {
    const cliente = clienteFalso({ pessoaPorTelefone: vi.fn().mockResolvedValue({ id: 77, orgId: 66 }) });
    const r = await sincronizarLeads({ leads: [lead()], cliente, gravar: vi.fn() });
    expect(cliente.criarPessoa).not.toHaveBeenCalled();
    expect(cliente.criarNegocio).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ personId: 77, orgId: 66 }));
    expect(r.jaExistiam).toBe(1);
  });
  it("não reenvia quem já tem negócio (idempotente)", async () => {
    const cliente = clienteFalso();
    const r = await sincronizarLeads({ leads: [lead({ pipedrive_deal_id: 5 })], cliente, gravar: vi.fn() });
    expect(r.tentados).toBe(0);
    expect(cliente.criarNegocio).not.toHaveBeenCalled();
  });
  it("falha em um lead não derruba os outros; nota opcional não bloqueia", async () => {
    const cliente = clienteFalso({ criarNegocio: vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue(31), criarNota: vi.fn().mockRejectedValue(new Error("sem nota")) });
    const gravar = vi.fn();
    const r = await sincronizarLeads({ leads: [lead({ id: 1 }), lead({ id: 2, telefone: "18999990001" })], cliente, gravar });
    expect(r.enviados).toBe(1);
    expect(r.falhas).toEqual([{ lead_id: 1, erro: "boom" }]);
    expect(gravar).toHaveBeenCalledTimes(1);
  });
  it("429 interrompe o lote e informa quantos restam", async () => {
    const limite = Object.assign(new Error("rate"), { limite: true });
    const cliente = clienteFalso({ criarOrganizacao: vi.fn().mockRejectedValue(limite) });
    const r = await sincronizarLeads({ leads: [lead({ id: 1 }), lead({ id: 2, telefone: "18999990001" }), lead({ id: 3, telefone: "18999990002" })], cliente, gravar: vi.fn() });
    expect(r.interrompido).toBe(true);
    expect(r.restantes).toBe(2);
  });
  it("respeita o limite do lote", async () => {
    const ls = Array.from({ length: 5 }, (_, i) => lead({ id: i + 1, telefone: `1899999000${i}` }));
    const r = await sincronizarLeads({ leads: ls, cliente: clienteFalso(), gravar: vi.fn(), limite: 2 });
    expect(r.tentados).toBe(2);
  });
});

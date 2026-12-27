// @vitest-environment jsdom
// Auditoria de recebimentos (migration 404): tela, janela de detalhe, parâmetro e textos.
// As regras do banco são provadas em supabase/tests/auditoria-404-integration.sql.
import { readdirSync, readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const confirmar = vi.hoisted(() => vi.fn());
vi.mock("../../lib/confirmar.js", () => ({ confirmar }));
import AuditoriaMesmaPessoa from "../../components/admin/AuditoriaMesmaPessoa.jsx";
import { alertasDoRecebimento, buscarRecebimentos, filtrosNaTela, linhaCsv, mensagemDaAuditoria, textoDaDiferenca, textoDaSequencia, textoDoTipo, textoValido, trilhaDoRecebimento } from "../../lib/auditoriaRecebimentos.js";
import { TELA_DA_TESOURARIA, SECOES_ADMIN_RECONHECIDAS } from "../../lib/historicoNavegacao.js";
import { planoIncluiTela } from "../../lib/plans.js";
import AuditoriaRecebimentosAdmin from "./AuditoriaRecebimentosAdmin.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
beforeEach(() => { confirmar.mockReset(); el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); });
afterEach(() => { act(() => root.unmount()); el.remove(); document.body.innerHTML = ""; });

const receb = (n, extra = {}) => ({
  referencia: `REC-00000${n}`, tipo: "venda", quando: "2026-12-26T22:00:00Z", mesa: `Mesa ${n}`, cliente: null, valor: 50, formas: [{ forma: "PIX", valor: 50 }], operador: "Ana", caixa: "PDV 1 · Balcão",
  autorizacoes: [], parciais: [], alertas: [], situacao: "validar", mudou: false, proprio: false, ...extra,
});
const LISTA = {
  total: 5, mesmaPessoa: false, gestao: true,
  resumo: { recebido: 200, estornado: 50, validar: { qtd: 2, valor: 100 }, aguarda: { qtd: 1, valor: 50 }, validado: { qtd: 1, valor: 50 } },
  filtros: { todos: 5, validar: 3, aguarda: 1, validado: 1, sem_caixa: 1, estornado: 0, autorizado: 1, parcial: 0 },
  sequencia: { de: 1, ate: 5, faltam: 0, faltando: [] }, temSemCaixa: true,
  caixas: [
    { id: 7, nome: "PDV 1 · Balcão", aberto: false, fechadoEm: "2026-12-27T02:00:00Z", diferenca: 0, conferido: true, conferidoPor: "Bia", conferidoEm: "2026-12-27T12:00:00Z", validar: 2, juntos: ["REC-000001", "REC-000003"] },
    { id: 8, nome: "PDV 2 · Salão", aberto: false, fechadoEm: "2026-12-27T02:30:00Z", diferenca: -5, conferido: false, validar: 0, juntos: [] },
  ],
  linhas: [
    receb(1), receb(2, { alertas: ["desconto_autorizado"], autorizacoes: [{ tipo: "desconto", valor: 30, por: "Marta" }] }), receb(3, { situacao: "aguarda" }),
    receb(4, { situacao: "validado", validadoPor: "Caio", validadoEm: "2026-12-27T13:00:00Z" }), receb(5, { proprio: true, caixa: null, alertas: ["sem_caixa"] }),
  ],
};
const DETALHE = {
  ...receb(4, { situacao: "validado", validadoPor: "Caio" }), gestao: true, estorno: null, correcoes: [], itens: [{ nome: "Combo", quantidade: 2, total: 50 }], venda: { total: 50, desconto: 0, acrescimo: 0 },
  tesouraria: { aberto: false, fechadoEm: "2026-12-27T02:00:00Z", diferenca: 0, conferido: true, conferidoEm: "2026-12-27T12:00:00Z", conferidoPor: "Bia" },
  historico: [{ acao: "validado", por: "Caio", quando: "2026-12-27T13:00:00Z", observacao: "ok com a maquininha" }],
};
const banco = (respostas = {}) => ({
  rpc: vi.fn(async (nome) => ({ data: { app_auditoria_recebimentos: LISTA, app_auditoria_recebimento: DETALHE, app_auditoria_validar: { validados: 1, pulados: 0 }, app_auditoria_conferir: { validados: 2, pulados: 0 }, app_auditoria_reabrir: { ok: true } }[nome], error: null, ...respostas[nome] })),
});
async function abre(supabase, props = {}) {
  await act(async () => { root.render(<AuditoriaRecebimentosAdmin supabase={supabase} lojaId={9} onTesouraria={() => {}} {...props} />); });
}
const clica = (alvo) => act(async () => { alvo.click(); });
const botao = (texto, onde = document.body) => [...onde.querySelectorAll("button")].find((b) => b.textContent.includes(texto));
const reais = (t) => t.replace(/\u00a0/g, " "); // a moeda vem com espaço que não quebra
const linha = (n) => document.querySelector(`[data-testid="recebimento-REC-00000${n}"]`);
const chamadas = (s, nome) => s.rpc.mock.calls.filter(([n]) => n === nome).map(([, a]) => a);

describe("tela", () => {
  it("cada situação mostra só o que dá para fazer", async () => {
    await abre(banco());
    expect(botao("Conferido", linha(1))).toBeTruthy();
    expect(reais(linha(2).textContent)).toContain("Desconto de R$ 30,00");
    expect(linha(2).textContent).toContain("Autorizado por Marta");
    expect(linha(3).textContent).toContain("Aguarda tesouraria");
    expect(botao("Conferido", linha(3))).toBeFalsy();
    expect(linha(4).textContent).toContain("ValidadoCaio");
    expect(linha(5).textContent).toContain("Outra pessoa precisa validar");
    expect(linha(5).textContent).toContain("Recebido sem caixa");
    expect(document.querySelector('[data-testid="auditoria-sequencia"]').textContent).toBe("Sequência completa: REC-000001 a REC-000005");
  });
  it("recebimento normal: observação opcional; com alerta: obrigatória", async () => {
    const s = banco();
    await abre(s);
    confirmar.mockResolvedValueOnce("");
    await clica(botao("Conferido", linha(1)));
    expect(confirmar.mock.calls[0][0].campo.obrigatorio).toBe(false);
    confirmar.mockResolvedValueOnce("conferi com a Marta");
    await clica(botao("Conferido", linha(2)));
    const { campo, mensagem } = confirmar.mock.calls[1][0];
    expect([campo.obrigatorio, campo.valido("a.."), campo.valido("conferi")]).toEqual([true, false, true]);
    expect(reais(mensagem)).toContain("desconto de R$ 30,00");
    expect(chamadas(s, "app_auditoria_validar")).toEqual([
      { p_loja_id: 9, p_referencias: ["REC-000001"], p_observacao: null }, { p_loja_id: 9, p_referencias: ["REC-000002"], p_observacao: "conferi com a Marta" }]);
    expect(chamadas(s, "app_auditoria_recebimentos")).toHaveLength(3); // abriu e atualizou depois de cada validação
  });
  describe("tesouraria que não bateu (407)", () => {
    const tesouraria = { diferenca: -86.8, justificativa: "Sangria não lançada", formas: [{ forma: "Dinheiro", diferenca: -96.8 }, { forma: "PIX", diferenca: 10 }] };
    const comDiferenca = { ...LISTA, filtros: { ...LISTA.filtros, diferenca: 2 },
      caixas: [{ ...LISTA.caixas[0], juntos: [], comDiferenca: ["REC-000001", "REC-000003"], vistos: { "REC-000001": "v1", "REC-000003": "v3" }, validar: 3, umAUm: 1, tesouraria }], linhas: [receb(1, { visto: "v1", alertas: ["tesouraria_diferenca"], tesourariaResultado: tesouraria })] };
    it("mostra quanto faltou e por quê, e não oferece a validação sem observação", async () => {
      await abre(banco({ app_auditoria_recebimentos: { data: comDiferenca } }));
      const caixa = reais(document.querySelector('[data-testid="auditoria-caixa"]').textContent);
      expect(caixa).toContain("Tesouraria não bateu. Faltaram R$ 86,80");
      expect(caixa).toContain("Justificativa: Sangria não lançada");
      expect(caixa).not.toContain("sem diferença");
      expect(botao("sem pendência")).toBeFalsy();
      expect(reais(linha(1).textContent)).toContain("Tesouraria não bateuNo caixa: faltaram R$ 86,80");
      expect(botao("Tesouraria não bateu")).toBeTruthy();
    });
    it("uma observação obrigatória vale para todos do caixa", async () => {
      const s = banco({ app_auditoria_recebimentos: { data: comDiferenca } });
      await abre(s);
      confirmar.mockResolvedValueOnce("conferi com a sangria");
      await clica(botao("Validar os 2 com observação"));
      const { campo, mensagem } = confirmar.mock.calls[0][0];
      expect([campo.obrigatorio, campo.valido("ok"), campo.valido("conferi")]).toEqual([true, false, true]);
      expect(reais(mensagem)).toContain("Faltaram R$ 86,80");
      expect(mensagem).toContain("Outro 1 fica para conferir um a um.");
      expect(chamadas(s, "app_auditoria_conferir")).toEqual([{ p_loja_id: 9, p_itens: [{ referencia: "REC-000001", visto: "v1" }, { referencia: "REC-000003", visto: "v3" }], p_observacao: "conferi com a sangria" }]);
      confirmar.mockResolvedValueOnce(null);
      await clica(botao("Validar os 2 com observação"));
      expect(chamadas(s, "app_auditoria_conferir")).toHaveLength(1);
    });
    it("um a um mostra a justificativa; o que mudou é recusado e a lista é lida de novo", async () => {
      const s = banco({ app_auditoria_recebimentos: { data: comDiferenca }, app_auditoria_conferir: { data: null, error: { message: "auditoria_mudou" } } });
      await abre(s);
      confirmar.mockResolvedValueOnce("conferi com a sangria");
      await clica(botao("Conferido", linha(1)));
      expect(reais(confirmar.mock.calls[0][0].mensagem)).toContain("No caixa: faltaram R$ 86,80. Justificativa: Sangria não lançada.");
      expect(document.querySelector('[role="alert"]').textContent).toContain("mudou depois que a tela foi aberta");
      expect(chamadas(s, "app_auditoria_recebimentos")).toHaveLength(2);
    });
    it("leva para os que faltam conferir um a um", async () => {
      const s = banco({ app_auditoria_recebimentos: { data: comDiferenca } });
      await abre(s);
      await clica(botao("Ver 1 para conferir um a um"));
      expect(chamadas(s, "app_auditoria_recebimentos").at(-1)).toMatchObject({ p_caixa: 7, p_filtro: "um_a_um", p_pagina: 1 });
      expect(botao("Conferir um a um")).toBeTruthy();
    });
    it("o detalhe conta forma por forma", () => {
      const t = trilhaDoRecebimento({ ...DETALHE, tesourariaResultado: tesouraria }).find((e) => e.titulo.startsWith("Tesouraria"));
      expect([t.titulo, t.tom, ...t.linhas].map(reais)).toEqual(["Tesouraria conferida com diferença por Bia", "perigo", "No total do caixa: faltaram R$ 86,80.", "Dinheiro: faltaram R$ 96,80", "PIX: sobraram R$ 10,00", "Justificativa: Sangria não lançada"]);
    });
    it("sobra, e total zero com formas trocadas", () => {
      expect(reais(textoDaDiferenca({ diferenca: 5 }))).toBe("Sobraram R$ 5,00");
      expect(textoDaDiferenca({ diferenca: 0 })).toContain("valores trocados entre as formas");
    });
  });
  it("só mostra os filtros que têm o que mostrar, e o escolhido", () => {
    const ids = (escolhido) => filtrosNaTela(LISTA.filtros, escolhido).map((f) => f.id);
    expect(ids("")).toEqual(["", "validar", "aguarda", "validado", "sem_caixa", "autorizado"]);
    expect(ids("estornado")).toContain("estornado");
  });
  it("desistir não grava", async () => {
    const s = banco();
    await abre(s);
    confirmar.mockResolvedValue(null);
    await clica(botao("Conferido", linha(1)));
    await clica(botao("Validar os 2 sem pendência"));
    expect(chamadas(s, "app_auditoria_validar")).toHaveLength(0);
  });
  it("valida os sem pendência do caixa e avisa quem ficou", async () => {
    const s = banco({ app_auditoria_validar: { data: { validados: 1, pulados: 1 } } });
    await abre(s);
    confirmar.mockResolvedValueOnce("");
    await clica(botao("Validar os 2 sem pendência"));
    expect(chamadas(s, "app_auditoria_validar")[0].p_referencias).toEqual(["REC-000001", "REC-000003"]);
    expect(document.querySelector('[role="status"]').textContent).toBe("1 recebimento validado. 1 não entrou: mudou ou já estava validado. Confira a lista.");
  });
  it("recusa do banco aparece em português e a lista é lida de novo", async () => {
    const s = banco({ app_auditoria_validar: { data: null, error: { message: "auditoria_propria" } } });
    await abre(s);
    confirmar.mockResolvedValueOnce("");
    await clica(botao("Conferido", linha(1)));
    expect(document.querySelector('[role="alert"]').textContent).toContain("Outra pessoa precisa validar");
    expect(chamadas(s, "app_auditoria_recebimentos")).toHaveLength(2);
  });
  it("caixa sem tesouraria leva para a conferência", async () => {
    const onTesouraria = vi.fn();
    await abre(banco(), { onTesouraria });
    await clica(botao("Ir para a tesouraria"));
    expect(onTesouraria).toHaveBeenCalledOnce();
  });
  it("filtro e caixa vão para o banco e voltam para a página 1", async () => {
    const s = banco();
    await abre(s);
    await clica([...document.querySelectorAll('[role="group"] button')].find((b) => b.textContent.startsWith("Sem caixa")));
    const seletor = document.querySelector('select[aria-label="Caixa"]');
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(seletor, "0"); seletor.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(chamadas(s, "app_auditoria_recebimentos").at(-1)).toMatchObject({ p_filtro: "sem_caixa", p_caixa: 0, p_pagina: 1 });
  });
  it("banco sem a 404, sem acesso e sequência com falta", async () => {
    await abre(banco({ app_auditoria_recebimentos: { data: null, error: { code: "PGRST202" } } }));
    expect(document.body.textContent).toContain("Auditoria ainda não disponível");
    act(() => root.unmount()); root = createRoot(el);
    await abre(banco({ app_auditoria_recebimentos: { data: null, error: { message: "forbidden" } } }));
    expect(document.body.textContent).toContain("não tem acesso à auditoria");
    act(() => root.unmount()); root = createRoot(el);
    await abre(banco({ app_auditoria_recebimentos: { data: { ...LISTA, sequencia: { de: 1, ate: 7, faltam: 2, faltando: [4, 7] } } } }));
    expect(document.querySelector('[data-testid="auditoria-sequencia"]').textContent).toBe("Faltam 2 números na sequência: REC-000004, REC-000007");
  });
});

describe("detalhe", () => {
  it("conta a história em ordem e só a gestão desfaz, com motivo", async () => {
    const s = banco();
    await abre(s);
    await clica(botao("REC-000004", linha(4)));
    expect([...document.querySelectorAll('[data-testid="trilha"] li')].map((li) => reais(li.querySelector("p").textContent))).toEqual([
      "R$ 50,00 recebidos em PIX", "Caixa fechado pelo operador sem diferença", "Tesouraria conferida por Bia", "Validado por Caio"]);
    confirmar.mockResolvedValueOnce("conferido errado");
    await clica(botao("Desfazer a validação"));
    expect(chamadas(s, "app_auditoria_reabrir")).toEqual([{ p_loja_id: 9, p_referencia: "REC-000004", p_motivo: "conferido errado" }]);
  });
  it("sem ser gestão não aparece desfazer", async () => {
    await abre(banco({ app_auditoria_recebimento: { data: { ...DETALHE, gestao: false } } }));
    await clica(botao("REC-000004", linha(4)));
    expect(botao("Desfazer a validação")).toBeFalsy();
  });
  it("mostra o que falta", () => {
    const base = { ...DETALHE, historico: [] };
    const ultimo = (d) => trilhaDoRecebimento(d).at(-1).titulo;
    expect(ultimo({ ...base, situacao: "validar" })).toBe("Falta a validação do financeiro");
    expect(ultimo({ ...base, situacao: "validar", mudou: true })).toContain("validar de novo");
    expect(ultimo({ ...base, situacao: "aguarda", tesouraria: { aberto: true } })).toBe("Falta fechar o caixa");
    expect(ultimo({ ...base, situacao: "aguarda", tesouraria: { aberto: false, fechadoEm: "2026-12-27T02:00:00Z", conferido: false } })).toBe("Falta a conferência da tesouraria");
  });
});

describe("textos", () => {
  it("parcial, junção, observação e recusa", () => {
    expect(textoDoTipo({ tipo: "parcial", fechadoEm: "REC-000009" })).toBe("Parcial do REC-000009");
    expect(textoDoTipo({ tipo: "venda", parciais: ["REC-000003"] })).toBe("Junta REC-000003");
    expect([textoValido("ok ok"), textoValido("ação 1"), textoValido(null)]).toEqual([false, true, false]);
    expect(mensagemDaAuditoria({ message: "Failed to fetch" })).toContain("Confira a internet");
    expect(textoDaSequencia(null)).toBeNull();
    expect(alertasDoRecebimento({ alertas: ["alerta_futuro"] })).toEqual([]);
  });
  it("planilha", () => {
    expect(linhaCsv(LISTA.linhas[1]).map((c) => (typeof c === "string" ? reais(c) : c))).toEqual(["REC-000002", expect.any(String), "Mesa 2", "Venda", "", "PDV 1 · Balcão", "Ana", "PIX", 50, "Desconto de R$ 30,00: Autorizado por Marta", "A validar", "", ""]);
  });
  it("erro que não é falta da função sobe para a tela", async () => {
    await expect(buscarRecebimentos(banco({ app_auditoria_recebimentos: { error: { message: "timeout" } } }), { lojaId: 9, periodo: "hoje" })).rejects.toMatchObject({ message: "timeout" });
  });
});

describe("parâmetro da mesma pessoa", () => {
  const cfg = async (data, erro = null) => { const s = { rpc: vi.fn(async (_, a) => ({ data: a.p_permitir == null ? data : { ...data, permitir: a.p_permitir }, error: erro })) }; await act(async () => { root.render(<AuditoriaMesmaPessoa supabase={s} lojaId={9} />); }); return s; };
  const sim = () => document.querySelector('[data-testid="auditoria-mesma-sim"]');
  it("a gestão muda; os outros só veem; sem a 404 some", async () => {
    const s = await cfg({ permitir: false, gestao: true });
    await clica(sim());
    expect(s.rpc).toHaveBeenLastCalledWith("app_auditoria_mesma_pessoa", { p_loja_id: 9, p_permitir: true });
    expect(sim().checked).toBe(true);
    act(() => root.unmount()); root = createRoot(el);
    await cfg({ permitir: false, gestao: false });
    expect(sim().disabled).toBe(true);
    act(() => root.unmount()); root = createRoot(el);
    await cfg(null, { code: "PGRST202" });
    expect(sim()).toBeNull();
  });
});

describe("encaixe no sistema", () => {
  it("fica no Financeiro e a tesouraria aponta para uma tela que existe", () => {
    const ctx = (telas) => ({ assinatura: {}, plano: { id: 1, slug: "x" }, planoModulos: telas.map((t) => ({ planoId: 1, moduloSlug: t, podeAcessar: true })) });
    expect(planoIncluiTela("auditoria-recebimentos", ctx(["financeiro"]))).toBe(true);
    expect(planoIncluiTela("auditoria-recebimentos", ctx(["dashboard"]))).toBe(false);
    expect(SECOES_ADMIN_RECONHECIDAS).toEqual(expect.arrayContaining(["auditoria-recebimentos", TELA_DA_TESOURARIA]));
  });
  it.each(["404", "407"])("migration %s é única, fecha o visitante e não expõe a tabela", (numero) => {
    const arquivos = readdirSync("supabase/migrations").filter((a) => a.startsWith(`${numero}_`));
    expect(arquivos).toHaveLength(1);
    const sql = readFileSync(`supabase/migrations/${arquivos[0]}`, "utf8");
    const criadas = [...sql.matchAll(/create or replace function public\.(\w+)/g)].map((m) => m[1]);
    for (const f of criadas) expect(sql, f).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon`));
    if (numero === "404") expect(sql).toContain("revoke all on table public.tab_recebimento_auditoria from public, anon, authenticated;");
  });
});

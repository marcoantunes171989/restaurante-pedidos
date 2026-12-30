import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ rpc: vi.fn(), gravado: null }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({
  auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, rpc: banco.rpc,
  from: () => { const c = { insert: ([l]) => { banco.gravado = l; return c; }, update: (l) => { banco.gravado = l; return c; }, eq: () => c, select: () => c, single: async () => ({ data: { id: 1, ...banco.gravado }, error: null }) }; return c; },
}) }));
const { avisoDoQueFaltou, avisoForaDaLista, buscarFornecedores, conferirDataDaCompra, fornecedorParecido, nomeComSituacao, passaNoFornecedor } = await import("./fornecedores.js");
const { buscarCadastro, buscarRegraDoFornecedor, carregarFornecedores } = await import("./fornecedoresApi.js");
const { alterarSerie, atualizarLancamento, criarSerie, inserirLancamento } = await import("./supabase.js");

const F = (id, nome, x) => ({ id, nome, documento: null, ativo: true, ...x });
const lista = [F(1, "Distribuidora Exemplo"), F(2, "Frigorífico", { documento: "12ABC34501DE35" }), F(3, "Gás e Água Ltda.", { ativo: false })];
const ids = (l) => l.map((f) => f.id);

describe("busca, nome parecido e filtro", () => {
  it("busca por nome sem acento e por documento com pontuação", () => {
    expect([ids(buscarFornecedores(lista, "FRIGORI")), ids(buscarFornecedores(lista, "12.abc.345")), ids(buscarFornecedores(lista, " ")), ids(buscarFornecedores(lista, "zz"))]).toEqual([[2], [2], [1, 2, 3], []]);
  });
  it("na busca de contas, número não procura no documento", () => {
    expect([ids(buscarFornecedores(lista, "345")), ids(buscarFornecedores(lista, "345", { soNome: true })), ids(buscarFornecedores(lista, "frigo", { soNome: true }))]).toEqual([[2], [], [2]]);
  });
  it("avisa quando a conta nova fica fora do período ou do filtro de fornecedor", () => {
    const l = (fornecedorId, mes = 1) => ({ fornecedorId, mes }), aviso = (contas, filtro) => avisoForaDaLista(contas, (x) => x.mes === 1, filtro);
    expect([aviso([l(1)], "1"), aviso([l(1)], ""), aviso([l(null)], "sem")]).toEqual(["", "", ""]);
    expect(aviso([l(2)], "1")).toBe(" Ele está fora do fornecedor escolhido na lista.");
    expect(aviso([l(null)], "1")).toBe(" Ele está fora do fornecedor escolhido na lista.");
    expect(aviso([l(1, 2)], "1")).toBe(" Ele está fora do período escolhido na lista.");
    expect(aviso([l(2, 2)], "1")).toBe(" Ele está fora do período e do fornecedor escolhidos na lista.");
    expect(aviso([l(1), l(1, 2)], "")).toBe(" Parte delas está fora do período escolhido na lista.");
    expect(aviso([l(2), l(2, 2)], "1")).toBe(" Elas estão fora do fornecedor escolhido na lista.");
  });
  it("parecido: acento, tipo da empresa e começo do nome; igual não é parecido", () => {
    expect(["gas e agua", "Distribuidora", "Distribuidora Exemplo Filial", "distribuidora  exemplo", "Dist", "Padaria"].map((n) => fornecedorParecido(lista, n)?.id ?? null)).toEqual([3, 1, 1, null, null, null]);
  });
  it("o filtro separa cada conta em um grupo só, e a soma dos grupos é o total", () => {
    const contas = [{ valor: 1, fornecedorId: 1 }, { valor: 2, fornecedorId: 2 }, { valor: 4, fornecedorId: null }, { valor: 8, fornecedorId: 1 }];
    const soma = (filtro) => contas.filter((l) => passaNoFornecedor(l, filtro)).reduce((s, l) => s + l.valor, 0);
    expect([soma(""), soma("1"), soma("2"), soma("sem")]).toEqual([15, 9, 2, 4]);
  });
  it("mostra a situação", () => expect([nomeComSituacao(lista[0]), nomeComSituacao(lista[2]), nomeComSituacao(undefined)]).toEqual(["Distribuidora Exemplo", "Gás e Água Ltda. (inativo)", ""]));
});

describe("data da compra", () => {
  it("vazia, futura e antiga impedem; depois do vencimento só avisa", () => {
    const c = (d, v) => { const r = conferirDataDaCompra(d, "2026-12-27", v); return r.erro || r.aviso || "ok"; };
    expect([c(""), c("2026-12-28"), c("2021-12-26"), c("2021-12-27"), c("2026-12-27", "2026-12-20"), c("2026-12-20", "2027-01-20")]).toEqual(["Informe a data da compra.", "A data da compra não pode ser depois de hoje.",
      "A data da compra está muito antiga. Confira o ano.", "ok", "A compra está depois do primeiro vencimento. Confira as datas.", "ok"]);
  });
  it("avisa quando as contas nasceram sem o que foi informado", () => {
    const f = { repeticao: "parcelada", enviaFornecedor: true, fornecedorId: 1, dataCompra: "2026-12-20" };
    const sem = [{ serieId: 9, fornecedorId: null }], com = [{ serieId: 9, fornecedorId: 1 }];
    expect(avisoDoQueFaltou(f, com, { 9: "2026-12-20" })).toBe("");
    expect(avisoDoQueFaltou(f, com, null)).toBe(""); // a leitura falhou: não dá para afirmar
    expect(avisoDoQueFaltou(f, sem, {})).toBe("As parcelas foram criadas, mas sem o fornecedor e sem a data da compra: falta uma atualização do banco. Não lance de novo.");
    expect(avisoDoQueFaltou({ ...f, enviaFornecedor: false }, sem, {})).toBe("As parcelas foram criadas, mas sem a data da compra: falta uma atualização do banco. Não lance de novo.");
    expect(avisoDoQueFaltou({ ...f, repeticao: "recorrente", dataCompra: null }, sem, {})).toBe("As contas foram criadas, mas sem o fornecedor: falta uma atualização do banco. Não lance de novo.");
  });
});

describe("leitura", () => {
  beforeEach(() => banco.rpc.mockReset());
  const responde = (r) => banco.rpc.mockImplementation(async (n) => (n === "app_fornecedores" ? r : { data: { 9: "2026-12-20" }, error: null }));
  it("ok, banco sem a 407, 399 reaplicada por cima e falha", async () => {
    responde({ data: { vinculo: true, fornecedores: lista }, error: null });
    expect(await carregarFornecedores(1)).toEqual({ situacao: "ok", lista, compras: { 9: "2026-12-20" }, exigir: false });
    responde({ data: { vinculo: false, fornecedores: lista }, error: null });
    expect([(await carregarFornecedores(1)).situacao, (await buscarCadastro(1)).situacao]).toEqual(["ausente", "ok"]); // o cadastro abre, os campos somem
    responde({ data: null, error: { code: "PGRST202", message: "x" } });
    expect([(await carregarFornecedores(1)).situacao, (await buscarCadastro(1)).situacao]).toEqual(["ausente", "ausente"]);
    responde({ data: null, error: { message: "caiu" } });
    expect([(await carregarFornecedores(1)).situacao, (await buscarCadastro(1)).situacao]).toEqual(["falhou", "falhou"]);
  });
});

describe("fornecedor obrigatório (414)", () => {
  const regra = (r) => banco.rpc.mockImplementation(async (n) => (n === "app_fornecedor_regra" ? r : { data: n === "app_fornecedores" ? { vinculo: true, fornecedores: lista } : {}, error: null }));
  it.each([["ligada", { data: true, error: null }, true], ["desligada", { data: false, error: null }, false], ["banco sem a 414", { data: null, error: { code: "PGRST202", message: "x" } }, false], ["sem resposta", { data: null, error: { message: "caiu" } }, false]])("regra %s: os fornecedores carregam do mesmo jeito", async (_, r, exigir) => {
    regra(r);
    expect(await carregarFornecedores(1)).toMatchObject({ situacao: "ok", exigir });
  });
  it("o parâmetro some no banco sem a 414, e a falha sobe", async () => {
    regra({ data: null, error: { code: "PGRST202", message: "x" } });
    expect(await buscarRegraDoFornecedor(1)).toBeNull();
    regra({ data: null, error: { message: "caiu" } });
    await expect(buscarRegraDoFornecedor(1)).rejects.toBeTruthy();
  });
});

describe("gravação da conta", () => {
  const conta = { descricao: "x", tipo: "despesa", valor: 1, fornecedorId: 5 };
  it("só envia o fornecedor quando a pessoa mexeu", async () => {
    await atualizarLancamento(1, conta);
    expect(banco.gravado).not.toHaveProperty("fornecedor_id");
    await atualizarLancamento(1, { ...conta, fornecedorId: null, enviaFornecedor: true });
    expect(banco.gravado.fornecedor_id).toBeNull();
    expect((await inserirLancamento({ ...conta, enviaFornecedor: true })).fornecedorId).toBe(5);
  });
  it("nas séries também, e a data da compra só quando há", async () => {
    banco.rpc.mockResolvedValue({ data: 1, error: null });
    const enviado = () => banco.rpc.mock.calls.at(-1)[1].p_dados;
    await alterarSerie(1, conta);
    expect(enviado()).not.toHaveProperty("fornecedorId");
    await criarSerie(1, "c", { ...conta, repeticao: "recorrente" });
    expect(Object.keys(enviado())).not.toEqual(expect.arrayContaining(["dataCompra"]));
    await criarSerie(1, "c", { ...conta, repeticao: "parcelada", parcelas: 2, enviaFornecedor: true, dataCompra: "2026-12-20" });
    expect(enviado()).toMatchObject({ fornecedorId: 5, dataCompra: "2026-12-20" });
  });
});

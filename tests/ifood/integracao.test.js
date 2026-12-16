import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { assinaturaValida, avancaStatus, descontoDaLoja, lerEvento, montarItens, normalizarPedido, resumoPagamento } from "../../server/ifood/mapa.js";
import { criarClienteIfood } from "../../server/ifood/cliente.js";
import { sincronizar, tratarEventos } from "../../server/ifood/servico.js";
import { criarHandler } from "../../api/ifood-webhook.js";

const produtos = [{ id: 7, nome: "X-Burger" }, { id: 8, nome: "Refrigerante Lata" }];
const detalhes = (extra = {}) => ({
  displayId: "4321", orderType: "DELIVERY", orderTiming: "IMMEDIATE", createdAt: "2026-12-15T12:00:00Z",
  customer: { name: "Ana", documentNumber: "123.456.789-09", phone: { number: "11999990000" } },
  items: [{ id: "a1", externalCode: "7", name: "Burger da casa", quantity: 2, unitPrice: 20, optionsPrice: 3, totalPrice: 43, observations: "sem cebola", options: [{ name: "Bacon", quantity: 1, price: 3 }] }],
  total: { deliveryFee: 8, orderAmount: 45 },
  benefits: [{ value: 6, target: "CART", sponsorshipValues: [{ name: "MERCHANT", value: 4 }, { name: "IFOOD", value: 2 }] }],
  payments: { prepaid: 45, pending: 0, methods: [{ value: 45, type: "ONLINE", method: "CREDIT", prepaid: true }] },
  delivery: { deliveredBy: "MERCHANT", deliveryAddress: { streetName: "Rua A", streetNumber: "10", neighborhood: "Centro", city: "São Paulo", state: "sp", postalCode: "01001-000" } },
  ...extra,
});

describe("mapeamento do pedido do iFood", () => {
  it("usa o nome do produto da loja e fecha a soma das linhas com o total do item", () => {
    const itens = montarItens(detalhes().items, { produtos });
    expect(itens.map((i) => [i.name, i.quantity, i.price])).toEqual([["X-Burger", 2, 21.5]]);
    expect(itens[0]).toMatchObject({ productId: 7, semVinculo: false, observation: "sem cebola", selectedOptions: [{ nome: "Bacon", preco: 3 }] });
  });

  it("divisão que não é exata: o centavo que sobra vai em linha separada", () => {
    const itens = montarItens([{ id: "z", name: "Combo", quantity: 3, totalPrice: 10 }], { produtos });
    expect(itens.map((i) => [i.quantity, i.price])).toEqual([[2, 3.33], [1, 3.34]]);
    expect(itens.reduce((s, i) => s + Math.round(i.price * 100) * i.quantity, 0)).toBe(1000);
    expect(itens[0]).toMatchObject({ productId: null, semVinculo: true, name: "Combo" });
  });

  it("vínculo salvo vale antes do código e do nome", () => {
    const [item] = montarItens([{ externalCode: "BURG", name: "X-Burger", quantity: 1, totalPrice: 5 }], { produtos, mapeamentos: [{ produto_id: 8, codigo_externo: "BURG" }] });
    expect(item).toMatchObject({ productId: 8, name: "Refrigerante Lata" });
  });

  it("entrega própria cobra a taxa e desconta só a parte da loja", () => {
    const p = normalizarPedido(detalhes(), { produtos });
    expect(p).toMatchObject({ numero_ifood: "4321", tipo: "DELIVERY", entregue_por: "MERCHANT", subtotal: 43, taxa_entrega: 8, desconto_loja: 4, total: 47, pagamento_tipo: "online", documento: "12345678909", telefone: "11999990000" });
    expect(p.endereco).toMatchObject({ CEP: "01001000", UF: "SP", nro: "10" });
    expect(p.confirmar_ate).toBe("2026-12-15T12:08:00.000Z");
  });

  it("entregador do iFood: a taxa não é venda da loja; telefone mascarado não vira telefone do cliente", () => {
    const d = detalhes({ delivery: { deliveredBy: "IFOOD" } });
    d.customer.phone = { number: "08007000000", localizer: "123456" };
    const p = normalizarPedido(d, { produtos });
    expect(p).toMatchObject({ entregue_por: "IFOOD", taxa_entrega: 0, total: 39, telefone: null });
    expect(p.observacao).toContain("123456");
  });

  it("cupom sobre a entrega não reduz a venda da loja", () => {
    expect(descontoDaLoja([{ target: "DELIVERY_FEE", sponsorshipValues: [{ name: "MERCHANT", value: 5 }] }])).toBe(0);
  });

  it("pagamento na entrega: dinheiro com troco ou cartão", () => {
    expect(resumoPagamento({ pending: 30, methods: [{ type: "OFFLINE", method: "CASH", cash: { changeFor: 50 } }] })).toEqual({ tipo: "dinheiro", trocoPara: 50 });
    expect(resumoPagamento({ pending: 30, methods: [{ type: "OFFLINE", method: "DEBIT" }] })).toEqual({ tipo: "cartao", trocoPara: null });
  });

  it("eventos: códigos, ordem que não volta e assinatura do webhook", () => {
    expect(lerEvento({ id: "e1", code: "PLC", fullCode: "PLACED", orderId: "o1", merchantId: "m" })).toMatchObject({ status: "novo", id: "e1" });
    expect(lerEvento({ code: "CAN", orderId: "o1" }).status).toBe("cancelado");
    expect(lerEvento({ code: "PLC" })).toBeNull();
    expect(avancaStatus("pronto", "aceito")).toBe(false);
    expect(avancaStatus("aceito", "cancelado")).toBe(true);
    expect(avancaStatus("cancelado", "pronto")).toBe(false);
    const corpo = '{"a":1}';
    const ok = createHmac("sha256", "segredo").update(corpo).digest("hex");
    expect(assinaturaValida(corpo, ok, "segredo")).toBe(true);
    expect(assinaturaValida(corpo + " ", ok, "segredo")).toBe(false);
    expect(assinaturaValida(corpo, "abc", "segredo")).toBe(false);
  });
});

// Banco em memória com o mesmo contrato de server/ifood/banco.js.
function bancoFalso(integracao = { loja_id: 1, merchant_id: "m1", ativo: true, aceitar_automatico: false }) {
  const pedidos = [];
  const eventos = new Set();
  const cozinha = new Map();
  const b = {
    pedidos, cozinha, eventos,
    integracaoDoMerchant: async (m) => (m === integracao.merchant_id ? integracao : null),
    marcarIntegracao: async () => {},
    catalogo: async () => ({ produtos, mapeamentos: [] }),
    eventosConhecidos: async (ids) => ids.filter((i) => eventos.has(i)),
    registrarEvento: async (e) => { eventos.add(e.id); },
    pedidoPorIfoodId: async (id) => pedidos.find((p) => p.ifood_id === id) || null,
    inserirPedido: async (linha) => { const p = { id: pedidos.length + 1, pedido_id: null, ...linha }; pedidos.push(p); return { ...p }; },
    atualizarPedido: async (id, patch) => Object.assign(pedidos.find((p) => p.id === id), patch),
    criarPedidoCozinha: vi.fn(async (id) => { const p = pedidos.find((x) => x.id === id); p.pedido_id = `PED-${id}`; cozinha.set(p.pedido_id, "recebido"); return p.pedido_id; }),
    cancelar: vi.fn(async (id) => { pedidos.find((p) => p.id === id).status = "cancelado"; }),
    emAndamento: async () => pedidos.filter((p) => ["novo", "aceito", "preparando", "pronto"].includes(p.status)).map((p) => ({ ...p })),
    situacaoCozinha: async (ids) => ids.map((id) => ({ id, status: cozinha.get(id) })),
  };
  return b;
}

function ifoodFalso(eventos = []) {
  return {
    eventos: vi.fn(async () => eventos.splice(0)), confirmarEventos: vi.fn(async () => {}), detalhes: vi.fn(async () => detalhes()),
    confirmar: vi.fn(async () => {}), iniciarPreparo: vi.fn(async () => {}), prontoParaRetirada: vi.fn(async () => {}), despachar: vi.fn(async () => {}),
  };
}

const evento = (id, code, orderId = "o1") => ({ id, code, orderId, merchantId: "m1", createdAt: `2026-12-15T12:00:0${id.length}Z` });

describe("serviço", () => {
  it("pedido novo fica aguardando aceite e não vai para a cozinha; reenvio não duplica", async () => {
    const banco = bancoFalso(), ifood = ifoodFalso();
    const r1 = await tratarEventos({ banco, ifood }, [evento("e1", "PLC")]);
    const r2 = await tratarEventos({ banco, ifood }, [evento("e1", "PLC"), evento("e22", "PLC")]);
    expect(banco.pedidos).toHaveLength(1);
    expect(banco.pedidos[0].status).toBe("novo");
    expect(banco.criarPedidoCozinha).not.toHaveBeenCalled();
    expect(r1.confirmar).toEqual(["e1"]);
    expect(r2.confirmar.sort()).toEqual(["e1", "e22"]);
  });

  it("aceite automático confirma no iFood e manda para a cozinha; a cozinha volta para o iFood", async () => {
    const banco = bancoFalso({ loja_id: 1, merchant_id: "m1", ativo: true, aceitar_automatico: true });
    const ifood = ifoodFalso([evento("e1", "PLC")]);
    await sincronizar({ banco, ifood }, [{ loja_id: 1, merchant_id: "m1", ativo: true, aceitar_automatico: true }]);
    expect(ifood.confirmar).toHaveBeenCalledWith("o1");
    expect(banco.pedidos[0]).toMatchObject({ status: "aceito", pedido_id: "PED-1" });
    expect(ifood.confirmarEventos).toHaveBeenCalledWith(["e1"]);

    const loja = [{ loja_id: 1, merchant_id: "m1", ativo: true }];
    banco.cozinha.set("PED-1", "preparando");
    await sincronizar({ banco, ifood }, loja);
    expect(ifood.iniciarPreparo).toHaveBeenCalledTimes(1);
    banco.cozinha.set("PED-1", "finalizado");
    await sincronizar({ banco, ifood }, loja);
    await sincronizar({ banco, ifood }, loja);
    expect(ifood.prontoParaRetirada).toHaveBeenCalledTimes(1);
    banco.cozinha.set("PED-1", "entregue");
    await sincronizar({ banco, ifood }, loja);
    expect(ifood.despachar).toHaveBeenCalledTimes(1);
    expect(banco.pedidos[0].status).toBe("despachado");
  });

  it("falha ao buscar o pedido não confirma o evento (o iFood reenvia)", async () => {
    const banco = bancoFalso(), ifood = ifoodFalso();
    ifood.detalhes.mockRejectedValueOnce(new Error("fora do ar"));
    const r = await tratarEventos({ banco, ifood }, [evento("e1", "PLC")]);
    expect(r.confirmar).toEqual([]);
    expect(r.erros).toHaveLength(1);
    expect(banco.eventos.size).toBe(0);
  });

  it("cancelamento do iFood cancela o pedido", async () => {
    const banco = bancoFalso(), ifood = ifoodFalso();
    await tratarEventos({ banco, ifood }, [evento("e1", "PLC")]);
    await tratarEventos({ banco, ifood }, [evento("e2x", "CAN")]);
    expect(banco.cancelar).toHaveBeenCalledTimes(1);
  });

  it("pedido agendado só entra na cozinha na hora de preparar", async () => {
    const banco = bancoFalso({ loja_id: 1, merchant_id: "m1", ativo: true, aceitar_automatico: true }), ifood = ifoodFalso();
    ifood.detalhes.mockResolvedValueOnce(detalhes({ orderTiming: "SCHEDULED", preparationStartDateTime: "2026-12-15T18:00:00Z" }));
    await tratarEventos({ banco, ifood }, [evento("e1", "PLC")], Date.parse("2026-12-15T12:00:00Z"));
    expect(banco.criarPedidoCozinha).not.toHaveBeenCalled();
    await sincronizar({ banco, ifood }, [{ loja_id: 1, merchant_id: "m1", ativo: true }], Date.parse("2026-12-15T18:01:00Z"));
    expect(banco.criarPedidoCozinha).toHaveBeenCalledTimes(1);
  });
});

describe("cliente HTTP", () => {
  it("guarda o token e renova uma vez quando o iFood responde 401", async () => {
    let salvo = null;
    const respostas = [];
    const fetchFn = vi.fn(async (url) => {
      if (url.endsWith("/oauth/token")) return new Response(JSON.stringify({ accessToken: `t${respostas.length}`, expiresIn: 3600 }), { status: 200 });
      respostas.push(url);
      return respostas.length === 1 ? new Response("", { status: 401 }) : new Response(null, { status: 204 });
    });
    const api = criarClienteIfood({
      credenciais: { clientId: "a", clientSecret: "b", base: "https://ifood.invalid" }, fetchFn,
      tokenStore: { ler: async () => salvo, gravar: async (token, expiraEm) => { salvo = { token, expiraEm }; } },
    });
    expect(await api.eventos(["m1"])).toEqual([]);
    expect(respostas).toHaveLength(2);
    expect(salvo.token).toBe("t1");
  });
});

describe("/api/ifood-webhook", () => {
  const env = { SUPABASE_URL: "https://banco.invalid", SUPABASE_SERVICE_ROLE_KEY: "s", SUPABASE_ANON_KEY: "a", IFOOD_CLIENT_ID: "c", IFOOD_CLIENT_SECRET: "seg", IFOOD_SYNC_SECRET: "cron" };
  const chamar = async (req, fetchFn = vi.fn(async () => new Response("[]", { status: 200 }))) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.corpo = JSON.parse(b); } };
    await criarHandler({ env, fetchFn })({ method: "POST", headers: {}, ...req }, res);
    return res;
  };

  it("recusa assinatura e segredo errados e pedido sem login", async () => {
    expect((await chamar({ headers: { "x-ifood-signature": "0".repeat(64) }, body: "[]" })).statusCode).toBe(401);
    expect((await chamar({ headers: { "x-ifood-sync-secret": "errado" }, body: "{}" })).statusCode).toBe(401);
    expect((await chamar({ body: { acao: "painel", lojaId: 1 } })).statusCode).toBe(401);
  });

  it("aceita o webhook assinado", async () => {
    const corpo = "[]";
    const assinatura = createHmac("sha256", "seg").update(corpo).digest("hex");
    expect((await chamar({ headers: { "x-ifood-signature": assinatura }, body: corpo })).statusCode).toBe(202);
  });

  it("usuário de outra loja não passa", async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 }));
    const r = await chamar({ headers: { authorization: "Bearer jwt" }, body: { acao: "painel", lojaId: 2 } }, fetchFn);
    expect(r.statusCode).toBe(403);
    expect(fetchFn.mock.calls[0][1].headers.authorization).toBe("Bearer jwt");
  });
});

describe("aviso de cobrança (migration 355)", () => {
  it("não cobra pedido pago no iFood e mantém o resto do trigger da 200", async () => {
    const { readFileSync } = await import("node:fs");
    const ler = (n) => readFileSync(`supabase/migrations/${n}`, "utf8").replace(/\r\n/g, "\n");
    const corpo = (s) => s.slice(s.indexOf("create or replace function public.fn_notificar_pedido_evento()")).trim();
    const nova = corpo(ler("355_aviso_pagamento_ifood.sql"));
    expect(nova).toContain("i.pedido_id = new.id and i.pagamento_tipo = 'online'");
    const semRegra = nova.replace(/\n {7}-- Pago no iFood[\s\S]*?'online'\)/, "");
    expect(semRegra).toBe(corpo(ler("200_notificacoes_url_por_ambiente.sql")));
  });
});

describe("confirmação do ID da loja (migration 356)", () => {
  const sql = async () => (await import("node:fs")).readFileSync("supabase/migrations/356_ifood_loja_confirmada.sql", "utf8");

  it("ID novo ou trocado volta a não confirmado, por gatilho", async () => {
    const t = await sql();
    expect(t).toContain("tg_op = 'INSERT' or new.merchant_id is distinct from old.merchant_id");
    expect(t).toContain("new.merchant_confirmado := false;");
  });

  it("o servidor só busca e recebe pedido de loja confirmada", async () => {
    const { criarBanco } = await import("../../server/ifood/banco.js");
    const linhas = [{ loja_id: 1, merchant_id: "a", merchant_confirmado: true }, { loja_id: 2, merchant_id: "b", merchant_confirmado: false }, { loja_id: 3, merchant_id: "c" }];
    const responder = (dados) => criarBanco({ url: "http://x", service: "s", anon: "a" }, async () => ({ ok: true, text: async () => JSON.stringify(dados) }));
    expect((await responder(linhas).integracoesAtivas()).map((i) => i.loja_id)).toEqual([1]);
    expect(await responder([linhas[1]]).integracaoDoMerchant("b")).toBeNull();
    expect(await responder([linhas[0]]).integracaoDoMerchant("a")).toMatchObject({ loja_id: 1 });
    expect(await responder([]).confirmarMerchant(1, "outro")).toBe(false);
  });
});

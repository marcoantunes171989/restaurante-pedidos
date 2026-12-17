import { describe, expect, it } from "vitest";
import { carregarCuponsDaLoja, criarAcoesCupom, filtrarCuponsDaLoja, mensagemErroCupom } from "./appCupons";

// ── Referência: cópia textual do App.jsx antigo (HEAD 8cf0531e) ─────────────
function antigo(ctx) {
  const { currentUser, canAccess, notify, dbReady, lojaAtual, isSuperAdmin, cupons, cuponsLoja, setCupons, setCuponsErro } = ctx;
  const { inserirCupom, atualizarCupom, excluirCupom, validarCupom, consumirCupom, normalizarRespostaCupom, validarCupomLocal } = ctx.servicos;
  const fetchCupons = ctx.fetchCupons;
  function mensagemErroCupom(e, acaoGenerica) {
    const msg = String(e?.message || e || "");
    if (/duplicate|unique|idx_cupons/i.test(msg)) return "Já existe um cupom com esse código nesta loja.";
    if (/does not exist|schema cache|PGRST20[24]/i.test(msg)) return "RPC de cupons ainda não existe no Supabase. Rode a migration 121 no SQL Editor.";
    if (/not_authenticated/i.test(msg)) return "Sessão expirada — faça login novamente.";
    if (/forbidden/i.test(msg)) return "Você não tem permissão para administrar cupons desta loja.";
    if (/loja_obrigatoria|loja_invalida/i.test(msg)) return "Selecione uma empresa válida antes de continuar.";
    if (/codigo_invalido/i.test(msg)) return "Informe um código de cupom com pelo menos 3 caracteres.";
    if (/percentual_invalido/i.test(msg)) return "O desconto percentual não pode ultrapassar 100%.";
    if (/valor_invalido/i.test(msg)) return "Informe um valor de desconto maior que zero.";
    if (/periodo_invalido/i.test(msg)) return "A data final não pode ser anterior à data inicial.";
    if (/quantidade_total_invalida/i.test(msg)) return "A quantidade disponível não pode ser negativa nem menor que a quantidade já utilizada.";
    if (/cupom_possui_usos/i.test(msg)) return "Este cupom já possui utilizações registradas e não pode ser excluído. Desative o cupom para impedir novos usos.";
    if (/cupom_nao_encontrado/i.test(msg)) return "Cupom não encontrado (pode já ter sido removido).";
    return acaoGenerica + msg;
  }
  function carregar() {
    let cancelado = false;
    if (!dbReady) return undefined;
    (async () => {
      if (lojaAtual == null) {
        if (!cancelado) { setCupons([]); setCuponsErro(""); }
        return;
      }
      try {
        const lista = await fetchCupons(lojaAtual);
        if (!cancelado) { setCupons(lista); setCuponsErro(""); }
      } catch (e) {
        if (!cancelado) { setCupons([]); setCuponsErro(mensagemErroCupom(e, "Erro ao carregar cupons: ")); }
      }
    })();
    return () => { cancelado = true; };
  }
  async function addCupom(dados) {
    if (!canAccess(currentUser, "admin")) {
      const erro = "Usuário sem permissão administrativa.";
      notify("error", erro);
      return { ok: false, erro };
    }
    const codigo = String(dados.codigo || "").trim().toUpperCase();
    if (codigo.length < 3) {
      const erro = "Informe um código com pelo menos 3 caracteres.";
      notify("error", erro);
      return { ok: false, erro };
    }
    if (lojaAtual == null && !isSuperAdmin) {
      const erro = "Selecione a empresa antes de criar o cupom.";
      notify("error", erro);
      return { ok: false, erro };
    }
    const novo = {
      ...dados,
      codigo,
      valor: dados.valor,
      minimoCompra: dados.minimoCompra,
      quantidadeTotal: dados.quantidadeTotal === "" || dados.quantidadeTotal == null ? null : dados.quantidadeTotal,
      lojaId: lojaAtual,
      quantidadeUsada: 0,
      ativo: dados.ativo !== false,
    };
    if (dbReady) {
      try {
        const r = await inserirCupom(novo, lojaAtual);
        setCupons((cur) => [r, ...cur.filter((c) => c.id !== r.id)]);
        notify("success", `Cupom ${r.codigo} criado e salvo no banco.`);
        return { ok: true, cupom: r };
      } catch (e) {
        const erro = mensagemErroCupom(e, "Erro ao criar cupom no banco: ");
        notify("error", erro);
        return { ok: false, erro };
      }
    }
    const local = { ...novo, id: Date.now() };
    setCupons((cur) => [local, ...cur]);
    notify("success", `Cupom ${codigo} criado (modo local — conecte o Supabase para persistir).`);
    return { ok: true, cupom: local, local: true };
  }
  async function editarCupomLoja(id, dados) {
    if (!canAccess(currentUser, "admin")) {
      const erro = "Usuário sem permissão administrativa.";
      notify("error", erro);
      return { ok: false, erro };
    }
    const patch = {
      ...dados,
      codigo: String(dados.codigo || "").trim().toUpperCase(),
      quantidadeTotal: dados.quantidadeTotal === "" || dados.quantidadeTotal == null ? null : dados.quantidadeTotal,
    };
    const prev = cupons.find((c) => c.id === id);
    setCupons((cur) => cur.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    if (dbReady) {
      try {
        await atualizarCupom(id, patch);
      } catch (e) {
        if (prev) setCupons((cur) => cur.map((c) => (c.id === id ? prev : c)));
        const erro = mensagemErroCupom(e, "Erro ao salvar cupom: ");
        notify("error", erro);
        return { ok: false, erro };
      }
    }
    notify("success", "Cupom atualizado.");
    return { ok: true };
  }
  async function toggleCupom(id) {
    if (!canAccess(currentUser, "admin")) {
      const erro = "Usuário sem permissão administrativa.";
      notify("error", erro);
      return { ok: false, erro };
    }
    const c = cupons.find((x) => x.id === id);
    if (!c) return { ok: false, erro: "Cupom não encontrado." };
    const ativo = !c.ativo;
    setCupons((cur) => cur.map((x) => (x.id === id ? { ...x, ativo } : x)));
    if (dbReady) {
      try {
        await atualizarCupom(id, { ...c, ativo });
      } catch (e) {
        setCupons((cur) => cur.map((x) => (x.id === id ? c : x)));
        const erro = mensagemErroCupom(e, "Erro ao alterar status: ");
        notify("error", erro);
        return { ok: false, erro };
      }
    }
    return { ok: true };
  }
  async function removerCupom(id) {
    if (!canAccess(currentUser, "admin")) {
      const erro = "Usuário sem permissão administrativa.";
      notify("error", erro);
      return { ok: false, erro };
    }
    const prev = cupons.find((c) => c.id === id);
    setCupons((cur) => cur.filter((c) => c.id !== id));
    if (dbReady) {
      try {
        await excluirCupom(id);
      } catch (e) {
        if (prev) setCupons((cur) => [prev, ...cur]);
        const erro = mensagemErroCupom(e, "Erro ao excluir cupom: ");
        notify("error", erro);
        return { ok: false, erro };
      }
    }
    notify("success", "Cupom excluído.");
    return { ok: true };
  }
  async function validarCupomCaixa({ codigo, valorConta, canal = "interno" }) {
    const cod = String(codigo || "").trim().toUpperCase();
    const canalConta = canal === "externo" ? "externo" : "interno";
    if (!cod) return { ok: false, status: "vazio", motivo: "Informe o código do cupom." };
    if (dbReady) {
      try {
        const r = await validarCupom({ lojaId: lojaAtual, codigo: cod, valorConta, canal: canalConta });
        return normalizarRespostaCupom(r);
      } catch (e) {
        const local = validarCupomLocal({ cupons: cuponsLoja, codigo: cod, valorConta, canalConta });
        if (local.ok || local.status !== "nao_encontrado") return local;
        return {
          ok: false,
          status: "erro",
          motivo: "Não foi possível validar o cupom: " + (e.message || e),
        };
      }
    }
    return validarCupomLocal({ cupons: cuponsLoja, codigo: cod, valorConta, canalConta });
  }
  async function consumirCupomCaixa(dados) {
    if (!dbReady) {
      setCupons((cur) => cur.map((c) => c.id === dados.cupomId ? { ...c, quantidadeUsada: (c.quantidadeUsada || 0) + 1 } : c));
      return { ok: true };
    }
    try {
      const r = await consumirCupom({ ...dados, lojaId: lojaAtual });
      if (r?.ok) setCupons((cur) => cur.map((c) => c.id === dados.cupomId ? { ...c, quantidadeUsada: (c.quantidadeUsada || 0) + 1 } : c));
      return r;
    } catch (e) { return { ok: false, motivo: "Erro ao registrar o cupom: " + (e.message || e) }; }
  }
  return { addCupom, editarCupomLoja, toggleCupom, removerCupom, validarCupomCaixa, consumirCupomCaixa, carregar, mensagemErroCupom };
}

// ── Harness ─────────────────────────────────────────────────────────────────
const ERROS = [
  new Error("duplicate key value violates unique constraint"),
  new Error("function does not exist"),
  new Error("not_authenticated"),
  new Error("forbidden"),
  new Error("loja_invalida"),
  new Error("codigo_invalido"),
  new Error("percentual_invalido"),
  new Error("valor_invalido"),
  new Error("periodo_invalido"),
  new Error("quantidade_total_invalida"),
  new Error("cupom_possui_usos"),
  new Error("cupom_nao_encontrado"),
  new Error("algo inesperado"),
  "texto solto",
  null,
  undefined,
  { code: "PGRST202" },
];
const LISTAS = [
  [],
  [{ id: 1, codigo: "A", ativo: true, lojaId: 7, quantidadeUsada: 2 }],
  [{ id: 1, codigo: "A", ativo: false, lojaId: 7 }, { id: 2, codigo: "B", ativo: true, lojaId: 8 }, { id: 3, codigo: "C", ativo: true, lojaId: null }],
];

// Roda `fazer(acoes)` com ctx de registro; devolve retorno + log de efeitos.
async function rodar(fabrica, cenario, fazer) {
  const log = [];
  let estado = cenario.cupons;
  const servico = (nome, resp) => async (...args) => {
    log.push([nome, JSON.parse(JSON.stringify(args))]);
    if (resp.erro !== undefined) throw resp.erro;
    return resp.valor;
  };
  const ctx = {
    currentUser: { id: 1 },
    canAccess: (u, id) => { log.push(["canAccess", u, id]); return cenario.permitido; },
    notify: (...a) => { log.push(["notify", ...a]); },
    dbReady: cenario.dbReady,
    lojaAtual: cenario.lojaAtual,
    isSuperAdmin: cenario.isSuperAdmin,
    cupons: cenario.cupons,
    cuponsLoja: filtrarCuponsDaLoja(cenario.cupons, cenario.lojaAtual),
    setCupons: (fn) => { estado = typeof fn === "function" ? fn(estado) : fn; log.push(["setCupons", JSON.parse(JSON.stringify(estado))]); },
    setCuponsErro: (m) => log.push(["setCuponsErro", m]),
    fetchCupons: servico("fetchCupons", cenario.fetch),
    servicos: {
      inserirCupom: servico("inserirCupom", cenario.servico),
      atualizarCupom: servico("atualizarCupom", cenario.servico),
      excluirCupom: servico("excluirCupom", cenario.servico),
      validarCupom: servico("validarCupom", cenario.servico),
      consumirCupom: servico("consumirCupom", cenario.servico),
      normalizarRespostaCupom: (r) => { log.push(["normalizar", r]); return { ok: !!r?.ok, norm: true }; },
      validarCupomLocal: (a) => {
        log.push(["validarLocal", JSON.parse(JSON.stringify(a))]);
        return cenario.local;
      },
    },
  };
  const acoes = fabrica(ctx);
  const dateNow = Date.now;
  Date.now = () => 1234;
  try {
    let ret;
    try { ret = { v: await fazer(acoes) }; } catch (e) { ret = { lancou: String(e?.message ?? e) }; }
    return { ret, log, estado };
  } finally { Date.now = dateNow; }
}

function cenarios() {
  const out = [];
  const servicos = [{ valor: { id: 99, codigo: "NOVO", ok: true } }, { valor: { ok: false } }, { valor: undefined }, ...ERROS.map((erro) => ({ erro }))];
  for (const permitido of [true, false])
    for (const dbReady of [true, false])
      for (const lojaAtual of [null, 7])
        for (const isSuperAdmin of [true, false])
          for (const cupons of LISTAS)
            for (const servico of servicos)
              out.push({ permitido, dbReady, lojaAtual, isSuperAdmin, cupons, servico, fetch: { valor: cupons }, local: { ok: false, status: "nao_encontrado" } });
  return out;
}

async function comparar(chamada, extra = [{}]) {
  let n = 0;
  for (const c of cenarios()) {
    for (const e of extra) {
      const cen = { ...c, ...e };
      const velho = await rodar(antigo, cen, chamada);
      const novo = await rodar(criarAcoesCupom, cen, chamada);
      expect(novo).toEqual(velho);
      n += 1;
    }
  }
  expect(n).toBeGreaterThan(500);
}

describe("appCupons — equivalência com o App.jsx antigo", () => {
  const dadosAdd = [
    { codigo: " verao10 ", valor: 10, minimoCompra: 5, quantidadeTotal: "", ativo: false },
    { codigo: "ab" },
    {},
    { codigo: "promo", quantidadeTotal: 20, valor: 3 },
    { codigo: "zzz", quantidadeTotal: 0 },
  ];
  it("addCupom", async () => {
    for (const d of dadosAdd) await comparar((a) => a.addCupom(d));
  });
  it("editarCupomLoja", async () => {
    for (const id of [1, 2, 404]) for (const d of [{ codigo: " x1 ", quantidadeTotal: "" }, { quantidadeTotal: 5 }, {}]) await comparar((a) => a.editarCupomLoja(id, d));
  });
  it("toggleCupom", async () => {
    for (const id of [1, 2, 3, 404]) await comparar((a) => a.toggleCupom(id));
  });
  it("removerCupom", async () => {
    for (const id of [1, 3, 404]) await comparar((a) => a.removerCupom(id));
  });
  it("validarCupomCaixa", async () => {
    const locais = [
      { ok: false, status: "nao_encontrado" }, { ok: true, status: "ok" }, { ok: false, status: "expirado" },
    ];
    for (const args of [{ codigo: "" }, { codigo: " a ", valorConta: 50 }, { codigo: "b", canal: "externo" }, { codigo: "c", canal: "outro", valorConta: 1 }, {}]) {
      await comparar((a) => a.validarCupomCaixa(args), locais.map((local) => ({ local })));
    }
  });
  it("consumirCupomCaixa", async () => {
    for (const d of [{ cupomId: 1, valor: 3 }, { cupomId: 2 }, { cupomId: 404 }]) await comparar((a) => a.consumirCupomCaixa(d));
  });
  it("carga por loja (efeito)", async () => {
    for (const c of cenarios()) {
      const execs = [];
      for (const f of [carregarAntigo, carregarComNovo]) {
        const r = await rodar((ctx) => ({ f: () => f(ctx) }), c, async (a) => { const limp = a.f(); await new Promise((res) => setTimeout(res, 0)); return typeof limp; });
        execs.push(r);
      }
      expect(execs[1]).toEqual(execs[0]);
    }
  }, 60000);
  it("carga cancelada antes de resolver não grava nada", async () => {
    for (const f of [carregarAntigo, carregarComNovo]) {
      const log = [];
      const ctx = {
        dbReady: true, lojaAtual: 7, fetchCupons: async () => [{ id: 1 }],
        setCupons: (v) => log.push(["c", v]), setCuponsErro: (v) => log.push(["e", v]),
      };
      const limpar = f(ctx);
      limpar();
      await new Promise((res) => setTimeout(res, 0));
      expect(log).toEqual([]);
    }
  });
  it("mensagemErroCupom e filtro", () => {
    for (const e of ERROS) for (const g of ["Erro: ", ""]) {
      const velho = antigo({ servicos: {}, ...{} }).mensagemErroCupom(e, g);
      expect(mensagemErroCupom(e, g)).toBe(velho);
    }
    const lista = LISTAS[2];
    for (const loja of [null, 7, 8, 9]) {
      expect(filtrarCuponsDaLoja(lista, loja)).toEqual(lista.filter((c) => c.lojaId == null || loja == null || c.lojaId === loja));
    }
  });
});

function carregarComNovo(ctx) {
  return carregarCuponsDaLoja({
    dbReady: ctx.dbReady, lojaAtual: ctx.lojaAtual, fetchCupons: ctx.fetchCupons, setCupons: ctx.setCupons, setCuponsErro: ctx.setCuponsErro,
  });
}

function carregarAntigo(ctx) {
  return antigo({ servicos: {}, ...ctx }).carregar();
}

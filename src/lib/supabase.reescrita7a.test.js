// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Caracterização da reescrita de supabase.js (parte 7A). Cada cenário roda com
// um cliente Supabase falso que registra toda chamada (RPC/tabela, parâmetros
// exatos, ordem) e devolve respostas roteirizadas; o resultado (chamadas,
// retorno, erro lançado, callbacks do Realtime) vira um hash por família de
// cenários e é conferido contra o arquivo .golden.json, gravado a partir do
// código ANTERIOR à reescrita (commit 787797ba, supabase.js de antes da 7A).
//
// Para regravar/auditar contra o código antigo: salve o supabase.js do commit
// 787797ba em src/lib/__supabaseAntigo.tmp.js e rode com GRAVAR_GOLDEN=1
// (grava o golden a partir do antigo); sem a variável, roda o módulo atual.
const GRAVAR = !!globalThis.process?.env?.GRAVAR_GOLDEN;
const GOLDEN = "src/lib/supabase.reescrita7a.golden.json"; // relativo à raiz do projeto (cwd do vitest)
const acumulado = {};

const ctxAtual = () => globalThis.__ctx;
const ser = (v) => JSON.stringify(v, (_, x) => (typeof x === "function" ? "[fn]" : x === undefined ? "[undef]" : x));

function criarProxy(caminho) {
  return new Proxy(function () {}, {
    get(_, prop) {
      if (prop === "then") {
        const ctx = ctxAtual();
        const chave = caminho.join(".");
        return (res, rej) => {
          ctx.trace.push("await " + chave);
          ctx.n[chave] = (ctx.n[chave] || 0) + 1;
          let r;
          try { r = ctx.roteiro(chave, ctx.n[chave]); } catch (e) { return Promise.reject(e).then(res, rej); }
          return Promise.resolve(r).then(res, rej);
        };
      }
      if (typeof prop === "symbol") return undefined;
      return criarProxy([...caminho, String(prop)]);
    },
    apply(_, __, args) {
      const ctx = ctxAtual();
      const ult = caminho[caminho.length - 1] + "(" + args.map(ser).join(",") + ")";
      const novo = [...caminho.slice(0, -1), ult];
      args.forEach((a) => { if (typeof a === "function") ctx.fns.push(a); });
      ctx.trace.push("call " + novo.join("."));
      return criarProxy(novo);
    },
  });
}

vi.mock("@supabase/supabase-js", () => ({ createClient: () => globalThis.__raiz }));
globalThis.__raiz = criarProxy([]);

let antigo, novo;
beforeAll(async () => {
  vi.spyOn(Math, "random").mockReturnValue(0.123456);
  const caminhoAntigo = "./__supabase" + "Antigo.tmp.js"; // só existe ao regravar o golden
  if (GRAVAR) antigo = await import(/* @vite-ignore */ caminhoAntigo);
  else novo = await import("./supabase.js");
});
afterAll(() => { delete globalThis.__ctx; });

async function executar(mod, cen) {
  const ctx = { trace: [], fns: [], n: {}, roteiro: cen.roteiro, mudancas: [] };
  globalThis.__ctx = ctx;
  const fetchOrig = globalThis.fetch;
  globalThis.fetch = (url, init) => {
    ctx.trace.push("fetch " + url + " " + (init?.body ?? ""));
    ctx.n.fetch = (ctx.n.fetch || 0) + 1;
    if (!cen.fetch) return Promise.reject(new TypeError("sem fetch"));
    return Promise.resolve().then(() => cen.fetch(url, ctx.n.fetch));
  };
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-02T03:04:05.000Z"));
  let saida;
  try {
    const p = (async () => cen.chamar(mod, (...a) => ctx.mudancas.push(ser(a))))();
    const final = p.then((v) => ({ ok: v }), (e) => ({ erro: e?.message, code: e?.code, status: e?.status, nome: e?.name }));
    await vi.advanceTimersByTimeAsync(0);
    for (let i = 0; i < 12; i++) await vi.advanceTimersByTimeAsync(700);
    saida = await final;
    if (cen.depois) {
      // Realtime: dispara os callbacks capturados (eventos e SUBSCRIBED) e o cancelamento.
      const cancelar = saida.ok;
      for (const fn of [...ctx.fns]) { try { fn("SUBSCRIBED"); } catch (e) { ctx.trace.push("fn-erro " + e.message); } }
      for (let i = 0; i < 6; i++) await vi.advanceTimersByTimeAsync(700);
      if (typeof cancelar === "function") cancelar();
      saida = { ok: "escuta" };
    }
  } finally {
    vi.useRealTimers();
    globalThis.fetch = fetchOrig;
  }
  return { trace: ctx.trace, mudancas: ctx.mudancas, saida: JSON.parse(ser(saida)) };
}

async function comparar(cen) {
  const r = await executar(GRAVAR ? antigo : novo, cen);
  const grupo = cen.nome.split(" ")[0];
  const h = (acumulado[grupo] ??= { n: 0, hash: createHash("sha1") });
  h.n += 1;
  h.hash.update(cen.nome + "\n" + ser(r) + "\n");
  return r;
}


// ── Respostas-modelo ───────────────────────────────────────────────────────
const LINHA = {
  id: 7, nome: "Ana", email: "a@x.com", usuario: "ana", perfil: "Admin", ativo: true, ids_acesso: [1, 2],
  loja_id: 3, cargo_id: 4, super_admin: false, permissoes_acoes: { x: 1 }, prefixo: "p", plano: "free",
  codigo: "C1", descricao: "d", tipo: "valor", valor: "10", minimo_compra: "5", quantidade_total: "9",
  quantidade_usada: 1, canal: "xx", hora_inicio: "08:00:00", hora_fim: null, ordem: 2, destino: "d1",
  impressora_nome: "imp", impressora_destino: "dest", impressao_auto: false, imprime_nfce: true,
  telefone: "11", criado_em: "2026-01-01", status: "pendente", itens: [1],
};
const SAIDAS = {
  erro: () => ({ data: null, error: { message: "boom", code: "X" } }),
  erroTabela: () => ({ data: null, error: { message: 'relation "x" does not exist' } }),
  erroColuna: () => ({ data: null, error: { message: "column impressora_id does not exist" } }),
  vazio: () => ({ data: [], error: null }),
  linhas: () => ({ data: [LINHA, { ...LINHA, id: 8, loja_id: 9, ativo: false }], error: null }),
  nulo: () => ({ data: null, error: null }),
  lanca: () => { throw new Error("rede"); },
  texto: () => ({ data: "x", error: null }),
};
const nomesSaida = Object.keys(SAIDAS);

describe("lerRpcOuSelect / listarRpcComFallback / fetch*", () => {
  const lojasNum = [null, 3, "9"];
  const casos = [];
  const fetchers = [
    ["fetchProdutos", (m) => m.fetchProdutos()],
    ["fetchFormasPagamento", (m) => m.fetchFormasPagamento()],
    ["fetchComandas", (m) => m.fetchComandas()],
    ["fetchClientes", (m) => m.fetchClientes()],
    ["fetchCargos", (m) => m.fetchCargos()],
    ["fetchUsuarios", (m) => m.fetchUsuarios()],
    ["fetchLojas", (m) => m.fetchLojas()],
    ["fetchPedidos", (m) => m.fetchPedidos()],
    ["fetchSetoresCozinha()", (m) => m.fetchSetoresCozinha()],
    ...lojasNum.slice(1).map((l) => [`fetchSetoresCozinha(${l})`, (m) => m.fetchSetoresCozinha(l)]),
  ];
  for (const [nome, chamar] of fetchers) {
    for (const r of nomesSaida) {
      for (const s of nomesSaida) {
        casos.push({
          nome: `${nome} rpc=${r} select=${s}`,
          chamar,
          roteiro: (k) => (k.startsWith("rpc(") ? SAIDAS[r]() : SAIDAS[s]()),
        });
      }
    }
  }
  it("antigo == novo", async () => {
    for (const c of casos) await comparar(c);
    expect(casos.length).toBeGreaterThan(500);
  }, 120000);
});

describe("cupons", () => {
  const entradas = [
    {}, { codigo: " abc ", tipo: "valor", valor: "1.234,50", minimoCompra: "10,5", quantidadeTotal: "7", horaInicio: "9:05", horaFim: "25:99:99", canal: "externo" },
    { codigo: "x", quantidadeTotal: "", ativo: false, canal: "nada", horaInicio: "abc", horaFim: " 08:30 " },
    { codigo: "y", quantidadeTotal: "abc", tipo: "percentual", valor: 15, inicioEm: "2026-01-01", fimEm: "2026-02-01", horaInicio: "23:59:59", horaFim: "7:3" },
    { codigo: "z", quantidadeTotal: -4, canal: "interno", horaInicio: "", horaFim: null, lojaId: 11, descricao: "dd" },
    { codigo: "w", quantidadeTotal: 0, canal: "ambos", horaInicio: "00:00", horaFim: "12:7", valor: "abc" },
  ];
  const saidasCupom = ["erro", "nulo", "lanca"].map((s) => [s, SAIDAS[s]])
    .concat([["linha", () => ({ data: LINHA, error: null })], ["canalOk", () => ({ data: { ...LINHA, canal: "externo", hora_inicio: "7:3", hora_fim: 123 }, error: null })],
      ["objeto", () => ({ data: { ok: true, x: 1 }, error: null })]]);
  it("antigo == novo", async () => {
    let n = 0;
    for (const [sn, s] of saidasCupom) {
      for (const e of entradas) {
        for (const lj of [undefined, 5]) {
          await comparar({ nome: `inserir ${sn}`, roteiro: () => s(), chamar: (m) => m.inserirCupom(e, lj) });
          await comparar({ nome: `atualizar ${sn}`, roteiro: () => s(), chamar: (m) => m.atualizarCupom(4, e) });
          n += 2;
        }
        for (const canal of [undefined, "externo", "interno", "x", null]) {
          await comparar({ nome: `validar ${sn}`, roteiro: () => s(), chamar: (m) => m.validarCupom({ lojaId: lj0(e), codigo: e.codigo, valorConta: e.valor, canal }) });
          await comparar({ nome: `consumir ${sn}`, roteiro: () => s(), chamar: (m) => m.consumirCupom({ cupomId: 3, lojaId: 2, valorConta: e.valor, valorDesconto: e.minimoCompra, mesa: "5", comandas: ["1"], clienteTelefone: "11", canal }) });
          n += 2;
        }
      }
      await comparar({ nome: "excluir " + sn, roteiro: () => s(), chamar: (m) => m.excluirCupom(9) });
      await comparar({ nome: "validar vazio", roteiro: () => s(), chamar: (m) => m.validarCupom({ codigo: "a" }) });
      await comparar({ nome: "consumir vazio", roteiro: () => s(), chamar: (m) => m.consumirCupom({ cupomId: 1 }) });
    }
    expect(n).toBeGreaterThan(100);
  }, 120000);
  const lj0 = (e) => e.lojaId ?? null;
});

describe("setores, impressoras e fila da cozinha (escrita)", () => {
  const sb = (s) => () => SAIDAS[s]();
  const patches = [
    {}, { nome: "A" }, { descricao: "", ativo: false }, { ordem: null, impressoraNome: "", impressoraDestino: "x", impressaoAuto: false },
    { nome: "N", descricao: "d", ativo: undefined, ordem: 0, impressoraNome: "i", impressoraDestino: null, impressaoAuto: undefined },
    { tipo: "rede", destino: " d ", observacao: "", imprimeNfce: true, imprimeNfe: 1, imprimeVendaBalcao: false, imprimeComprovante: "x" },
    { tipo: "zzz", nome: "  n ", ativo: 0, ordem: undefined, observacao: "o", impressaoAuto: null },
  ];
  const impr = [
    {}, { lojaId: 1, nome: " X ", destino: " \\\\pc\\imp ", tipo: "rede", observacao: "o", impressaoAuto: false, ativo: false, ordem: 3, imprimeNfce: true, imprimeNfe: true, imprimeVendaBalcao: true, imprimeComprovante: true },
    { nome: "Y", tipo: "outro", imprimeNfce: "true", imprimeNfe: 1 },
  ];
  it("antigo == novo", async () => {
    for (const s of ["erro", "nulo", "lanca", "linhas"]) {
      const r = () => ({ data: LINHA, error: s === "erro" ? { message: "boom" } : null });
      for (const p of patches) {
        await comparar({ nome: "setor atualizar", roteiro: s === "linhas" ? sb("nulo") : r, chamar: (m) => m.atualizarSetorCozinha(5, p) });
        await comparar({ nome: "impressora atualizar", roteiro: s === "linhas" ? sb("nulo") : r, chamar: (m) => m.atualizarImpressora(5, p) });
        await comparar({ nome: "impressao atualizar", roteiro: s === "linhas" ? sb("nulo") : r, chamar: (m) => m.atualizarImpressaoCozinha(5, p) });
      }
      for (const i of impr) {
        await comparar({ nome: "impressora inserir", roteiro: s === "linhas" ? () => ({ data: LINHA, error: null }) : r, chamar: (m) => m.inserirImpressora(i) });
        await comparar({ nome: "setor inserir", roteiro: r, chamar: (m) => m.inserirSetorCozinha({ lojaId: 2, nome: "S", descricao: "", ordem: 0, ativo: false, impressoraNome: "", impressoraDestino: "d", impressaoAuto: false, ...i }) });
      }
      await comparar({ nome: "impressora atualizar sem arg", roteiro: r, chamar: (m) => m.atualizarImpressora(1) });
      await comparar({ nome: "setor atualizar sem arg", roteiro: r, chamar: (m) => m.atualizarSetorCozinha(1) });
    }
    const imps = [
      { status: "impresso" }, { status: "reimpresso", impressoEmISO: "2026-05-05", erroMsg: "x", tentativas: 3, precisaIntervencao: true },
      { status: "erro", erroMsg: "", tentativas: 0, precisaIntervencao: 0, impressoEmISO: null }, { impressoEmISO: "x" },
    ];
    for (const p of imps) await comparar({ nome: "impressao " + ser(p), roteiro: sb("nulo"), chamar: (m) => m.atualizarImpressaoCozinha(1, p) });
  }, 120000);

  it("fetch impressoras/impressões e inserir impressões", async () => {
    for (const s of nomesSaida) {
      for (const lj of [null, 4]) {
        await comparar({ nome: "fetchImpressoras " + s, roteiro: sb(s), chamar: (m) => m.fetchImpressoras(lj) });
        await comparar({ nome: "fetchImpressoes " + s, roteiro: sb(s), chamar: (m) => m.fetchImpressoesCozinha(lj, { status: lj ? "pendente" : null, limite: lj ? 5 : undefined }) });
      }
      await comparar({ nome: "fetchImpressoes default " + s, roteiro: sb(s), chamar: (m) => m.fetchImpressoesCozinha() });
      for (const s2 of nomesSaida) {
        const fila = [{ lojaId: 1, pedidoId: 9, setorNome: "c", impressoraId: 3, impressaoAuto: false, itens: [1], status: "x", tentativas: 2, precisaIntervencao: 1 }, {}];
        await comparar({ nome: `inserirImpressoes ${s}/${s2}`, roteiro: (k, n) => (n === 1 ? SAIDAS[s]() : SAIDAS[s2]()), chamar: (m) => m.inserirImpressoesCozinha(fila) });
      }
    }
    await comparar({ nome: "inserirImpressoes vazio", roteiro: sb("erro"), chamar: (m) => m.inserirImpressoesCozinha([]) });
    await comparar({ nome: "inserirImpressoes default", roteiro: sb("erro"), chamar: (m) => m.inserirImpressoesCozinha() });
  }, 120000);
});

describe("escutar* (Realtime)", () => {
  const escutas = [
    ["produtos", (m, f) => m.escutarProdutos(f)], ["setores", (m, f) => m.escutarSetoresCozinha(f)],
    ["formas", (m, f) => m.escutarFormasPagamento(f)], ["comandas", (m, f) => m.escutarComandas(f)],
    ["cargos", (m, f) => m.escutarCargos(f)], ["usuarios", (m, f) => m.escutarUsuarios(f)],
    ["clientes", (m, f) => m.escutarClientes(f)], ["impressoras", (m, f) => m.escutarImpressoras(f, 4)],
    ["impressoes", (m, f) => m.escutarImpressoesCozinha(f, 4)],
    ["impressoras sem loja", (m, f) => m.escutarImpressoras(f)],
  ];
  it("antigo == novo", async () => {
    for (const [nome, chamar] of escutas) {
      for (const s of nomesSaida) {
        await comparar({ nome: `${nome} ${s}`, roteiro: (k) => (k.startsWith("channel") || k.startsWith("removeChannel") ? undefined : SAIDAS[s]()), chamar, depois: true });
      }
    }
  }, 120000);
});

describe("usuários e login", () => {
  const respFetch = {
    rejeita: () => { throw new TypeError("rede"); },
    html: () => ({ ok: false, status: 404, headers: { get: () => "text/html" }, json: async () => { throw new Error("x"); } }),
    html500: () => ({ ok: false, status: 500, headers: { get: () => "text/html" } }),
    html401: () => ({ ok: false, status: 401, headers: { get: () => "text/html" } }),
    semHeader: () => ({ ok: true, status: 200, headers: { get: () => null } }),
    jsonOk: () => ({ ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => ({ ok: true, authAlinhado: 1, usuario: LINHA }) }),
    jsonOkSem: () => ({ ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => ({ ok: true }) }),
    jsonErro: () => ({ ok: false, status: 400, headers: { get: () => "application/json" }, json: async () => ({ error: "ruim", code: "C1" }) }),
    jsonErro2: () => ({ ok: false, status: 500, headers: { get: () => "application/json" }, json: async () => ({ erro: "ruim2" }) }),
    jsonErro3: () => ({ ok: false, status: 502, headers: { get: () => "application/json" }, json: async () => ({ x: 1, error: "" }) }),
    json200Erro: () => ({ ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => ({ error: "e200" }) }),
    jsonTooMany: () => ({ ok: false, status: 429, headers: { get: () => "application/json" }, json: async () => ({ code: "TOO_MANY_ATTEMPTS" }) }),
    jsonInvalid: () => ({ ok: false, status: 400, headers: { get: () => "application/json" }, json: async () => ({ code: "INVALID_CREDENTIALS", error: "msg" }) }),
    json401: () => ({ ok: false, status: 401, headers: { get: () => "application/json" }, json: async () => ({}) }),
    jsonInativo: () => ({ ok: false, status: 400, headers: { get: () => "application/json" }, json: async () => ({ code: "INACTIVE" }) }),
    json403: () => ({ ok: false, status: 403, headers: { get: () => "application/json" }, json: async () => ({ error: "bloqueado" }) }),
    jsonQuebrado: () => ({ ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => { throw new Error("json"); } }),
    jsonNulo: () => ({ ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => null }),
  };
  const nomesFetch = Object.keys(respFetch);
  const rpcLogin = {
    erro: () => ({ data: null, error: { message: "f" } }),
    ok: () => ({ data: { ok: true, usuario: LINHA }, error: null }),
    okSem: () => ({ data: { ok: true }, error: null }),
    inativo: () => ({ data: { ok: false, code: "INACTIVE" }, error: null }),
    invalido: () => ({ data: { ok: false, code: "INVALID_CREDENTIALS" }, error: null }),
    falso: () => ({ data: { ok: false }, error: null }),
    outro: () => ({ data: { ok: undefined, code: "Z" }, error: null }),
    texto: () => ({ data: "x", error: null }),
    nulo: () => ({ data: null, error: null }),
    lanca: () => { throw new Error("rpc"); },
    lancaCode: () => { throw Object.assign(new Error("rpc"), { code: "INACTIVE" }); },
  };

  it("validarLoginNoBanco", async () => {
    const entradas = [[" A@B.com ", "123456"], ["", "x"], ["a@b.com", ""], [null, null], ["a@b.com", 123456], [undefined, "s"]];
    for (const [e, s] of entradas) {
      for (const rn of Object.keys(rpcLogin)) {
        for (const fn of nomesFetch) {
          await comparar({
            nome: `login ${e}/${s} ${rn}/${fn}`,
            roteiro: () => rpcLogin[rn](),
            fetch: respFetch[fn],
            chamar: (m) => m.validarLoginNoBanco(e, s),
          });
        }
      }
    }
    await comparar({ nome: "garantir", roteiro: () => rpcLogin.ok(), chamar: (m) => m.garantirLoginNoBanco("a@b.com", "x") });
  }, 180000);

  const rpcUsuario = {
    erro: () => ({ data: null, error: { message: "f" } }),
    ok: () => ({ data: { ok: true, usuario: { ...LINHA, ids_acesso: [] } }, error: null }),
    falha: () => ({ data: { ok: false, error: "nao", code: "SAVE_FAILED" }, error: null }),
    falhaSem: () => ({ data: { ok: false }, error: null }),
    nulo: () => ({ data: null, error: null }),
    ausente: () => { throw Object.assign(new Error("function does not exist"), { code: "PGRST202" }); },
    ausente404: () => { throw Object.assign(new Error("404 Not Found"), { code: "X" }); },
    auth: () => { throw Object.assign(new Error("auth"), { code: "AUTH_REQUIRED" }); },
    outroCodigo: () => { throw Object.assign(new Error("qualquer"), { code: "42501" }); },
    semCodigo: () => { throw new Error("sem codigo"); },
  };
  const camposApp = [
    { email: "a@b.com", password: "123456", name: "Ana", role: "Admin", active: true, accessIds: [1], lojaId: 3, cargoId: 4, permissoesAcoes: { a: 1 } },
    { email: "a@b.com", senha: 99, nome: "Bia", perfil: "Op", ativo: false, ids_acesso: [2], loja_id: 5, cargo_id: "", permissoes_acoes: {} },
    { emailAnterior: "old@b.com" }, {}, { name: "", nome: "N", role: null, perfil: "", active: "x", ativo: 1, accessIds: "x", lojaId: 0, cargoId: 0 },
    { email: "c@d.com", password: "", senha: "s", ativo: true },
  ];

  it("persistirUsuarioCampos", async () => {
    const creds = [null, { email: " A@A.com ", password: "pw" }, { email: "a@a.com" }, { email: "a@a.com", password: 12 }];
    const apis = ["rejeita", "html", "jsonOk", "jsonOkSem", "jsonErro", "json403", "jsonQuebrado"];
    for (const c of camposApp) {
      for (const cr of creds) {
        for (const r1 of Object.keys(rpcUsuario)) {
          for (const api of apis) {
            for (const r3 of ["erro", "ok", "falha", "ausente", "auth", "semCodigo", "nulo"]) {
              await comparar({
                nome: `persistir ${ser(c)} ${ser(cr)} ${r1}/${api}/${r3}`,
                roteiro: (k) => {
                  if (k.startsWith("rpc(\"app_admin_salvar_usuario\"")) return rpcUsuario[r1]();
                  if (k.startsWith("rpc(\"app_salvar_usuario\"")) return rpcUsuario[r3]();
                  if (k === "auth.getSession()") return { data: { session: { access_token: "tok" } } };
                  if (k.startsWith("rpc(\"app_usuario_sessao\"")) return { data: [LINHA], error: null };
                  if (k.startsWith("functions.invoke")) return { data: null, error: { message: "Failed to send" } };
                  if (k.includes("maybeSingle")) return { data: LINHA, error: null };
                  return { data: null, error: null };
                },
                fetch: respFetch[api],
                chamar: (m) => m.persistirUsuarioCampos(3, c, cr),
              });
            }
          }
        }
      }
    }
    await comparar({ nome: "persistir sem id", roteiro: () => ({}), chamar: (m) => m.persistirUsuarioCampos(null, {}) });
  }, 600000);

  it("persistirUsuarioCampos: update direto", async () => {
    const finais = {
      ok: () => ({ data: LINHA, error: null }),
      erro: () => ({ data: null, error: { message: "e" } }),
      vazio: () => ({ data: null, error: null }),
      colunaAusente: (n) => (n === 1 ? { data: null, error: { message: "column permissoes_acoes does not exist" } } : { data: LINHA, error: null }),
    };
    for (const c of camposApp) {
      for (const f of Object.keys(finais)) {
        await comparar({
          nome: `update ${ser(c)} ${f}`,
          roteiro: (k, n) => {
            if (k.startsWith("rpc(")) return { data: null, error: { message: "x" } };
            if (k === "auth.getSession()") return { data: { session: null } };
            if (k.includes("maybeSingle")) return finais[f](n);
            return finais[f](n);
          },
          fetch: respFetch.rejeita,
          chamar: (m) => m.persistirUsuarioCampos(3, c, null),
        });
      }
    }
  }, 120000);

  it("criarUsuarioNoBanco", async () => {
    const novos = [
      { name: "Ana", email: " A@b.com ", password: "123456", role: "Admin", active: false, accessIds: [1], lojaId: 3, cargoId: 4, permissoesAcoes: { a: 1 } },
      { nome: "B", email: "b@b.com", senha: "123456", perfil: "P", ids_acesso: [2], loja_id: 1, cargo_id: 2, permissoes_acoes: { x: 1 } },
      { email: "c@c.com", password: "12345" }, { email: "d@d.com" }, { email: "e@e.com", senha: "abcdef" },
    ];
    const creds = [null, { email: "a@a.com", password: "pw" }, { email: "", password: "pw" }];
    for (const nu of novos) {
      for (const cr of creds) {
        for (const r1 of Object.keys(rpcUsuario)) {
          for (const r2 of Object.keys(rpcUsuario)) {
            for (const ins of ["ok", "erro"]) {
              await comparar({
                nome: `criar ${ser(nu)} ${ser(cr)} ${r1}/${r2}/${ins}`,
                roteiro: (k) => {
                  if (k.startsWith("rpc(\"app_admin_criar_usuario\"")) return rpcUsuario[r1]();
                  if (k.startsWith("rpc(\"app_criar_usuario\"")) return rpcUsuario[r2]();
                  return ins === "ok" ? { data: LINHA, error: null } : { data: null, error: { message: "ins" } };
                },
                chamar: (m) => m.criarUsuarioNoBanco(nu, cr),
              });
            }
          }
        }
      }
    }
  }, 600000);

  it("fetchUsuarioPorEmail e sessão", async () => {
    for (const e of [" A@b.com ", "", null, undefined]) {
      for (const r of ["erro", "linhas", "vazio", "nulo", "lanca", "texto"]) {
        for (const s of ["erro", "linhas", "nulo", "lanca"]) {
          await comparar({
            nome: `porEmail ${e} ${r}/${s}`,
            roteiro: (k) => (k.startsWith("rpc(") ? SAIDAS[r]() : (s === "linhas" ? { data: LINHA, error: null } : SAIDAS[s]())),
            chamar: (m) => m.fetchUsuarioPorEmail(e),
          });
        }
      }
    }
    const sess = {
      sempre: () => ({ data: { session: { access_token: "t" } } }),
      nunca: () => ({ data: { session: null } }),
      depois: (n) => ({ data: { session: n >= 4 ? { access_token: "t" } : null } }),
      semData: () => ({}),
      lanca: () => { throw new Error("x"); },
      nuloTotal: () => undefined,
    };
    for (const sn of Object.keys(sess)) {
      for (const t of [undefined, 0, 100, 2500]) {
        await comparar({ nome: `aguardar ${sn} ${t}`, roteiro: (k, n) => sess[sn](n), chamar: (m) => m.aguardarSessao(t) });
      }
    }
  }, 120000);

  it("gerenciarUsuarioAuth, signUp e sincronização", async () => {
    const entradas = [
      { acao: "criar", email: " A@b.com ", usuario: " u ", senha: 123, nome: "N", lojaId: 2, emailAnterior: " O@o.com ", perfil: "P", cargoId: 3, ativo: true, idsAcesso: [1], permissoesAcoes: { a: 1 }, usuarioId: 5, persistirPerfil: false },
      { acao: "x" }, { acao: "y", email: null, usuario: "", ativo: "s", idsAcesso: "s", permissoesAcoes: null },
    ];
    const invoke = {
      erroEnvio: () => ({ data: null, error: { message: "Failed to send a request" } }),
      erro404: () => ({ data: null, error: { message: "Function not found 404" } }),
      erroOutro: () => ({ data: null, error: { message: "Falha especifica" } }),
      erroSemMsg: () => ({ data: null, error: {} }),
      erroNaoString: () => ({ data: null, error: { message: 7 } }),
      dadosErro: () => ({ data: { error: "dados" }, error: null }),
      dadosOk: () => ({ data: { ok: true }, error: null }),
      nulo: () => ({ data: null, error: null }),
    };
    for (const en of entradas) {
      for (const fn of nomesFetch) {
        for (const iv of Object.keys(invoke)) {
          for (const sessao of [true, false]) {
            await comparar({
              nome: `gerenciar ${ser(en)} ${fn}/${iv}/${sessao}`,
              roteiro: (k) => (k === "auth.getSession()" ? { data: { session: sessao ? { access_token: "tok" } : null } } : invoke[iv]()),
              fetch: respFetch[fn],
              chamar: (m) => m.gerenciarUsuarioAuth(en),
            });
          }
        }
      }
    }
    // Hostname não-local (mensagem diferente)
    const origWin = globalThis.window;
    vi.stubGlobal("window", { location: { hostname: "app.exemplo.com" } });
    try {
      for (const fn of ["rejeita", "html", "html500"]) {
        await comparar({
          nome: "gerenciar remoto " + fn,
          roteiro: (k) => (k === "auth.getSession()" ? { data: { session: { access_token: "tok" } } } : invoke.erroEnvio()),
          fetch: respFetch[fn],
          chamar: (m) => m.gerenciarUsuarioAuth({ acao: "criar" }),
        });
      }
    } finally { vi.stubGlobal("window", origWin); }

    const signUps = {
      ok: () => ({ data: { user: { id: "u1", identities: [1] } }, error: null }),
      jaExiste: () => ({ data: null, error: { message: "User already registered" } }),
      erro: () => ({ data: null, error: { message: "outro" } }),
      erroSemMsg: () => ({ data: null, error: {} }),
      nulo: () => ({ data: null, error: null }),
    };
    const sessoes = [{ access_token: "a", refresh_token: "r" }, { access_token: "a" }, null, {}];
    for (const [e, s, nome] of [["a@b.com", "123456", "N"], [" ", "x", null], ["a@b.com", "", "N"], ["a@b.com", "123", "N"]]) {
      for (const su of Object.keys(signUps)) {
        for (const prev of sessoes) {
          for (const falha of [false, true]) {
            await comparar({
              nome: `signUp ${e}/${s}/${su}/${ser(prev)}/${falha}`,
              roteiro: (k) => {
                if (k === "auth.getSession()") return { data: { session: prev } };
                if (k.startsWith("auth.signUp")) return signUps[su]();
                if (falha && (k.startsWith("auth.setSession") || k.startsWith("auth.signOut"))) throw new Error("falha");
                return { data: null, error: null };
              },
              chamar: (m) => m.criarAuthUsuarioViaSignUp({ email: e, senha: s, nome, lojaId: 4 }),
            });
          }
        }
      }
    }
    for (const fn of nomesFetch) {
      for (const iv of ["erroEnvio", "erroOutro", "dadosOk"]) {
        for (const su of ["ok", "jaExiste"]) {
          await comparar({
            nome: `sincronizar ${fn}/${iv}/${su}`,
            roteiro: (k) => {
              if (k === "auth.getSession()") return { data: { session: { access_token: "t", refresh_token: "r" } } };
              if (k.startsWith("auth.signUp")) return signUps[su]();
              if (k.startsWith("functions.invoke")) return invoke[iv]();
              return { data: null, error: null };
            },
            fetch: respFetch[fn],
            chamar: (m) => m.sincronizarAuthAoCriarUsuario({ email: "a@b.com", senha: "123456", nome: "N", lojaId: 1, perfil: "P", cargoId: 2, ativo: true, idsAcesso: [1] }),
          });
        }
      }
    }
  }, 600000);
});

describe("conferência final", () => {
  it("o comportamento é idêntico ao anterior à reescrita", () => {
    const atual = Object.fromEntries(Object.entries(acumulado).map(([g, h]) => [g, { n: h.n, hash: h.hash.digest("hex") }]));
    if (GRAVAR) { writeFileSync(GOLDEN, JSON.stringify(atual, null, 2) + "\n"); return; }
    expect(atual).toEqual(JSON.parse(readFileSync(GOLDEN, "utf8")));
  });
});

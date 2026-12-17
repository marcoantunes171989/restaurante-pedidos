import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { criarAcoesFilaImpressao } from "./appFilaImpressao";

// ── Referência: cópia textual do App.jsx antigo (HEAD 91fb2fd2) ─────────────
// `syncImpressaoRef` é o ref do App; o efeito vira função para poder ser chamado.
function antigo(ctx) {
  const { dbReady, lojaAtual, orders, products, categoriasDb, setoresCozinha, impressoras, impressoesCozinha, filtraLoja, syncImpressaoRef, setImpressoesCozinha, montarFilasImpressaoPedido } = ctx;
  const { inserirImpressoesCozinha, atualizarImpressaoCozinha } = ctx.servicos;

  async function enfileirarImpressaoPedido(pedido, origem = "sistema") {
    if (!pedido?.id || !Array.isArray(pedido.items) || !pedido.items.length) return [];
    try {
      const { filas } = montarFilasImpressaoPedido(
        pedido,
        {
          products,
          categories: categoriasDb,
          setores: filtraLoja(setoresCozinha),
          impressoras: filtraLoja(impressoras),
          lojaId: lojaAtual,
        },
        origem,
      );
      if (!filas.length) return [];
      if (impressoesCozinha.some((j) => String(j.pedidoId) === String(pedido.id))) return [];
      syncImpressaoRef.current.add(pedido.id);
      if (dbReady) {
        const salvos = await inserirImpressoesCozinha(filas);
        setImpressoesCozinha((cur) => [...salvos, ...cur.filter((x) => !salvos.some((s) => s.id === x.id))]);
        return salvos;
      }
      const locais = filas.map((f, i) => ({ ...f, id: `local-${Date.now()}-${i}` }));
      setImpressoesCozinha((cur) => [...locais, ...cur]);
      return locais;
    } catch (e) {
      if (origem !== "sincronizacao") syncImpressaoRef.current.delete(pedido.id);
      console.warn("Fila de impressão da cozinha:", e?.message || e);
      return [];
    }
  }

  async function atualizarStatusImpressao(id, patch) {
    setImpressoesCozinha((cur) => cur.map((j) => (j.id === id ? { ...j, ...patch, atualizadoEmISO: new Date().toISOString() } : j)));
    if (dbReady) {
      try { await atualizarImpressaoCozinha(id, patch); }
      catch (e) { console.warn("Atualizar impressão:", e?.message || e); }
    }
  }

  function sincronizarFila() {
    if (!dbReady) return;
    const limite = Date.now() - 3 * 60 * 60 * 1000;
    const candidatos = orders.filter((o) => {
      if (!o?.id || o.paymentStatus === "paid" || o.status === "cancelled") return false;
      const t = new Date(o.createdAtISO || 0).getTime();
      if (t && t < limite) return false;
      if (impressoesCozinha.some((j) => String(j.pedidoId) === String(o.id))) return false;
      if (syncImpressaoRef.current.has(o.id)) return false;
      return true;
    }).slice(0, 8);
    candidatos.forEach((o) => {
      syncImpressaoRef.current.add(o.id);
      enfileirarImpressaoPedido(o, "sincronizacao");
    });
  }

  return { enfileirarImpressaoPedido, atualizarStatusImpressao, sincronizarFila };
}

// ── Cenários ────────────────────────────────────────────────────────────────
const AGORA = new Date("2026-12-16T14:00:00Z").getTime();
const iso = (minAtras) => new Date(AGORA - minAtras * 60000).toISOString();
const it1 = [{ name: "Smash", quantity: 1 }];
const ORDERS = [
  { id: "A", items: it1, createdAtISO: iso(5) },
  { id: "B", items: it1, createdAtISO: iso(200) },
  { id: "C", items: it1, createdAtISO: iso(179) },
  { id: "D", items: it1, createdAtISO: iso(1), paymentStatus: "paid" },
  { id: "E", items: it1, createdAtISO: iso(1), status: "cancelled" },
  { id: "F", items: it1 },
  { id: 7, items: it1, createdAtISO: iso(10) },
  { items: it1 },
  { id: "G", items: [] },
  { id: "H", items: it1, createdAtISO: iso(1) },
  ...Array.from({ length: 10 }, (_, i) => ({ id: `M${i}`, items: it1, createdAtISO: iso(i) })),
];
const copia = (v) => JSON.parse(JSON.stringify(v ?? null));

async function rodar(fabrica, cen, fazer) {
  const log = [];
  const ref = { current: new Set(cen.jaEnviados) };
  let jobs = copia(cen.jobs);
  const avisos = [];
  vi.spyOn(console, "warn").mockImplementation((...a) => { avisos.push(a.map(String)); });
  const aguardar = [];
  const ctx = {
    dbReady: cen.dbReady, lojaAtual: 3, orders: cen.orders, products: [{ id: 1 }], categoriasDb: [{ id: 2 }],
    setoresCozinha: [{ id: 5, lojaId: 3 }], impressoras: [{ id: 6, lojaId: 3 }], impressoesCozinha: cen.jobs,
    filtraLoja: (l) => { log.push(["filtraLoja", copia(l)]); return l; },
    syncImpressaoRef: ref,
    setImpressoesCozinha: (fn) => { jobs = fn(jobs); log.push(["setJobs", copia(jobs)]); },
    montarFilasImpressaoPedido: (pedido, contexto, origem) => {
      log.push(["montar", copia(pedido), copia(contexto), origem]);
      if (cen.montarLanca) throw cen.erro;
      return { filas: cen.filas };
    },
    servicos: {
      inserirImpressoesCozinha: async (filas) => {
        log.push(["inserir", copia(filas), [...ref.current]]);
        if (cen.insertFalha) throw cen.erro;
        return filas.map((f, i) => ({ ...f, id: cen.idsSalvos[i] ?? `db-${i}` }));
      },
      atualizarImpressaoCozinha: async (id, patch) => {
        log.push(["atualizar", id, copia(patch)]);
        if (cen.updateFalha) throw cen.erro;
      },
    },
  };
  const acoes = fabrica(ctx);
  if (fazer.sincronizar) {
    // As chamadas assíncronas disparadas pelo efeito terminam depois: espera todas.
    const orig = ctx.servicos.inserirImpressoesCozinha;
    ctx.servicos.inserirImpressoesCozinha = (f) => { const p = orig(f); aguardar.push(p.catch(() => {})); return p; };
    acoes.sincronizarFila();
    await new Promise((r) => setTimeout(r, 0));
    await Promise.all(aguardar);
    await Promise.resolve();
    return { log, jobs, ref: [...ref.current].map(String).sort(), avisos };
  }
  let ret;
  try { ret = { v: await fazer(acoes) }; } catch (e) { ret = { lancou: String(e?.message ?? e) }; }
  return { ret, log, jobs, ref: [...ref.current].map(String).sort(), avisos };
}

const FILAS = [[], [{ pedidoId: "A", setor: 1 }], [{ pedidoId: "A", setor: 1 }, { pedidoId: "A", setor: 2 }, { pedidoId: "A", setor: 3 }]];
const JOBS = [[], [{ id: "x", pedidoId: "A" }], [{ id: "y", pedidoId: 7 }, { id: "db-0", pedidoId: "Z" }]];
const ERROS = [new Error("falhou"), "texto solto", new Error("")];

async function comparar(chamada, { sincronizar = false } = {}) {
  let n = 0;
  for (const dbReady of [true, false])
    for (const filas of FILAS)
      for (const jobs of JOBS)
        for (const jaEnviados of [[], ["A"], ["M0", "M1"]])
          for (const falha of ["nenhuma", "montar", "insert", "update"])
            for (const erro of falha === "nenhuma" ? [null] : ERROS)
              for (const idsSalvos of [[], ["x", "db-9"]]) {
                const cen = {
                  dbReady, filas, jobs, jaEnviados, orders: ORDERS, idsSalvos, erro,
                  montarLanca: falha === "montar", insertFalha: falha === "insert", updateFalha: falha === "update",
                };
                const a = await rodar(criarAcoesFilaImpressao, cen, chamada);
                const b = await rodar(antigo, cen, chamada);
                expect(a).toEqual(b);
                n += 1;
              }
  expect(n).toBeGreaterThan(100);
  void sincronizar;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("appFilaImpressao — equivalência com o App.jsx antigo", { timeout: 120000 }, () => {
  it("enfileirarImpressaoPedido", async () => {
    const pedidos = [
      { id: "A", items: it1 }, { id: 7, items: it1 }, { id: "Z", items: it1 },
      { id: "A", items: [] }, { id: "A" }, { items: it1 }, null, undefined,
    ];
    for (const p of pedidos)
      for (const origem of [undefined, "pdv", "sincronizacao", "tablet"])
        await comparar((a) => a.enfileirarImpressaoPedido(p, origem));
  });

  it("atualizarStatusImpressao", async () => {
    for (const id of ["x", "db-0", "nada"]) await comparar((a) => a.atualizarStatusImpressao(id, { status: "impresso", tentativas: 2 }));
  });

  it("sincronização (efeito do App)", async () => {
    const sync = (a) => a;
    sync.sincronizar = true;
    await comparar(sync, { sincronizar: true });
  });
});

import { describe, expect, it } from "vitest";
import { criarAcoesCadastroCozinha } from "./appCadastroCozinha";

// ── Referência: cópia textual do App.jsx antigo (HEAD 8cf0531e) ─────────────
function antigo(ctx) {
  const { currentUser, canAccess, notify, dbReady, lojaAtual, impressoras, setSetoresCozinha, setImpressoras } = ctx;
  const { inserirSetorCozinha, atualizarSetorCozinha, excluirSetorCozinha, inserirImpressora, atualizarImpressora, excluirImpressora } = ctx.servicos;
  async function addSetorCozinha(dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão.");
    if (!dados.nome?.trim()) return notify("error", "Informe o nome do setor.");
    if (dbReady) { try { const s = await inserirSetorCozinha({ ...dados, lojaId: lojaAtual }); setSetoresCozinha((cur) => [...cur, s]); } catch (e) { notify("error", "Erro ao criar setor: " + (e.message || e)); throw e; } }
    else setSetoresCozinha((cur) => [...cur, { ...dados, lojaId: lojaAtual, id: Date.now() }]);
    notify("success", "Setor criado.");
  }
  async function editarSetorCozinha(id, dados) {
    let antes; // desfaz e relança quando o banco recusa
    setSetoresCozinha((cur) => cur.map((s) => { if (s.id !== id) return s; antes = s; return { ...s, ...dados }; }));
    if (dbReady) try { await atualizarSetorCozinha(id, dados); } catch (e) { if (antes) setSetoresCozinha((cur) => cur.map((s) => s.id === id ? antes : s)); notify("error", "Erro ao salvar setor: " + (e.message || e)); throw e; }
  }
  async function removerSetorCozinha(id) {
    setSetoresCozinha((cur) => cur.filter((s) => s.id !== id));
    if (dbReady) try { await excluirSetorCozinha(id); } catch (e) { notify("error", "Erro ao excluir setor: " + (e.message || e)); }
  }
  async function addImpressoraCadastro(dados) {
    if (!canAccess(currentUser, "admin")) { notify("error", "Usuário sem permissão administrativa."); throw new Error("sem permissão"); }
    if (dbReady) {
      try {
        const s = await inserirImpressora({ ...dados, lojaId: lojaAtual });
        setImpressoras((cur) => [...cur, s]);
        return s;
      } catch (e) {
        notify("error", "Erro ao criar impressora: " + (e.message || e));
        throw e;
      }
    }
    const local = { id: Date.now(), lojaId: lojaAtual, ...dados, ativo: dados.ativo !== false, impressaoAuto: dados.impressaoAuto !== false };
    setImpressoras((cur) => [...cur, local]);
    return local;
  }
  async function editarImpressoraCadastro(id, dados) {
    const anterior = impressoras.find((i) => i.id === id);
    setImpressoras((cur) => cur.map((i) => i.id === id ? { ...i, ...dados } : i));
    if (dbReady) try { await atualizarImpressora(id, dados); } catch (e) {
      if (anterior) setImpressoras((cur) => cur.map((i) => i.id === id ? anterior : i));
      notify("error", "Erro ao salvar impressora: " + (e.message || e));
      throw e;
    }
  }
  async function removerImpressoraCadastro(id) {
    setImpressoras((cur) => cur.filter((i) => i.id !== id));
    if (dbReady) try { await excluirImpressora(id); } catch (e) { notify("error", "Erro ao excluir impressora: " + (e.message || e)); }
  }
  return { addSetorCozinha, editarSetorCozinha, removerSetorCozinha, addImpressoraCadastro, editarImpressoraCadastro, removerImpressoraCadastro };
}

const ERROS = [new Error("falhou"), "texto solto", new Error(""), { message: "obj" }];
const SETORES = [[], [{ id: 1, nome: "Grill" }, { id: 2, nome: "Bar" }]];
const IMPRESSORAS = [[], [{ id: 1, nome: "P1", ativo: true }, { id: 3, nome: "P3", ativo: false }]];

async function rodar(fabrica, cen, fazer) {
  const log = [];
  let setores = cen.setores;
  let imps = cen.impressoras;
  const servico = (nome) => async (...args) => {
    log.push([nome, JSON.parse(JSON.stringify(args))]);
    if (cen.erro !== undefined) throw cen.erro;
    return { id: 50, ...(args[0] && typeof args[0] === "object" ? args[0] : {}) };
  };
  const ctx = {
    currentUser: { id: 1 },
    canAccess: (u, id) => { log.push(["canAccess", u, id]); return cen.permitido; },
    notify: (...a) => { log.push(["notify", ...a]); return "ret-notify"; },
    dbReady: cen.dbReady,
    lojaAtual: cen.lojaAtual,
    impressoras: cen.impressoras,
    setSetoresCozinha: (fn) => { setores = fn(setores); log.push(["setSetores", JSON.parse(JSON.stringify(setores))]); },
    setImpressoras: (fn) => { imps = fn(imps); log.push(["setImpressoras", JSON.parse(JSON.stringify(imps))]); },
    servicos: Object.fromEntries(
      ["inserirSetorCozinha", "atualizarSetorCozinha", "excluirSetorCozinha", "inserirImpressora", "atualizarImpressora", "excluirImpressora"].map((n) => [n, servico(n)]),
    ),
  };
  const acoes = fabrica(ctx);
  const agora = Date.now;
  Date.now = () => 777;
  try {
    let ret;
    try { ret = { v: await fazer(acoes) }; } catch (e) { ret = { lancou: String(e?.message ?? e) }; }
    return { ret, log, setores, imps };
  } finally { Date.now = agora; }
}

async function comparar(chamada) {
  let n = 0;
  for (const permitido of [true, false])
    for (const dbReady of [true, false])
      for (const lojaAtual of [null, 7])
        for (const setores of SETORES)
          for (const impressoras of IMPRESSORAS)
            for (const erro of [undefined, ...ERROS]) {
              const cen = { permitido, dbReady, lojaAtual, setores, impressoras, erro };
              expect(await rodar(criarAcoesCadastroCozinha, cen, chamada)).toEqual(await rodar(antigo, cen, chamada));
              n += 1;
            }
  expect(n).toBeGreaterThan(100);
}

describe("appCadastroCozinha — equivalência com o App.jsx antigo", () => {
  it("addSetorCozinha", async () => {
    for (const d of [{ nome: "Chapa" }, { nome: "  " }, {}, { nome: "X", cor: "red" }]) await comparar((a) => a.addSetorCozinha(d));
  });
  it("editarSetorCozinha", async () => {
    for (const id of [1, 404]) await comparar((a) => a.editarSetorCozinha(id, { nome: "Novo" }));
  });
  it("removerSetorCozinha", async () => {
    for (const id of [1, 404]) await comparar((a) => a.removerSetorCozinha(id));
  });
  it("addImpressoraCadastro", async () => {
    for (const d of [{ nome: "Cozinha" }, { nome: "B", ativo: false, impressaoAuto: false }, {}]) await comparar((a) => a.addImpressoraCadastro(d));
  });
  it("editarImpressoraCadastro", async () => {
    for (const id of [1, 3, 404]) await comparar((a) => a.editarImpressoraCadastro(id, { ativo: true }));
  });
  it("removerImpressoraCadastro", async () => {
    for (const id of [1, 404]) await comparar((a) => a.removerImpressoraCadastro(id));
  });
});

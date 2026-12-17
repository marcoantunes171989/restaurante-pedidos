import { describe, expect, it } from "vitest";
import { criarAcoesCategorias } from "./appCategorias";

// ── Referência: cópia textual do App.jsx antigo (HEAD 91fb2fd2) ─────────────
function antigo(ctx) {
  const { currentUser, canAccess, notify, dbReady, categoriasDb, setCategoriasDb, setProducts } = ctx;
  const { atualizarCategoria } = ctx.servicos;
  async function renomearCategoria(id, novoNome) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Usuário sem permissão administrativa.");
    const n = novoNome.trim();
    if (!n) return notify("error", "Informe o nome da categoria.");
    const anterior = categoriasDb.find((x) => x.id === id);
    if (!anterior) return;
    if (categoriasDb.some((c) => c.id !== id && c.nome.toLowerCase() === n.toLowerCase())) return notify("error", "Já existe uma categoria com este nome.");
    setCategoriasDb((cur) => cur.map((x) => x.id === id ? { ...x, nome: n } : x));
    if (anterior.nome !== n) {
      setProducts((cur) => cur.map((p) => p.category === anterior.nome ? { ...p, category: n } : p));
    }
    if (dbReady) try { await atualizarCategoria(id, { nome: n }); } catch (e) { notify("error", "Erro ao renomear: " + e.message); return; }
    notify("success", "Categoria renomeada com sucesso.");
    return true;
  }
  async function editarCategoriaCampos(id, campos = {}) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Usuário sem permissão administrativa.");
    const patch = {};
    if (campos.nome !== undefined) {
      const n = String(campos.nome || "").trim();
      if (!n) return notify("error", "Informe o nome da categoria.");
      if (categoriasDb.some((c) => c.id !== id && c.nome.toLowerCase() === n.toLowerCase())) {
        return notify("error", "Já existe uma categoria com este nome.");
      }
      patch.nome = n;
    }
    if (campos.setorId !== undefined) {
      patch.setorId = campos.setorId === "" || campos.setorId == null ? null : Number(campos.setorId);
    }
    if (campos.impressoraId !== undefined) {
      if (campos.impressoraId === "" || campos.impressoraId == null) {
        return notify("error", "A impressora da categoria é obrigatória.");
      }
      patch.impressoraId = Number(campos.impressoraId);
    }
    const anterior = categoriasDb.find((x) => x.id === id);
    setCategoriasDb((cur) => cur.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    if (patch.nome && anterior?.nome && patch.nome !== anterior.nome) {
      setProducts((cur) => cur.map((p) => (p.category === anterior.nome ? { ...p, category: patch.nome } : p)));
    }
    if (dbReady) {
      try { await atualizarCategoria(id, patch); }
      catch (e) { notify("error", "Erro ao salvar categoria: " + e.message); return false; }
    }
    notify("success", "Categoria atualizada.");
    return true;
  }
  return { renomearCategoria, editarCategoriaCampos };
}

const CATEGORIAS = [
  [],
  [{ id: 1, nome: "Lanches", setorId: 2 }, { id: 2, nome: "Bebidas" }, { id: 3, nome: "SOBREMESAS" }],
  [{ id: 1, nome: "Lanches" }, { id: 2, nome: "lanches" }],
];
const PRODUTOS = [{ id: 1, category: "Lanches" }, { id: 2, category: "Bebidas" }, { id: 3, category: "Outra" }];
const ERROS = [new Error("falhou"), { message: "obj" }, new Error("")];
const copia = (v) => JSON.parse(JSON.stringify(v ?? null));

async function rodar(fabrica, cen, fazer) {
  const log = [];
  let cats = copia(cen.categorias);
  let prods = copia(PRODUTOS);
  const ctx = {
    currentUser: { id: 1 },
    canAccess: (u, id) => { log.push(["canAccess", u, id]); return cen.permitido; },
    notify: (...a) => { log.push(["notify", ...a]); return "ret-notify"; },
    dbReady: cen.dbReady,
    categoriasDb: cen.categorias,
    setCategoriasDb: (fn) => { cats = fn(cats); log.push(["setCategorias", copia(cats)]); },
    setProducts: (fn) => { prods = fn(prods); log.push(["setProducts", copia(prods)]); },
    servicos: { atualizarCategoria: async (...a) => { log.push(["atualizarCategoria", copia(a)]); if (cen.erro) throw cen.erro; } },
  };
  const acoes = fabrica(ctx);
  let ret;
  try { ret = { v: await fazer(acoes) }; } catch (e) { ret = { lancou: String(e?.message ?? e) }; }
  return { ret, log, cats, prods };
}

async function comparar(chamada) {
  let n = 0;
  for (const permitido of [true, false])
    for (const dbReady of [true, false])
      for (const categorias of CATEGORIAS)
        for (const erro of [null, ...ERROS]) {
          const cen = { permitido, dbReady, categorias, erro };
          expect(await rodar(criarAcoesCategorias, cen, chamada)).toEqual(await rodar(antigo, cen, chamada));
          n += 1;
        }
  expect(n).toBeGreaterThan(40);
}

describe("appCategorias — equivalência com o App.jsx antigo", () => {
  it("renomearCategoria", async () => {
    for (const id of [1, 2, 3, 404])
      for (const nome of ["Novo", "  Novo  ", "", "   ", "lanches", "BEBIDAS", "Lanches", undefined])
        await comparar((a) => a.renomearCategoria(id, nome));
  });

  it("editarCategoriaCampos", async () => {
    const campos = [
      undefined, {}, { nome: "Novo" }, { nome: "  " }, { nome: null }, { nome: "bebidas" }, { nome: "Lanches" },
      { setorId: "" }, { setorId: null }, { setorId: "4" }, { setorId: 0 },
      { impressoraId: "" }, { impressoraId: null }, { impressoraId: "9" }, { impressoraId: 0 },
      { nome: "Outro", setorId: "2", impressoraId: 3 }, { nome: "Outro", impressoraId: "" },
    ];
    for (const id of [1, 2, 404]) for (const c of campos) await comparar((a) => a.editarCategoriaCampos(id, c));
  });
});

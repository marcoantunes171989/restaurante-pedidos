// Renomear e editar categorias do cardápio, fora do App.
//
// `ctx` é remontado a cada render e lido NO MOMENTO DA CHAMADA.
//
// ctx = {
//   currentUser, canAccess(user, id), notify(tipo, texto), dbReady,
//   categoriasDb, setCategoriasDb, setProducts,
//   servicos: { atualizarCategoria },
// }

const mesmoNome = (a, b) => a.toLowerCase() === b.toLowerCase();

export function criarAcoesCategorias(ctx) {
  const semPermissao = () => !ctx.canAccess(ctx.currentUser, "admin");
  const nomeJaExiste = (id, nome) => ctx.categoriasDb.some((c) => c.id !== id && mesmoNome(c.nome, nome));
  const renomearNosProdutos = (de, para) => {
    ctx.setProducts((cur) => cur.map((p) => (p.category === de ? { ...p, category: para } : p)));
  };

  async function renomearCategoria(id, novoNome) {
    if (semPermissao()) return ctx.notify("error", "Usuário sem permissão administrativa.");
    const n = novoNome.trim();
    if (!n) return ctx.notify("error", "Informe o nome da categoria.");
    const anterior = ctx.categoriasDb.find((x) => x.id === id);
    if (!anterior) return;
    if (nomeJaExiste(id, n)) return ctx.notify("error", "Já existe uma categoria com este nome.");
    // Atualiza localmente a categoria e todos os produtos que a usam.
    ctx.setCategoriasDb((cur) => cur.map((x) => (x.id === id ? { ...x, nome: n } : x)));
    if (anterior.nome !== n) renomearNosProdutos(anterior.nome, n);
    if (ctx.dbReady) {
      try { await ctx.servicos.atualizarCategoria(id, { nome: n }); }
      catch (e) { ctx.notify("error", "Erro ao renomear: " + e.message); return; }
    }
    ctx.notify("success", "Categoria renomeada com sucesso.");
    return true;
  }

  // Só mexe nos campos presentes em `campos`. A impressora é obrigatória (não aceita vazio).
  async function editarCategoriaCampos(id, campos = {}) {
    if (semPermissao()) return ctx.notify("error", "Usuário sem permissão administrativa.");
    const patch = {};
    if (campos.nome !== undefined) {
      const n = String(campos.nome || "").trim();
      if (!n) return ctx.notify("error", "Informe o nome da categoria.");
      if (nomeJaExiste(id, n)) return ctx.notify("error", "Já existe uma categoria com este nome.");
      patch.nome = n;
    }
    if (campos.setorId !== undefined) {
      patch.setorId = campos.setorId === "" || campos.setorId == null ? null : Number(campos.setorId);
    }
    if (campos.impressoraId !== undefined) {
      if (campos.impressoraId === "" || campos.impressoraId == null) {
        return ctx.notify("error", "A impressora da categoria é obrigatória.");
      }
      patch.impressoraId = Number(campos.impressoraId);
    }
    const anterior = ctx.categoriasDb.find((x) => x.id === id);
    ctx.setCategoriasDb((cur) => cur.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    if (patch.nome && anterior?.nome && patch.nome !== anterior.nome) renomearNosProdutos(anterior.nome, patch.nome);
    if (ctx.dbReady) {
      try { await ctx.servicos.atualizarCategoria(id, patch); }
      catch (e) { ctx.notify("error", "Erro ao salvar categoria: " + e.message); return false; }
    }
    ctx.notify("success", "Categoria atualizada.");
    return true;
  }

  return { renomearCategoria, editarCategoriaCampos };
}

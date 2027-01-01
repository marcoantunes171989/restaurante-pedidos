// Cadastro de setores de cozinha (migration 041) e impressoras, fora do App.
//
// Como em appCupons.js, tudo chega por `ctx`, remontado a cada render e lido
// NO MOMENTO DA CHAMADA (mantém as closures do render).
//
// ctx = {
//   currentUser, canAccess(user, id), notify(tipo, texto), dbReady, lojaAtual,
//   impressoras, setSetoresCozinha, setImpressoras,
//   servicos: { inserirSetorCozinha, atualizarSetorCozinha, excluirSetorCozinha,
//               inserirImpressora, atualizarImpressora, excluirImpressora },
// }

const textoDoErro = (e) => e.message || e;
const trocarPorId = (id, fn) => (cur) => cur.map((x) => (x.id === id ? fn(x) : x));
const semId = (id) => (cur) => cur.filter((x) => x.id !== id);

export function criarAcoesCadastroCozinha(ctx) {
  // Quem chama espera o retorno do notify (undefined) nas recusas: preservado.
  async function addSetorCozinha(dados) {
    if (!ctx.canAccess(ctx.currentUser, "admin")) return ctx.notify("error", "Sem permissão.");
    if (!dados.nome?.trim()) return ctx.notify("error", "Informe o nome do setor.");
    if (ctx.dbReady) {
      try {
        const s = await ctx.servicos.inserirSetorCozinha({ ...dados, lojaId: ctx.lojaAtual });
        ctx.setSetoresCozinha((cur) => [...cur, s]);
      } catch (e) {
        ctx.notify("error", "Erro ao criar setor: " + textoDoErro(e));
        throw e;
      }
    } else {
      ctx.setSetoresCozinha((cur) => [...cur, { ...dados, lojaId: ctx.lojaAtual, id: Date.now() }]);
    }
    ctx.notify("success", "Setor criado.");
  }

  // Se o banco recusar, desfaz e relança: o formulário não pode dizer que salvou.
  async function editarSetorCozinha(id, dados) {
    let anterior;
    ctx.setSetoresCozinha(trocarPorId(id, (s) => { anterior = s; return { ...s, ...dados }; }));
    if (!ctx.dbReady) return;
    try { await ctx.servicos.atualizarSetorCozinha(id, dados); }
    catch (e) {
      if (anterior) ctx.setSetoresCozinha(trocarPorId(id, () => anterior));
      ctx.notify("error", "Erro ao salvar setor: " + textoDoErro(e));
      throw e;
    }
  }

  // Exclusão otimista: se o banco recusar, só avisa.
  async function removerSetorCozinha(id) {
    ctx.setSetoresCozinha(semId(id));
    if (!ctx.dbReady) return;
    try { await ctx.servicos.excluirSetorCozinha(id); }
    catch (e) { ctx.notify("error", "Erro ao excluir setor: " + textoDoErro(e)); }
  }

  // As impressoras relançam o erro: o formulário da tela precisa saber que falhou.
  async function addImpressoraCadastro(dados) {
    if (!ctx.canAccess(ctx.currentUser, "admin")) {
      ctx.notify("error", "Usuário sem permissão administrativa.");
      throw new Error("sem permissão");
    }
    if (ctx.dbReady) {
      try {
        const s = await ctx.servicos.inserirImpressora({ ...dados, lojaId: ctx.lojaAtual });
        ctx.setImpressoras((cur) => [...cur, s]);
        return s;
      } catch (e) {
        ctx.notify("error", "Erro ao criar impressora: " + textoDoErro(e));
        throw e;
      }
    }
    const local = { id: Date.now(), lojaId: ctx.lojaAtual, ...dados, ativo: dados.ativo !== false, impressaoAuto: dados.impressaoAuto !== false };
    ctx.setImpressoras((cur) => [...cur, local]);
    return local;
  }

  async function editarImpressoraCadastro(id, dados) {
    const anterior = ctx.impressoras.find((i) => i.id === id);
    ctx.setImpressoras(trocarPorId(id, (i) => ({ ...i, ...dados })));
    if (!ctx.dbReady) return;
    try {
      await ctx.servicos.atualizarImpressora(id, dados);
    } catch (e) {
      // O banco recusou: desfaz o otimista (ex.: checkbox marcado sem ter salvo).
      if (anterior) ctx.setImpressoras(trocarPorId(id, () => anterior));
      ctx.notify("error", "Erro ao salvar impressora: " + textoDoErro(e));
      throw e;
    }
  }
  // Tira a impressora da lista na hora e só depois manda excluir no banco.
  async function removerImpressoraCadastro(id) {
    ctx.setImpressoras(semId(id));
    if (!ctx.dbReady) return;
    try {
      await ctx.servicos.excluirImpressora(id);
    } catch (e) {
      ctx.notify("error", "Erro ao excluir impressora: " + textoDoErro(e));
    }
  }

  return { addSetorCozinha, editarSetorCozinha, removerSetorCozinha, addImpressoraCadastro, editarImpressoraCadastro, removerImpressoraCadastro };
}

// ════════════════════════════════════════════════════════════
//  Ações do App para o controle financeiro do caixa (migration 360):
//  cadastro de PDV e a política da loja (controla o financeiro do caixa: Sim/Não).
//  Só a gestão (acesso admin) altera; o banco confere de novo (RLS + triggers).
// ════════════════════════════════════════════════════════════
export function criarAcoesPdvCaixa(ctx) {
  const { servicos } = ctx;
  const traduz = (e) => (servicos.mensagemErroCaixa ? servicos.mensagemErroCaixa(e) : (e?.message || String(e)));

  function podeGerir() {
    if (!ctx.podeGerir || ctx.podeGerir()) return true;
    ctx.notify("error", "Somente a gestão pode alterar o cadastro de PDV e o controle do caixa.");
    return false;
  }
  async function recarregar() { ctx.setPdvs(await servicos.fetchPdvs(ctx.lojaAtual)); }

  async function criarPdvFn(dados) {
    if (!podeGerir()) return null;
    try {
      const criado = await servicos.inserirPdv({ ...dados, lojaId: ctx.lojaAtual });
      await recarregar();
      ctx.notify("success", "PDV cadastrado.");
      return criado;
    } catch (e) { ctx.notify("error", "Erro ao cadastrar PDV: " + traduz(e)); return null; }
  }
  async function editarPdvFn(id, dados) {
    if (!podeGerir()) return null;
    try {
      const atualizado = await servicos.atualizarPdv(id, dados);
      await recarregar();
      ctx.notify("success", "PDV atualizado.");
      return atualizado;
    } catch (e) { ctx.notify("error", "Erro ao atualizar PDV: " + traduz(e)); return null; }
  }
  async function removerPdvFn(id) {
    if (!podeGerir()) return false;
    const resposta = await ctx.confirmar({ titulo: "Excluir PDV", mensagem: "Excluir este PDV? Se ele já tem caixas registrados, inative em vez de excluir.", confirmar: "Excluir" });
    if (resposta === null) return false;
    try {
      await servicos.excluirPdv(id);
      await recarregar();
      ctx.notify("success", "PDV excluído.");
      return true;
    } catch (e) { ctx.notify("error", "Erro ao excluir PDV: " + traduz(e)); return false; }
  }
  async function definirPdvPadraoFn(id) {
    if (!podeGerir()) return false;
    try {
      await servicos.definirPdvPadrao(ctx.lojaAtual, id);
      await recarregar();
      ctx.notify("success", "PDV padrão atualizado.");
      return true;
    } catch (e) { ctx.notify("error", "Erro ao definir o PDV padrão: " + traduz(e)); return false; }
  }
  async function salvarPoliticaCaixaFn(controla) {
    if (!podeGerir()) return false;
    try {
      const politica = await servicos.salvarCaixaPolitica(ctx.lojaAtual, controla);
      ctx.setCaixaPolitica(politica);
      ctx.auditar?.("controle_financeiro_caixa", "loja", ctx.lojaAtual, { controla });
      ctx.notify("success", controla ? "Controle financeiro do caixa ligado." : "Controle financeiro do caixa desligado: as vendas usam o PDV padrão.");
      return true;
    } catch (e) { ctx.notify("error", "Não foi possível salvar: " + traduz(e)); return false; }
  }
  const avisarPdv = (mensagem) => ctx.notify("error", mensagem);

  return { criarPdvFn, editarPdvFn, removerPdvFn, definirPdvPadraoFn, salvarPoliticaCaixaFn, avisarPdv };
}

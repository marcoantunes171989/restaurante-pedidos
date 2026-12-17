// Cupons de desconto do App (migrations 075/121), fora do componente gigante.
//
// A regra fica por loja; a disponibilidade (quantidade) é sempre conferida no
// banco — na validação e de novo, de forma atômica, no fechamento. O feedback
// também volta no retorno { ok, erro } porque o toast global fica atrás do
// Admin (fixed inset-0) e o operador não via.
//
// As ações recebem tudo por `ctx`, que o App remonta a cada render (estado
// atual + setters + serviços). O ctx é lido NO MOMENTO DA CHAMADA, para manter
// as closures do render.
//
// ctx = {
//   currentUser, canAccess(user, id), notify(tipo, texto), dbReady, lojaAtual,
//   isSuperAdmin, cupons, cuponsLoja, setCupons, setCuponsErro,
//   servicos: { inserirCupom, atualizarCupom, excluirCupom, validarCupom,
//               consumirCupom, normalizarRespostaCupom, validarCupomLocal },
// }

const ERRO_SEM_PERMISSAO = "Usuário sem permissão administrativa.";

// Mensagens das RPCs de cupons (migration 121) -> texto amigável, na ordem em
// que o primeiro padrão que casar vence. RPC ausente cai no branch de "não existe".
const MENSAGENS_ERRO_CUPOM = [
  [/duplicate|unique|idx_cupons/i, "Já existe um cupom com esse código nesta loja."],
  [/does not exist|schema cache|PGRST20[24]/i, "RPC de cupons ainda não existe no Supabase. Rode a migration 121 no SQL Editor."],
  [/not_authenticated/i, "Sessão expirada — faça login novamente."],
  [/forbidden/i, "Você não tem permissão para administrar cupons desta loja."],
  [/loja_obrigatoria|loja_invalida/i, "Selecione uma empresa válida antes de continuar."],
  [/codigo_invalido/i, "Informe um código de cupom com pelo menos 3 caracteres."],
  [/percentual_invalido/i, "O desconto percentual não pode ultrapassar 100%."],
  [/valor_invalido/i, "Informe um valor de desconto maior que zero."],
  [/periodo_invalido/i, "A data final não pode ser anterior à data inicial."],
  [/quantidade_total_invalida/i, "A quantidade disponível não pode ser negativa nem menor que a quantidade já utilizada."],
  [/cupom_possui_usos/i, "Este cupom já possui utilizações registradas e não pode ser excluído. Desative o cupom para impedir novos usos."],
  [/cupom_nao_encontrado/i, "Cupom não encontrado (pode já ter sido removido)."],
];

export function mensagemErroCupom(e, acaoGenerica) {
  const msg = String(e?.message || e || "");
  const achada = MENSAGENS_ERRO_CUPOM.find(([padrao]) => padrao.test(msg));
  return achada ? achada[1] : acaoGenerica + msg;
}

/**
 * Cupons da loja em foco. A RPC já devolve só a loja autorizada: este filtro é
 * uma segunda camada de exibição (a fronteira de segurança é server-side).
 */
export function filtrarCuponsDaLoja(cupons, lojaAtual) {
  return cupons.filter((c) => c.lojaId == null || lojaAtual == null || c.lojaId === lojaAtual);
}

/**
 * Carga de cupons da loja em foco. Super sem loja em foco: zero linhas sem
 * chamar a RPC. Devolve a função de cancelamento (cleanup do efeito) ou undefined sem banco.
 */
export function carregarCuponsDaLoja({ dbReady, lojaAtual, fetchCupons, setCupons, setCuponsErro }) {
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

// Negativa padrão: avisa no toast e devolve o erro para a tela.
function recusar(ctx, erro) {
  ctx.notify("error", erro);
  return { ok: false, erro };
}

const totalOuNulo = (q) => (q === "" || q == null ? null : q);
const trocarPor = (id, fn) => (cur) => cur.map((c) => (c.id === id ? fn(c) : c));

export function criarAcoesCupom(ctx) {
  async function addCupom(dados) {
    if (!ctx.canAccess(ctx.currentUser, "admin")) return recusar(ctx, ERRO_SEM_PERMISSAO);
    const codigo = String(dados.codigo || "").trim().toUpperCase();
    if (codigo.length < 3) return recusar(ctx, "Informe um código com pelo menos 3 caracteres.");
    if (ctx.lojaAtual == null && !ctx.isSuperAdmin) return recusar(ctx, "Selecione a empresa antes de criar o cupom.");
    const novo = {
      ...dados,
      codigo,
      valor: dados.valor,
      minimoCompra: dados.minimoCompra,
      quantidadeTotal: totalOuNulo(dados.quantidadeTotal),
      lojaId: ctx.lojaAtual,
      quantidadeUsada: 0,
      ativo: dados.ativo !== false,
    };
    if (ctx.dbReady) {
      try {
        const r = await ctx.servicos.inserirCupom(novo, ctx.lojaAtual);
        ctx.setCupons((cur) => [r, ...cur.filter((c) => c.id !== r.id)]);
        ctx.notify("success", `Cupom ${r.codigo} criado e salvo no banco.`);
        return { ok: true, cupom: r };
      } catch (e) {
        return recusar(ctx, mensagemErroCupom(e, "Erro ao criar cupom no banco: "));
      }
    }
    const local = { ...novo, id: Date.now() };
    ctx.setCupons((cur) => [local, ...cur]);
    ctx.notify("success", `Cupom ${codigo} criado (modo local — conecte o Supabase para persistir).`);
    return { ok: true, cupom: local, local: true };
  }

  async function editarCupomLoja(id, dados) {
    if (!ctx.canAccess(ctx.currentUser, "admin")) return recusar(ctx, ERRO_SEM_PERMISSAO);
    const patch = {
      ...dados,
      codigo: String(dados.codigo || "").trim().toUpperCase(),
      quantidadeTotal: totalOuNulo(dados.quantidadeTotal),
    };
    const prev = ctx.cupons.find((c) => c.id === id);
    ctx.setCupons(trocarPor(id, (c) => ({ ...c, ...patch })));
    if (ctx.dbReady) {
      try {
        await ctx.servicos.atualizarCupom(id, patch);
      } catch (e) {
        if (prev) ctx.setCupons(trocarPor(id, () => prev));
        return recusar(ctx, mensagemErroCupom(e, "Erro ao salvar cupom: "));
      }
    }
    ctx.notify("success", "Cupom atualizado.");
    return { ok: true };
  }

  async function toggleCupom(id) {
    if (!ctx.canAccess(ctx.currentUser, "admin")) return recusar(ctx, ERRO_SEM_PERMISSAO);
    const c = ctx.cupons.find((x) => x.id === id);
    if (!c) return { ok: false, erro: "Cupom não encontrado." };
    const ativo = !c.ativo;
    ctx.setCupons(trocarPor(id, (x) => ({ ...x, ativo })));
    if (ctx.dbReady) {
      try {
        await ctx.servicos.atualizarCupom(id, { ...c, ativo });
      } catch (e) {
        ctx.setCupons(trocarPor(id, () => c));
        return recusar(ctx, mensagemErroCupom(e, "Erro ao alterar status: "));
      }
    }
    return { ok: true };
  }

  async function removerCupom(id) {
    if (!ctx.canAccess(ctx.currentUser, "admin")) return recusar(ctx, ERRO_SEM_PERMISSAO);
    const prev = ctx.cupons.find((c) => c.id === id);
    ctx.setCupons((cur) => cur.filter((c) => c.id !== id));
    if (ctx.dbReady) {
      try {
        await ctx.servicos.excluirCupom(id);
      } catch (e) {
        if (prev) ctx.setCupons((cur) => [prev, ...cur]);
        return recusar(ctx, mensagemErroCupom(e, "Erro ao excluir cupom: "));
      }
    }
    ctx.notify("success", "Cupom excluído.");
    return { ok: true };
  }

  /** Validação no caixa — sem consumir. Banco primeiro; fallback local com vigência, canal e horário. */
  async function validarCupomCaixa({ codigo, valorConta, canal = "interno" }) {
    const cod = String(codigo || "").trim().toUpperCase();
    const canalConta = canal === "externo" ? "externo" : "interno";
    if (!cod) return { ok: false, status: "vazio", motivo: "Informe o código do cupom." };
    const validarLocal = () => ctx.servicos.validarCupomLocal({ cupons: ctx.cuponsLoja, codigo: cod, valorConta, canalConta });
    if (!ctx.dbReady) return validarLocal();
    try {
      const r = await ctx.servicos.validarCupom({ lojaId: ctx.lojaAtual, codigo: cod, valorConta, canal: canalConta });
      return ctx.servicos.normalizarRespostaCupom(r);
    } catch (e) {
      // RPC ainda não existe / migration 076 pendente: cai na regra local.
      const local = validarLocal();
      if (local.ok || local.status !== "nao_encontrado") return local;
      return { ok: false, status: "erro", motivo: "Não foi possível validar o cupom: " + (e.message || e) };
    }
  }

  /** Consumo no fechamento — reconfere a quantidade e grava o uso. */
  async function consumirCupomCaixa(dados) {
    const contarUso = () => ctx.setCupons((cur) => cur.map((c) => (c.id === dados.cupomId ? { ...c, quantidadeUsada: (c.quantidadeUsada || 0) + 1 } : c)));
    if (!ctx.dbReady) {
      contarUso();
      return { ok: true };
    }
    try {
      const r = await ctx.servicos.consumirCupom({ ...dados, lojaId: ctx.lojaAtual });
      if (r?.ok) contarUso();
      return r;
    } catch (e) { return { ok: false, motivo: "Erro ao registrar o cupom: " + (e.message || e) }; }
  }

  return { addCupom, editarCupomLoja, toggleCupom, removerCupom, validarCupomCaixa, consumirCupomCaixa };
}

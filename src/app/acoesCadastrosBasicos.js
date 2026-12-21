// Cadastros simples do painel admin (formas de pagamento, cargos, mesas e
// operadores de caixa), fora do App. Cada fábrica recebe um `ctx` remontado a
// cada render: as funções leem o estado do momento em que foram criadas.
//
// ctx comum = { currentUser, canAccess(user, id), notify(tipo, texto), dbReady, servicos: {...} }

export const MSG_SEM_PERMISSAO_ADMIN = "Usuário sem permissão administrativa.";

const mesmoTexto = (a, b) => a.toLowerCase() === b.toLowerCase();
const doisDigitos = (numero) => String(numero).padStart(2, "0");

// ── Formas de pagamento ─────────────────────────────────────
// ctx extra: lojaAtual, formasPagamento, setFormasPagamento,
//   servicos: { inserirFormaPagamento, atualizarFormaPagamento, excluirFormaPagamento }
export function criarAcoesFormasPagamento(ctx) {
  const { servicos } = ctx;
  const semPermissao = () => !ctx.canAccess(ctx.currentUser, "admin");
  const negar = () => ctx.notify("error", MSG_SEM_PERMISSAO_ADMIN);
  const trocarAtiva = (id, ativa) => ctx.setFormasPagamento((lista) => lista.map((f) => (f.id === id ? { ...f, active: ativa } : f)));

  async function addFormaPagamento(forma) {
    if (semPermissao()) return negar();
    if (!forma.nome.trim()) return ctx.notify("error", "Informe o nome da forma de pagamento.");
    try {
      const nova = { ...forma, lojaId: ctx.lojaAtual };
      const criada = ctx.dbReady ? await servicos.inserirFormaPagamento(nova) : { ...nova, id: Date.now() };
      ctx.setFormasPagamento((lista) => [...lista, criada]);
      ctx.notify("success", "Forma de pagamento cadastrada.");
      return true;
    } catch (erro) {
      ctx.notify("error", "Erro ao cadastrar: " + erro.message);
    }
  }

  async function toggleFormaPagamento(id) {
    if (semPermissao()) return negar();
    const ativa = !ctx.formasPagamento.find((f) => f.id === id)?.active;
    trocarAtiva(id, ativa);
    if (!ctx.dbReady) return;
    try {
      await servicos.atualizarFormaPagamento(id, { ativo: ativa });
    } catch (e) {
      trocarAtiva(id, !ativa);
      ctx.notify("error", "Não foi possível salvar a forma de pagamento: " + (e.message || e));
    }
  }

  async function editarFormaPagamento(id, dados) {
    if (semPermissao()) return negar();
    const nome = dados.nome?.trim();
    if (!nome) return ctx.notify("error", "Informe o nome da forma de pagamento.");
    ctx.setFormasPagamento((lista) => lista.map((f) => (f.id === id ? { ...f, ...dados, nome } : f)));
    if (ctx.dbReady) {
      try {
        await servicos.atualizarFormaPagamento(id, { nome, tipo: dados.tipo, permite_troco: dados.permiteTroco });
      } catch (e) {
        ctx.notify("error", "Erro ao atualizar: " + e.message);
        return;
      }
    }
    ctx.notify("success", "Forma de pagamento atualizada.");
    return true;
  }

  async function removerFormaPagamento(id) {
    if (semPermissao()) return negar();
    const excluida = ctx.formasPagamento.find((f) => f.id === id);
    ctx.setFormasPagamento((lista) => lista.filter((f) => f.id !== id));
    if (ctx.dbReady) {
      try {
        await servicos.excluirFormaPagamento(id);
      } catch (e) {
        if (excluida) ctx.setFormasPagamento((lista) => [...lista, excluida]);
        ctx.notify("error", "Erro ao excluir: " + e.message);
        return;
      }
    }
    ctx.notify("success", "Forma de pagamento excluída.");
  }

  return { addFormaPagamento, toggleFormaPagamento, editarFormaPagamento, removerFormaPagamento };
}

// ── Cargos e perfis ─────────────────────────────────────────
// ctx extra: cargos, users, setCargos, setUsers,
//   servicos: { inserirCargo, atualizarCargo, excluirCargo }
export function criarAcoesCargos(ctx) {
  const { servicos } = ctx;
  const semPermissao = () => !ctx.canAccess(ctx.currentUser, "admin");
  const negar = () => ctx.notify("error", MSG_SEM_PERMISSAO_ADMIN);
  const trocarAtivo = (id, ativo) => ctx.setCargos((lista) => lista.map((c) => (c.id === id ? { ...c, active: ativo } : c)));

  async function addCargo({ nome, descricao }) {
    if (semPermissao()) return negar();
    const nomeLimpo = (nome || "").trim();
    if (!nomeLimpo) return ctx.notify("error", "Informe o nome do cargo.");
    if (ctx.cargos.some((c) => mesmoTexto(c.nome, nomeLimpo))) return ctx.notify("error", "Já existe um cargo com este nome.");
    const novo = { nome: nomeLimpo, descricao: (descricao || "").trim(), active: true };
    try {
      const salvo = ctx.dbReady ? await servicos.inserirCargo(novo) : { ...novo, id: Date.now() };
      ctx.setCargos((lista) => [...lista, salvo]);
      ctx.notify("success", `Cargo "${nomeLimpo}" cadastrado.`);
      return true;
    } catch (erro) {
      ctx.notify("error", "Erro ao cadastrar cargo: " + erro.message);
    }
  }

  async function editarCargo(id, dados) {
    if (semPermissao()) return negar();
    const nomeLimpo = (dados.nome || "").trim();
    const descricaoLimpa = (dados.descricao || "").trim();
    if (!nomeLimpo) return ctx.notify("error", "Informe o nome do cargo.");
    if (ctx.cargos.some((c) => c.id !== id && mesmoTexto(c.nome, nomeLimpo))) return ctx.notify("error", "Já existe outro cargo com este nome.");
    ctx.setCargos((lista) => lista.map((c) => (c.id === id ? { ...c, nome: nomeLimpo, descricao: descricaoLimpa } : c)));
    // Mantém o nome do perfil sincronizado nos usuários vinculados a este cargo.
    ctx.setUsers((lista) => lista.map((u) => (u.cargoId === id ? { ...u, role: nomeLimpo } : u)));
    if (ctx.dbReady) {
      try {
        await servicos.atualizarCargo(id, { nome: nomeLimpo, descricao: descricaoLimpa });
      } catch (erro) {
        ctx.notify("error", "Erro: " + erro.message);
        return;
      }
    }
    ctx.notify("success", `Cargo "${nomeLimpo}" atualizado.`);
  }

  async function toggleCargo(id) {
    if (semPermissao()) return negar();
    const ativo = !ctx.cargos.find((c) => c.id === id)?.active;
    trocarAtivo(id, ativo);
    if (!ctx.dbReady) return;
    try {
      await servicos.atualizarCargo(id, { ativo });
    } catch (e) {
      trocarAtivo(id, !ativo);
      ctx.notify("error", "Não foi possível salvar o cargo: " + (e.message || e));
    }
  }

  async function removerCargo(id) {
    if (semPermissao()) return negar();
    if (ctx.users.some((u) => u.cargoId === id)) return ctx.notify("error", "Não é possível excluir: há usuários vinculados a este cargo. Inative-o.");
    const cargo = ctx.cargos.find((c) => c.id === id);
    ctx.setCargos((lista) => lista.filter((c) => c.id !== id));
    if (ctx.dbReady) {
      try {
        await servicos.excluirCargo(id);
      } catch (e) {
        if (cargo) ctx.setCargos((lista) => [...lista, cargo]);
        ctx.notify("error", "Erro ao excluir: " + e.message);
        return;
      }
    }
    ctx.notify("success", `Cargo "${cargo?.nome || ""}" excluído.`);
  }

  return { addCargo, editarCargo, toggleCargo, removerCargo };
}

// ── Mesas (migration 122) ───────────────────────────────────
// Traduz as mensagens de erro das RPCs de mesas para texto amigável: o erro
// bruto do Postgres/PostgREST nunca chega à tela. A exclusão física de mesas é
// proibida por política (mesa_exclusao_nao_permitida); o mapeamento fica de
// defesa para qualquer chamada antiga ou manual à RPC.
const TRADUCOES_ERRO_MESA = [
  [/duplicate|unique|idx_tab_mesas_numero_loja|mesa_numero_duplicado/i, "Já existe uma mesa com esse número nesta loja."],
  [/does not exist|schema cache|PGRST20[24]/i, "RPC de mesas ainda não existe no Supabase. Rode a migration 122 no SQL Editor."],
  [/not_authenticated/i, "Sessão expirada — faça login novamente."],
  [/forbidden/i, "Você não tem permissão para administrar mesas desta loja."],
  [/loja_obrigatoria|loja_invalida/i, "Selecione uma empresa válida antes de continuar."],
  [/mesa_numero_invalido/i, "Informe um número de mesa válido (1–999)."],
  [/mesa_possui_historico/i, "Esta mesa possui movimentações registradas e não pode ser excluída. Desative a mesa para preservar o histórico."],
  [/mesa_exclusao_nao_permitida/i, "Para preservar o histórico da operação, mesas não podem ser excluídas. Desative a mesa quando ela não estiver mais em uso."],
  [/mesa_nao_encontrada/i, "Mesa não encontrada (pode já ter sido removida)."],
];

export function mensagemErroMesa(e, acaoGenerica) {
  const texto = String(e?.message || e || "");
  const encontrada = TRADUCOES_ERRO_MESA.find(([padrao]) => padrao.test(texto));
  return encontrada ? encontrada[1] : acaoGenerica + texto;
}

const numeroDeMesaValido = (numero) => !!numero && numero >= 1 && numero <= 999;
const mesaDaLoja = (mesa, lojaId) => mesa.lojaId === lojaId || (mesa.lojaId == null && lojaId == null);

// ctx extra: lojaAtual, mesas, setMesas,
//   servicos: { inserirMesa, atualizarMesa, excluirMesa }
export function criarAcoesMesas(ctx) {
  const { servicos } = ctx;
  const semPermissao = () => !ctx.canAccess(ctx.currentUser, "admin");
  const negar = () => ctx.notify("error", MSG_SEM_PERMISSAO_ADMIN);
  const substituir = (id, nova) => ctx.setMesas((lista) => lista.map((m) => (m.id === id ? nova : m)));

  async function addMesa({ numero, nome, capacidade, localizacao }) {
    if (semPermissao()) return negar();
    const numeroMesa = parseInt(numero, 10);
    if (!numeroDeMesaValido(numeroMesa)) return ctx.notify("error", "Informe um número de mesa válido (1–999).");
    const lojaId = ctx.lojaAtual ?? null;
    if (ctx.mesas.filter((m) => mesaDaLoja(m, lojaId)).some((m) => m.numero === numeroMesa)) return ctx.notify("error", `Mesa ${numeroMesa} já cadastrada.`);
    const nova = {
      numero: numeroMesa,
      nome: (nome || "").trim(),
      capacidade: capacidade ? parseInt(capacidade, 10) : null,
      lojaId,
      localizacao: (localizacao || "").trim() || null,
    };
    try {
      const salva = ctx.dbReady ? await servicos.inserirMesa(nova) : { ...nova, id: Date.now(), active: true };
      ctx.setMesas((lista) => [...lista, salva]);
      ctx.notify("success", `Mesa Nº ${doisDigitos(numeroMesa)} cadastrada.`);
      return true;
    } catch (e) {
      ctx.notify("error", mensagemErroMesa(e, "Erro ao cadastrar mesa: "));
    }
  }

  // app_atualizar_mesa é um UPDATE total, não um patch: o registro COMPLETO é
  // enviado, mesclando o formulário com o estado atual para não zerar
  // observacao/permiteTablet/permiteQr nem trocar `active` sem querer.
  async function editarMesa(id, dados) {
    if (semPermissao()) return negar();
    const atual = ctx.mesas.find((m) => m.id === id);
    if (!atual) return ctx.notify("error", "Mesa não encontrada (pode já ter sido removida).");
    const numeroMesa = parseInt(dados.numero, 10);
    if (!numeroDeMesaValido(numeroMesa)) return ctx.notify("error", "Número de mesa inválido.");
    const lojaId = ctx.lojaAtual ?? null;
    if (ctx.mesas.some((m) => m.id !== id && m.numero === numeroMesa && mesaDaLoja(m, lojaId))) return ctx.notify("error", `Mesa ${numeroMesa} já cadastrada.`);
    const nome = (dados.nome || "").trim();
    const capacidade = dados.capacidade ? parseInt(dados.capacidade, 10) : null;
    const localizacao = (dados.localizacao || "").trim() || null;
    ctx.setMesas((lista) => lista.map((m) => (m.id === id ? { ...m, numero: numeroMesa, nome, capacidade, localizacao } : m)));
    if (ctx.dbReady) {
      try {
        await servicos.atualizarMesa(id, { ...atual, numero: numeroMesa, nome, capacidade, localizacao });
      } catch (e) {
        substituir(id, atual);
        ctx.notify("error", mensagemErroMesa(e, "Erro ao salvar mesa: "));
        return;
      }
    }
    ctx.notify("success", `Mesa Nº ${doisDigitos(numeroMesa)} atualizada.`);
  }

  // Também envia o registro completo (o contrato lê `active`, não `ativo`).
  async function toggleMesa(id) {
    if (semPermissao()) return negar();
    const mesa = ctx.mesas.find((m) => m.id === id);
    if (!mesa) return;
    const active = !mesa.active;
    ctx.setMesas((lista) => lista.map((m) => (m.id === id ? { ...m, active } : m)));
    if (!ctx.dbReady) return;
    try {
      await servicos.atualizarMesa(id, { ...mesa, active });
    } catch (e) {
      substituir(id, mesa);
      ctx.notify("error", mensagemErroMesa(e, "Erro ao alterar status: "));
    }
  }

  async function removerMesa(id) {
    if (semPermissao()) return negar();
    const mesa = ctx.mesas.find((m) => m.id === id);
    if (!mesa) return;
    ctx.setMesas((lista) => lista.filter((m) => m.id !== id));
    if (ctx.dbReady) {
      try {
        await servicos.excluirMesa(id);
      } catch (e) {
        ctx.setMesas((lista) => [...lista, mesa]);
        ctx.notify("error", mensagemErroMesa(e, "Erro ao excluir mesa: "));
        return;
      }
    }
    ctx.notify("success", `Mesa Nº ${doisDigitos(mesa?.numero || "")} excluída.`);
  }

  return { addMesa, editarMesa, toggleMesa, removerMesa };
}

// ── Operadores de caixa (migration 266) ─────────────────────
// Cadastro simples (nome + código), distinto do usuário do painel.
// ctx extra: lojaAtual, setOperadoresCaixa, confirmar(opcoes),
//   servicos: { inserirOperadorCaixa, atualizarOperadorCaixa, excluirOperadorCaixa }
export function criarAcoesOperadoresCaixa(ctx) {
  const { servicos } = ctx;

  // Só a gestão (acesso admin) cadastra/altera/remove operadores — o usuário de caixa apenas usa.
  function podeGerir() {
    if (!ctx.podeGerirOperadores || ctx.podeGerirOperadores()) return true;
    ctx.notify("error", "Somente a gestão pode criar, alterar ou excluir operadores.");
    return false;
  }

  async function criarOperadorCaixaFn(dados) {
    if (!podeGerir()) return;
    try {
      const criado = await servicos.inserirOperadorCaixa({ ...dados, lojaId: ctx.lojaAtual });
      ctx.setOperadoresCaixa((lista) => [...lista, criado]);
      ctx.notify("success", "Operador cadastrado.");
      return criado;
    } catch (e) {
      ctx.notify("error", "Erro ao cadastrar operador: " + (servicos.mensagemErroCaixa ? servicos.mensagemErroCaixa(e) : (e.message || e)));
    }
  }

  async function editarOperadorCaixaFn(operadorId, campos) {
    if (!podeGerir()) return;
    try {
      const atualizado = await servicos.atualizarOperadorCaixa(operadorId, campos);
      ctx.setOperadoresCaixa((lista) => lista.map((o) => (o.id === operadorId ? atualizado : o)));
      ctx.notify("success", "Operador atualizado.");
      return atualizado;
    } catch (e) {
      ctx.notify("error", "Erro ao atualizar operador: " + (servicos.mensagemErroCaixa ? servicos.mensagemErroCaixa(e) : (e.message || e)));
    }
  }

  async function removerOperadorCaixaFn(id) {
    if (!podeGerir()) return;
    const resposta = await ctx.confirmar({ titulo: "Remover operador de caixa", mensagem: "Remover este operador de caixa?", confirmar: "Remover" });
    if (resposta === null) return;
    try {
      await servicos.excluirOperadorCaixa(id);
      ctx.setOperadoresCaixa((lista) => lista.filter((o) => o.id !== id));
      ctx.notify("success", "Operador removido.");
    } catch (e) {
      ctx.notify("error", "Erro ao remover operador: " + (servicos.mensagemErroCaixa ? servicos.mensagemErroCaixa(e) : (e.message || e)));
    }
  }

  return { criarOperadorCaixaFn, editarOperadorCaixaFn, removerOperadorCaixaFn };
}

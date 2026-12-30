// Ações de gestão do painel admin (categorias, empresas, plano, promoções,
// fidelidade e caixa), fora do App. Cada fábrica recebe um `ctx` remontado a
// cada render; as funções leem o estado do momento em que foram criadas.
//
// ctx comum = { currentUser, canAccess(user, id), notify(tipo, texto), dbReady, lojaAtual, servicos: {...} }

import { MSG_SEM_PERMISSAO_ADMIN } from "./acoesCadastrosBasicos.js";

export const MSG_IMPRESSORA_CATEGORIA_OBRIGATORIA = "Selecione a impressora da categoria (obrigatória).";

const numeroOuNulo = (valor) => (valor != null && valor !== "" ? Number(valor) : null);
const mensagemDe = (erro) => erro.message || erro;

function permissaoAdmin(ctx) {
  return {
    falta: () => !ctx.canAccess(ctx.currentUser, "admin"),
    negar: () => ctx.notify("error", MSG_SEM_PERMISSAO_ADMIN),
  };
}

// ── Categorias do cardápio ──────────────────────────────────
// ctx extra: categoriasDb, setCategoriasDb,
//   servicos: { inserirCategoria, atualizarCategoria, excluirCategoria }
export function criarAcoesCategoriasBasicas(ctx) {
  const { servicos } = ctx;
  const admin = permissaoAdmin(ctx);
  const trocarAtiva = (id, active) => ctx.setCategoriasDb((lista) => lista.map((c) => (c.id === id ? { ...c, active } : c)));

  async function addCategoria(nomeInformado, extras = {}) {
    if (admin.falta()) return admin.negar();
    const nome = nomeInformado.trim();
    if (!nome) return ctx.notify("error", "Informe o nome da categoria.");
    if (ctx.categoriasDb.some((c) => c.nome.toLowerCase() === nome.toLowerCase())) return ctx.notify("error", "Categoria já existe.");
    try {
      const setorId = numeroOuNulo(extras.setorId);
      const impressoraId = numeroOuNulo(extras.impressoraId);
      if (!impressoraId) return ctx.notify("error", MSG_IMPRESSORA_CATEGORIA_OBRIGATORIA);
      const nova = ctx.dbReady
        ? await servicos.inserirCategoria(nome, ctx.lojaAtual, { setorId, impressoraId })
        : { id: Date.now(), nome, active: true, lojaId: ctx.lojaAtual, setorId, impressoraId };
      ctx.setCategoriasDb((lista) => [...lista, nova]);
      ctx.notify("success", "Categoria cadastrada.");
      return true;
    } catch (err) {
      ctx.notify("error", "Erro ao cadastrar: " + err.message);
    }
  }

  async function toggleCategoria(id) {
    if (admin.falta()) return admin.negar();
    const active = !ctx.categoriasDb.find((c) => c.id === id)?.active;
    trocarAtiva(id, active);
    if (!ctx.dbReady) return;
    try {
      await servicos.atualizarCategoria(id, { ativo: active });
    } catch (e) {
      trocarAtiva(id, !active);
      ctx.notify("error", "Não foi possível salvar a categoria: " + mensagemDe(e));
    }
  }

  async function removerCategoria(id) {
    if (admin.falta()) return admin.negar();
    const excluida = ctx.categoriasDb.find((c) => c.id === id);
    ctx.setCategoriasDb((lista) => lista.filter((c) => c.id !== id));
    if (ctx.dbReady) {
      try {
        await servicos.excluirCategoria(id);
      } catch (e) {
        if (excluida) ctx.setCategoriasDb((lista) => [...lista, excluida]);
        ctx.notify("error", "Erro ao excluir: " + e.message);
        return;
      }
    }
    ctx.notify("success", "Categoria excluída.");
  }

  return { addCategoria, toggleCategoria, removerCategoria };
}

// ── Empresas (multi-empresa), cardápio externo, CRM e plano ──
// ctx extra: isSuperAdmin, lojas, users, setLojas, setUsers, setLiberacoes, setAssinaturas, auditar,
//   servicos: { atualizarLoja, atualizarUsuariosPorLoja, salvarLiberacao, fetchLiberacoes, salvarAssinatura }
export function criarAcoesEmpresa(ctx) {
  const { servicos } = ctx;
  const admin = permissaoAdmin(ctx);
  const alterarLoja = (id, campos) => ctx.setLojas((lista) => lista.map((l) => (l.id === id ? { ...l, ...campos } : l)));
  const doGrupo = (u, lojaId) => u.lojaId === lojaId && !u.superAdmin;

  async function toggleLoja(id) {
    if (admin.falta()) return admin.negar();
    const loja = ctx.lojas.find((l) => l.id === id);
    const active = !loja?.active;
    // Atualiza a empresa e, em cascata, todos os usuários dela (estado imediato, sem refresh).
    alterarLoja(id, { active });
    ctx.setUsers((lista) => lista.map((u) => (doGrupo(u, id) ? { ...u, active } : u)));
    if (ctx.dbReady) {
      try {
        await servicos.atualizarLoja(id, { ativo: active });
        // Persiste o vínculo: ativa/inativa todos os usuários da empresa no banco.
        await servicos.atualizarUsuariosPorLoja(id, { ativo: active });
      } catch (err) {
        ctx.notify("error", "Erro ao salvar no banco: " + err.message);
        return;
      }
    }
    const qtd = ctx.users.filter((u) => doGrupo(u, id)).length;
    const nome = loja?.nome || "";
    ctx.notify("success", active
      ? `Empresa "${nome}" reativada — ${qtd} usuário(s) reativado(s).`
      : `Empresa "${nome}" inativada — ${qtd} usuário(s) inativado(s).`);
  }

  // Logo da empresa (usada nas comandas QR).
  async function salvarLogoEmpresa(id, logoUrl) {
    if (admin.falta()) return admin.negar();
    if (!id) return ctx.notify("error", "Selecione uma empresa em foco para salvar a logo.");
    alterarLoja(id, { logoUrl });
    if (ctx.dbReady) {
      try {
        await servicos.atualizarLoja(id, { logo_url: logoUrl });
      } catch (e) {
        ctx.notify("error", "Erro ao salvar a logo: " + e.message);
        return;
      }
    }
    ctx.notify("success", logoUrl ? "Logo da empresa salva." : "Logo removida.");
    return true;
  }

  // Configurações do cardápio externo (migration 033) — config_externo jsonb.
  // O modo de uso é editado só pelo Cadastro da Empresa (editarLoja).
  async function salvarConfigExterno(id, config) {
    if (admin.falta()) { admin.negar(); return false; }
    if (!id) { ctx.notify("error", "Selecione uma empresa em foco."); return false; }
    if (ctx.dbReady) {
      try {
        await servicos.atualizarLoja(id, { config_externo: config });
      } catch (e) {
        ctx.notify("error", "Erro ao salvar configurações: " + mensagemDe(e));
        return false;
      }
    }
    // Só confirma no estado local depois que o banco aceitou a atualização.
    alterarLoja(id, { configExterno: config });
    ctx.notify("success", "Configurações do cardápio externo salvas.");
    return true;
  }

  // Regras do CRM (migration 060) — config_crm jsonb { vipPedidos, vipValor, inatividadeDias }.
  async function salvarConfigCrm(config) {
    if (admin.falta()) return admin.negar();
    const id = ctx.lojaAtual;
    if (!id) return ctx.notify("error", "Selecione uma empresa em foco para salvar as regras do CRM.");
    alterarLoja(id, { configCrm: config });
    if (ctx.dbReady) {
      try {
        await servicos.atualizarLoja(id, { config_crm: config });
      } catch (e) {
        ctx.notify("error", "Erro ao salvar regras do CRM: " + mensagemDe(e));
        return;
      }
    }
    ctx.notify("success", "Regras do CRM salvas.");
    return true;
  }

  // Assinatura/plano por empresa (somente administrador geral).
  async function definirLiberacao(ajuste) {
    if (!ctx.isSuperAdmin) return ctx.notify("error", "Somente o administrador geral altera os módulos da empresa.");
    if (!ajuste.lojaId) return ctx.notify("error", "Selecione a empresa em foco.");
    try {
      await servicos.salvarLiberacao(ajuste);
      ctx.setLiberacoes(await servicos.fetchLiberacoes());
      ctx.auditar("alterar_modulo", "plano", ajuste.lojaId, { alvo: `${ajuste.alvoTipo}:${ajuste.alvo}`, acao: ajuste.acao });
      ctx.notify("success", "Módulos da empresa atualizados.");
      return true;
    } catch (err) {
      ctx.notify("error", "Erro ao salvar o módulo: " + mensagemDe(err));
    }
  }

  async function definirAssinatura(lojaId, campos) {
    if (!ctx.isSuperAdmin) return ctx.notify("error", "Somente o administrador geral altera o plano da empresa.");
    if (!lojaId) return ctx.notify("error", "Selecione a empresa em foco.");
    try {
      const nova = await servicos.salvarAssinatura(lojaId, campos);
      ctx.setAssinaturas((lista) => [...lista.filter((a) => a.lojaId !== lojaId), nova]);
      ctx.auditar("alterar_plano", "plano", lojaId, { status: campos.status, planoId: campos.planoId });
      ctx.notify("success", "Plano/assinatura atualizado.");
      return true;
    } catch (err) {
      ctx.notify("error", "Erro ao salvar assinatura: " + mensagemDe(err));
    }
  }

  return { toggleLoja, salvarLogoEmpresa, salvarConfigExterno, salvarConfigCrm, definirLiberacao, definirAssinatura };
}

// ── Promoções (migration 039) ───────────────────────────────
// ctx extra: promocoes, setPromocoes,
//   servicos: { inserirPromocao, atualizarPromocao, excluirPromocao }
export function criarAcoesPromocoes(ctx) {
  const { servicos } = ctx;
  const admin = permissaoAdmin(ctx);
  const alterar = (id, campos) => ctx.setPromocoes((lista) => lista.map((p) => (p.id === id ? { ...p, ...campos } : p)));

  async function addPromocao(dados) {
    if (admin.falta()) return admin.negar();
    if (!dados.nome?.trim()) return ctx.notify("error", "Informe o nome da promoção.");
    const nova = { ...dados, lojaId: ctx.lojaAtual };
    if (ctx.dbReady) {
      try {
        const criada = await servicos.inserirPromocao(nova);
        ctx.setPromocoes((lista) => [criada, ...lista]);
      } catch (e) {
        return ctx.notify("error", "Erro ao criar promoção: " + mensagemDe(e));
      }
    } else {
      ctx.setPromocoes((lista) => [{ ...nova, id: Date.now() }, ...lista]);
    }
    ctx.notify("success", "Promoção criada.");
    return true;
  }

  async function editarPromocao(id, dados) {
    if (admin.falta()) return admin.negar();
    alterar(id, dados);
    if (ctx.dbReady) {
      try {
        await servicos.atualizarPromocao(id, { ...dados, lojaId: ctx.lojaAtual });
      } catch (e) {
        return ctx.notify("error", "Erro ao salvar: " + mensagemDe(e));
      }
    }
    ctx.notify("success", "Promoção atualizada.");
    return true;
  }

  async function togglePromocao(id) {
    const promocao = ctx.promocoes.find((p) => p.id === id);
    const ativo = !promocao?.ativo;
    alterar(id, { ativo });
    if (!ctx.dbReady) return;
    try {
      await servicos.atualizarPromocao(id, { ...promocao, ativo, lojaId: promocao?.lojaId ?? ctx.lojaAtual });
    } catch (e) {
      alterar(id, { ativo: !ativo }); // o banco recusou: a tela volta ao que está valendo
      ctx.notify("error", "Não foi possível alterar a promoção: " + mensagemDe(e));
    }
  }

  async function removerPromocao(id) {
    if (admin.falta()) return admin.negar();
    ctx.setPromocoes((lista) => lista.filter((p) => p.id !== id));
    if (ctx.dbReady) {
      try {
        await servicos.excluirPromocao(id);
      } catch (e) {
        ctx.notify("error", "Erro ao excluir: " + mensagemDe(e));
        return;
      }
    }
    ctx.notify("success", "Promoção excluída.");
  }

  return { addPromocao, editarPromocao, togglePromocao, removerPromocao };
}

// ── Fidelidade (migration 043) ──────────────────────────────
// ctx extra: setFidRegras, setFidRecompensas, setFidTransacoes,
//   servicos: { salvarFidelidadeRegra, fetchFidelidadeRegras, inserirRecompensa, excluirRecompensa,
//               atualizarRecompensa, lancarPontosManual, juntarTransacoes, mensagemDeRecusaDePontos }
export function criarAcoesFidelidade(ctx) {
  const { servicos } = ctx;
  const porPontos = (a, b) => a.pontosNecessarios - b.pontosNecessarios;

  async function salvarRegraFid(campos) {
    if (!ctx.canAccess(ctx.currentUser, "admin")) return ctx.notify("error", "Sem permissão.");
    try {
      await servicos.salvarFidelidadeRegra(ctx.lojaAtual, campos);
      ctx.setFidRegras(await servicos.fetchFidelidadeRegras());
      ctx.notify("success", "Regra de fidelidade salva.");
    } catch (e) {
      ctx.notify("error", "Erro ao salvar regra: " + mensagemDe(e));
    }
  }

  async function addRecompensaFid(dados) {
    if (!dados.nome?.trim()) return ctx.notify("error", "Informe o nome da recompensa.");
    try {
      const criada = await servicos.inserirRecompensa({ ...dados, lojaId: ctx.lojaAtual });
      ctx.setFidRecompensas((lista) => [...lista, criada].sort(porPontos));
      ctx.notify("success", "Recompensa criada.");
    } catch (e) {
      ctx.notify("error", "Erro ao criar recompensa: " + mensagemDe(e));
    }
  }

  async function removerRecompensaFid(id) {
    ctx.setFidRecompensas((lista) => lista.filter((r) => r.id !== id));
    try {
      await servicos.excluirRecompensa(id);
    } catch (e) {
      ctx.notify("error", "Erro ao excluir: " + mensagemDe(e));
    }
  }

  async function editarRecompensaFid(id, campos) {
    if (campos.nome != null && !campos.nome.trim()) return ctx.notify("error", "Informe o nome da recompensa.");
    const pontosAtualizados = (r) => (campos.pontosNecessarios != null ? Number(campos.pontosNecessarios) || 0 : r.pontosNecessarios);
    ctx.setFidRecompensas((lista) => lista
      .map((r) => (r.id === id ? { ...r, ...campos, pontosNecessarios: pontosAtualizados(r) } : r))
      .sort(porPontos));
    try {
      await servicos.atualizarRecompensa(id, campos);
      ctx.notify("success", "Recompensa atualizada.");
    } catch (e) {
      ctx.notify("error", "Erro ao atualizar: " + mensagemDe(e));
    }
  }

  async function lancarPontos(clienteId, pontos, tipo, descricao, recompensaId = null) {
    if (!clienteId || !pontos) return;
    try {
      const transacao = await servicos.lancarPontosManual({ lojaId: ctx.lojaAtual, clienteId, pontos, tipo, descricao, recompensaId });
      ctx.setFidTransacoes((lista) => servicos.juntarTransacoes([transacao], lista));
      ctx.notify("success", tipo === "redeem" ? "Resgate registrado." : "Pontos lançados.");
    } catch (e) {
      ctx.notify("error", "Erro ao lançar pontos: " + servicos.mensagemDeRecusaDePontos(e));
    }
  }

  return { salvarRegraFid, addRecompensaFid, removerRecompensaFid, editarRecompensaFid, lancarPontos };
}

// ── Fechamento de caixa (migration 042) ─────────────────────
// ctx extra: caixaAberto, setCaixas, auditar,
//   servicos: { abrirCaixa, registrarMovimentoCaixa, fecharCaixa, conferirTesouraria }
export function criarAcoesCaixa(ctx) {
  const { servicos } = ctx;
  const idDoUsuario = () => ctx.currentUser?.id ?? null;
  const substituir = (caixa) => ctx.setCaixas((lista) => lista.map((c) => (c.id === caixa.id ? caixa : c)));

  // Erros do banco da migration 360 (senha incorreta, PDV em uso…) viram frase clara; sem tradutor, a mensagem original.
  const textoDoErro = (e) => (ctx.servicos.mensagemErroCaixa ? ctx.servicos.mensagemErroCaixa(e) : mensagemDe(e));

  async function abrirCaixaFn(valorAbertura, operadorAberturaId = null, extra = {}) {
    if (ctx.politicaCaixa?.controla === false) return ctx.notify("error", "Esta empresa não controla abertura e fechamento de caixa.");
    if (!ctx.canAccess(ctx.currentUser, "cashier") && !ctx.canAccess(ctx.currentUser, "admin")) return ctx.notify("error", "Sem permissão para abrir o caixa.");
    if (!ctx.dbReady) return ctx.notify("error", "Sistema offline.");
    // Mais de um caixa na loja só com a migration 394 no banco.
    if ((ctx.caixaAberto || ctx.caixasAbertos?.length) && !(await servicos.podeAbrirMaisUm?.())) return ctx.notify("error", "Já existe um caixa aberto.");
    try {
      const caixa = await servicos.abrirCaixa({ lojaId: ctx.lojaAtual, valorAbertura, abertoPor: idDoUsuario(), operadorAberturaId, pdvId: extra.pdvId ?? null, senhaOperador: extra.senha });
      ctx.setCaixas((lista) => [caixa, ...lista.filter((c) => c.id !== caixa.id)]);
      ctx.auditar("abrir_caixa", "caixa", caixa.id, { abertura: valorAbertura, operadorAberturaId, pdvId: extra.pdvId ?? null });
      ctx.notify("success", "Caixa aberto.");
      return caixa;
    } catch (e) {
      ctx.notify("error", "Erro ao abrir caixa: " + textoDoErro(e));
    }
  }

  async function movimentarCaixaFn(tipo, valor, descricao, pin) {
    if (!ctx.caixaAberto) return ctx.notify("error", "Nenhum caixa aberto.");
    if (!(Number(valor) > 0)) return ctx.notify("error", "Informe um valor válido.");
    try {
      await servicos.registrarMovimentoCaixa({ caixaId: ctx.caixaAberto.id, lojaId: ctx.lojaAtual, tipo, valor, descricao, usuarioId: idDoUsuario(), pin });
      ctx.notify("success", tipo === "suprimento" ? "Suprimento registrado." : "Sangria registrada.");
      return true;
    } catch (e) {
      ctx.notify("error", "Erro ao registrar: " + textoDoErro(e));
    }
  }

  async function fecharCaixaFn(valorContado, esperado, diferenca, operadorFechamentoId = null, valoresInformados = null, senhaOperador = null, pin = null) {
    if (!ctx.caixaAberto) return ctx.notify("error", "Nenhum caixa aberto.");
    try {
      const caixa = await servicos.fecharCaixa(ctx.caixaAberto.id, {
        valorFechamento: valorContado, valorEsperado: esperado, diferenca, fechadoPor: idDoUsuario(), operadorFechamentoId, valoresInformados, senhaOperador, pin,
      });
      substituir(caixa);
      // Com a migration 393 a auditoria do fechamento é gravada pelo servidor.
      if (!caixa.gravadoNoServidor) ctx.auditar("fechar_caixa", "caixa", caixa.id, { contado: valorContado, esperado, diferenca, operadorFechamentoId, valoresInformados });
      ctx.notify("success", "Caixa fechado.");
      return caixa;
    } catch (e) {
      ctx.notify("error", "Erro ao fechar caixa: " + textoDoErro(e));
    }
  }

  // Conferência da tesouraria (migration 278, Relatório de Fechamento F12): o
  // caixa fecha "pendente de conferência"; o financeiro confere o dinheiro
  // físico contra a fita e já define o fundo de troco do próximo turno.
  async function conferirTesourariaFn(caixaId, proximoFundoTroco) {
    try {
      const caixa = await servicos.conferirTesouraria(caixaId, { conferidoPor: idDoUsuario(), proximoFundoTroco });
      substituir(caixa);
      ctx.auditar("conferir_tesouraria", "caixa", caixaId, { proximoFundoTroco });
      ctx.notify("success", "Conferência da tesouraria registrada.");
      return true;
    } catch (e) {
      ctx.notify("error", "Erro ao registrar conferência: " + mensagemDe(e));
    }
  }

  return { abrirCaixaFn, movimentarCaixaFn, fecharCaixaFn, conferirTesourariaFn };
}

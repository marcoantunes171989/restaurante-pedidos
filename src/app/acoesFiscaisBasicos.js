// Cadastros de opções (adicionais/variações) e cadastros fiscais básicos (ICMS,
// NCM e atualização fiscal em lote), fora do App. O `ctx` é remontado a cada
// render; as funções leem o estado do momento em que foram criadas.
//
// ctx comum = { currentUser, canAccess(user, id), notify(tipo, texto), dbReady, lojaAtual, servicos: {...} }

const SEM_PERMISSAO = "Sem permissão.";
const SEM_PERMISSAO_ADMIN = "Sem permissão administrativa.";
const mensagemDe = (erro) => erro.message || erro;

const porNome = (a, b) => a.nome.localeCompare(b.nome);
const porCodigo = (a, b) => String(a.codigo).localeCompare(String(b.codigo));

// ── Adicionais e variações estruturados (migration 040) ─────
// ctx extra: setGruposOpcoes, setOpcoes,
//   servicos: { inserirGrupoOpcoes, atualizarGrupoOpcoes, excluirGrupoOpcoes, inserirOpcao, atualizarOpcao, excluirOpcao }
export function criarAcoesOpcoes(ctx) {
  const { servicos } = ctx;

  async function addGrupoOpcoes(produtoId, dados) {
    if (!ctx.canAccess(ctx.currentUser, "admin")) return ctx.notify("error", SEM_PERMISSAO);
    if (ctx.dbReady) {
      try {
        const grupo = await servicos.inserirGrupoOpcoes({ ...dados, produtoId, lojaId: ctx.lojaAtual });
        ctx.setGruposOpcoes((lista) => [...lista, grupo]);
        return grupo;
      } catch (e) {
        ctx.notify("error", "Erro ao criar grupo: " + mensagemDe(e));
        return;
      }
    }
    const grupo = { ...dados, produtoId, lojaId: ctx.lojaAtual, id: Date.now() };
    ctx.setGruposOpcoes((lista) => [...lista, grupo]);
    return grupo;
  }

  async function editarGrupoOpcoes(id, dados) {
    ctx.setGruposOpcoes((lista) => lista.map((g) => (g.id === id ? { ...g, ...dados } : g)));
    if (!ctx.dbReady) return;
    try {
      await servicos.atualizarGrupoOpcoes(id, dados);
    } catch (e) {
      ctx.notify("error", "Erro ao salvar grupo: " + mensagemDe(e));
    }
  }

  async function removerGrupoOpcoes(id) {
    ctx.setGruposOpcoes((lista) => lista.filter((g) => g.id !== id));
    ctx.setOpcoes((lista) => lista.filter((o) => o.grupoId !== id));
    if (!ctx.dbReady) return;
    try {
      await servicos.excluirGrupoOpcoes(id);
    } catch (e) {
      ctx.notify("error", "Erro ao excluir grupo: " + mensagemDe(e));
    }
  }

  async function addOpcao(grupoId, dados) {
    if (ctx.dbReady) {
      try {
        const opcao = await servicos.inserirOpcao({ ...dados, grupoId, lojaId: ctx.lojaAtual });
        ctx.setOpcoes((lista) => [...lista, opcao]);
        return opcao;
      } catch (e) {
        ctx.notify("error", "Erro ao criar opção: " + mensagemDe(e));
        return;
      }
    }
    const opcao = { ...dados, grupoId, lojaId: ctx.lojaAtual, id: Date.now() };
    ctx.setOpcoes((lista) => [...lista, opcao]);
    return opcao;
  }

  async function editarOpcao(id, dados) {
    ctx.setOpcoes((lista) => lista.map((o) => (o.id === id ? { ...o, ...dados } : o)));
    if (!ctx.dbReady) return;
    try {
      await servicos.atualizarOpcao(id, dados);
    } catch (e) {
      ctx.notify("error", "Erro ao salvar opção: " + mensagemDe(e));
    }
  }

  async function removerOpcao(id) {
    ctx.setOpcoes((lista) => lista.filter((o) => o.id !== id));
    if (!ctx.dbReady) return;
    try {
      await servicos.excluirOpcao(id);
    } catch (e) {
      ctx.notify("error", "Erro ao excluir opção: " + mensagemDe(e));
    }
  }

  return { addGrupoOpcoes, editarGrupoOpcoes, removerGrupoOpcoes, addOpcao, editarOpcao, removerOpcao };
}

// ── Regras de ICMS e NCM (módulo Fiscal, migration 081) ─────
// Vinculados por FK (Produto → NCM → ICMS).
// ctx extra: auditar, fiscalNcm, setFiscalIcms, setFiscalNcm,
//   servicos: { inserirFiscalIcms, atualizarFiscalIcms, excluirFiscalIcms, inserirFiscalNcm, atualizarFiscalNcm,
//               excluirFiscalNcm, excluirFiscalNcmLote, atualizarFiscalNcmLoteAtivo, inserirFiscalNcmLote, soDigitos, gerarIdLocal }
export function criarAcoesIcmsNcm(ctx) {
  const { servicos } = ctx;
  const semPermissao = () => !ctx.canAccess(ctx.currentUser, "admin");
  const negar = () => ctx.notify("error", SEM_PERMISSAO_ADMIN);

  async function addFiscalIcms(dados) {
    if (semPermissao()) return negar();
    if (!dados?.nome?.trim()) return ctx.notify("error", "Informe um nome para a regra de ICMS.");
    const nova = { ...dados, nome: dados.nome.trim(), lojaId: ctx.lojaAtual };
    try {
      const salva = ctx.dbReady ? await servicos.inserirFiscalIcms(nova) : { ...nova, id: Date.now(), ativo: true };
      ctx.setFiscalIcms((lista) => [...lista, salva].sort(porNome));
    } catch (e) {
      ctx.notify("error", "Erro ao salvar regra de ICMS: " + mensagemDe(e));
      return;
    }
    ctx.auditar("criar", "fiscal_icms", null, { nome: nova.nome });
    ctx.notify("success", "Regra de ICMS criada.");
    return true;
  }

  async function editarFiscalIcms(id, dados) {
    if (semPermissao()) return negar();
    ctx.setFiscalIcms((lista) => lista.map((r) => (r.id === id ? { ...r, ...dados } : r)));
    if (ctx.dbReady) {
      try {
        await servicos.atualizarFiscalIcms(id, dados);
      } catch (e) {
        ctx.notify("error", "Erro ao salvar regra de ICMS: " + mensagemDe(e));
      }
    }
    ctx.auditar("editar", "fiscal_icms", id, { nome: dados?.nome });
    return true;
  }

  async function removerFiscalIcms(id) {
    if (semPermissao()) return negar();
    ctx.setFiscalIcms((lista) => lista.filter((r) => r.id !== id));
    // NCMs que apontavam para esta regra ficam sem ICMS (FK on delete set null).
    ctx.setFiscalNcm((lista) => lista.map((n) => (n.icmsId === id ? { ...n, icmsId: null } : n)));
    if (ctx.dbReady) {
      try {
        await servicos.excluirFiscalIcms(id);
      } catch (e) {
        ctx.notify("error", "Erro ao excluir regra de ICMS: " + mensagemDe(e));
      }
    }
    ctx.auditar("excluir", "fiscal_icms", id);
  }

  async function addFiscalNcm(dados) {
    if (semPermissao()) return negar();
    if (!dados?.codigo?.trim()) return ctx.notify("error", "Informe o código do NCM.");
    // Evita duplicidade: mesmo código (comparando só os dígitos) já cadastrado.
    if (ctx.fiscalNcm.some((n) => servicos.soDigitos(n.codigo) === servicos.soDigitos(dados.codigo))) return ctx.notify("error", `NCM ${dados.codigo} já está cadastrado.`);
    const novo = { ...dados, codigo: dados.codigo.trim(), lojaId: ctx.lojaAtual };
    try {
      const salvo = ctx.dbReady ? await servicos.inserirFiscalNcm(novo) : { ...novo, id: Date.now(), ativo: true };
      ctx.setFiscalNcm((lista) => [...lista, salvo].sort(porCodigo));
    } catch (e) {
      ctx.notify("error", "Erro ao salvar NCM: " + mensagemDe(e));
      return;
    }
    ctx.auditar("criar", "fiscal_ncm", null, { codigo: novo.codigo });
    ctx.notify("success", "NCM cadastrado.");
    return true;
  }

  async function editarFiscalNcm(id, dados) {
    if (semPermissao()) return negar();
    ctx.setFiscalNcm((lista) => lista.map((n) => (n.id === id ? { ...n, ...dados } : n)));
    if (ctx.dbReady) {
      try {
        await servicos.atualizarFiscalNcm(id, dados);
      } catch (e) {
        ctx.notify("error", "Erro ao salvar NCM: " + mensagemDe(e));
      }
    }
    ctx.auditar("editar", "fiscal_ncm", id, { codigo: dados?.codigo });
    return true;
  }

  async function removerFiscalNcm(id) {
    if (semPermissao()) return negar();
    ctx.setFiscalNcm((lista) => lista.filter((n) => n.id !== id));
    if (ctx.dbReady) {
      try {
        await servicos.excluirFiscalNcm(id);
      } catch (e) {
        ctx.notify("error", "Erro ao excluir NCM: " + mensagemDe(e));
      }
    }
    ctx.auditar("excluir", "fiscal_ncm", id);
  }

  // NCM em lote (desempenho): exclusão e ativar/inativar de vários ids de uma vez.
  async function excluirFiscalNcmEmLote(ids) {
    if (semPermissao()) return negar();
    if (!ids?.length) return;
    const alvo = new Set(ids.map(String));
    ctx.setFiscalNcm((lista) => lista.filter((n) => !alvo.has(String(n.id))));
    if (ctx.dbReady) {
      try {
        await servicos.excluirFiscalNcmLote(ids);
      } catch (e) {
        ctx.notify("error", "Erro ao excluir NCMs: " + mensagemDe(e));
      }
    }
    ctx.auditar("excluir_lote", "fiscal_ncm", null, { qtd: ids.length });
    ctx.notify("success", `${ids.length} NCM(s) excluído(s).`);
  }

  async function inativarFiscalNcmEmLote(ids, ativo) {
    if (semPermissao()) return negar();
    if (!ids?.length) return;
    const alvo = new Set(ids.map(String));
    ctx.setFiscalNcm((lista) => lista.map((n) => (alvo.has(String(n.id)) ? { ...n, ativo: !!ativo } : n)));
    if (ctx.dbReady) {
      try {
        await servicos.atualizarFiscalNcmLoteAtivo(ids, ativo);
      } catch (e) {
        ctx.notify("error", "Erro ao atualizar NCMs: " + mensagemDe(e));
      }
    }
    ctx.auditar(ativo ? "ativar_lote" : "inativar_lote", "fiscal_ncm", null, { qtd: ids.length });
  }

  // Importação da TIPI (XLSX): insere os NCMs válidos em blocos, reportando o
  // progresso pelo callback. `linhas` já vem validada e sem duplicatas.
  async function importarFiscalNcmLote(linhas, onProgress) {
    if (semPermissao()) { negar(); return 0; }
    const TAMANHO_BLOCO = 200;
    let inseridos = [];
    for (let inicio = 0; inicio < linhas.length; inicio += TAMANHO_BLOCO) {
      const bloco = linhas.slice(inicio, inicio + TAMANHO_BLOCO).map((l) => ({ ...l, lojaId: ctx.lojaAtual, ativo: true }));
      try {
        const salvos = ctx.dbReady ? await servicos.inserirFiscalNcmLote(bloco) : bloco.map((l) => ({ ...l, id: servicos.gerarIdLocal() }));
        inseridos = inseridos.concat(salvos);
      } catch (e) {
        ctx.notify("error", "Erro na importação: " + mensagemDe(e));
        break;
      }
      onProgress?.(Math.min(inicio + TAMANHO_BLOCO, linhas.length), linhas.length);
    }
    if (inseridos.length) {
      ctx.setFiscalNcm((lista) => [...lista, ...inseridos].sort(porCodigo));
      ctx.auditar("importar", "fiscal_ncm", null, { qtd: inseridos.length });
      ctx.notify("success", `${inseridos.length} NCM(s) importado(s) da TIPI.`);
    }
    return inseridos.length;
  }

  return {
    addFiscalIcms, editarFiscalIcms, removerFiscalIcms,
    addFiscalNcm, editarFiscalNcm, removerFiscalNcm,
    excluirFiscalNcmEmLote, inativarFiscalNcmEmLote, importarFiscalNcmLote,
  };
}

// ── Atualização fiscal em lote (Fase 3 e 5) ─────────────────
const COLUNA_DO_CAMPO_FISCAL = { ncmId: "ncm_id", cfopId: "cfop_id", pisId: "pis_id", cofinsId: "cofins_id", ipiId: "ipi_id", cestId: "cest_id", lojaFiscalRegraId: "loja_fiscal_regra_id" };
const ERROS_DO_LOTE = {
  SEM_JUSTIFICATIVA: "Escreva o motivo da alteração (pelo menos 5 letras).",
  NADA_A_ALTERAR: "Nenhum produto desta loja para alterar.",
  NADA_A_REVERTER: "Esta alteração já foi revertida.",
  CONFLITO: "Nada foi revertido: um dos produtos mudou depois deste lote. Confira a lista e revise.",
};

// ctx extra: auditar, setProducts, setFiscalLoteLog,
//   servicos: { atualizarProdutosFiscalLote, inserirFiscalLoteLog, marcarFiscalLoteLogRevertido, gerarTid }
export function criarAcoesFiscalLote(ctx) {
  const { servicos } = ctx;
  const semPermissao = () => !ctx.canAccess(ctx.currentUser, "admin");
  const negar = () => ctx.notify("error", SEM_PERMISSAO_ADMIN);
  const mesclarNosProdutos = (idsComoTexto, resolverCampos) => ctx.setProducts((lista) => lista.map((p) => (idsComoTexto.has(String(p.id)) ? { ...p, ...resolverCampos(p) } : p)));

  // Aplica os vínculos escolhidos aos produtos informados (objetos), registra cada
  // alteração (valor anterior → posterior, data, usuário) no histórico e na
  // auditoria, permitindo reverter.
  async function aplicarFiscalLote(afetados, alteracoes, justificativa = "") {
    if (semPermissao()) return negar();
    if (!afetados?.length || !Object.keys(alteracoes || {}).length) return ctx.notify("error", "Selecione produtos e ao menos uma alteração.");
    const campos = Object.keys(alteracoes);
    const patch = {};
    for (const campo of campos) patch[COLUNA_DO_CAMPO_FISCAL[campo]] = alteracoes[campo] != null ? alteracoes[campo] : null;
    const ids = afetados.map((p) => p.id);
    if (ctx.dbReady && servicos.aplicarFiscalLoteSeguro) {
      let r;
      try {
        r = await servicos.aplicarFiscalLoteSeguro({ lojaId: ctx.lojaAtual, ids, patch, justificativa });
      } catch (e) {
        ctx.notify("error", "Nada foi alterado. Erro na atualização em lote: " + mensagemDe(e));
        return;
      }
      if (r && !r.ok) return ctx.notify("error", ERROS_DO_LOTE[r.code] || "Nada foi alterado: não foi possível aplicar o lote.");
      if (r) {
        mesclarNosProdutos(new Set(ids.map(String)), () => alteracoes);
        ctx.setFiscalLoteLog((lista) => [...r.registros, ...lista]);
        ctx.auditar("editar_lote", "produto", null, { loteId: r.lote_id, qtd: r.produtos, campos, alteracoes: r.registros.length, justificativa });
        ctx.notify("success", `Atualização aplicada a ${r.produtos} produto(s).`);
        return true;
      }
    }
    const loteId = `L${Date.now().toString(36)}-${servicos.gerarTid()}`;
    // Histórico: só os campos que realmente mudam em cada produto.
    const registros = [];
    for (const produto of afetados) {
      for (const campo of campos) {
        if (String(produto[campo] ?? "") === String(alteracoes[campo] ?? "")) continue;
        registros.push({
          lojaId: ctx.lojaAtual, loteId, produtoId: produto.id, produtoNome: produto.name, campo,
          valorAnterior: produto[campo] ?? null, valorPosterior: alteracoes[campo] ?? null,
          usuarioId: ctx.currentUser?.id ?? null, usuarioNome: ctx.currentUser?.name || ctx.currentUser?.email || "—",
        });
      }
    }
    mesclarNosProdutos(new Set(ids.map(String)), () => alteracoes);
    if (ctx.dbReady) {
      try {
        await servicos.atualizarProdutosFiscalLote(ids, patch, ctx.lojaAtual);
      } catch (e) {
        ctx.notify("error", "Erro na atualização em lote: " + mensagemDe(e));
        return;
      }
      try {
        const salvos = await servicos.inserirFiscalLoteLog(registros);
        ctx.setFiscalLoteLog((lista) => [...salvos, ...lista]);
      } catch { /* migration 084 pendente — segue sem histórico */ }
    }
    ctx.auditar("editar_lote", "produto", null, { loteId, qtd: ids.length, campos, alteracoes: registros.length });
    ctx.notify("success", `Atualização aplicada a ${ids.length} produto(s).`);
    return true;
  }

  // Vincula produtos à configuração fiscal da loja (individual ou lote).
  // configId null = desvincula. Mantém os campos fiscais atuais intactos.
  async function vincularProdutosConfigFiscal(ids, configId) {
    if (semPermissao()) return negar();
    if (!ids?.length) return ctx.notify("error", "Selecione ao menos um produto.");
    mesclarNosProdutos(new Set(ids.map(String)), () => ({ lojaFiscalRegraId: configId ?? null }));
    if (ctx.dbReady) {
      try {
        await servicos.atualizarProdutosFiscalLote(ids, { loja_fiscal_regra_id: configId ?? null }, ctx.lojaAtual);
      } catch (e) {
        ctx.notify("error", "Erro ao vincular: " + mensagemDe(e));
        return;
      }
    }
    ctx.auditar("vincular_fiscal", "produto", null, { qtd: ids.length, configId: configId ?? null });
    ctx.notify("success", configId ? `${ids.length} produto(s) vinculado(s) à configuração fiscal.` : `${ids.length} produto(s) desvinculado(s).`);
    return true;
  }

  // Reverter: devolve os campos ao valor anterior registrado. `logs` = linhas do
  // histórico (de um lote inteiro ou uma só). Marca como revertido.
  async function reverterFiscalLote(logs) {
    if (semPermissao()) return negar();
    const alvo = (logs || []).filter((l) => !l.revertido);
    if (!alvo.length) return;
    if (ctx.dbReady && servicos.reverterFiscalLoteSeguro) {
      let r;
      try {
        r = await servicos.reverterFiscalLoteSeguro({ lojaId: ctx.lojaAtual, logIds: alvo.map((l) => l.id), confirmar: true });
      } catch (e) {
        ctx.notify("error", "Nada foi revertido: " + mensagemDe(e));
        return;
      }
      if (r && !r.ok) return ctx.notify("error", ERROS_DO_LOTE[r.code] || "Nada foi revertido.");
      if (r) {
        const volta = new Map();
        for (const l of alvo) volta.set(String(l.produtoId), { ...volta.get(String(l.produtoId)), [l.campo]: l.valorAnterior ?? null });
        mesclarNosProdutos(new Set(volta.keys()), (p) => volta.get(String(p.id)));
        const revertidos = new Set(alvo.map((l) => l.id));
        ctx.setFiscalLoteLog((lista) => lista.map((l) => (revertidos.has(l.id) ? { ...l, revertido: true, revertidoEm: new Date().toISOString() } : l)));
        ctx.auditar("reverter_lote", "produto", null, { qtd: volta.size, alteracoes: alvo.length });
        ctx.notify("success", `${r.revertidos} alteração(ões) revertida(s).`);
        return true;
      }
    }
    // Banco sem a migration 385: um patch por produto, com os valores anteriores.
    const porProduto = new Map();
    for (const registro of alvo) {
      const campos = porProduto.get(registro.produtoId) || {};
      campos[registro.campo] = registro.valorAnterior ?? null;
      porProduto.set(registro.produtoId, campos);
    }
    for (const [produtoId, campos] of porProduto) {
      const patch = {};
      for (const campo of Object.keys(campos)) patch[COLUNA_DO_CAMPO_FISCAL[campo]] = campos[campo];
      mesclarNosProdutos(new Set([String(produtoId)]), () => campos);
      if (ctx.dbReady) {
        try {
          await servicos.atualizarProdutosFiscalLote([produtoId], patch, ctx.lojaAtual);
        } catch (e) {
          ctx.notify("error", "Erro ao reverter: " + mensagemDe(e));
          return;
        }
      }
    }
    const ids = alvo.map((l) => l.id);
    ctx.setFiscalLoteLog((lista) => lista.map((l) => (ids.includes(l.id) ? { ...l, revertido: true, revertidoEm: new Date().toISOString() } : l)));
    if (ctx.dbReady) {
      try {
        await servicos.marcarFiscalLoteLogRevertido(ids);
      } catch { /* segue */ }
    }
    ctx.auditar("reverter_lote", "produto", null, { qtd: porProduto.size, alteracoes: alvo.length });
    ctx.notify("success", `${alvo.length} alteração(ões) revertida(s).`);
    return true;
  }

  // Prévia da reversão: o que volta e o que mudou depois do lote. null = banco sem a migration 385 ou falha na consulta.
  async function preverReversaoFiscal(logs) {
    const ids = (logs || []).filter((l) => !l.revertido).map((l) => l.id);
    if (!ctx.dbReady || !servicos.reverterFiscalLoteSeguro || !ids.length) return null;
    try {
      const r = await servicos.reverterFiscalLoteSeguro({ lojaId: ctx.lojaAtual, logIds: ids, confirmar: false });
      return r?.ok ? r : null;
    } catch {
      return null;
    }
  }

  return { aplicarFiscalLote, vincularProdutosConfigFiscal, reverterFiscalLote, preverReversaoFiscal };
}

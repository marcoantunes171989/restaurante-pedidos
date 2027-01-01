// Cadastro e edição de produtos do painel admin, fora do App. O `ctx` é
// remontado a cada render; as funções leem o estado do momento em que foram criadas.
//
// ctx = { currentUser, canAccess(user, id), notify(tipo, texto), auditar(...), dbReady, lojaAtual,
//         products, productsAll, setProducts, addGrupoOpcoes(produtoId, dados), addOpcao(grupoId, dados),
//         servicos: { inserirProduto, atualizarProduto, excluirProduto, fetchProdutos, atualizarDisponibilidadeDiasProduto,
//                     patchVinculosFiscais, percentualCreditoSimples, fiscalComCredito, imagemPadrao } }

import { MSG_SEM_PERMISSAO_ADMIN } from "./acoesCadastrosBasicos.js";

const MSG_CATEGORIA_OBRIGATORIA = "Selecione uma categoria para o produto.";
const mensagemDe = (erro) => erro.message || erro;
const listaOuVazia = (valor) => (Array.isArray(valor) ? valor : []);
const objetoSimples = (valor) => !!valor && typeof valor === "object";

// Campos que só entram no patch quando o formulário os informou (migrations 034, 038, 041, 078, 079).
function camposOpcionais(dados) {
  const naoNulo = dados.precoPromocional != null;
  return {
    ...(naoNulo ? { preco_promocional: dados.precoPromocional > 0 ? dados.precoPromocional : null } : {}),
    ...(dados.controlaEstoque != null ? { controla_estoque: !!dados.controlaEstoque } : {}),
    ...(dados.estoqueMinimo != null ? { estoque_minimo: Number(dados.estoqueMinimo) || 0 } : {}),
    ...(dados.visivelTablet != null ? { visivel_tablet: !!dados.visivelTablet } : {}),
    ...(dados.visivelQr != null ? { visivel_qr: !!dados.visivelQr } : {}),
    ...(dados.visivelExterno != null ? { visivel_externo: !!dados.visivelExterno } : {}),
    ...(dados.isFeatured != null ? { is_featured: !!dados.isFeatured } : {}),
    ...(dados.featuredLabel !== undefined ? { featured_label: dados.featuredLabel || null } : {}),
    ...(dados.featuredOrder != null ? { featured_order: Number(dados.featuredOrder) || 0 } : {}),
    ...(dados.showOnHome != null ? { show_on_home: !!dados.showOnHome } : {}),
    ...(dados.disponivel != null ? { disponivel: !!dados.disponivel } : {}),
  };
}

// Patch enviado a app_atualizar_produto. dias_disponibilidade NÃO entra aqui:
// vai por uma RPC dedicada, de propósito fora do patch (write fence do PDB
// congelado — ver comentário na migration 255).
function montarPatchDoProduto(dados, patchVinculosFiscais) {
  return {
    nome: dados.name,
    categoria: dados.category,
    categoria_id: dados.categoriaId,
    preco: Number(dados.price),
    custo: Number(dados.cost || 0),
    tempo_preparo: dados.time,
    descricao: dados.description,
    url_imagem: dados.imageUrl,
    ingredientes: dados.ingredients,
    estoque: Number(dados.estoque ?? 0),
    adicionais: listaOuVazia(dados.adicionais),
    ...camposOpcionais(dados),
    // Setor de cozinha (migration 041) e impressora própria do produto (migration 078).
    ...(dados.setorId !== undefined ? { setor_id: dados.setorId || null } : {}),
    ...(dados.impressoraId === undefined ? {} : { impressora_id: dados.impressoraId || null }),
    // Fiscal (NF-e/NFC-e) e configuração operacional em JSONB (migration 079).
    ...(objetoSimples(dados.fiscal) ? { fiscal: dados.fiscal } : {}),
    ...(objetoSimples(dados.operacao) ? { operacao: dados.operacao } : {}),
    // Vínculos fiscais do formulário (NCM, CFOP, PIS, COFINS, IPI, CEST e configuração fiscal da loja).
    // Antes só o JSONB era gravado: os vínculos apareciam salvos e voltavam ao antigo depois de recarregar.
    ...patchVinculosFiscais(dados),
    // Ativo/inativo pelo seletor do cabeçalho do modal.
    ...(dados.active != null ? { ativo: !!dados.active } : {}),
  };
}

const numero = (v) => Number(v) || 0;
const COLUNAS_DO_AJUSTE = {
  price: ["preco", numero], cost: ["custo", numero], estoque: ["estoque", numero], active: ["ativo", Boolean],
  setorId: ["setor_id", (v) => v || null], impressoraId: ["impressora_id", (v) => v || null],
  visivelTablet: ["visivel_tablet", Boolean], visivelQr: ["visivel_qr", Boolean], visivelExterno: ["visivel_externo", Boolean],
};

export function criarAcoesProdutos(ctx) {
  const { servicos } = ctx;
  const semPermissao = () => !ctx.canAccess(ctx.currentUser, "admin");
  const negar = () => ctx.notify("error", MSG_SEM_PERMISSAO_ADMIN);
  const trocarAtivo = (id, active) => ctx.setProducts((lista) => lista.map((p) => (p.id === id ? { ...p, active } : p)));

  // Persiste os grupos de opções montados na aba "Opções" (modo criar) agora que o
  // produto tem id. Best-effort: o produto já existe e um grupo isolado pode falhar.
  async function salvarGruposNovos(produtoId, grupos) {
    for (const g of grupos) {
      try {
        const grupo = await ctx.addGrupoOpcoes(produtoId, { nome: g.nome, minSelect: g.minSelect ?? 0, maxSelect: g.maxSelect ?? 1, obrigatorio: !!g.obrigatorio, ordem: g.ordem ?? 0 });
        if (grupo?.id) {
          for (const op of (g.opcoes || [])) await ctx.addOpcao(grupo.id, { nome: op.nome, precoDelta: Number(op.precoDelta) || 0 });
        }
      } catch { /* segue — grupo isolado pode falhar sem abortar o cadastro */ }
    }
  }

  // Recebe o objeto COMPLETO do modal de 5 abas (base + comercial/estoque +
  // operação + fiscal). Os números já vêm normalizados.
  async function addProduct(obj) {
    if (semPermissao()) return negar();
    const o = obj || {};
    if (!o.name || !o.name.trim()) return ctx.notify("error", "Informe o nome do produto.");
    // Migration 068: categoria obrigatória, vinculada por ID (nunca por nome).
    if (o.categoriaId == null) return ctx.notify("error", MSG_CATEGORIA_OBRIGATORIA);
    const preco = Number(o.price) || 0;
    const custo = Number(o.cost) || 0;
    if (preco <= 0) return ctx.notify("error", "Informe um preço de venda válido.");
    // Só nome, categoria e preço são obrigatórios; o resto o lojista completa quando quiser.
    const novo = {
      ...o,
      name: o.name.trim(),
      price: preco,
      cost: custo,
      active: true,
      badge: "Admin",
      description: o.description || "", // sem texto automático: ele aparecia para o cliente no cardápio
      imageUrl: o.imageUrl || servicos.imagemPadrao,
      ingredients: listaOuVazia(o.ingredients),
      adicionais: listaOuVazia(o.adicionais),
      estoque: Number(o.estoque) || 0,
      setorId: o.setorId || null,
      impressoraId: o.impressoraId || null,
      lojaId: ctx.lojaAtual,
    };
    let salvo;
    try {
      salvo = ctx.dbReady ? await servicos.inserirProduto(novo) : { ...novo, id: Date.now() };
      // Migration 255 — dias_disponibilidade via RPC dedicada, fora de inserirProduto/app_criar_produto.
      if (ctx.dbReady && salvo?.id && Array.isArray(novo.diasDisponibilidade) && novo.diasDisponibilidade.length) {
        await servicos.atualizarDisponibilidadeDiasProduto(salvo.id, novo.diasDisponibilidade);
        salvo = { ...salvo, diasDisponibilidade: novo.diasDisponibilidade };
      }
      ctx.setProducts((lista) => [salvo, ...lista]);
    } catch (e) {
      ctx.notify("error", "Erro ao cadastrar: " + mensagemDe(e));
      return;
    }
    if (salvo?.id && Array.isArray(o.gruposNovos) && o.gruposNovos.length) await salvarGruposNovos(salvo.id, o.gruposNovos);
    ctx.auditar("criar", "produto", null, { nome: novo.name });
    ctx.notify("success", "Produto cadastrado com sucesso no administrativo.");
    return salvo;
  }

  async function toggleProduct(pid) {
    if (semPermissao()) return negar();
    const active = !ctx.products.find((p) => p.id === pid)?.active;
    trocarAtivo(pid, active);
    if (!ctx.dbReady) return;
    try {
      await servicos.atualizarProduto(pid, { ativo: active });
    } catch (e) {
      trocarAtivo(pid, !active);
      ctx.notify("error", "Não foi possível salvar o produto: " + mensagemDe(e));
    }
  }

  async function editarProduto(pid, dados) {
    if (semPermissao()) return negar();
    if (dados.categoriaId == null) return ctx.notify("error", MSG_CATEGORIA_OBRIGATORIA);
    ctx.setProducts((lista) => lista.map((p) => (p.id === pid ? { ...p, ...dados } : p)));
    if (ctx.dbReady) {
      try {
        await servicos.atualizarProduto(pid, montarPatchDoProduto(dados, servicos.patchVinculosFiscais));
        if (dados.diasDisponibilidade !== undefined) await servicos.atualizarDisponibilidadeDiasProduto(pid, dados.diasDisponibilidade);
      } catch (e) {
        ctx.notify("error", "Erro ao salvar: " + e.message);
        try { ctx.setProducts(await servicos.fetchProdutos()); } catch { /* o Realtime repõe */ } // desfaz a alteração só em memória
        return;
      }
    }
    ctx.auditar("editar", "produto", pid, { nome: dados.name });
    ctx.notify("success", "Produto atualizado.");
  }

  // Parâmetros › Tributação › Produtos: informa o "Crédito do Simples (%)" (CSOSN 101) em vários produtos
  // de uma vez. Mescla no JSONB fiscal de cada produto (não apaga origem, unidade etc.) e relê do banco.
  async function aplicarCreditoSimples(ids = [], percentual) {
    if (semPermissao()) { negar(); return false; }
    const valor = servicos.percentualCreditoSimples(percentual);
    if (valor == null) { ctx.notify("error", "Informe o crédito do Simples entre 0,01 e 5 (%), conforme o contador."); return false; }
    const alvos = ctx.productsAll.filter((p) => ids.includes(p.id));
    if (!alvos.length) return false;
    try {
      for (const produto of alvos) {
        await servicos.atualizarProduto(produto.id, { fiscal: servicos.fiscalComCredito(produto.fiscal, valor) });
      }
      ctx.setProducts(await servicos.fetchProdutos());
      ctx.auditar("credito_simples_lote", "produto", null, { produtos: alvos.length, percentual: valor });
      ctx.notify("success", `Crédito do Simples de ${String(valor).replace(".", ",")}% aplicado em ${alvos.length} produto(s).`);
      return true;
    } catch (e) {
      ctx.notify("error", "Não foi possível gravar o crédito do Simples: " + (e?.message || e));
      return false;
    }
  }

  // Vincula/desvincula um produto a um setor de cozinha (só setor_id, sem exigir
  // os demais campos) — usado pela tela de Setores de Cozinha.
  async function vincularProdutoSetor(pid, setorId) {
    if (semPermissao()) return negar();
    ctx.setProducts((lista) => lista.map((p) => (p.id === pid ? { ...p, setorId: setorId ?? null } : p)));
    if (!ctx.dbReady) return;
    try {
      await servicos.atualizarProduto(pid, { setor_id: setorId || null });
    } catch (e) {
      ctx.notify("error", "Erro ao vincular produto: " + mensagemDe(e));
    }
  }

  // Ajuste rápido da tela Produtos: grava só o que mudou. O estoque nunca vai junto sem ter sido alterado,
  // para não apagar uma baixa feita por uma venda no mesmo instante. Devolve true quando gravou.
  async function ajustarProduto(pid, campos) {
    if (semPermissao()) { negar(); return false; }
    const colunas = {};
    for (const [campo, [coluna, ler]] of Object.entries(COLUNAS_DO_AJUSTE)) if (campos[campo] !== undefined) colunas[coluna] = ler(campos[campo]);
    if (!Object.keys(colunas).length) return true;
    try {
      if (ctx.dbReady) await servicos.atualizarProduto(pid, colunas);
    } catch (e) {
      ctx.notify("error", "Erro ao salvar: " + mensagemDe(e));
      return false;
    }
    ctx.setProducts((lista) => lista.map((p) => (p.id === pid ? { ...p, ...campos } : p)));
    ctx.auditar("editar", "produto", pid, { nome: ctx.products.find((p) => p.id === pid)?.name });
    return true;
  }

  // Salva os campos QR do produto (visibilidade no QR, setor, ordem) sem exigir os
  // demais — usado pela tela "Cardápio QR". Reaproveita colunas existentes.
  async function salvarProdutoQr(pid, campos) {
    if (semPermissao()) return negar();
    ctx.setProducts((lista) => lista.map((p) => (p.id === pid ? { ...p, ...campos } : p)));
    const colunas = {};
    if (campos.visivelQr !== undefined) colunas.visivel_qr = !!campos.visivelQr;
    if (campos.setorId !== undefined) colunas.setor_id = campos.setorId || null;
    if (campos.featuredOrder !== undefined) colunas.featured_order = Number(campos.featuredOrder) || 0;
    if (!ctx.dbReady || Object.keys(colunas).length === 0) return;
    try {
      await servicos.atualizarProduto(pid, colunas);
    } catch (e) {
      ctx.notify("error", "Erro ao salvar: " + mensagemDe(e));
    }
  }

  async function removerProduto(pid) {
    if (semPermissao()) return negar();
    const alvo = ctx.products.find((p) => p.id === pid);
    ctx.setProducts((lista) => lista.filter((p) => p.id !== pid));
    if (ctx.dbReady) {
      try {
        await servicos.excluirProduto(pid);
      } catch (e) {
        if (alvo) ctx.setProducts((lista) => [...lista, alvo]);
        ctx.notify("error", "Erro ao excluir: " + e.message);
        return;
      }
    }
    ctx.auditar("excluir", "produto", pid, { nome: alvo?.name });
    ctx.notify("success", "Produto excluído.");
  }

  return { addProduct, toggleProduct, editarProduto, aplicarCreditoSimples, vincularProdutoSetor, ajustarProduto, salvarProdutoQr, removerProduto };
}

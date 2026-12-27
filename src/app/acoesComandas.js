// Baixa (pagamento) das comandas e gestão das comandas geradas, fora do App.
// O `ctx` é remontado a cada render; as funções leem o estado do momento em
// que foram criadas.

import { MSG_SEM_PERMISSAO_ADMIN } from "./acoesCadastrosBasicos.js";
import { vendaExigeCaixaAberto, MENSAGEM_CAIXA_FECHADO } from "../lib/caixaControle.js";

const naoEstaPaga = (pedido) => pedido.paymentStatus !== "paid" && pedido.status !== "cancelled";
const somar = (lista, valorDe) => lista.reduce((soma, item) => soma + valorDe(item), 0);

// Forma(s) de pagamento REAL do caixa (info.detalhes): vai gravada no pedido para
// o Financeiro/relatórios agruparem por forma (PIX, Dinheiro, Pontos…). Formas
// distintas ordenadas por valor; várias viram "Dinheiro + Pontos".
function rotuloDasFormas(detalhes) {
  const lista = Array.isArray(detalhes) ? detalhes : [];
  if (!lista.length) return null;
  const totalPorForma = {};
  for (const d of lista) {
    const forma = String(d.forma || "").trim() || "Pagamento";
    totalPorForma[forma] = (totalPorForma[forma] || 0) + (Number(d.valor) || 0);
  }
  return Object.entries(totalPorForma).sort((a, b) => b[1] - a[1]).map(([forma]) => forma).join(" + ") || null;
}

// ctx = { currentUser, canAccess(user, id), notify(tipo, texto), dbReady, lojaAtual, orders, clientes, caixaAberto,
//         fidRegraAtual, fidTransacoes, formasPagamentoLoja, parametrosTablet, processandoBaixaRef() (devolve o ref de trava),
//         setOrders, setProducts, setFidTransacoes, consumirCupomCaixa(cupom),
//         servicos: { supabase, fecharContaNoServidor, transacaoDoBanco, juntarTransacoes, mensagemDeRecusaDoCaixa,
//                     fetchPedidos, fetchProdutos, marcarPagoPedido, baixarEstoque, registrarPagamento, parcelasNoCaixa,
//                     registrarMovimentoCaixa, lancarFidelidadeTransacao, formatCurrency, totalDoPedido,
//                     taxaEntregaDoPedido, taxaEntregaDosPedidos, pontosDaVenda } }
// Identifica o alvo da baixa: um pedido específico ou o conjunto de comandas (sem depender da ordem).
function chaveDaBaixa(somenteId, comandas) {
  if (somenteId != null) return `id:${somenteId}`;
  return `cmd:${[...comandas].sort().join(",")}`;
}

export function criarBaixaDeComandas(ctx) {
  const { servicos } = ctx;

  // Fidelidade em banco sem a migration 222: resgate e ganho são lançados daqui
  // (com ela, o banco grava junto com a venda). Tolerante: nunca derruba a baixa.
  async function lancarPontosDaBaixa({ alvo, info, totalDoServidor }) {
    const regra = ctx.fidRegraAtual;
    try {
      const detalhes = Array.isArray(info?.detalhes) ? info.detalhes : [];
      // Valor pago com a forma "Pontos" nesta baixa (0 se não usou pontos).
      const valorPontos = somar(detalhes.filter((d) => /pontos/i.test(d.forma || "")), (d) => Number(d.valor) || 0);
      const pontosPorReal = Number(regra.pontosPorReal) || 100;
      // Cliente da conta (os pedidos do alvo compartilham o mesmo telefone).
      const telefoneDaConta = alvo.map((o) => o.clienteTelefone).find(Boolean) || null;
      const daLoja = (c, telefone) => c.telefone === telefone && (c.lojaId == null || c.lojaId === ctx.lojaAtual);
      const clienteDaConta = telefoneDaConta ? ctx.clientes.find((c) => daLoja(c, telefoneDaConta)) : null;
      const guardar = (transacao) => ctx.setFidTransacoes((lista) => [transacao, ...lista]);

      // 1) Resgate: debita os pontos do valor pago em pontos (limitado ao saldo real).
      if (clienteDaConta && valorPontos > 0) {
        const saldo = somar(ctx.fidTransacoes, (t) => (t.clienteId === clienteDaConta.id ? (Number(t.pontos) || 0) : 0));
        const pontosResgatados = Math.min(saldo, Math.round(valorPontos * pontosPorReal));
        if (pontosResgatados > 0) {
          guardar(await servicos.lancarFidelidadeTransacao({
            lojaId: ctx.lojaAtual, clienteId: clienteDaConta.id, pontos: -pontosResgatados, tipo: "redeem",
            descricao: `Pagamento com pontos ${servicos.formatCurrency(valorPontos)}`,
          }));
        }
      }
      // 2) Ganho: pontos sobre o TOTAL PAGO, exceto a parcela paga em pontos.
      if (regra.valorPorPonto > 0) {
        const taxaServico = ctx.parametrosTablet.taxaServico;
        // A taxa de entrega (migration 291) não gera pontos — mesma regra do servidor.
        const valorDoPedido = (o) => servicos.totalDoPedido(o, taxaServico) - servicos.taxaEntregaDoPedido(o);
        const totalCobrado = totalDoServidor ?? info?.total ?? somar(alvo, (o) => servicos.totalDoPedido(o, taxaServico));
        const porCliente = servicos.pontosDaVenda({
          pedidos: alvo, total: Math.max(0, totalCobrado - servicos.taxaEntregaDosPedidos(alvo)),
          pagoComPontos: valorPontos, valorPorPonto: regra.valorPorPonto, valorDoPedido,
        });
        for (const [telefone, { valor, pontos }] of Object.entries(porCliente)) {
          const cliente = ctx.clientes.find((c) => daLoja(c, telefone));
          if (cliente && pontos > 0) {
            guardar(await servicos.lancarFidelidadeTransacao({
              lojaId: ctx.lojaAtual, clienteId: cliente.id, pontos, tipo: "earn", descricao: `Compra ${servicos.formatCurrency(valor)}`,
            }));
          }
        }
      }
    } catch { /* falha aqui não impede o restante */ }
  }

  // Caixa aberto: registra a venda como movimento (por forma de pagamento), sem o troco. Tolerante.
  async function registrarVendaNoCaixa(info) {
    try {
      const formas = Array.isArray(info.detalhes) && info.detalhes.length
        ? servicos.parcelasNoCaixa(info.detalhes, info.total, ctx.formasPagamentoLoja)
        : [{ forma: "Pagamento", valor: info.total }];
      await Promise.all(formas.map((d) => servicos.registrarMovimentoCaixa({
        caixaId: ctx.caixaAberto.id, lojaId: ctx.lojaAtual, tipo: "venda", valor: d.valor,
        descricao: `Venda ${d.forma || ""} · ${info.mesa || ""}`.trim(), usuarioId: ctx.currentUser?.id ?? null,
      })));
    } catch { /* falha aqui não impede o restante */ }
  }

  // Marca os pedidos NÃO PAGOS das comandas como pagos e entregues (libera a
  // comanda). Baixa completa = pagamento + estoque + registro.
  // info = { mesa, total, troco, detalhes }
  async function baixarComandas(comandas, info = null, opts = {}) {
    // manterStatus: registra o pagamento SEM concluir a entrega (cliente pagou antes
    // de retirar — o pedido continua aguardando o produto). Usado pela Operação Mobile.
    const { manterStatus = false, somenteId = null } = opts;
    if (!ctx.canAccess(ctx.currentUser, "cashier")) return ctx.notify("error", "Usuário sem permissão para finalizar pagamento.");
    // Controle financeiro do caixa LIGADO (migration 360): só recebe com o caixa aberto.
    if (vendaExigeCaixaAberto(ctx.politicaCaixa, ctx.caixaAberto)) { ctx.notify("error", MENSAGEM_CAIXA_FECHADO); return { recusado: true }; }
    // somenteId: paga exatamente UM pedido (preciso, mesmo sem comanda — delivery externo);
    // senão, fecha todos os pedidos das comandas informadas.
    // Fechamento no servidor (migration 218): valem exatamente os pedidos que a tela somou.
    const fechamento = ctx.dbReady && info?.fechamento?.pedidoIds?.length ? info.fechamento : null;
    const idsDaConta = fechamento ? new Set(fechamento.pedidoIds) : null;
    const ehAlvo = (pedido) => {
      if (idsDaConta) return idsDaConta.has(pedido.id);
      if (somenteId) return pedido.id === somenteId;
      return comandas.includes(pedido.command);
    };
    // Trava de idempotência pela chave do alvo: uma 2ª chamada concorrente para o
    // MESMO pedido/comanda (clique duplo, re-render) é ignorada enquanto a 1ª não
    // termina, evitando baixa/estoque/financeiro em dobro.
    const chave = chaveDaBaixa(somenteId, comandas);
    if (ctx.processandoBaixaRef().current.has(chave)) return ctx.notify("error", "Pagamento já está sendo processado.");
    const alvo = ctx.orders.filter((o) => ehAlvo(o) && naoEstaPaga(o));
    if (alvo.length === 0) return ctx.notify("error", "Nenhum pedido em aberto para essas comandas.");
    ctx.processandoBaixaRef().current.add(chave);
    try {
      // Itens vendidos (base da baixa de estoque).
      const itensVendidos = alvo.flatMap((o) => o.items.map(({ name, quantity }) => ({ name, quantity })));
      const formaLabel = rotuloDasFormas(info?.detalhes);
      let noServidor = false; // o servidor conferiu a conta e gravou pedidos, pagamento, caixa e cupom de uma vez
      let totalDoServidor = null; // total que o servidor cobrou (base dos pontos de fidelidade)
      let pontosNoServidor = false; // o banco já gravou resgate e ganho de pontos (migration 222)
      let referencia = ""; // número do recebimento, criado pelo banco (migration 396)
      let tituloConvenioId = null; // título de Convênio criado (260) — p/ vincular a nota individual, se a venda emitir uma
      if (fechamento) {
        try {
          const resposta = await servicos.fecharContaNoServidor(servicos.supabase, {
            ...fechamento, parcelas: fechamento.parcelasNovas ?? info.detalhes, manterStatus, caixaId: ctx.caixaAberto?.id ?? null,
          });
          noServidor = !resposta.ausente;
          totalDoServidor = resposta.data?.total ?? null;
          pontosNoServidor = resposta.data?.pontos?.noServidor === true;
          tituloConvenioId = resposta.data?.tituloConvenioId ?? null;
          referencia = resposta.data?.referencia || "";
          const lancados = pontosNoServidor ? (resposta.data.pontos.lancamentos || []).map(servicos.transacaoDoBanco) : [];
          if (lancados.length) ctx.setFidTransacoes((lista) => servicos.juntarTransacoes(lancados, lista));
        } catch (err) {
          console.error("Pagamento recusado:", err);
          ctx.notify("error", servicos.mensagemDeRecusaDoCaixa(err) || `Não foi possível registrar o pagamento: ${err?.message || "erro"}. Confira a conta antes de repetir.`);
          try {
            const pedidos = await servicos.fetchPedidos();
            if (Array.isArray(pedidos) && pedidos.length > 0) ctx.setOrders(pedidos);
          } catch { /* a atualização periódica cobre */ }
          return { alertas: [], erro: true, recusado: true, pagamentoGravado: false };
        }
      }
      // Banco sem a migration 218: o cupom é consumido pelo caminho anterior, antes de marcar o pagamento.
      if (!noServidor && info?.cupomPendente) {
        const uso = await ctx.consumirCupomCaixa(info.cupomPendente);
        if (!uso?.ok) {
          ctx.notify("error", uso?.motivo || "Cupom indisponível. Remova o cupom para concluir o pagamento.");
          return { alertas: [], erro: true, recusado: true, pagamentoGravado: false };
        }
      }
      ctx.setOrders((lista) => lista.map((o) => (ehAlvo(o) && naoEstaPaga(o)
        ? { ...o, paymentStatus: "paid", ...(formaLabel ? { pagamentoForma: formaLabel } : {}), ...(manterStatus ? {} : { status: "delivered" }) }
        : o)));
      let alertasEstoque = [];
      // Os pedidos já constam como PAGOS no banco (o que a nota fiscal exige), mesmo que estoque/histórico falhem depois.
      let pagamentoGravado = noServidor;
      // Erro real ao gravar a venda no banco (antes só ia para o console e a tela dizia "sucesso").
      let falhaGravacao = null;
      if (ctx.dbReady) {
        try {
          if (!noServidor) {
            await Promise.all(alvo.map((o) => servicos.marcarPagoPedido(o.id, formaLabel || null, manterStatus ? null : "entregue")));
            pagamentoGravado = true;
          }
          const baixa = await servicos.baixarEstoque(itensVendidos, ctx.lojaAtual, comandas); // baixa correta por loja + registro
          alertasEstoque = baixa?.alertas || [];
          if (info && !noServidor) await servicos.registrarPagamento({ ...info, comandas }); // histórico de pagamento
          if (info && ctx.caixaAberto && !noServidor) await registrarVendaNoCaixa(info);
          if (ctx.fidRegraAtual && !pontosNoServidor) await lancarPontosDaBaixa({ alvo, info, totalDoServidor });
        } catch (err) {
          console.error("Erro ao finalizar pagamento:", err);
          falhaGravacao = err;
        }
        // Relê do banco o que a venda mudou (pedidos pagos e estoque dos produtos) em vez de
        // depender só do Realtime: se ele estiver desligado ou atrasado, o PDV e o cardápio atualizam.
        try {
          const [pedidos, produtos] = await Promise.all([servicos.fetchPedidos(), servicos.fetchProdutos()]);
          if (Array.isArray(pedidos) && pedidos.length > 0) ctx.setOrders(pedidos);
          if (Array.isArray(produtos) && produtos.length > 0) ctx.setProducts(produtos);
        } catch { /* a atualização periódica e o Realtime cobrem */ }
      }
      if (falhaGravacao) {
        ctx.notify("error", `⚠️ A venda não foi totalmente gravada: ${falhaGravacao?.message || "erro ao registrar o pagamento ou baixar o estoque"}. Confira o pedido e o estoque antes de repetir.`);
        return { alertas: alertasEstoque, erro: true, pagamentoGravado, tituloConvenioId, referencia };
      }
      ctx.notify("success", manterStatus ? "✅ Pagamento registrado · aguardando retirada do produto." : `✅ Pagamento finalizado! ${comandas.length} comanda(s) baixada(s), estoque atualizado.`);
      return { tituloConvenioId, alertas: alertasEstoque, ...(referencia ? { referencia } : {}) };
    } finally {
      ctx.processandoBaixaRef().current.delete(chave);
    }
  }

  return { baixarComandas };
}

// ── Comandas geradas (registro para validação) ──────────────
// ctx extra: comandas, setComandas, setComandasCarregadas,
//   servicos: { chaveComanda, inserirComandas, excluirComanda, toggleComandaAtivo, renomearComanda }
export function criarAcoesComandas(ctx) {
  const { servicos } = ctx;
  const semPermissao = () => !ctx.canAccess(ctx.currentUser, "admin");
  const negar = () => ctx.notify("error", MSG_SEM_PERMISSAO_ADMIN);

  async function registrarComandas(codigos) {
    if (!ctx.lojaAtual || !Array.isArray(codigos) || codigos.length === 0) return;
    const novos = codigos.map((codigo) => ({ codigo, lojaId: ctx.lojaAtual }));
    ctx.setComandas((lista) => {
      // Mesma comanda = mesmo prefixo + número ("HAM-0002" e "HAM-000002" não entram as duas).
      const chaveDe = (item) => servicos.chaveComanda(item.codigo) || item.codigo;
      const existentes = new Set(lista.map(chaveDe));
      return [...lista, ...novos.filter((n) => !existentes.has(chaveDe(n)))];
    });
    ctx.setComandasCarregadas(true);
    if (!ctx.dbReady) return;
    try {
      await servicos.inserirComandas(codigos, ctx.lojaAtual);
    } catch (e) {
      console.warn("Falha ao registrar comandas:", e.message);
    }
  }

  async function excluirComandaFn(codigo) {
    if (semPermissao()) return negar();
    ctx.setComandas((lista) => lista.filter((c) => c.codigo !== codigo));
    if (ctx.dbReady) {
      try {
        await servicos.excluirComanda(codigo);
      } catch (e) {
        ctx.notify("error", "Erro ao excluir comanda: " + e.message);
        return;
      }
    }
    ctx.notify("success", "Comanda excluída.");
  }

  async function toggleComandaFn(codigo, ativo) {
    if (semPermissao()) return negar();
    ctx.setComandas((lista) => lista.map((c) => (c.codigo === codigo ? { ...c, ativo } : c)));
    if (ctx.dbReady) {
      try {
        await servicos.toggleComandaAtivo(codigo, ativo);
      } catch (e) {
        ctx.notify("error", "Erro ao atualizar comanda: " + e.message);
      }
    }
    ctx.notify("success", ativo ? "Comanda reativada." : "Comanda inativada. Referências preservadas.");
  }

  async function renomearComandaFn(codigoAntigo, codigoNovo) {
    if (semPermissao()) return negar();
    if (!codigoNovo?.trim()) return ctx.notify("error", "Informe o novo código.");
    const chaveNova = servicos.chaveComanda(codigoNovo);
    if (chaveNova === "") return ctx.notify("error", "Comanda inválida: use PREFIXO-NÚMERO, com o número de 1 a 9999.");
    const jaExiste = ctx.comandas.some((c) => c.codigo !== codigoAntigo && (c.codigo === codigoNovo || servicos.chaveComanda(c.codigo) === chaveNova));
    if (jaExiste) return ctx.notify("error", "Já existe uma comanda com este número.");
    ctx.setComandas((lista) => lista.map((c) => (c.codigo === codigoAntigo ? { ...c, codigo: codigoNovo } : c)));
    if (ctx.dbReady) {
      try {
        await servicos.renomearComanda(codigoAntigo, codigoNovo, ctx.lojaAtual);
      } catch (e) {
        ctx.notify("error", "Erro ao renomear: " + e.message);
        return;
      }
    }
    ctx.notify("success", "Comanda atualizada com sucesso.");
  }

  return { registrarComandas, excluirComandaFn, toggleComandaFn, renomearComandaFn };
}

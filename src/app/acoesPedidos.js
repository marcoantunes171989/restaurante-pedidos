import { PIN_BLOQUEADO } from "../lib/supervisorPdv";
// Ações sobre o andamento dos pedidos (status da cozinha, entrega, retirada,
// cancelamentos e solicitação de conta) e chamados de mesa, fora do App. O `ctx`
// é remontado a cada render; as funções leem o estado do momento em que foram
// criadas.
//
// ctx comum = { currentUser, canAccess(user, id), notify(tipo, texto), dbReady, setOrders }

export const MSG_SEM_PERMISSAO = "Usuário sem permissão.";

const mensagemDe = (erro) => erro.message || erro;
const dataAgora = () => new Date().toISOString();

// Formas do retorno das ações de status: liberado ou bloqueado (com o motivo).
const liberado = (extra) => ({ blocked: false, ...extra });
const bloqueado = (motivo, extra) => ({ blocked: true, motivo, ...extra });

const MSG_STATUS_SEM_PERMISSAO = "Usuário sem permissão para alterar status da cozinha.";

// Troca o status de um pedido na lista (sem mexer nos demais).
const comStatus = (id, mudancas) => (lista) => lista.map((o) => (o.id === id ? { ...o, ...mudancas } : o));

const recusaDoCancelamento = (erro) => (String(erro?.message || "").includes("pedido_pago_nao_pode_ser_cancelado")
  ? "Este pedido já está pago e não pode ser cancelado."
  : "Não foi possível cancelar o pedido.");

// Mensagem mostrada quando o servidor recusa o cancelamento da conta inteira com PIN.
function recusaDaContaComPin(texto) {
  if (texto.includes("pin_bloqueado")) return PIN_BLOQUEADO;
  if (texto.includes("pin_supervisor_invalido")) return "PIN incorreto.";
  if (texto.includes("forbidden")) return "Seu usuário não pode cancelar contas desta loja.";
  if (texto.includes("transicao_status_invalida")) return "Esta conta tem pedido já entregue/fechado e não pode ser cancelada.";
  if (texto.includes("pedido_pago_nao_pode_ser_cancelado")) return "Esta conta já tem pagamento registrado e não pode ser cancelada.";
  if (texto.includes("write_fence") || texto.includes("maintenance")) return "Sistema em manutenção. Tente de novo em alguns minutos.";
  return "Não foi possível cancelar a conta.";
}

// Mensagem do caminho antigo (pedido a pedido).
function recusaDoPedidoDaConta(erro) {
  const texto = String(erro?.message || "");
  if (texto.includes("forbidden")) return "Seu usuário não tem permissão para cancelar pedidos. Peça a um gerente (acesso à cozinha ou administrador) para cancelar a conta.";
  if (texto.includes("transicao_status_invalida")) return "Pedido já entregue não pode ser cancelado.";
  return recusaDoCancelamento(erro);
}

// ctx extra: orders (da loja), ordersAll, setStatusAtualizandoIds, setEntregandoId, e os dois refs de trava, entregues como
//   funções (statusAtualizandoRef(), entregandoRef()) para o ref não ser lido durante a renderização,
//   servicos: { STATUS_APP_PARA_DB, atualizarStatusPedido, marcarSetorProntoPedido, cancelarContaCaixaComPin,
//               pedidoAguardandoPagamento, auditar }
export function criarAcoesStatusPedido(ctx) {
  const { servicos } = ctx;
  const podeCozinha = () => ctx.canAccess(ctx.currentUser, "kitchen");

  async function updateOrderStatus(oid, status) {
    if (!podeCozinha()) {
      ctx.notify("error", MSG_STATUS_SEM_PERMISSAO);
      return bloqueado("permissao");
    }

    // Trava síncrona por ID: pedidos diferentes podem ser processados ao mesmo
    // tempo, mas o mesmo pedido nunca dispara duas RPCs concorrentes.
    if (ctx.statusAtualizandoRef().current.has(oid)) return bloqueado("concorrencia");

    ctx.statusAtualizandoRef().current.add(oid);
    ctx.setStatusAtualizandoIds((atual) => new Set(atual).add(oid));

    const statusDb = servicos.STATUS_APP_PARA_DB[status] ?? status;

    try {
      if (ctx.dbReady) {
        // Com o banco conectado, a UI só muda de coluna DEPOIS que a RPC
        // confirma: elimina o vai-e-vem recebido -> preparando -> recebido.
        const pedidoAtualizado = await servicos.atualizarStatusPedido(oid, statusDb);
        if (!pedidoAtualizado) throw new Error("pedido_atualizado_nao_retornado");

        ctx.setOrders(comStatus(oid, pedidoAtualizado));
        const resultado = liberado({ pedido: pedidoAtualizado });
        return resultado;
      }

      // O fallback local só vale quando o banco não está ativo.
      const agora = dataAgora();
      const marcas = {};
      if (status === "preparing") marcas.preparoEmISO = agora;
      if (status === "ready") marcas.prontoEmISO = agora;

      const mudancasLocais = { status, ...marcas };
      ctx.setOrders(comStatus(oid, mudancasLocais));
      return liberado();
    } catch (erro) {
      console.error("Erro ao atualizar status:", erro);
      ctx.notify("error", "Não foi possível alterar o status do pedido. Tente novamente.");
      return bloqueado("persistencia");
    } finally {
      ctx.statusAtualizandoRef().current.delete(oid);
      ctx.setStatusAtualizandoIds((atual) => {
        const restantes = new Set(atual);
        restantes.delete(oid);
        return restantes;
      });
    }
  }

  // Devolve { blocked, motivo }, além do aviso de sempre: quem chama (ex.: o
  // cartão da cozinha) usa o retorno para exibir uma orientação mais completa
  // (modal) sem repetir a regra aqui.
  async function marcarEntregue(idPedido) {
    if (!podeCozinha()) { ctx.notify("error", MSG_SEM_PERMISSAO); return bloqueado("permissao"); }
    // Trava síncrona contra clique/toque duplo: sem ela, dois cliques rápidos
    // podiam gravar duas vezes o mesmo pedido ao mesmo tempo.
    if (ctx.entregandoRef().current) return bloqueado("concorrencia");
    // Pedido externo de RETIRADA ou ENTREGA só sai depois do pagamento total: o
    // cliente leva o produto embora. "Consumo no local" (mesmo vindo do canal
    // externo) NÃO entra na trava: o pagamento é sempre depois, no fechamento da conta.
    const pedido = ctx.orders.find((o) => o.id === idPedido);
    if (servicos.pedidoAguardandoPagamento(pedido)) {
      ctx.notify("error", "Pagamento pendente — finalize o pagamento antes de liberar a entrega.");
      return bloqueado("pagamento", { pedido });
    }
    ctx.entregandoRef().current = true;
    ctx.setEntregandoId(idPedido);
    // Tira o pedido da visão ativa na hora (interface responsiva).
    ctx.setOrders(comStatus(idPedido, { status: "delivered" }));
    // Grava pelo mesmo caminho confiável do updateOrderStatus (atualizarStatusPedido
    // + mapeamento oficial, em que delivered vira 'entregue'). Não chamamos
    // updateOrderStatus() porque ela engole os erros: aqui é preciso saber se
    // deu certo para desfazer a atualização otimista e avisar o usuário.
    if (ctx.dbReady) {
      try {
        await servicos.atualizarStatusPedido(idPedido, servicos.STATUS_APP_PARA_DB.delivered);
      } catch (erro) {
        console.error("Erro ao marcar como entregue:", erro);
        // Reverte a atualização otimista: sem isto o cartão seguiria "entregue"
        // na tela, apesar de a gravação ter falhado no banco.
        ctx.setOrders(comStatus(idPedido, { status: "ready" }));
        ctx.notify("error", "Não foi possível marcar o pedido como entregue. Tente novamente.");
      }
    }
    ctx.setEntregandoId(null);
    const travaDeEntrega = ctx.entregandoRef();
    travaDeEntrega.current = false;
    return liberado();
  }

  // Confirma a retirada do produto no balcão a partir do financeiro (Caixa).
  // Conclui o pedido já pago; o caixa OU a cozinha podem confirmar.
  async function confirmarRetirada(oid) {
    if (!(ctx.canAccess(ctx.currentUser, "cashier") || podeCozinha())) return ctx.notify("error", MSG_SEM_PERMISSAO);
    const statusAnterior = ctx.ordersAll.find((o) => o.id === oid)?.status;
    ctx.setOrders(comStatus(oid, { status: "delivered" }));
    if (!ctx.dbReady) return;
    try {
      await servicos.atualizarStatusPedido(oid, "entregue");
    } catch (err) {
      console.error("Erro ao confirmar retirada:", err);
      ctx.setOrders((lista) => lista.map((o) => (o.id === oid ? { ...o, status: statusAnterior ?? o.status } : o)));
      ctx.notify("error", "Não foi possível confirmar a retirada. Tente novamente.");
    }
  }

  // Marca o setor (cozinha/bar) de um pedido como pronto. O status GERAL só avança
  // para "pronto" quando TODOS os setores com itens estão prontos; até lá fica
  // "preparing" (a Operação Mobile mostra "parcialmente pronto").
  async function marcarSetorPronto(oid, setor, presentes = []) {
    if (!podeCozinha()) return ctx.notify("error", MSG_SEM_PERMISSAO);
    const agora = dataAgora();
    const alvo = ctx.orders.find((o) => o.id === oid);
    if (!alvo) return;
    const novoSetor = { ...(alvo.setorStatus || {}), [setor]: "ready" };
    const setoresEsperados = presentes.length ? presentes : [setor];
    const todosProntos = setoresEsperados.every((s) => novoSetor[s] === "ready");
    const novoStatus = todosProntos ? "ready" : (alvo.status === "received" ? "preparing" : alvo.status);
    ctx.setOrders(comStatus(oid, { setorStatus: novoSetor, status: novoStatus, ...(todosProntos ? { prontoEmISO: agora } : {}) }));
    if (!ctx.dbReady) return;
    // O servidor recalcula o merge/todosProntos/status a partir do setor e dos
    // presentes (nunca recebe o setor_status inteiro do navegador).
    try {
      await servicos.marcarSetorProntoPedido(oid, setor, presentes);
    } catch (err) {
      console.error("Erro ao marcar setor pronto:", err);
      ctx.setOrders(comStatus(oid, { setorStatus: alvo.setorStatus, status: alvo.status, prontoEmISO: alvo.prontoEmISO }));
      ctx.notify("error", "Não foi possível marcar o setor como pronto. Tente novamente.");
    }
  }

  // Cancela um pedido registrando a justificativa (ex.: DESISTÊNCIA).
  async function cancelarPedido(oid, motivo) {
    if (!podeCozinha()) return ctx.notify("error", MSG_SEM_PERMISSAO);
    const anterior = ctx.ordersAll.find((o) => o.id === oid);
    ctx.setOrders(comStatus(oid, { status: "cancelled", cancelReason: motivo }));
    if (ctx.dbReady) {
      try {
        await servicos.atualizarStatusPedido(oid, "cancelado", motivo);
      } catch (err) {
        console.error("Erro ao cancelar pedido:", err);
        if (anterior) ctx.setOrders((lista) => lista.map((o) => (o.id === oid ? anterior : o)));
        return ctx.notify("error", recusaDoCancelamento(err));
      }
    }
    servicos.auditar("cancelar", "pedido", null, { pedido: oid, motivo });
    ctx.notify("success", `Pedido cancelado (${motivo}).`);
  }

  // Cancela a CONTA inteira pelo caixa. O PIN do supervisor é pedido antes, no
  // caixa. Migration 304: com o PIN, vai por app_caixa_cancelar_conta — o
  // SERVIDOR confere o PIN do supervisor/fiscal de caixa e cancela tudo ou nada,
  // então o usuário só "caixa" também cancela. Banco sem a 304: volta ao caminho
  // antigo, pedido a pedido (função da cozinha, que decide quem pode).
  // Devolve { ok } ou { ok:false, erro } — quem chama mostra a mensagem.
  async function cancelarContaCaixa(pedidoIds, motivo, { pin = "", autorizadoPor = "", semPin = false } = {}) {
    const ids = [...new Set((pedidoIds || []).filter(Boolean))];
    if (!ids.length) return { ok: false, erro: "Nenhum pedido em aberto nesta conta." };
    const comAutorizador = (nome) => (nome ? `${motivo} — autorizado por ${nome}` : motivo);
    const cancelarNaTela = (alvos, motivoGravado) => ctx.setOrders((lista) => lista.map((o) => (alvos.includes(o.id) ? { ...o, status: "cancelled", cancelReason: motivoGravado } : o)));

    // Sem PIN (parâmetro "Exigir PIN de supervisor" desmarcado, migration 357) o servidor também confere: é o único caminho que o caixa tem permissão de usar.
    if ((pin || semPin) && ctx.dbReady) {
      try {
        const resposta = await servicos.cancelarContaCaixaComPin(ids, motivo, pin);
        const motivoFinal = comAutorizador(resposta?.autorizador?.nome || autorizadoPor || "supervisor");
        cancelarNaTela(ids, motivoFinal);
        return { ok: true, cancelados: Number(resposta?.cancelados) || ids.length, autorizador: resposta?.autorizador || null };
      } catch (err) {
        if (err?.code !== "RPC_AUSENTE") {
          console.error("Erro ao cancelar conta no caixa:", err);
          return { ok: false, erro: recusaDaContaComPin(String(err?.message || "")) };
        }
      }
    }
    const motivoGravado = comAutorizador(autorizadoPor);
    const cancelados = [];
    for (const oid of ids) {
      try {
        if (ctx.dbReady) await servicos.atualizarStatusPedido(oid, "cancelado", motivoGravado);
        cancelados.push(oid);
      } catch (err) {
        console.error("Erro ao cancelar conta no caixa:", err);
        const erro = recusaDoPedidoDaConta(err);
        if (cancelados.length) cancelarNaTela(cancelados, motivoGravado);
        return { ok: false, erro: cancelados.length ? `${erro} (${cancelados.length} de ${ids.length} pedidos já foram cancelados.)` : erro };
      }
    }
    cancelarNaTela(ids, motivoGravado);
    return { ok: true, cancelados: ids.length };
  }

  // Cancelamento pelo CLIENTE no tablet — só enquanto o pedido está "na fila"
  // (received) ou "preparando" (preparing). Depois disso, não.
  async function cancelarPedidoTablet(oid, motivo = "Cancelado pelo cliente") {
    if (!ctx.canAccess(ctx.currentUser, "tablet")) return ctx.notify("error", "Sem permissão para cancelar.");
    const alvo = ctx.orders.find((o) => o.id === oid);
    if (!alvo) return;
    if (alvo.status !== "received" && alvo.status !== "preparing") {
      return ctx.notify("error", "Este pedido já avançou na cozinha e não pode mais ser cancelado pelo tablet.");
    }
    ctx.setOrders(comStatus(oid, { status: "cancelled", cancelReason: motivo }));
    if (ctx.dbReady) {
      try {
        await servicos.atualizarStatusPedido(oid, "cancelado", motivo);
      } catch (err) {
        console.error("Erro ao cancelar pedido (tablet):", err);
        ctx.setOrders((lista) => lista.map((o) => (o.id === oid ? alvo : o)));
        return ctx.notify("error", recusaDoCancelamento(err));
      }
    }
    ctx.notify("success", "Pedido cancelado.");
  }

  return { updateOrderStatus, marcarEntregue, confirmarRetirada, marcarSetorPronto, cancelarPedido, cancelarContaCaixa, cancelarPedidoTablet };
}

// ── Chamados de mesa (migration 044) ────────────────────────
// ctx extra: lojaAtual, currentTable, commandCode, chamados, setChamados,
//   servicos: { criarChamado, atualizarChamado }
export function criarAcoesChamados(ctx) {
  const { servicos } = ctx;
  const idDoUsuario = () => ctx.currentUser?.id ?? null;
  const restaurar = (id, anterior) => { if (anterior) ctx.setChamados((lista) => lista.map((c) => (c.id === id ? anterior : c))); };

  async function registrarChamadoFn(tipo) {
    if (!ctx.dbReady) return;
    try {
      const chamado = await servicos.criarChamado({ lojaId: ctx.lojaAtual, mesa: ctx.currentTable, comanda: ctx.commandCode || "", tipo });
      ctx.setChamados((lista) => [chamado, ...lista]);
    } catch { /* falha aqui não impede o restante */ }
  }

  async function atenderChamadoFn(id) {
    const anterior = ctx.chamados.find((c) => c.id === id);
    ctx.setChamados((lista) => lista.map((c) => (c.id === id ? { ...c, status: "atendido", atendidoPor: c.atendidoPor ?? idDoUsuario() } : c)));
    if (!ctx.dbReady) return;
    try {
      await servicos.atualizarChamado(id, { status: "atendido", atendidoPor: idDoUsuario() });
    } catch (e) {
      restaurar(id, anterior);
      ctx.notify("error", "Não foi possível atender o chamado: " + mensagemDe(e));
    }
  }

  // "Assumir" — atribui o chamado ao usuário atual SEM fechá-lo (fica "em
  // atendimento"): mantém o status pendente e grava atendido_por.
  async function assumirChamadoFn(id) {
    const anterior = ctx.chamados.find((c) => c.id === id);
    ctx.setChamados((lista) => lista.map((c) => (c.id === id ? { ...c, atendidoPor: idDoUsuario() } : c)));
    if (!ctx.dbReady) return;
    try {
      await servicos.atualizarChamado(id, { status: "pendente", atendidoPor: idDoUsuario() });
    } catch (e) {
      restaurar(id, anterior);
      ctx.notify("error", "Não foi possível assumir o chamado: " + mensagemDe(e));
    }
  }

  return { registrarChamadoFn, atenderChamadoFn, assumirChamadoFn };
}

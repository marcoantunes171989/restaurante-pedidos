// Orquestração da integração iFood. Recebe o banco (banco.js) e o cliente da API (cliente.js) por parâmetro.
import { avancaStatus, lerEvento, normalizarPedido } from "./mapa.js";

export class ErroDeUso extends Error {
  constructor(mensagem, status = 400) {
    super(mensagem);
    this.name = "ErroDeUso";
    this.status = status;
  }
}

const SEM_CREDENCIAL = "As chaves do iFood (IFOOD_CLIENT_ID e IFOOD_CLIENT_SECRET) ainda não foram configuradas no servidor.";

function exigirCliente(ifood) {
  if (!ifood) throw new ErroDeUso(SEM_CREDENCIAL, 503);
  return ifood;
}

/** O pedido vai para a cozinha agora? Agendado só entra na hora de começar o preparo. */
export function horaDaCozinha(p, agora = Date.now()) {
  return !p.preparar_em || new Date(p.preparar_em).getTime() <= agora;
}

export async function levarParaCozinha(banco, p, agora = Date.now()) {
  if (p.pedido_id || !["aceito", "preparando", "pronto"].includes(p.status) || !horaDaCozinha(p, agora)) return null;
  return banco.criarPedidoCozinha(p.id);
}

export async function aceitarPedido({ banco, ifood }, p, agora = Date.now()) {
  if (p.status === "cancelado") throw new ErroDeUso("Este pedido já foi cancelado.", 409);
  if (p.status === "novo") {
    if (!p.teste) await exigirCliente(ifood).confirmar(p.ifood_id);
    await banco.atualizarPedido(p.id, { status: "aceito", aviso: null });
    p = { ...p, status: "aceito" };
  }
  await levarParaCozinha(banco, p, agora);
  return p;
}

/** Cria a linha do pedido a partir dos detalhes do iFood (uma vez só). */
async function criarDoIfood({ banco, ifood }, integracao, evento) {
  const detalhes = await ifood.detalhes(evento.orderId);
  const catalogo = await banco.catalogo(integracao.loja_id);
  const linha = { ...normalizarPedido(detalhes, catalogo), loja_id: integracao.loja_id, ifood_id: evento.orderId, status: "novo" };
  return (await banco.inserirPedido(linha)) || banco.pedidoPorIfoodId(evento.orderId);
}

/** Aplica um evento. Lança erro quando precisa ser reenviado (o evento não é confirmado). */
export async function aplicarEvento(deps, integracao, evento, agora = Date.now()) {
  const { banco, ifood } = deps;
  let p = await banco.pedidoPorIfoodId(evento.orderId);
  if (!p) {
    if (evento.status === "cancelado" || evento.status === "concluido") return;
    p = await criarDoIfood(deps, integracao, evento);
  }
  if (!p) throw new Error("pedido do iFood não pôde ser gravado");

  if (evento.disputa) {
    await banco.atualizarPedido(p.id, { aviso: "O cliente abriu uma solicitação no iFood. Responda pelo Gestor de Pedidos do iFood." });
    return;
  }
  if (evento.falhaCancelamento) {
    await banco.atualizarPedido(p.id, { aviso: "O iFood não aceitou o cancelamento deste pedido." });
    return;
  }
  if (evento.status === "cancelado") {
    if (p.status !== "cancelado") await banco.cancelar(p.id, evento.motivo || "Cancelado no iFood");
    return;
  }
  if (avancaStatus(p.status, evento.status)) {
    await banco.atualizarPedido(p.id, { status: evento.status });
    p = { ...p, status: evento.status };
    await levarParaCozinha(banco, p, agora);
  }
  if (p.status === "novo" && integracao.aceitar_automatico) await aceitarPedido({ banco, ifood }, p, agora);
}

/** Trata um lote de eventos e devolve os ids que podem ser confirmados ao iFood. */
export async function tratarEventos(deps, eventosBrutos, agora = Date.now()) {
  const eventos = (eventosBrutos || []).map(lerEvento).filter(Boolean)
    .sort((a, b) => String(a.criadoEm || "").localeCompare(String(b.criadoEm || "")));
  const vistos = new Set(await deps.banco.eventosConhecidos(eventos.map((e) => e.id)));
  const confirmar = [];
  const erros = [];
  const integracoes = new Map();
  for (const e of eventos) {
    if (vistos.has(e.id)) { confirmar.push(e.id); continue; }
    try {
      if (!integracoes.has(e.merchantId)) integracoes.set(e.merchantId, await deps.banco.integracaoDoMerchant(e.merchantId));
      const integracao = integracoes.get(e.merchantId);
      if (integracao) await aplicarEvento(deps, integracao, e, agora);
      await deps.banco.registrarEvento(e);
      vistos.add(e.id);
      confirmar.push(e.id);
    } catch (erro) {
      erros.push({ orderId: e.orderId, erro: erro.message });
    }
  }
  return { confirmar, erros };
}

/** Leva para o iFood o que aconteceu na cozinha e no caixa. */
export async function espelharCozinha({ banco, ifood }, lojaId, integracao, agora = Date.now()) {
  const abertos = await banco.emAndamento(lojaId);
  const situacao = new Map((await banco.situacaoCozinha(abertos.map((p) => p.pedido_id).filter(Boolean))).map((s) => [s.id, s]));
  const erros = [];
  for (const p of abertos) {
    try {
      if (p.status === "novo") {
        // Passou do prazo sem aceite: o iFood cancela sozinho; a tela só avisa.
        if (integracao?.aceitar_automatico) await aceitarPedido({ banco, ifood }, p, agora);
        continue;
      }
      if (!p.pedido_id) { await levarParaCozinha(banco, p, agora); continue; }
      const cozinha = situacao.get(p.pedido_id);
      if (!cozinha) continue;
      const chamar = async (metodo) => { if (!p.teste) await exigirCliente(ifood)[metodo](p.ifood_id); };
      if (cozinha.status === "cancelado") {
        await banco.atualizarPedido(p.id, { aviso: "Cancelado na cozinha, mas ainda aberto no iFood: use Cancelar no iFood." });
      } else if (cozinha.status === "preparando" && p.status === "aceito") {
        await chamar("iniciarPreparo");
        await banco.atualizarPedido(p.id, { status: "preparando" });
      } else if (cozinha.status === "finalizado" && p.status !== "pronto") {
        await chamar("prontoParaRetirada");
        await banco.atualizarPedido(p.id, { status: "pronto" });
      } else if (cozinha.status === "entregue") {
        await concluirEntrega({ banco, ifood }, p);
      }
    } catch (erro) {
      erros.push({ orderId: p.ifood_id, erro: erro.message });
    }
  }
  return erros;
}

/** Saiu da loja: avisa o iFood (quem entrega é a loja) ou só registra (quem entrega é o iFood / retirada). */
export async function concluirEntrega({ banco, ifood }, p) {
  if (p.status === "cancelado") throw new ErroDeUso("Este pedido foi cancelado.", 409);
  if (p.status === "despachado" || p.status === "concluido") return;
  if (!p.teste) {
    const api = exigirCliente(ifood);
    if (p.status !== "pronto") await api.prontoParaRetirada(p.ifood_id);
    if (p.tipo === "DELIVERY" && p.entregue_por === "MERCHANT") await api.despachar(p.ifood_id);
  }
  await banco.atualizarPedido(p.id, { status: "despachado", aviso: null });
}

/** Busca os eventos no iFood, aplica e espelha a cozinha. */
export async function sincronizar(deps, integracoes, agora = Date.now()) {
  const { banco, ifood } = deps;
  const ativas = (integracoes || []).filter((i) => i.ativo);
  if (!ativas.length) return { eventos: 0, erros: [] };
  let erros = [];
  let total = 0;
  if (ifood) {
    try {
      const eventos = await ifood.eventos(ativas.map((i) => i.merchant_id));
      total = eventos.length;
      const r = await tratarEventos(deps, eventos, agora);
      erros = r.erros;
      await ifood.confirmarEventos(r.confirmar);
    } catch (erro) {
      erros.push({ erro: erro.message });
    }
  } else {
    erros.push({ erro: SEM_CREDENCIAL });
  }
  for (const i of ativas) {
    erros = erros.concat(await espelharCozinha(deps, i.loja_id, i, agora));
    await banco.marcarIntegracao(i.loja_id, { ultima_sincronizacao: new Date(agora).toISOString(), ultimo_erro: erros[0]?.erro?.slice(0, 300) || null });
  }
  return { eventos: total, erros };
}

/** Pedido de teste (sem iFood): mesmo caminho do pedido real, marcado como teste. */
export async function simularPedido({ banco }, integracao, lojaId, { entrega = true, agora = Date.now(), aleatorio = Math.random } = {}) {
  const catalogo = await banco.catalogo(lojaId);
  const produtos = catalogo.produtos.slice(0, 2);
  if (!produtos.length) throw new ErroDeUso("Cadastre ao menos um produto para gerar o pedido de teste.");
  const numero = String(Math.floor(aleatorio() * 9000) + 1000);
  const items = produtos.map((p, i) => ({
    id: `teste-${p.id}`, externalCode: String(p.id), name: p.nome, quantity: i === 0 ? 2 : 1, unitPrice: 10, totalPrice: i === 0 ? 20 : 10,
    observations: i === 0 ? "Sem cebola" : "",
  }));
  const detalhes = {
    displayId: numero, orderType: entrega ? "DELIVERY" : "TAKEOUT", orderTiming: "IMMEDIATE", createdAt: new Date(agora).toISOString(),
    customer: { name: "Cliente de teste", phone: { number: "11999990000" } },
    items,
    total: { deliveryFee: entrega ? 7 : 0, orderAmount: entrega ? 37 : 30 },
    payments: { prepaid: entrega ? 37 : 30, pending: 0, methods: [] },
    delivery: entrega ? { deliveredBy: "MERCHANT", deliveryAddress: { streetName: "Rua de Teste", streetNumber: "100", neighborhood: "Centro", city: "São Paulo", state: "SP", postalCode: "01001000" } } : undefined,
  };
  const linha = { ...normalizarPedido(detalhes, catalogo), loja_id: lojaId, ifood_id: `TESTE-${lojaId}-${agora}`, status: "novo", teste: true };
  const p = await banco.inserirPedido(linha);
  if (p && integracao?.aceitar_automatico) await aceitarPedido({ banco, ifood: null }, p, agora);
  return p;
}

/** Teste da ligação de uma loja, item por item. Não altera nada nem confirma eventos. */
export async function validarConexao({ banco, ifood }, lojaId, merchantId, { confirmado = false } = {}) {
  const itens = [];
  const item = (id, ok, titulo, ajuda) => { itens.push({ id, ok, titulo, ajuda }); return ok; };
  if (!item("chaves", !!ifood, "Chaves do iFood no servidor", "O suporte do Pedido Prime precisa cadastrá-las.")) return itens;
  try { await ifood.token(true); item("acesso", true, "iFood aceitou as chaves"); }
  catch (e) { item("acesso", false, "iFood aceitou as chaves", e.message); return itens; }

  const outra = await banco.lojaDoMerchant(merchantId);
  if (outra != null && Number(outra) !== Number(lojaId)) {
    item("loja", false, "Loja autorizada no iFood", "Este ID já está ligado a outra loja. Confira se copiou o ID certo.");
    return itens;
  }
  try {
    const achada = (await ifood.lojas()).find((l) => String(l?.id || "").toLowerCase() === merchantId.toLowerCase());
    // O nome da loja só aparece depois da confirmação: antes, o ID pode não ser de quem está testando.
    if (!item("loja", !!achada, achada && confirmado ? `Loja autorizada: ${achada.name || achada.corporateName || merchantId}` : "Loja autorizada no iFood",
      "Aprove a solicitação do Pedido Prime no Portal do Parceiro (passo 2) e confira o ID.")) return itens;
  } catch (e) { item("loja", false, "Loja autorizada no iFood", e.message); return itens; }

  if (!item("confirmacao", confirmado, "Ligação confirmada pelo suporte do Pedido Prime", "Salve o ID e peça a confirmação ao suporte. Até lá os pedidos não chegam.")) return itens;

  try { await ifood.eventos([merchantId]); item("pedidos", true, "Busca de pedidos funcionando"); }
  catch (e) { item("pedidos", false, "Busca de pedidos funcionando", e.message); }
  return itens;
}

// Pacotes externos
import {
  ArrowLeftRight,
  Ban,
  Bike,
  Combine,
  HandCoins,
  Minus,
  Pencil,
  Plus,
  Scale,
  Search,
  Trash2,
  UserRound,
  X,
} from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import { mascaraTelefone } from "../../lib/masks";
import { centavosDoItem } from "../../lib/valorDoItem";
import {
  rotuloNumeroPedido,
  rotuloComanda,
} from "../../lib/numeroPedido";
import { Tecla } from "../../components/caixa/ui.jsx";
import { FOCO, botao } from "../../components/caixa/estilos.js";

// Módulos do PDV
import {
  formatCurrency,
  itemPorPeso,
  rotuloQuantidade,
  tempoAbertoISO,
} from "./pdvHelpers";

/**
 * Coluna central "venda selecionada" (mockup enviado pelo usuário, 04/12/2026):
 * título grande da conta, linha de ações (Transferir/Juntar mesas),
 * campo de adicionar item e a grade de itens como TABELA (QTD/ITEM/PESSOA/
 * UNIT/TOTAL) — separada da coluna de resumo/pagamento (ver PdvVendaResumo).
 *
 * "Adicionar item" abre o mesmo ModalIncluirProduto já testado (busca por
 * código/nome/QTD*código) — não duplica essa lógica, só estiliza a entrada
 * como uma barra de busca, igual ao mockup, em vez de só um botão genérico.
 *
 * "Pessoa" (quem consumiu o item, para o rateio por item — seção 4.1, modos
 * 2/3/7): o projeto não guarda pagante por item ainda, só a divisão por
 * pessoas/igual. Mostra "Mesa" (ticket único) como valor real hoje, não um
 * dado inventado (ver docs/dev/pdv-premium-v3-comparativo-e-plano.md).
 *
 * "Juntar mesas" (Ctrl+J) está no mapa de atalhos (pdvAtalhos.js) desde antes
 * desta rodada, mas nunca teve uma ação implementada — o botão avisa que a
 * função ainda não existe, em vez de fingir um comportamento.
 */

/** Uma linha da grade de itens (quantidade, valor unitário e total no centavo). */
function linhaDaGrade(pedido, item, indice) {
  const quantidade = Number(item.quantity) || 0;
  const unitario = Number(item.price) || 0;
  const porPeso = itemPorPeso(item);
  return {
    key: `${pedido.id}-${indice}`,
    orderId: pedido.id,
    index: indice,
    name: item.name,
    quantity: quantidade,
    porPeso,
    rotuloQtd: porPeso ? rotuloQuantidade(item) : String(quantidade),
    unit: unitario,
    total: centavosDoItem(unitario, quantidade) / 100,
    observation: item.observation,
    opcoes: (item.selectedOptions || []).map((o) => o?.nome).filter(Boolean),
    removed: item.removedIngredients || [],
    extrasList: item.extraIngredients || [],
  };
}

/** O pedido como bloco da grade: identificação (número, comanda, mesa, cliente) e as suas linhas. */
function gruposDoPedido(pedido, conta) {
  const itens = (pedido.items || []).map((item, indice) => linhaDaGrade(pedido, item, indice));
  return {
    orderId: pedido.id,
    numero: rotuloNumeroPedido(pedido),
    comanda: pedido.command || "—",
    mesa: pedido.table || conta.mesa || "Delivery",
    cliente: pedido.customer || conta.cliente || "Cliente",
    telefone: pedido.clienteTelefone || "",
    itens,
    subtotal: itens.reduce((soma, linha) => soma + linha.total, 0),
  };
}

function tituloDaConta(conta, qtdPedidos) {
  const nome = conta.multiPagamento ? (conta.mesa || `Delivery · ${qtdPedidos} pedidos`) : (conta.mesa || "Conta");
  return nome.toUpperCase();
}

/**
 * Subtítulo único "Pedido #X · Garçom Y · aberta às HH:MM · N pessoas" (seção 3.4 do mockup):
 * garçom e pessoas só aparecem quando a conta realmente tem esse dado, nunca um número inventado.
 */
function subtituloDaConta(conta, pedidos, agora) {
  const vários = conta.multiPagamento || pedidos.length > 1;
  const primeiro = pedidos[0];
  const referencia = vários
    ? `${pedidos.length} pedidos`
    : (primeiro ? rotuloNumeroPedido(primeiro) : (rotuloComanda(conta.comandas?.[0]) || "—"));
  const horaDeAbertura = conta.aberturaISO
    ? new Date(conta.aberturaISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : null;
  const tempoAberta = tempoAbertoISO(conta.aberturaISO, agora);
  return [
    referencia,
    conta.garcom ? `Garçom ${conta.garcom}` : null,
    horaDeAbertura ? `aberta às ${horaDeAbertura}` : (tempoAberta ? `${tempoAberta} aberta` : null),
    conta.pessoas ? `${conta.pessoas} pessoas` : null,
  ].filter(Boolean).join(" · ");
}

/** Um item da conta: nome e total em cima; quantidade, preço, edição e lixeira embaixo (a edição só vale com `podeEditar`). */
function LinhaDoItem({ item, podeEditar, destacado, emFoco, aoAlterarQtd, aoRemover, aoEditar }) {
  const mostraUnit = item.porPeso || item.quantity !== 1;
  const temPassos = podeEditar && !item.porPeso;
  return (
    <div
      role="listitem"
      data-testid={emFoco ? "linha-item-foco" : destacado ? "item-recem-lancado" : "linha-item"}
      className={`mx-2 mb-1.5 rounded-xl border px-2.5 py-1.5 transition-colors ${emFoco ? "border-[#012E46] bg-[var(--pp-primary-soft)] ring-1 ring-[#012E46]" : destacado ? "border-[#012E46]/40 bg-[var(--pp-primary-soft)]" : "border-[#E5E7EB] bg-white"}`}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="pp-cabe text-sm font-semibold leading-snug text-[var(--pp-text)]" title={item.name}>{item.name}</p>
          {item.opcoes?.length > 0 && <p className="text-xs font-semibold text-[var(--pp-text-body)]">{item.opcoes.join(" · ")}</p>}
          {item.observation && <p className="text-xs text-[var(--pp-text-muted)]">{item.observation}</p>}
          {item.removed?.length > 0 && <p className="text-xs text-[var(--pp-text-muted)]">Sem: {item.removed.join(", ")}</p>}
          {item.extrasList?.length > 0 && <p className="text-xs text-[var(--pp-text-muted)]">Extra: {item.extrasList.join(", ")}</p>}
        </div>
        <span className="shrink-0 text-sm font-semibold tabular-nums text-[#012E46]">{formatCurrency(item.total)}</span>
      </div>
      <div className="mt-1 flex items-center gap-1.5">
        {temPassos ? (
          <div className="flex shrink-0 items-center gap-0.5">
            <button type="button" onClick={() => aoAlterarQtd?.(item.orderId, item.index, item.quantity - 1)} aria-label="Diminuir quantidade" className={botao("secundario", "icone")}>
              <Minus size={14} aria-hidden="true" />
            </button>
            <span className="min-w-7 text-center text-sm font-semibold tabular-nums text-[var(--pp-text)]">{item.quantity}</span>
            <button type="button" onClick={() => aoAlterarQtd?.(item.orderId, item.index, item.quantity + 1)} aria-label="Aumentar quantidade" className={botao("secundario", "icone")}>
              <Plus size={14} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <span className="shrink-0 rounded-lg bg-[#F7F9FA] px-2 py-1 text-xs font-semibold tabular-nums text-[#012E46]">{item.rotuloQtd}</span>
        )}
        <span className="min-w-0 flex-1 text-xs tabular-nums text-[var(--pp-text-muted)]">{mostraUnit ? <>{formatCurrency(item.unit)} {item.porPeso ? "/kg" : "un."}</> : null}</span>
        {podeEditar && aoEditar && !item.porPeso && (
          <button type="button" onClick={() => aoEditar(item.orderId, item.index)} aria-label="Editar opções do item" title="Editar opções do item" className={botao("secundario", "icone")}>
            <Pencil size={14} aria-hidden="true" />
          </button>
        )}
        {podeEditar && (
          <button type="button" onClick={() => aoRemover?.(item.orderId, item.index)} aria-label="Remover item" className={botao("perigo", "icone")}>
            <Trash2 size={14} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Faixa de topo da lista de itens: botão "Adicionar item" (abre a busca), quantidade e, se houver balança, "Pesar prato". */
function BarraDeAdicionarItem({ onIncluirProduto, onPesar, produtosBloqueados }) {
  const dicaDoBotao = produtosBloqueados
    ? "Comprovante emitido — informe a comanda para vincular nova venda"
    : "Adicionar item: código, nome ou leitor de código de barras";
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-2 py-2">
      <button type="button" onClick={onIncluirProduto} title={dicaDoBotao} data-testid="campo-adicionar-item"
        className={`flex min-h-11 min-w-[10rem] flex-1 items-center gap-2 rounded-xl border-2 border-[#012E46]/25 bg-white px-3 text-left text-[13px] font-semibold text-[var(--pp-text-muted)] transition hover:border-[#012E46] ${FOCO}`}>
        <Search size={15} aria-hidden="true" className="shrink-0 text-[#012E46]" />
        <span className="pp-caixa-complemento min-w-0 flex-1">Adicionar item<span className="pp-complemento">: código, nome ou leitor de código de barras</span></span>
      </button>
      <span className="hidden min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[#E5E7EB] px-2.5 text-xs font-medium text-[var(--pp-text-muted)] xl:flex">
        Qtd <span className="font-semibold text-[var(--pp-text)]">1</span>
      </span>
      {typeof onPesar === "function" && (
        <button type="button" onClick={onPesar} data-testid="botao-pesar-prato" title="Pesar o prato na balança e lançar nesta conta (Ctrl+B)"
          className={`btn-petroleo inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold ${FOCO}`}>
          <Scale size={15} aria-hidden="true" /> Pesar prato
          <Tecla clara className="hidden sm:inline">Ctrl B</Tecla>
        </button>
      )}
    </div>
  );
}

/** Despachos da conta como lista: aceita um só objeto, uma lista ou nada, e ignora quem ainda não tem entregador. */
function listaDeDespachos(despacho) {
  let todos = [];
  if (Array.isArray(despacho)) todos = despacho;
  else if (despacho) todos = [despacho];
  return todos.filter((d) => d?.entregadorNome);
}

export default function PdvVendaCentro({
  exigePin = true, // parâmetro "Exigir PIN de supervisor" (migration 357)
  conta,
  // Nome que a tela quer no título no lugar da mesa (controle por comanda).
  nomeDaConta = "",
  pedidos = [],
  agora,
  className = "",
  itensCancelados = [],
  ultimoItemLancado = null,
  itemFocoKey = null,
  enderecoEntrega = "",
  produtosBloqueados = false,
  onEditarCliente,
  onIncluirProduto,
  // Balança (produto vendido por peso): abre a pesagem do prato. Ausente = loja sem produto por peso.
  onPesar,
  onAlterarQtd,
  onRemoverItem,
  // Editar opções (adicionais, ponto, retiradas, observação) de um item já na conta.
  onEditarItem,
  onTransferir,
  onJuntarMesas,
  // Sai da conta e volta ao mapa de mesas (o que já foi salvo continua na mesa).
  onVoltarMesas,
  // Cancelar a conta inteira (motivo + PIN de supervisor).
  onCancelarConta,
  // Despacho da entrega (migration 289): { entregadorNome, saiuEm, codigo } e a ação de (re)despachar.
  // Conta com vários pedidos de entrega: lista de { numero, entregadorNome, saiuEm, codigo }, um por pedido.
  despacho = null,
  onDespachar,
  // Texto do botão quando a tela já sabe qual é (ex.: "Despachar (2)"); senão, Despachar/Trocar entregador.
  rotuloDespachar,
}) {
  const grupos = pedidos.map((pedido) => gruposDoPedido(pedido, conta));
  const despachos = listaDeDespachos(despacho);
  const agrupar = conta.multiPagamento || pedidos.length > 1 ? true : false;
  const titulo = nomeDaConta ? nomeDaConta.toUpperCase() : tituloDaConta(conta, pedidos.length);
  const subtitulo = subtituloDaConta(conta, pedidos, agora);
  const edicaoAtiva = !produtosBloqueados && typeof onAlterarQtd === "function";

  return (
    <section aria-label="Venda selecionada" className={`flex w-full flex-col overflow-visible md:overflow-hidden bg-[#F7F9FA] ${className}`}>
      <div className="shrink-0 border-b border-[#E5E7EB] bg-white px-3 py-2">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="pp-cabe text-lg font-semibold uppercase tracking-tight text-[#012E46]">{titulo}</h2>
            <p className="pp-cabe text-xs text-[var(--pp-text-muted)]">{subtitulo}</p>
          </div>
          {conta.solicitada && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FBEFC4] px-2 py-0.5 text-xs font-semibold text-[#012E46]">
              <HandCoins size={12} aria-hidden="true" /> Pediu a conta
            </span>
          )}
          {typeof onVoltarMesas === "function" && (
            <button type="button" onClick={onVoltarMesas} data-testid="voltar-mesas" className={botao("secundario", "compacto", "shrink-0")}>
              <X size={14} aria-hidden="true" /> Sair <Tecla className="hidden sm:inline">Esc</Tecla>
            </button>
          )}
        </div>

        {/* Cliente identificado em uma linha; sem identificação, a ação "Cliente" fica junto das demais. */}
        {(conta.cliente || conta.telefone) && (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs">
            <UserRound size={12} aria-hidden="true" className="shrink-0 text-[var(--pp-text-muted)]" />
            <span className="pp-cabe font-semibold text-[var(--pp-text)]">{conta.cliente || "Cliente identificado"}</span>
            {conta.telefone && <span className="font-semibold tabular-nums text-[var(--pp-text-muted)]">· {mascaraTelefone(conta.telefone)}</span>}
            {typeof onEditarCliente === "function" && (
              <button type="button" onClick={onEditarCliente} className={`inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-1.5 text-xs font-semibold text-[#012E46] underline underline-offset-2 lg:min-h-6 ${FOCO}`}>
                <Pencil size={11} aria-hidden="true" /> Trocar
              </button>
            )}
          </p>
        )}
        {enderecoEntrega && (
          <p className="mt-0.5 break-words text-xs text-[var(--pp-text-body)]" data-testid="endereco-do-pedido">
            <span className="font-semibold text-[var(--pp-text-muted)]">Entregar em:</span> <span className="font-semibold text-[var(--pp-text)]">{enderecoEntrega}</span>
          </p>
        )}
        {despachos.map((d, i) => (
          <p key={d.pedidoId || d.numero || i} className="mt-0.5 text-xs text-[var(--pp-text-body)]" data-testid="despacho-do-pedido">
            <span className="font-semibold text-[var(--pp-text-muted)]">Saiu para entrega{despachos.length > 1 && d.numero ? ` (${d.numero})` : ""}:</span>{" "}
            <span className="font-semibold text-[var(--pp-text)]">{d.entregadorNome}{d.saiuEm ? ` às ${d.saiuEm}` : ""}</span>
            {d.codigo && <span className="font-semibold tabular-nums text-[var(--pp-text-muted)]"> · código {d.codigo}</span>}
          </p>
        ))}

        {/* Ações da conta, lado a lado e do mesmo tamanho. */}
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {typeof onTransferir === "function" && <BotaoAcao Icon={ArrowLeftRight} rotulo="Transferir" onClick={onTransferir} />}
          {typeof onJuntarMesas === "function" && <BotaoAcao Icon={Combine} rotulo="Juntar mesas" tecla="Ctrl J" onClick={onJuntarMesas} />}
          {typeof onDespachar === "function" && (
            <BotaoAcao Icon={Bike} rotulo={rotuloDespachar || (despachos.length ? "Trocar entregador" : "Despachar")} onClick={onDespachar} />
          )}
          {typeof onEditarCliente === "function" && !conta.cliente && !conta.telefone && <BotaoAcao Icon={UserRound} rotulo="Cliente" onClick={onEditarCliente} />}
          {typeof onCancelarConta === "function" && (
            <button type="button" onClick={onCancelarConta} data-testid="botao-cancelar-conta" className={botao("perigo", "compacto", "flex-1 !gap-1.5 !px-2")}>
              <Ban size={13} aria-hidden="true" /> Cancelar conta
            </button>
          )}
        </div>
      </div>

      {/* Abaixo de md quem rola é o container "Conta" inteiro (CashierPdv.jsx); a partir de md, só a lista. */}
      <div className="md:min-h-0 md:flex-1 md:overflow-y-auto overscroll-contain">
        {!conta.multiPagamento && typeof onIncluirProduto === "function" && (
          <BarraDeAdicionarItem onIncluirProduto={onIncluirProduto} onPesar={onPesar} produtosBloqueados={produtosBloqueados} />
        )}

        {produtosBloqueados && (
          <p className="mx-2 mb-1.5 rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-2.5 py-1.5 text-xs font-semibold text-[#012E46]">
            Comprovante emitido — para incluir produto, informe a comanda do cliente.
          </p>
        )}
        {conta.multiPagamento && (
          <p className="mx-2 my-1.5 rounded-xl border border-[#012E46]/20 bg-[var(--pp-primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[#012E46]">
            Pagamento combinado — produtos agrupados por comanda/pedido.
          </p>
        )}

        <div role="list" aria-label="Itens da conta">
          {grupos.map((g) => {
            const clienteIgual = !g.cliente || g.cliente === "Cliente" || g.cliente === conta.cliente;
            const cab = [rotuloComanda(g.comanda), g.numero].filter(Boolean).join(" · ");
            return (
              <div key={g.orderId} role="group" aria-label={cab || "Pedido"}>
                {agrupar && (
                  <div className="flex items-center justify-between gap-2 px-3 pb-1 pt-1.5 text-xs font-semibold text-[#012E46]">
                    <span className="pp-cabe">
                      {cab}
                      {!clienteIgual ? <span className="ml-1 text-[var(--pp-text-muted)]">· {g.cliente}</span> : null}
                    </span>
                    {g.itens.length > 1 && <span className="shrink-0 tabular-nums">{formatCurrency(g.subtotal)}</span>}
                  </div>
                )}
                {g.itens.map((it) => (
                  <LinhaDoItem key={it.key} aoAlterarQtd={onAlterarQtd} aoRemover={onRemoverItem} aoEditar={onEditarItem}
                    destacado={ultimoItemLancado && it.orderId === ultimoItemLancado.orderId && it.index === ultimoItemLancado.index}
                    emFoco={it.key === itemFocoKey} item={it} podeEditar={edicaoAtiva && !conta.multiPagamento} />
                ))}
                {g.itens.length === 0 && <p className="px-3 py-3 text-center text-xs text-[var(--pp-text-muted)]">Nenhum produto neste pedido.</p>}
              </div>
            );
          })}
          {grupos.length === 0 && <p className="px-3 py-5 text-center text-xs text-[var(--pp-text-muted)]">Nenhum produto nesta conta.</p>}
        </div>

        {itensCancelados.length > 0 && (
          <ul className="space-y-1 px-2 py-2" data-testid="itens-cancelados">
            {itensCancelados.map((it, i) => (
              <li key={`${it.name}-${i}`} data-testid="item-cancelado" className="flex items-start gap-2 rounded-xl border border-dashed border-[#E5E7EB] px-2.5 py-1.5 opacity-70">
                <span className="shrink-0 rounded-lg bg-[#E5E7EB] px-2 py-0.5 text-xs font-semibold text-[var(--pp-text-muted)] line-through">{it.quantity}x</span>
                <div className="min-w-0 flex-1">
                  <p className="pp-cabe text-[13px] font-semibold leading-snug text-[var(--pp-text-muted)] line-through">{it.name}</p>
                  <p className="text-xs text-[var(--pp-text-muted)]">Cancelado{it.autorizadoPor ? ` — autorizado por ${it.autorizadoPor}` : ""}</p>
                </div>
                <span className="shrink-0 text-right text-xs font-semibold tabular-nums text-[var(--pp-text-muted)] line-through">{formatCurrency((Number(it.price) || 0) * (Number(it.quantity) || 0))}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="hidden shrink-0 border-t border-[#E5E7EB] bg-white px-3 py-1.5 md:block">
        <p className="pp-cabe text-xs text-[var(--pp-text-muted)]">
          ↑↓ seleciona o item · +/− altera quantidade · Del cancela o item{exigePin ? " (pede senha do supervisor)" : ""}
        </p>
      </div>
    </section>
  );
}

function BotaoAcao({ Icon, rotulo, tecla, onClick }) {
  return (
    <button type="button" onClick={onClick} className={botao("secundario", "compacto", "flex-1 !gap-1.5 !px-2")}>
      <Icon size={13} aria-hidden="true" /> {rotulo}
      {tecla && <Tecla className="hidden lg:inline">{tecla}</Tecla>}
    </button>
  );
}

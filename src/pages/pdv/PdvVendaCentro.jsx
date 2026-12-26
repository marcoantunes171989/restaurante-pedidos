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
import {
  rotuloNumeroPedido,
  rotuloComanda,
} from "../../lib/numeroPedido";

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
const duasCasas = (valor) => Math.round(valor * 100) / 100;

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
    total: duasCasas(unitario * quantidade),
    observation: item.observation,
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

/** Uma linha da grade: [− qtd +] nome · total · lixeira (a edição só vale com `podeEditar`). */
function LinhaDoItem({ item, podeEditar, destacado, emFoco, aoAlterarQtd, aoRemover, aoEditar }) {
  const mostraUnit = item.porPeso || item.quantity !== 1;
  return (
    <div
      role="listitem"
      data-testid={emFoco ? "linha-item-foco" : destacado ? "item-recem-lancado" : "linha-item"}
      className={`flex items-start gap-2 border-b max-lg:flex-wrap max-lg:gap-y-0.5 border-[var(--pp-border)] px-3 py-1.5 transition-colors ${emFoco ? "bg-[var(--pp-primary-soft)] ring-1 ring-inset ring-[var(--pp-primary-text)]" : destacado ? "bg-[var(--pp-primary-soft)]" : ""}`}
    >
      {podeEditar && !item.porPeso ? (
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" onClick={() => aoAlterarQtd?.(item.orderId, item.index, item.quantity - 1)} aria-label="Diminuir quantidade"
            className="grid h-11 w-11 place-items-center rounded-md border border-[var(--pp-border)] bg-white text-[var(--pp-text)] lg:h-9 lg:w-9">
            <Minus size={13} aria-hidden="true" />
          </button>
          <span className="min-w-6 text-center text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">{item.quantity}</span>
          <button type="button" onClick={() => aoAlterarQtd?.(item.orderId, item.index, item.quantity + 1)} aria-label="Aumentar quantidade"
            className="grid h-11 w-11 place-items-center rounded-md border border-[var(--pp-border)] bg-white text-[var(--pp-text)] lg:h-9 lg:w-9">
            <Plus size={13} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <span className="min-w-8 shrink-0 pt-0.5 text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">{item.rotuloQtd}</span>
      )}
      {/* No celular e no tablet a coluna é estreita: o nome ocupa a linha toda, acima dos controles. */}
      <div className="min-w-0 flex-1 pt-0.5 max-lg:order-first max-lg:basis-full">
        <p className="pp-cabe text-[12px] font-semibold leading-snug text-[var(--pp-text)]" title={item.name}>{item.name}</p>
        {mostraUnit && <p className="text-[10px] tabular-nums text-[var(--pp-text-muted)]">{formatCurrency(item.unit)} {item.porPeso ? "/kg" : "un."}</p>}
        {item.observation && <p className="text-[10px] text-[var(--pp-text-muted)]">{item.observation}</p>}
        {item.removed?.length > 0 && <p className="text-[10px] text-[var(--pp-text-muted)]">Sem: {item.removed.join(", ")}</p>}
        {item.extrasList?.length > 0 && <p className="text-[10px] text-[var(--pp-text-muted)]">Extra: {item.extrasList.join(", ")}</p>}
      </div>
      <span className="shrink-0 pt-0.5 text-right text-[12px] font-semibold tabular-nums text-[var(--pp-text)] max-lg:ml-auto max-lg:self-center">{formatCurrency(item.total)}</span>
      {podeEditar && aoEditar && !item.porPeso && (
        <button type="button" onClick={() => aoEditar(item.orderId, item.index)} aria-label="Editar opções do item" title="Editar opções do item"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-[var(--pp-border)] bg-white text-[var(--pp-text)] lg:h-9 lg:w-9">
          <Pencil size={13} aria-hidden="true" />
        </button>
      )}
      {podeEditar && (
        <button type="button" onClick={() => aoRemover?.(item.orderId, item.index)} aria-label="Remover item"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-[var(--pp-danger)]/30 bg-[var(--pp-danger-soft)] text-[var(--pp-danger)] lg:h-9 lg:w-9">
          <Trash2 size={13} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** Faixa de topo da lista de itens: botão "Adicionar item" (abre a busca), quantidade e, se houver balança, "Pesar prato". */
function BarraDeAdicionarItem({ onIncluirProduto, onPesar, produtosBloqueados }) {
  const dicaDoBotao = produtosBloqueados
    ? "Comprovante emitido — informe a comanda para vincular nova venda"
    : "Adicionar item: código, nome ou leitor de código de barras";
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--pp-border)] px-3 py-2">
      <button
        type="button"
        onClick={onIncluirProduto}
        title={dicaDoBotao}
        data-testid="campo-adicionar-item"
        className="flex h-11 min-w-[10rem] flex-1 items-center gap-2 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-left text-[12px] font-semibold text-[var(--pp-text-muted)] transition hover:border-[var(--pp-primary)]"
      >
        <Search size={14} aria-hidden="true" className="shrink-0" />
        <span className="pp-caixa-complemento min-w-0 flex-1">Adicionar item<span className="pp-complemento">: código, nome ou leitor de código de barras</span></span>
      </button>
      <span className="hidden h-11 shrink-0 items-center gap-1.5 rounded-lg border xl:flex border-[var(--pp-border)] px-2.5 text-[11px] font-semibold text-[var(--pp-text-muted)]">
        Qtd <span className="font-semibold text-[var(--pp-text)]">1</span>
      </span>
      {typeof onPesar === "function" && (
        <button
          type="button"
          onClick={onPesar}
          data-testid="botao-pesar-prato"
          title="Pesar o prato na balança e lançar nesta conta (Ctrl+B)"
          className="btn-laranja inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold"
        >
          <Scale size={15} aria-hidden="true" /> Pesar prato
          <kbd className="hidden rounded border border-white/40 px-1 text-[9px] font-semibold sm:inline">Ctrl B</kbd>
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
  const titulo = tituloDaConta(conta, pedidos.length);
  const subtitulo = subtituloDaConta(conta, pedidos, agora);
  const edicaoAtiva = !produtosBloqueados && typeof onAlterarQtd === "function";

  return (
    <section aria-label="Venda selecionada" className={`flex w-full flex-col overflow-visible md:overflow-hidden bg-[var(--pp-surface)] ${className}`}>
      <div className="shrink-0 border-b border-[var(--pp-border)] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="pp-cabe text-xl font-semibold uppercase tracking-tight text-[#012E46]">
            {titulo}
          </h2>
          {conta.solicitada && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#FBEFC4] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#012E46]">
              <HandCoins size={10} aria-hidden="true" /> Pediu a conta
            </span>
          )}
          {typeof onVoltarMesas === "function" && (
            <button
              type="button"
              onClick={onVoltarMesas}
              data-testid="voltar-mesas"
              className="ml-auto inline-flex min-h-11 lg:min-h-9 shrink-0 items-center gap-1 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-surface)] px-2.5 text-xs font-semibold text-[#012E46] hover:bg-[var(--pp-bg)]"
            >
              <X size={14} aria-hidden="true" /> Sair
            </button>
          )}
        </div>
        <p className="mt-0.5 pp-cabe text-[11px] font-semibold text-[var(--pp-text-muted)]">{subtitulo}</p>

        {/* Cliente (mockup 04/12/2026 não tem linha fixa "Cliente: Não identificado"):
            identificado → nome em destaque discreto, ligado à fidelidade (seção 3.3
            Clientes); não identificado → sem linha fixa, a ação de identificar vive
            no botão "Cliente" da linha de ações abaixo, não ocupa espaço sozinha. */}
        {(conta.cliente || conta.telefone) && (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-[11px]">
            <UserRound size={11} aria-hidden="true" className="shrink-0 text-[var(--pp-text-muted)]" />
            <span className="pp-cabe font-semibold text-[var(--pp-text)]">{conta.cliente || "Cliente identificado"}</span>
            {conta.telefone && <span className="font-semibold tabular-nums text-[var(--pp-text-muted)]">· {mascaraTelefone(conta.telefone)}</span>}
            {typeof onEditarCliente === "function" && (
              <button type="button" onClick={onEditarCliente} className="inline-flex h-11 shrink-0 items-center gap-0.5 lg:h-6 rounded-md border border-[var(--pp-border)] bg-[var(--pp-surface)] px-1 text-[9px] font-semibold text-[var(--pp-text-body)]">
                <Pencil size={9} aria-hidden="true" /> Trocar
              </button>
            )}
          </p>
        )}
        {enderecoEntrega && (
          <p className="mt-0.5 break-words text-[11px] text-[var(--pp-text-body)]" data-testid="endereco-do-pedido">
            <span className="font-semibold text-[var(--pp-text-muted)]">Entregar em:</span> <span className="font-semibold text-[var(--pp-text)]">{enderecoEntrega}</span>
          </p>
        )}

        {despachos.map((d, i) => (
          <p key={d.pedidoId || d.numero || i} className="mt-0.5 text-[11px] text-[var(--pp-text-body)]" data-testid="despacho-do-pedido">
            <span className="font-semibold text-[var(--pp-text-muted)]">Saiu para entrega{despachos.length > 1 && d.numero ? ` (${d.numero})` : ""}:</span>{" "}
            <span className="font-semibold text-[var(--pp-text)]">{d.entregadorNome}{d.saiuEm ? ` às ${d.saiuEm}` : ""}</span>
            {d.codigo && <span className="font-semibold tabular-nums text-[var(--pp-text-muted)]"> · código {d.codigo}</span>}
          </p>
        ))}

        {/* Linha de ações (seção 3.4 do mockup): Transferir / Juntar mesas. A pré-conta fica na coluna do resumo.
            "Cliente" só aparece aqui quando ainda NÃO identificado — depois de
            identificado, o nome já aparece em destaque acima (não duplica o botão). */}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {/* Sem atalho de teclado: achado testando Ctrl+X em homologação — o botão
              mostrava "Ctrl T", mas essa tecla já é a taxa de serviço (alternarTaxa).
              Ctrl+X (seção 6: "transferir ITENS entre mesas/comandas") é uma função
              diferente desta (transferir a MESA inteira) e continua pendente. */}
          {typeof onTransferir === "function" && (
            <BotaoAcao Icon={ArrowLeftRight} rotulo="Transferir" onClick={onTransferir} />
          )}
          {/* Só aparece quando a ação existir (hoje não existe: o botão só mostrava um aviso de erro). */}
          {typeof onJuntarMesas === "function" && (
            <BotaoAcao Icon={Combine} rotulo="Juntar mesas" tecla="Ctrl J" onClick={onJuntarMesas} />
          )}
          {typeof onDespachar === "function" && (
            <BotaoAcao Icon={Bike} rotulo={rotuloDespachar || (despachos.length ? "Trocar entregador" : "Despachar")} onClick={onDespachar} />
          )}
          {typeof onEditarCliente === "function" && !conta.cliente && !conta.telefone && (
            <BotaoAcao Icon={UserRound} rotulo="Cliente" onClick={onEditarCliente} />
          )}
          {typeof onCancelarConta === "function" && (
            <button type="button" onClick={onCancelarConta} data-testid="botao-cancelar-conta"
              className="inline-flex h-11 items-center lg:h-9 gap-1.5 rounded-lg border border-[var(--pp-danger)]/30 bg-[var(--pp-danger-soft)] px-2.5 text-[11px] font-semibold text-[var(--pp-danger)] transition hover:border-[var(--pp-danger)]">
              <Ban size={13} aria-hidden="true" /> Cancelar conta
            </button>
          )}
        </div>
      </div>

      {/* Abaixo de md (telas empilhadas, seção "compatibilidade-dispositivos"): não
          força scroll/flex-1 próprios aqui — quem rola é o container "Conta" inteiro
          (CashierPdv.jsx), senão a grade de itens fica espremida a poucos px de altura
          enquanto PdvVendaResumo ocupa o resto. A partir de md (2 colunas lado a lado,
          cada uma com sua própria rolagem), o comportamento de sempre é mantido. */}
      <div className="md:min-h-0 md:flex-1 md:overflow-y-auto overscroll-contain">
        {!conta.multiPagamento && typeof onIncluirProduto === "function" && (
          <BarraDeAdicionarItem onIncluirProduto={onIncluirProduto} onPesar={onPesar} produtosBloqueados={produtosBloqueados} />
        )}

        {produtosBloqueados && (
          <p className="mx-3 mt-1.5 rounded-md border border-[#F5DFA3] bg-[#FFFBEB] px-1.5 py-1 text-[9px] font-semibold text-[#012E46]">
            Comprovante emitido — para incluir produto, informe a comanda do cliente.
          </p>
        )}
        {conta.multiPagamento && (
          <p className="mx-3 mt-1.5 rounded-md border border-[var(--pp-primary)]/30 bg-[var(--pp-primary-soft)] px-1.5 py-1 text-[9px] font-semibold text-[var(--pp-primary-text)]">
            Pagamento combinado — produtos agrupados por comanda/pedido.
          </p>
        )}

        {/* Lista compacta (uma linha por item): [− qtd +] nome · total · lixeira.
            Sem coluna "Pessoa" (era sempre "Mesa") nem "Unit." separada: o valor
            unitário só aparece quando difere do total (qtd > 1 ou item por peso). */}
        <div role="list" aria-label="Itens da conta">
          {grupos.map((g) => {
            const clienteIgual = !g.cliente || g.cliente === "Cliente" || g.cliente === conta.cliente;
            const cab = [rotuloComanda(g.comanda), g.numero].filter(Boolean).join(" · ");
            return (
              <div key={g.orderId} role="group" aria-label={cab || "Pedido"}>
                {agrupar && (
                  <div className="flex items-center justify-between gap-2 bg-[var(--pp-bg)] px-3 py-1 text-[10px] font-semibold text-[var(--pp-text)]">
                    <span className="pp-cabe">
                      {cab}
                      {!clienteIgual ? <span className="ml-1 text-[var(--pp-text-muted)]">· {g.cliente}</span> : null}
                    </span>
                    {g.itens.length > 1 && <span className="shrink-0 tabular-nums">{formatCurrency(g.subtotal)}</span>}
                  </div>
                )}
                {g.itens.map((it) => (
                  <LinhaDoItem
                    key={it.key}
                    aoAlterarQtd={onAlterarQtd}
                    aoRemover={onRemoverItem}
                    aoEditar={onEditarItem}
                    destacado={ultimoItemLancado && it.orderId === ultimoItemLancado.orderId && it.index === ultimoItemLancado.index}
                    emFoco={it.key === itemFocoKey}
                    item={it}
                    podeEditar={edicaoAtiva && !conta.multiPagamento}
                  />
                ))}
                {g.itens.length === 0 && (
                  <p className="px-3 py-3 text-center text-[11px] text-[var(--pp-text-muted)]">Nenhum produto neste pedido.</p>
                )}
              </div>
            );
          })}
          {grupos.length === 0 && (
            <p className="px-3 py-5 text-center text-[11px] text-[var(--pp-text-muted)]">Nenhum produto nesta conta.</p>
          )}
        </div>

        {itensCancelados.length > 0 && (
          <ul className="space-y-1 px-3 py-2" data-testid="itens-cancelados">
            {itensCancelados.map((it, i) => (
              <li key={`${it.name}-${i}`} data-testid="item-cancelado" className="flex items-start gap-1.5 rounded-lg border border-dashed border-[var(--pp-border)] bg-[var(--pp-bg)] px-2 py-1.5 opacity-70">
                <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-md bg-[var(--pp-border)] text-[10px] font-semibold text-[var(--pp-text-muted)] line-through">{it.quantity}x</span>
                <div className="min-w-0 flex-1">
                  <p className="pp-cabe text-[12px] font-semibold leading-snug text-[var(--pp-text-muted)] line-through">{it.name}</p>
                  <p className="text-[9px] font-semibold text-[var(--pp-text-muted)]">Cancelado{it.autorizadoPor ? ` — autorizado por ${it.autorizadoPor}` : ""}</p>
                </div>
                <span className="shrink-0 text-right text-[11px] font-semibold tabular-nums text-[var(--pp-text-muted)] line-through">{formatCurrency((Number(it.price) || 0) * (Number(it.quantity) || 0))}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="hidden shrink-0 border-t border-[var(--pp-border)] px-3 py-1.5 md:block">
        <p className="pp-cabe text-[10px] text-[var(--pp-text-muted)]">
          ↑↓ seleciona o item · +/− altera quantidade · Del cancela o item{exigePin ? " (pede senha do supervisor)" : ""}
        </p>
      </div>
    </section>
  );
}

function BotaoAcao({ Icon, rotulo, tecla, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-11 items-center lg:h-9 gap-1.5 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-surface)] px-2.5 text-[11px] font-semibold text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)]"
    >
      <Icon size={13} aria-hidden="true" /> {rotulo}
      {tecla && <kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1 text-[9px] font-semibold text-[var(--pp-text-muted)]">{tecla}</kbd>}
    </button>
  );
}

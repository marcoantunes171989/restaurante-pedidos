/** @vitest-environment jsdom */
// Compara a coluna central da venda nova com a versão antiga (referência reescrita ao final deste arquivo; o HTML gerado
// tem de continuar idêntico ao do componente original).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import Nova from './PdvVendaCentro.jsx'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { faltandoNaNova } from '../../lib/testing/compararAntigoNovo.jsx'
// Importações usadas pela referência do código antigo (no fim do arquivo).
import { ArrowLeftRight, Ban, Bike, Combine, HandCoins, Minus, Pencil, Plus, Scale, Search, Trash2, UserRound } from 'lucide-react'
import { mascaraTelefone } from '../../lib/masks'
import { rotuloNumeroPedido, rotuloComanda } from '../../lib/numeroPedido'
import { formatCurrency, itemPorPeso, rotuloQuantidade, tempoAbertoISO } from './pdvHelpers'

// ---------------------------------------------------------------- Cenários de comparação
const INSTANTE_ATUAL = new Date('2026-12-16T15:00:00')
const ABERTURA_DA_CONTA = '2026-12-16T13:55:00'

// Pedido de exemplo com quatro itens (observação, ingredientes, peso, quantidade em texto); `alteracoes` sobrescreve campos.
const criarPedido = (id, alteracoes = {}) => ({
  id, number: id, table: 'Mesa 03', command: 'HAM-000002', customer: 'Ana', clienteTelefone: '11999998888',
  items: [
    { name: 'X-Burger', quantity: 2, price: 34.9, observation: 'sem sal', removedIngredients: ['Cebola'], extraIngredients: ['Bacon', 'Ovo'] },
    { name: 'Prato kg', quantity: 0.642, price: 79.9, unidade: 'kg' },
    { name: 'Suco', quantity: 1, price: 8 },
    { name: 'Água', quantity: '3', price: '4.5' },
  ],
  ...alteracoes,
})

const CONTAS_DE_EXEMPLO = [
  { mesa: 'Mesa 03', cliente: 'Ana', telefone: '11999998888', aberturaISO: ABERTURA_DA_CONTA, garcom: 'Zé', pessoas: 3, solicitada: true, comandas: ['HAM-000002'] },
  { mesa: 'Balcão', aberturaISO: undefined },
  { multiPagamento: true, aberturaISO: ABERTURA_DA_CONTA },
  { mesa: 'Externo · Entrega', cliente: 'Bia', telefone: '11888' },
  {},
]
const COMBINACOES_CONTA_E_PEDIDOS = []
for (const conta of CONTAS_DE_EXEMPLO) {
  const listasDePedidos = [
    [],
    [criarPedido('p1')],
    [criarPedido('p1'), criarPedido('p2', { table: '', customer: '', command: '', items: [] }), criarPedido('p3', { customer: 'Outro' })],
  ]
  for (const pedidos of listasDePedidos) COMBINACOES_CONTA_E_PEDIDOS.push({ conta, pedidos, agora: INSTANTE_ATUAL });
}

const VARIACOES_DE_PROPRIEDADES = [
  {},
  { enderecoEntrega: 'Rua A, 10' },
  { produtosBloqueados: true },
  { itensCancelados: [{ name: 'Burger', quantity: 2, price: 29.9, autorizadoPor: 'Sup' }, { name: 'Batata' }] },
  { ultimoItemLancado: { orderId: 'p1', index: 2 } },
  { itemFocoKey: 'p1-0' },
  { itemFocoKey: 'p1-1', ultimoItemLancado: { orderId: 'p1', index: 1 } },
  { despacho: { entregadorNome: 'Beto', saiuEm: '14:10', codigo: '123' } },
  { despacho: [{ numero: '5', entregadorNome: 'Beto' }, { numero: '6', entregadorNome: '' }, { entregadorNome: 'Cris', saiuEm: '10:00' }] },
  { rotuloDespachar: 'Despachar (2)' },
  { className: 'x' },
]
const MANIPULADORES_VAZIOS = {
  onEditarCliente() {}, onIncluirProduto() {}, onPesar() {}, onAlterarQtd() {}, onRemoverItem() {},
  onTransferir() {}, onJuntarMesas() {}, onCancelarConta() {}, onDespachar() {},
}

describe('PdvVendaCentro: versão nova × antiga', () => {
  // A tela foi redesenhada: o HTML não é mais idêntico, mas nada do que a antiga mostrava pode sumir.
  it('nenhum texto, botão, marca ou rótulo some, em todas as combinações', () => {
    for (const base of COMBINACOES_CONTA_E_PEDIDOS) {
      for (const variacao of VARIACOES_DE_PROPRIEDADES) {
        for (const manipuladores of [{}, MANIPULADORES_VAZIOS]) {
          const propriedades = { ...base, ...variacao, ...manipuladores }
          expect(faltandoNaNova(renderToStaticMarkup(<Antiga {...propriedades} />), renderToStaticMarkup(<Nova {...propriedades} />))).toEqual([])
        }
      }
    }
  }, 60000)

  it('os cliques chamam as mesmas propriedades', async () => {
    const criarContexto = () => {
      const registro = []
      const registrar = (nome) => (...argumentos) => {
        registro.push([nome, ...argumentos.map((argumento) => (argumento && argumento.nativeEvent ? 'evento' : argumento))])
      }
      const manipuladores = Object.fromEntries(Object.keys(MANIPULADORES_VAZIOS).map((nome) => [nome, registrar(nome)]))
      return {
        log: () => registro,
        props: { conta: CONTAS_DE_EXEMPLO[0], pedidos: [criarPedido('p1'), criarPedido('p2')], agora: INSTANTE_ATUAL, ...manipuladores, despacho: { entregadorNome: 'Beto' } },
      }
    }
    // Clica em cada botão das duas versões na mesma ordem (a ordem das ações também não mudou).
    const registros = []
    for (const Componente of [Antiga, Nova]) {
      const contexto = criarContexto()
      const el = document.createElement('div'); document.body.appendChild(el)
      const raiz = createRoot(el)
      await act(async () => { raiz.render(<Componente {...contexto.props} />) })
      for (const botao of el.querySelectorAll('button')) await act(async () => { if (!botao.disabled) botao.click() })
      registros.push(contexto.log())
      act(() => raiz.unmount()); el.remove()
    }
    expect(registros[1]).toEqual(registros[0])
    expect(registros[1].length).toBeGreaterThan(5)
  })
})

// ---- Referência do código antigo (comportamento do HEAD antes da reescrita), usada só para comparação ----

// Classes de estilo repetidas da referência (mesmas strings do componente original).
const CLASSE_BOTAO_AUXILIAR = 'grid h-11 w-11 place-items-center rounded-md border border-[var(--pp-border)] bg-white text-[var(--pp-text)] lg:h-9 lg:w-9'
const CLASSE_BOTAO_REMOVER = 'grid h-11 w-11 shrink-0 place-items-center rounded-md border border-[var(--pp-danger-border)] bg-[var(--pp-danger-soft)] text-[var(--pp-danger)] lg:h-9 lg:w-9'
const CLASSE_LINHA_BASE = 'flex items-start gap-2 border-b max-lg:flex-wrap max-lg:gap-y-0.5 border-[var(--pp-border)] px-3 py-1.5 transition-colors'
const CLASSE_LINHA_EM_FOCO = 'bg-[var(--pp-primary-soft)] ring-1 ring-inset ring-[var(--pp-primary-text)]'
const CLASSE_LINHA_DESTACADA = 'bg-[var(--pp-primary-soft)]'
const CLASSE_BOTAO_CANCELAR_CONTA = 'inline-flex h-11 items-center lg:h-9 gap-1.5 rounded-lg border border-[var(--pp-danger-border)] bg-[var(--pp-danger-soft)] px-2.5 text-[11px] font-semibold text-[var(--pp-danger)] transition hover:border-[var(--pp-danger)]'

const arredondarCentavos = (valor) => Math.round(valor * 100) / 100

// Converte um pedido nos dados exibidos: itens com total calculado, rótulos de quantidade e subtotal do pedido.
function prepararGrupoDoPedido(pedido, conta) {
  const itens = (pedido.items || []).map((item, posicao) => {
    const quantidade = Number(item.quantity) || 0
    const preco = Number(item.price) || 0
    const porPeso = itemPorPeso(item)
    return {
      key: `${pedido.id}-${posicao}`,
      orderId: pedido.id,
      index: posicao,
      name: item.name,
      quantity: quantidade,
      porPeso,
      rotuloQtd: porPeso ? rotuloQuantidade(item) : String(quantidade),
      unit: preco,
      total: arredondarCentavos(preco * quantidade),
      observation: item.observation,
      removed: item.removedIngredients || [],
      extrasList: item.extraIngredients || [],
    }
  })
  return {
    orderId: pedido.id,
    numero: rotuloNumeroPedido(pedido),
    comanda: pedido.command || '—',
    mesa: pedido.table || conta.mesa || 'Delivery',
    cliente: pedido.customer || conta.cliente || 'Cliente',
    telefone: pedido.clienteTelefone || '',
    itens,
    subtotal: itens.reduce((soma, item) => soma + item.total, 0),
  }
}

/**
 * Coluna central "venda selecionada": título da conta, linha de ações (Transferir, Juntar mesas etc.), campo para
 * adicionar item e a lista de itens por pedido; o resumo e o pagamento ficam em outra coluna (PdvVendaResumo).
 */
function Antiga({
  conta,
  pedidos = [],
  agora,
  onEditarCliente,
  onIncluirProduto,
  // Balança (produto vendido por peso): abre a pesagem do prato. Ausente = loja sem produto por peso.
  onPesar,
  produtosBloqueados = false,
  onAlterarQtd,
  onRemoverItem,
  enderecoEntrega = '',
  itensCancelados = [],
  ultimoItemLancado = null,
  itemFocoKey = null,
  onTransferir,
  onJuntarMesas,
  // Cancelar a conta inteira (motivo + PIN de supervisor).
  onCancelarConta,
  // Despacho da entrega: { entregadorNome, saiuEm, codigo } ou, com vários pedidos, uma lista desses objetos.
  despacho = null,
  onDespachar,
  // Texto do botão quando a tela já sabe qual é (ex.: "Despachar (2)"); senão, Despachar ou Trocar entregador.
  rotuloDespachar,
  className = '',
}) {
  const grupos = pedidos.map((pedido) => prepararGrupoDoPedido(pedido, conta))
  const listaDeDespachos = Array.isArray(despacho) ? despacho : despacho ? [despacho] : []
  const despachos = listaDeDespachos.filter((entrega) => entrega?.entregadorNome)
  const agrupar = !!(conta.multiPagamento || pedidos.length > 1)
  const nomeDaConta = conta.multiPagamento ? (conta.mesa || `Delivery · ${pedidos.length} pedidos`) : (conta.mesa || 'Conta')
  const titulo = nomeDaConta.toUpperCase()
  const tempo = tempoAbertoISO(conta.aberturaISO, agora)
  const horaAbertura = conta.aberturaISO
    ? new Date(conta.aberturaISO).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : null
  const pedidoRef = agrupar
    ? `${pedidos.length} pedidos`
    : (pedidos[0] ? rotuloNumeroPedido(pedidos[0]) : (rotuloComanda(conta.comandas?.[0]) || '—'))
  const edicaoAtiva = typeof onAlterarQtd === 'function' && !produtosBloqueados

  // Subtítulo único "Pedido #X · Garçom Y · aberta às HH:MM · N pessoas": cada trecho só entra quando o dado existe.
  const partesDoSubtitulo = [
    pedidoRef,
    conta.garcom ? `Garçom ${conta.garcom}` : null,
    horaAbertura ? `aberta às ${horaAbertura}` : (tempo ? `${tempo} aberta` : null),
    conta.pessoas ? `${conta.pessoas} pessoas` : null,
  ]
  const subtitulo = partesDoSubtitulo.filter(Boolean).join(' · ')
  const rotuloDoDespacho = rotuloDespachar || (despachos.length ? 'Trocar entregador' : 'Despachar')
  const mostraBotaoCliente = typeof onEditarCliente === 'function' && !conta.cliente && !conta.telefone

  return (
    <section aria-label='Venda selecionada' className={`flex w-full flex-col overflow-visible md:overflow-hidden bg-[var(--pp-surface)] ${className}`}>
      <div
        className='shrink-0 border-b border-[var(--pp-border)] px-3 py-2.5'
      >
        <div
          className='flex items-center justify-between gap-2'
        >
          <h2
            className='pp-cabe text-xl font-semibold uppercase tracking-tight text-[#012E46]'
          >
            {titulo}
          </h2>
          {conta.solicitada && (
            <span
              className='inline-flex shrink-0 items-center gap-1 rounded-md bg-[#FBEFC4] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#012E46]'
            >
              <HandCoins size={10} aria-hidden='true' /> Pediu a conta
            </span>
          )}
        </div>
        <p className='mt-0.5 pp-cabe text-[11px] font-semibold text-[var(--pp-text-muted)]'>{subtitulo}</p>

        {/* Cliente identificado: nome em destaque discreto; sem identificação, a ação fica no botão "Cliente" abaixo. */}
        {(conta.cliente || conta.telefone) && (
          <p
            className='mt-0.5 flex flex-wrap items-center gap-x-1 text-[11px]'
          >
            <UserRound size={11} aria-hidden='true' className='shrink-0 text-[var(--pp-text-muted)]' />
            <span className='pp-cabe font-semibold text-[var(--pp-text)]'>{conta.cliente || 'Cliente identificado'}</span>
            {conta.telefone && <span className='font-semibold tabular-nums text-[var(--pp-text-muted)]'>· {mascaraTelefone(conta.telefone)}</span>}
            {typeof onEditarCliente === 'function' && (
              <button type='button' onClick={onEditarCliente} className='inline-flex h-11 shrink-0 items-center gap-0.5 lg:h-6 rounded-md border border-[var(--pp-border)] bg-[var(--pp-surface)] px-1 text-[9px] font-semibold text-[var(--pp-text-body)]'>
                <Pencil size={9} aria-hidden='true' /> Trocar
              </button>
            )}
          </p>
        )}
        {enderecoEntrega && (
          <p className='mt-0.5 break-words text-[11px] text-[var(--pp-text-body)]' data-testid='endereco-do-pedido'>
            <span className='font-semibold text-[var(--pp-text-muted)]'>Entregar em:</span> <span className='font-semibold text-[var(--pp-text)]'>{enderecoEntrega}</span>
          </p>
        )}

        {despachos.map((entrega, posicao) => (
          <p key={entrega.pedidoId || entrega.numero || posicao} className='mt-0.5 text-[11px] text-[var(--pp-text-body)]' data-testid='despacho-do-pedido'>
            <span className='font-semibold text-[var(--pp-text-muted)]'>Saiu para entrega{despachos.length > 1 && entrega.numero ? ` (${entrega.numero})` : ''}:</span>{' '}
            <span className='font-semibold text-[var(--pp-text)]'>{entrega.entregadorNome}{entrega.saiuEm ? ` às ${entrega.saiuEm}` : ''}</span>
            {entrega.codigo && <span className='font-semibold tabular-nums text-[var(--pp-text-muted)]'> · código {entrega.codigo}</span>}
          </p>
        ))}

        {/* Linha de ações: cada botão só aparece quando a ação correspondente foi fornecida. */}
        <div
          className='mt-2 flex flex-wrap gap-1.5'
        >
          {typeof onTransferir === 'function' && (
            <BotaoAcao Icone={ArrowLeftRight} rotulo='Transferir' aoClicar={onTransferir} />
          )}
          {typeof onJuntarMesas === 'function' && (
            <BotaoAcao Icone={Combine} rotulo='Juntar mesas' tecla='Ctrl J' aoClicar={onJuntarMesas} />
          )}
          {typeof onDespachar === 'function' && (
            <BotaoAcao Icone={Bike} rotulo={rotuloDoDespacho} aoClicar={onDespachar} />
          )}
          {mostraBotaoCliente && (
            <BotaoAcao Icone={UserRound} rotulo='Cliente' aoClicar={onEditarCliente} />
          )}
          {typeof onCancelarConta === 'function' && (
            <button type='button' onClick={onCancelarConta} data-testid='botao-cancelar-conta' className={CLASSE_BOTAO_CANCELAR_CONTA}>
              <Ban size={13} aria-hidden='true' /> Cancelar conta
            </button>
          )}
        </div>
      </div>

      {/* Abaixo de md a rolagem é do container "Conta" inteiro; a partir de md cada coluna rola sozinha. */}
      <div
        className='md:min-h-0 md:flex-1 md:overflow-y-auto overscroll-contain'
      >
        {typeof onIncluirProduto === 'function' && !conta.multiPagamento && (
          <div
            className='flex flex-wrap items-center gap-1.5 border-b border-[var(--pp-border)] px-3 py-2'
          >
            <button
              type='button'
              onClick={onIncluirProduto}
              title={produtosBloqueados ? 'Comprovante emitido — informe a comanda para vincular nova venda' : 'Adicionar item: código, nome ou leitor de código de barras'}
              data-testid='campo-adicionar-item'
              className='flex h-11 min-w-[10rem] flex-1 items-center gap-2 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-left text-[12px] font-semibold text-[var(--pp-text-muted)] transition hover:border-[var(--pp-primary)]'
            >
              <Search size={14} aria-hidden='true' className='shrink-0' />
              <span className='pp-caixa-complemento min-w-0 flex-1'>Adicionar item<span className='pp-complemento'>: código, nome ou leitor de código de barras</span></span>
            </button>
            <span
              className='hidden h-11 shrink-0 items-center gap-1.5 rounded-lg border xl:flex border-[var(--pp-border)] px-2.5 text-[11px] font-semibold text-[var(--pp-text-muted)]'
            >
              Qtd <span className='font-semibold text-[var(--pp-text)]'>1</span>
            </span>
            {typeof onPesar === 'function' && (
              <button
                type='button'
                onClick={onPesar}
                data-testid='botao-pesar-prato'
                title='Pesar o prato na balança e lançar nesta conta (Ctrl+B)'
                className='btn-laranja inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold'
              >
                <Scale size={15} aria-hidden='true' /> Pesar prato
                <kbd className='hidden rounded border border-white/40 px-1 text-[9px] font-semibold sm:inline'>Ctrl B</kbd>
              </button>
            )}
          </div>
        )}

        {produtosBloqueados && (
          <p
            className='mx-3 mt-1.5 rounded-md border border-[#F5DFA3] bg-[#FFFBEB] px-1.5 py-1 text-[9px] font-semibold text-[#012E46]'
          >
            Comprovante emitido — para incluir
            produto, informe a comanda do cliente.
          </p>
        )}
        {conta.multiPagamento && (
          <p
            className='mx-3 mt-1.5 rounded-md border border-[var(--pp-primary)]/30 bg-[var(--pp-primary-soft)] px-1.5 py-1 text-[9px] font-semibold text-[var(--pp-primary-text)]'
          >
            Pagamento combinado —
            produtos agrupados por comanda/pedido.
          </p>
        )}

        {/* Lista compacta, uma linha por item: [− qtd +] nome · total · lixeira. O valor unitário só aparece
            quando difere do total (quantidade diferente de 1 ou item por peso). */}
        <div role='list' aria-label='Itens da conta'>
          {grupos.map((grupo) => {
            const clienteIgual = !grupo.cliente || grupo.cliente === 'Cliente' || grupo.cliente === conta.cliente
            const cabecalho = [rotuloComanda(grupo.comanda), grupo.numero].filter(Boolean).join(' · ')
            return (
              <div key={grupo.orderId} role='group' aria-label={cabecalho || 'Pedido'}>
                {agrupar && (
                  <div
                    className='flex items-center justify-between gap-2 bg-[var(--pp-bg)] px-3 py-1 text-[10px] font-semibold text-[var(--pp-text)]'
                  >
                    <span
                      className='pp-cabe'
                    >
                      {cabecalho}
                      {!clienteIgual ? <span className='ml-1 text-[var(--pp-text-muted)]'>· {grupo.cliente}</span> : null}
                    </span>
                    {grupo.itens.length > 1 && <span className='shrink-0 tabular-nums'>{formatCurrency(grupo.subtotal)}</span>}
                  </div>
                )}
                {grupo.itens.map((item) => {
                  const destacado = ultimoItemLancado && item.orderId === ultimoItemLancado.orderId && item.index === ultimoItemLancado.index
                  const emFoco = item.key === itemFocoKey
                  const podeEditar = edicaoAtiva && !conta.multiPagamento
                  const mostraUnitario = item.porPeso || item.quantity !== 1
                  const identificadorDeTeste = emFoco ? 'linha-item-foco' : destacado ? 'item-recem-lancado' : 'linha-item'
                  const classeDeDestaque = emFoco ? CLASSE_LINHA_EM_FOCO : destacado ? CLASSE_LINHA_DESTACADA : ''
                  return (
                    <div key={item.key} role='listitem' data-testid={identificadorDeTeste} className={`${CLASSE_LINHA_BASE} ${classeDeDestaque}`}>
                      {podeEditar && !item.porPeso ? (
                        <div
                          className='flex shrink-0 items-center gap-0.5'
                        >
                          <button type='button' onClick={() => onAlterarQtd?.(item.orderId, item.index, item.quantity - 1)} aria-label='Diminuir quantidade' className={CLASSE_BOTAO_AUXILIAR}>
                            <Minus size={13} aria-hidden='true' />
                          </button>
                          <span className='min-w-6 text-center text-[12px] font-semibold tabular-nums text-[var(--pp-text)]'>{item.quantity}</span>
                          <button type='button' onClick={() => onAlterarQtd?.(item.orderId, item.index, item.quantity + 1)} aria-label='Aumentar quantidade' className={CLASSE_BOTAO_AUXILIAR}>
                            <Plus size={13} aria-hidden='true' />
                          </button>
                        </div>
                      ) : (
                        <span className='min-w-8 shrink-0 pt-0.5 text-[12px] font-semibold tabular-nums text-[var(--pp-text)]'>{item.rotuloQtd}</span>
                      )}
                      {/* No tablet a coluna é estreita: o nome ocupa a linha toda, acima dos controles. */}
                      <div
                        className='min-w-0 flex-1 pt-0.5 max-lg:order-first max-lg:basis-full'
                      >
                        <p className='pp-cabe text-[12px] font-semibold leading-snug text-[var(--pp-text)]' title={item.name}>{item.name}</p>
                        {mostraUnitario && <p className='text-[10px] tabular-nums text-[var(--pp-text-muted)]'>{formatCurrency(item.unit)} {item.porPeso ? '/kg' : 'un.'}</p>}
                        {item.observation && <p className='text-[10px] text-[var(--pp-text-muted)]'>{item.observation}</p>}
                        {item.removed?.length > 0 && <p className='text-[10px] text-[var(--pp-text-muted)]'>Sem: {item.removed.join(', ')}</p>}
                        {item.extrasList?.length > 0 && <p className='text-[10px] text-[var(--pp-text-muted)]'>Extra: {item.extrasList.join(', ')}</p>}
                      </div>
                      <span className='shrink-0 pt-0.5 text-right text-[12px] font-semibold tabular-nums text-[var(--pp-text)] max-lg:ml-auto max-lg:self-center'>{formatCurrency(item.total)}</span>
                      {podeEditar && (
                        <button type='button' onClick={() => onRemoverItem?.(item.orderId, item.index)} aria-label='Remover item' className={CLASSE_BOTAO_REMOVER}>
                          <Trash2 size={13} aria-hidden='true' />
                        </button>
                      )}
                    </div>
                  )
                })}
                {grupo.itens.length === 0 && (
                  <p className='px-3 py-3 text-center text-[11px] text-[var(--pp-text-muted)]'>Nenhum produto neste pedido.</p>
                )}
              </div>
            )
          })}
          {grupos.length === 0 && (
            <p className='px-3 py-5 text-center text-[11px] text-[var(--pp-text-muted)]'>Nenhum produto nesta conta.</p>
          )}
        </div>

        {itensCancelados.length > 0 && (
          <ul className='space-y-1 px-3 py-2' data-testid='itens-cancelados'>
            {itensCancelados.map((cancelado, posicao) => (
              <li key={`${cancelado.name}-${posicao}`} data-testid='item-cancelado' className='flex items-start gap-1.5 rounded-lg border border-dashed border-[var(--pp-border)] bg-[var(--pp-bg)] px-2 py-1.5 opacity-70'>
                <span className='grid h-6 min-w-6 shrink-0 place-items-center rounded-md bg-[var(--pp-border)] text-[10px] font-semibold text-[var(--pp-text-muted)] line-through'>{cancelado.quantity}x</span>
                <div
                  className='min-w-0 flex-1'
                >
                  <p className='pp-cabe text-[12px] font-semibold leading-snug text-[var(--pp-text-muted)] line-through'>{cancelado.name}</p>
                  <p className='text-[9px] font-semibold text-[var(--pp-text-muted)]'>Cancelado{cancelado.autorizadoPor ? ` — autorizado por ${cancelado.autorizadoPor}` : ''}</p>
                </div>
                <span className='shrink-0 text-right text-[11px] font-semibold tabular-nums text-[var(--pp-text-muted)] line-through'>{formatCurrency((Number(cancelado.price) || 0) * (Number(cancelado.quantity) || 0))}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div
        className='hidden shrink-0 border-t border-[var(--pp-border)] px-3 py-1.5 md:block'
      >
        <p
          className='pp-cabe text-[10px] text-[var(--pp-text-muted)]'
        >
          ↑↓ seleciona o item · +/− altera quantidade · Del cancela o item (pede senha do supervisor)
        </p>
      </div>
    </section>
  )
}

function BotaoAcao({ Icone, rotulo, tecla, aoClicar }) {
  return (
    <button
      type='button'
      onClick={aoClicar}
      className='inline-flex h-11 items-center lg:h-9 gap-1.5 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-surface)] px-2.5 text-[11px] font-semibold text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)]'
    >
      <Icone size={13} aria-hidden='true' /> {rotulo}
      {tecla && <kbd className='rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1 text-[9px] font-semibold text-[var(--pp-text-muted)]'>{tecla}</kbd>}
    </button>
  )
}

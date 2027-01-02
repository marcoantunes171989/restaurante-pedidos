/** @vitest-environment jsdom */
// Compara a ficha de mesa livre nova com a versão antiga (referência reescrita ao final deste arquivo; o HTML gerado
// tem de continuar idêntico ao do componente original).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import Nova from './PdvMesaDetail.jsx'
// Importação usada pela referência do código antigo (no fim do arquivo).
import { Users } from 'lucide-react'
import { faltandoNaNova } from '../../lib/testing/compararAntigoNovo.jsx'

describe('PdvMesaDetail: versão nova × antiga', () => {
  // A ficha foi redesenhada: nada do que a antiga mostrava pode sumir.
  it('nada some nos estados vazios e nas fichas de mesa', () => {
    const mesasDeExemplo = [
      { label: 'Mesa 1' },
      { label: 'Mesa 2', capacidade: 4 },
      { label: 'M3', capacidade: 0, localizacao: 'Varanda' },
      { label: 'M4', capacidade: 2, localizacao: 'Salão', nome: 'Casal' },
      { label: 'M5', nome: 'VIP' },
    ]
    const cenarios = [{}, { conta: {} }, { conta: { id: 1 }, mesaLivre: mesasDeExemplo[0] }, { className: 'x y' }]
    for (const mesa of mesasDeExemplo) {
      for (const className of [undefined, 'w-72']) cenarios.push({ mesaLivre: mesa, className });
    }
    for (const propriedades of cenarios) {
      expect(faltandoNaNova(renderToStaticMarkup(<Antiga {...propriedades} />), renderToStaticMarkup(<Nova {...propriedades} />))).toEqual([])
    }
  })
})

// ---- Referência do código antigo (comportamento do HEAD antes da reescrita), usada só para comparação ----

// Classes de estilo da referência (mesmas strings do componente original).
const CLASSE_MOLDURA = 'flex w-full flex-col overflow-hidden border-[var(--pp-border)] bg-[var(--pp-surface)]'
const CLASSE_VAZIO = 'flex flex-1 flex-col items-center justify-center gap-1.5 p-5 text-center'
const CLASSE_LINHA_DA_FICHA = 'flex items-center justify-between gap-2 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2 py-1.5'

/**
 * Painel exibido na coluna central quando nenhuma venda está aberta: sem conta selecionada ou com uma mesa livre.
 * A grade de itens e o resumo/pagamento de uma conta REAL pertencem a PdvVendaCentro e PdvVendaResumo.
 */
function Antiga({ conta, mesaLivre = null, className = '' }) {
  if (conta) return null;
  const conteudo = mesaLivre ? <FichaDaMesaLivre mesa={mesaLivre} /> : <AvisoSemConta />
  return <aside className={`${CLASSE_MOLDURA} ${className}`}>{conteudo}</aside>
}

function AvisoSemConta() {
  return (
    <div
      className={CLASSE_VAZIO}
    >
      <p className='text-[13px] font-semibold text-[var(--pp-text)]'>Nenhuma conta selecionada</p>
      <p
        className='max-w-xs text-[11px] text-[var(--pp-text-muted)]'
      >
        Toque em uma mesa ou pedido delivery. No Delivery,
        use Pagar vários para somar comandas no mesmo pagamento.
      </p>
    </div>
  )
}

/** Ficha da mesa livre: confirma visualmente qual mesa vai abrir. */
function FichaDaMesaLivre({ mesa }) {
  const textoCapacidade = mesa.capacidade ? `${mesa.capacidade} lugares` : 'Não informada'
  return (
    <div
      className='flex flex-1 flex-col overflow-hidden'
    >
      <div
        className='shrink-0 border-b border-[var(--pp-border)] px-2.5 py-2'
      >
        <div
          className='flex items-center justify-between gap-2'
        >
          <h2 className='pp-cabe text-[15px] font-semibold tracking-tight text-[var(--pp-text)]'>{mesa.label}</h2>
          <span className='shrink-0 rounded-md bg-[#DFF3E6] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[var(--pp-success-text)]'>Disponível</span>
        </div>
        <p className='mt-0.5 text-[10px] font-semibold text-[var(--pp-text-muted)]'>Livre para receber um novo cliente</p>
      </div>

      <div
        className='flex-1 space-y-1.5 px-2.5 py-2.5'
      >
        <LinhaDaFicha Icone={Users} titulo='Capacidade' conteudo={textoCapacidade} />
        {mesa.localizacao && <LinhaDaFicha titulo='Localização' conteudo={mesa.localizacao} />}
        {mesa.nome && <LinhaDaFicha titulo='Identificação' conteudo={mesa.nome} />}
        <LinhaDaFicha titulo='Conta' conteudo='Sem consumo lançado' />
      </div>

      <div
        className='shrink-0 border-t border-[var(--pp-border)] px-2.5 py-2'
      >
        <p
          className='text-[10px] leading-snug text-[var(--pp-text-muted)]'
        >
          Os pedidos lançados nesta mesa (tablet,
          comanda ou QR Code) aparecem aqui automaticamente.
        </p>
      </div>
    </div>
  )
}

function LinhaDaFicha({ Icone, titulo, conteudo }) {
  return (
    <div
      className={CLASSE_LINHA_DA_FICHA}
    >
      <span
        className='inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--pp-text-muted)]'
      >
        {Icone && <Icone size={11} aria-hidden='true' />}
        {titulo}
      </span>
      <span className='pp-cabe text-[11px] font-semibold text-[var(--pp-text)]'>{conteudo}</span>
    </div>
  )
}

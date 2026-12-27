/** @vitest-environment jsdom */
// Mesas, Promoções e Cardápio QR em linhas: quantidade no filtro, situação e ações.
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MesaAdmin } from './MesaAdmin.jsx'
import { PromocoesAdmin } from './PromocoesAdmin.jsx'
import { CardapioQrConfigAdmin } from './CardapioQrConfigAdmin.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let raiz, el
beforeEach(() => { el = document.createElement('div'); document.body.append(el); raiz = createRoot(el) })
afterEach(() => { act(() => raiz.unmount()); el.remove() })
const mostrar = (x) => act(async () => raiz.render(x))
const clicar = (b) => act(async () => b.click())
const botao = (t) => [...el.querySelectorAll('button')].find((b) => b.textContent.startsWith(t) || b.getAttribute('aria-label') === t)
const linhas = () => [...el.querySelectorAll('ul[aria-label] > li')].map((l) => l.textContent)

describe('Mesas', () => {
  const inicial = [
    { id: 1, numero: 1, nome: 'Varanda', capacidade: 4, active: true },
    { id: 2, numero: 2, nome: '', active: true },
    { id: 3, numero: 3, nome: 'VIP', localizacao: '2º andar', active: false },
  ]
  const orders = [
    { id: 9, table: 'Mesa 02', status: 'preparing', items: [{ name: 'X', quantity: 2, price: 10 }] },
    { id: 8, table: 'Mesa 01', status: 'delivered', paymentStatus: 'paid', items: [] },
  ]
  function Tela({ aoAlternar, ...p }) {
    const [mesas, setMesas] = useState(inicial)
    return <MesaAdmin mesas={mesas} orders={orders} {...p} toggleMesa={(id) => { aoAlternar(id); setMesas((l) => l.map((m) => (m.id === id ? { ...m, active: !m.active } : m))) }} />
  }
  it('conta e filtra por situação; pedido pago não ocupa a mesa', async () => {
    await mostrar(<Tela aoAlternar={() => {}} />)
    expect(['Todas', 'Disponíveis', 'Ocupadas', 'Inativas'].map((t) => botao(t).textContent)).toEqual(['Todas3', 'Disponíveis1', 'Ocupadas1', 'Inativas1'])
    expect(linhas()[0]).toContain('01Varanda4 lugaresDisponível')
    expect(linhas()[1]).toMatch(/02Mesa 021 pedido\(s\), R\$\s20,00Ocupada/)
    await clicar(botao('Inativas'))
    expect(linhas()).toEqual(['03VIP2º andarInativaEditar'])
  })
  it('ativa e desativa na edição, e a janela acompanha', async () => {
    const alternar = vi.fn()
    await mostrar(<Tela aoAlternar={alternar} />)
    await clicar(botao('Editar mesa 02'))
    expect(el.textContent).toContain('Tem 1 pedido(s) em aberto.')
    await clicar(botao('Desativar mesa'))
    expect(alternar).toHaveBeenCalledWith(2)
    expect(el.textContent).toContain('Mesa inativa')
    expect(botao('Ativar mesa')).toBeTruthy()
  })
  it('salva a edição da mesa certa', async () => {
    const editar = vi.fn()
    await mostrar(<Tela aoAlternar={() => {}} editarMesa={editar} />)
    await clicar(botao('Editar mesa 03'))
    await clicar(botao('Salvar alterações'))
    expect(editar).toHaveBeenCalledWith(3, { numero: '3', nome: 'VIP', capacidade: '', localizacao: '2º andar' })
    expect(botao('Salvar alterações')).toBeUndefined()
  })
  it('erro ao carregar e lista vazia', async () => {
    await mostrar(<MesaAdmin mesas={[]} mesasErro="sem rede" />)
    expect(el.textContent).toContain('Falha ao carregar as mesas.')
    await mostrar(<MesaAdmin mesas={[]} />)
    expect(el.textContent).toContain('Nenhuma mesa cadastrada.')
  })
})

describe('Promoções', () => {
  const promocoes = [
    { id: 1, nome: 'Sempre', tipo: 'percentual', descontoPercent: 10, ativo: true, mostrarCardapio: true },
    { id: 2, nome: 'Passada', tipo: 'combo', descontoValor: 40, ativo: true, dataInicio: '2020-01-01', dataFim: '2020-01-02' },
    { id: 3, nome: 'Parada', tipo: 'percentual', descontoPercent: 5, ativo: false },
  ]
  it('separa valendo agora, fora do período e inativa', async () => {
    const alternar = vi.fn()
    await mostrar(<PromocoesAdmin promocoes={promocoes} togglePromocao={alternar} />)
    expect(['Todas', 'Valendo agora', 'Ativas', 'Inativas'].map((t) => botao(t).textContent)).toEqual(['Todas3', 'Valendo agora1', 'Ativas2', 'Inativas1'])
    expect(linhas().find((l) => l.startsWith('Passada'))).toContain('Fora do período')
    await clicar(botao('Valendo agora'))
    expect(linhas()).toHaveLength(1)
    await clicar(botao('Pausar promoção Sempre'))
    expect(alternar).toHaveBeenCalledWith(1)
  })
})

describe('Cardápio QR', () => {
  const products = [{ id: 1, name: 'Suco', category: 'Bebidas', price: 8, setorId: 2 }, { id: 2, name: 'Burger', price: 30, visivelQr: false }]
  it('conta, filtra e grava a chave e o setor', async () => {
    const salvar = vi.fn()
    await mostrar(<CardapioQrConfigAdmin products={products} setores={[{ id: 2, nome: 'Bar' }]} salvarProdutoQr={salvar} />)
    expect(['Todos', 'Fora do QR', 'Sem setor'].map((t) => botao(t).textContent)).toEqual(['Todos2', 'Fora do QR1', 'Sem setor1'])
    await clicar(botao('Mostrar Suco no QR Code'))
    expect(salvar).toHaveBeenLastCalledWith(1, { visivelQr: false })
    await clicar(botao('Fora do QR'))
    expect(linhas()).toHaveLength(1)
    const setor = el.querySelector('select')
    await act(async () => { setor.value = '2'; setor.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(salvar).toHaveBeenLastCalledWith(2, { setorId: 2 })
  })
})

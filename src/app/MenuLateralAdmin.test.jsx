/** @vitest-environment jsdom */
// Menu lateral: um grupo aberto por vez, o da tela atual, e nenhum aviso escondido.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SidebarNavItems } from './MenuLateralAdmin.jsx'
import { PageHeader } from '../components/Prime.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let raiz, caixa
beforeEach(() => { caixa = document.createElement('div'); document.body.append(caixa); raiz = createRoot(caixa) })
afterEach(() => { act(() => raiz.unmount()); caixa.remove() })
const mostrar = (el) => act(() => raiz.render(el))
const clicar = (el) => act(() => el.click())
const grupo = (nome) => [...caixa.querySelectorAll('h3 button')].find((b) => b.textContent.includes(nome))
const abertos = () => [...caixa.querySelectorAll('h3 button[aria-expanded="true"]')].map((b) => b.textContent)

const menu = [
  { grupo: 'Visão Geral', itens: [{ id: 'dashboard', label: 'Dashboard' }] },
  { grupo: 'WhatsApp', itens: [{ id: 'whatsapp', label: 'Atendimento', badge: 2 }, { id: 'whatsapp-funil', label: 'Funil', badge: 3 }] },
  { grupo: 'Administração', itens: [{ id: 'config', label: 'Parâmetros' }, { id: 'pagamento', label: 'Formas de Pagamento' }] },
]
const Menu = (p) => <SidebarNavItems menu={menu} ativo="dashboard" setAdminSection={() => {}} canAccessModule={() => true} {...p} />

describe('menu lateral com grupos', () => {
  it('abre só o grupo da tela atual', () => {
    mostrar(<Menu />)
    expect(abertos()).toEqual(['Visão Geral'])
  })
  it('abrir um grupo fecha o outro, e clicar de novo fecha', () => {
    mostrar(<Menu />)
    clicar(grupo('WhatsApp'))
    expect(abertos()).toEqual(['WhatsApp'])
    clicar(grupo('WhatsApp'))
    expect(abertos()).toEqual([])
  })
  it('trocar de tela pela busca abre o grupo da nova tela', () => {
    mostrar(<Menu />)
    mostrar(<Menu ativo="whatsapp-funil" />)
    expect(abertos()).toEqual(['WhatsApp'])
  })
  it('tela agrupada em Parâmetros abre Administração', () => {
    mostrar(<Menu ativo="pagamento" />)
    expect(abertos()).toEqual(['Administração'])
    expect(caixa.querySelector('[aria-current="page"]').textContent).toBe('Parâmetros')
  })
  it('grupo fechado soma os avisos; aberto, o aviso fica no item', () => {
    mostrar(<Menu />)
    expect(grupo('WhatsApp').querySelector('.pp-menu-aviso').textContent).toBe('5 novas')
    clicar(grupo('WhatsApp'))
    expect(grupo('WhatsApp').querySelector('.pp-menu-aviso')).toBeNull()
  })
  it('tela bloqueada pelo plano não soma aviso', () => {
    mostrar(<Menu canAccessModule={(id) => id !== 'whatsapp'} />)
    expect(grupo('WhatsApp').querySelector('.pp-menu-aviso').textContent).toBe('3 novas')
  })
  it('clicar no item abre a tela', () => {
    const abrir = vi.fn()
    mostrar(<Menu setAdminSection={abrir} />)
    clicar([...caixa.querySelectorAll('button')].find((b) => b.textContent === 'Dashboard'))
    expect(abrir).toHaveBeenCalledWith('dashboard')
  })
})

describe('cabeçalho de página', () => {
  const ajuda = () => caixa.querySelector('[aria-label="Sobre esta tela"]')
  it('guarda a descrição no botão de ajuda', () => {
    mostrar(<PageHeader titulo="Mesas" descricao="Controle as mesas." />)
    expect(caixa.querySelector('p').hidden).toBe(true)
    clicar(ajuda())
    expect(caixa.querySelector('p').hidden).toBe(false)
  })
  it('mantém à mostra o aviso marcado e o conteúdo que não é texto', () => {
    mostrar(<PageHeader titulo="Cancelar NFC-e" descricao="Só as do prazo legal." descricaoVisivel />)
    expect(ajuda()).toBeNull()
    expect(caixa.querySelector('p').hidden).toBe(false)
    mostrar(<PageHeader titulo="Atendimento" descricao={<b>Conectado</b>} />)
    expect(ajuda()).toBeNull()
    expect(caixa.querySelector('p').hidden).toBe(false)
  })
})

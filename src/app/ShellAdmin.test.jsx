/** @vitest-environment jsdom */
// Topo e barra inferior do painel: atalhos só do que está liberado, aviso sem número e menu que abre e fecha.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BarraInferiorDoAdmin, TelaMenuDoCelular, TopoDoAdmin } from './ShellAdmin.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let raiz, caixa
const largura = (px) => { window.matchMedia = (q) => ({ matches: px >= Number(q.match(/(\d+)px/)[1]), addEventListener() {}, removeEventListener() {} }) }
beforeEach(() => { caixa = document.createElement('div'); document.body.append(caixa); raiz = createRoot(caixa) })
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); delete window.matchMedia })
const mostrar = (el) => act(() => raiz.render(el))
const botao = (nome) => [...caixa.querySelectorAll('button')].find((b) => b.textContent.trim() === nome)

const menu = [
  { grupo: 'Visão Geral', itens: [{ id: 'dashboard', label: 'Dashboard' }] },
  { grupo: 'WhatsApp', itens: [{ id: 'whatsapp', label: 'Atendimento', badge: 4 }] },
]
const abrir = vi.fn()
const navegacao = { menu, ativo: 'dashboard', setAdminSection: abrir, isSuperAdmin: true }

describe('celular', () => {
  it('a barra mostra só as telas do menu do usuário, e o WhatsApp avisa sem número', () => {
    largura(390)
    const fechar = vi.fn()
    mostrar(<BarraInferiorDoAdmin navegacao={navegacao} menuAberto={false} aoAlternarMenu={() => {}} aoFecharMenu={fechar} />)
    expect([...caixa.querySelectorAll('button')].map((b) => b.textContent.trim())).toEqual(['Início', 'WhatsApp', 'Menu'])
    expect(caixa.querySelector('[role="img"]').getAttribute('aria-label')).toBe('4 novas')
    act(() => botao('WhatsApp').click())
    expect(abrir).toHaveBeenCalledWith('whatsapp')
    expect(fechar).toHaveBeenCalled()
  })
  it('a barra não aparece no tablet', () => {
    largura(820)
    mostrar(<BarraInferiorDoAdmin navegacao={navegacao} menuAberto={false} />)
    expect(caixa.textContent).toBe('')
  })
  it('escolher uma tela no Menu fecha o menu', () => {
    largura(390)
    const fechar = vi.fn()
    mostrar(<TelaMenuDoCelular aberta aoFechar={fechar} navegacao={navegacao} relatorios={{}} aoBuscar={() => {}} />)
    act(() => botao('Dashboard').click())
    expect(fechar).toHaveBeenCalled()
  })
})

describe('topo', () => {
  const Topo = (p) => <TopoDoAdmin aoAbrirMenu={() => {}} aoBuscar={() => {}} currentUser={{ name: 'Marco Antônio' }} onSair={() => {}} empresaFoco={{ isSuperAdmin: false, lojaInfo: { nome: 'Burger Station' }, lojas: [] }} {...p} />
  it('quem não é administrador geral vê a sua empresa, sem poder trocar', () => {
    largura(1440)
    mostrar(<Topo />)
    expect(caixa.textContent).toContain('Burger Station')
    expect(caixa.querySelector('[data-testid="empresa-em-foco"]')).toBeNull()
    expect(caixa.querySelector('[data-testid="menu-usuario"]').textContent).toBe('MA')
  })
  it('com o menu recolhido, o botão Menu traz a barra de volta', () => {
    largura(1440)
    const alternar = vi.fn()
    mostrar(<Topo />)
    expect(caixa.querySelector('[data-testid="menu-expandir"]')).toBeNull()
    mostrar(<Topo recolhido aoAlternarRecolhido={alternar} />)
    act(() => caixa.querySelector('[data-testid="menu-expandir"]').click())
    expect(alternar).toHaveBeenCalled()
  })
})

import { describe, expect, it } from 'vitest'
import { itensEmBlocos, textoDoAviso } from './blocosDoMenu.js'
import { montarMenuDoAdmin } from '../app/menuDoAdmin.jsx'
import { menuComConfiguracoesAgrupadas } from './centralConfiguracoes.js'

describe('assuntos do menu lateral', () => {
  const admin = { active: true, superAdmin: true, accessIds: ['admin'] }
  const menu = menuComConfiguracoesAgrupadas(montarMenuDoAdmin({ isSuperAdmin: true, currentUser: admin }))
  it('nenhuma tela some nem se repete ao separar por assunto', () => {
    for (const g of menu) {
      const antes = g.itens.map((i) => i.id).sort()
      expect(itensEmBlocos(g.grupo, g.itens).map((i) => i.id).sort()).toEqual(antes)
    }
  })
  it('Financeiro: contas, caixa, convênio e cadastros', () => {
    const itens = itensEmBlocos('Financeiro', menu.find((g) => g.grupo === 'Financeiro').itens)
    expect(itens.filter((i) => i.separa).map((i) => i.id)).toEqual(['caixa', 'convenio-empresas', 'caixa-pdvs'])
  })
  it('tela sem assunto definido vai para o fim', () => {
    expect(itensEmBlocos('Acessos', [{ id: 'nova' }, { id: 'users' }]).map((i) => i.id)).toEqual(['users', 'nova'])
  })
  it('sem o primeiro assunto, a lista não começa com espaço', () => {
    expect(itensEmBlocos('WhatsApp', [{ id: 'whatsapp-config' }])[0].separa).toBe(false)
  })
})

describe('aviso por extenso', () => {
  it('diz o que o número significa', () => {
    expect(textoDoAviso([{ badge: 0 }, {}])).toBe('')
    expect(textoDoAviso([{ badge: 1 }])).toBe('1 nova')
    expect(textoDoAviso([{ badge: 2 }, { badge: 3 }])).toBe('5 novas')
    expect(textoDoAviso([{ badge: 120 }])).toBe('99+ novas')
    expect(textoDoAviso([{ badge: 3, badgeTipo: 'espera' }])).toBe('3 em espera')
    expect(textoDoAviso([{ badge: 5 }, { badge: 3, badgeTipo: 'espera' }])).toBe('8 avisos')
  })
})

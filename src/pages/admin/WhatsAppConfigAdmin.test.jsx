/** @vitest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))
import WhatsAppConfigAdmin from './WhatsAppConfigAdmin'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root
let container
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null })

const loja = { id: 7, nome: 'Burger Station', configExterno: { aceitaPedidoExterno: true, pagPix: true, pedidoViaWhatsapp: false, whatsappNumero: '', whatsappMensagem: 'Olá!' } }
const conectado = { status: 'conectado', numero_conectado: '5518996075887', robo_ativo: true, ia_ativa: false, pedido_pelo_chat: true, avisos_ativos: true, mensagem_boas_vindas: '', ia_disponivel: true, modelos: {}, respostas_rapidas: [] }

async function montar(props) {
  const elementoRaiz = document.createElement('div')
  document.body.appendChild(elementoRaiz)
  container = elementoRaiz
  root = createRoot(elementoRaiz)
  await act(async () => { root.render(<WhatsAppConfigAdmin lojaInfo={loja} intervaloMs={60000} {...props} />) })
  await act(async () => undefined)
}
const botao = (txt) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(txt))
const aba = async (nome) => { await act(async () => { [...container.querySelectorAll('[role=tab]')].find((b) => b.querySelector('b').textContent === nome).click() }) }
const digitar = (el, v) => { const p = Object.getPrototypeOf(el); Object.getOwnPropertyDescriptor(p, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }

describe('WhatsAppConfigAdmin', () => {
  it('sem conexão mostra o passo a passo e gera o QR', async () => {
    const api = {
      status: vi.fn(async () => ({ config: null, ia_disponivel: true })),
      conectar: vi.fn(async () => ({ config: { ...conectado, status: 'aguardando_qr', numero_conectado: null }, qr: 'data:image/png;base64,QR' })),
    }
    await montar({ api })
    expect(container.textContent).toContain('Dispositivos conectados')
    await act(async () => { botao('Conectar WhatsApp').click() })
    expect(api.conectar).toHaveBeenCalledWith(7)
    expect(container.querySelector(`img[alt^='QR Code']`).getAttribute('src')).toBe('data:image/png;base64,QR')
  })

  it('conectado: mostra o número, abre o atendimento e envia teste', async () => {
    const abrir = vi.fn()
    const api = { status: vi.fn(async () => ({ config: conectado })), teste: vi.fn(async () => ({ ok: true })) }
    await montar({ api, onAbrirAtendimento: abrir })
    expect(container.textContent).toContain('+55 (18) 99607-5887')
    await act(async () => { botao('Abrir atendimento').click() })
    expect(abrir).toHaveBeenCalled()
    await act(async () => { digitar(container.querySelector('#wa-teste'), '18999990000') })
    await act(async () => { botao('Enviar teste').click() })
    expect(api.teste).toHaveBeenCalledWith(7, '18999990000')
  })

  it('robô e IA: a barra de salvar aparece só com mudança e salva tudo', async () => {
    const api = { status: vi.fn(async () => ({ config: conectado })), salvar: vi.fn(async (_l, c) => ({ config: { ...conectado, ...c } })) }
    await montar({ api })
    await aba('Robô e IA')
    expect(botao('Salvar alterações')).toBeUndefined()
    await act(async () => { botao('Atendente com IA').click() })
    await act(async () => { botao('Salvar alterações').click() })
    expect(api.salvar).toHaveBeenCalledWith(7, expect.objectContaining({ ia_ativa: true, robo_ativo: true, modelos: {}, respostas_rapidas: [] }))
    expect(container.textContent).toContain('Alterações salvas.')
  })

  it('avisos do pedido: pré-visualização com o texto da loja', async () => {
    await montar({ api: { status: async () => ({ config: conectado }) } })
    await aba('Avisos do pedido')
    await act(async () => { container.querySelector(`[aria-label='Editar aviso: Em preparo']`).click() })
    expect(container.textContent).toContain('Seu pedido *PED-1048* está em preparo.')
    await act(async () => { digitar(container.querySelector('#wa-modelo-preparando'), 'Oi {cliente}, o {pedido} já está no fogo!') })
    expect(container.textContent).toContain('Oi Maria, o PED-1048 já está no fogo!')
    expect(botao('Salvar alterações')).toBeTruthy()
  })

  it('respostas prontas: adicionar e preencher', async () => {
    await montar({ api: { status: async () => ({ config: conectado }) } })
    await aba('Respostas prontas')
    await act(async () => { botao('Adicionar resposta').click() })
    expect(container.querySelector(`[aria-label='Título da resposta 1']`)).toBeTruthy()
  })

  it('pedido pelo cardápio: salva só os 3 campos e preserva o resto do cardápio externo', async () => {
    const salvarConfigExterno = vi.fn(async () => true)
    await montar({ api: { status: async () => ({ config: conectado }) }, salvarConfigExterno })
    await aba('Pedido pelo cardápio')
    await act(async () => { botao('Abrir o WhatsApp do cliente').click() })
    expect(container.textContent).toContain('Informe um número comercial válido')
    await act(async () => { botao('Usar +55 (18) 99607-5887').click() })
    await act(async () => { botao('Salvar alterações').click() })
    expect(salvarConfigExterno).toHaveBeenCalledWith(7, { ...loja.configExterno, pedidoViaWhatsapp: true, whatsappNumero: '5518996075887', whatsappMensagem: 'Olá!' })
  })

  it('Pix integrado: ativa com a chave de API (sem exibi-la de volta) e lista cobranças', async () => {
    const ativo = { ...conectado, pix_provedor: 'asaas', asaas_ambiente: 'sandbox', asaas_chave_pix: 'chave-uuid' }
    const api = {
      status: vi.fn(async () => ({ config: conectado })),
      pixAsaasAtivar: vi.fn(async () => ({ config: ativo })),
      cobrancas: vi.fn(async () => ({ cobrancas: [{ id: 1, pedido_id: 'PED-1', valor: 30, status: 'pago', comprovante_url: 'https://c/1' }] })),
    }
    await montar({ api })
    await aba('Pix')
    expect(api.cobrancas).toHaveBeenCalledWith(7)
    expect(botao('Ativar Pix integrado').disabled).toBe(true)
    await act(async () => { digitar(container.querySelector('#wa-asaas-chave'), '$aact_teste') })
    await act(async () => { botao('Ativar Pix integrado').click() })
    expect(api.pixAsaasAtivar).toHaveBeenCalledWith(7, { ambiente: 'sandbox', apiKey: '$aact_teste' })
    expect(container.querySelector('#wa-asaas-chave').value).toBe('')
    expect(container.textContent).toContain('Pix integrado ativado.')
    expect(container.textContent).toContain('Comprovante')
  })

  it('Pix com chave: prévia do copia e cola e alerta de chave inválida', async () => {
    await montar({ api: { status: async () => ({ config: conectado }) } })
    await aba('Pix')
    await act(async () => { const s = container.querySelector('#wa-pix-tipo'); s.value = 'cpf'; s.dispatchEvent(new Event('change', { bubbles: true })) })
    await act(async () => { digitar(container.querySelector('#wa-pix-chave'), '123') })
    expect(container.querySelector('[role=alert]').textContent).toContain('não confere')
    await act(async () => { digitar(container.querySelector('#wa-pix-chave'), '123.456.789-09') })
    expect(container.textContent).toContain('0014br.gov.bcb.pix011112345678909')
  })

  it('horário, meta e pesquisa: salva só o que mudou, cada parte no seu lugar', async () => {
    const api = {
      status: async () => ({ config: conectado }), salvar: vi.fn(), passivoSalvar: vi.fn(async () => ({ ok: true })), pesquisaSalvar: vi.fn(async () => ({ ok: true })),
      crmPassivoSla: async () => ({ sla: 10, horario: { ativo: true, semana: { 1: [['11:00', '23:00']] }, mensagem: '' }, pesquisa: { ativa: false, atraso_min: 30, mensagem: '', link: '' } }),
    }
    await montar({ api })
    await aba('Horário e meta')
    await act(async () => { container.querySelector('[data-testid=meta-5]').click() })
    await act(async () => { botao('Repetir segunda').click() })
    await aba('Pesquisa de satisfação')
    await act(async () => { botao('Perguntar depois da entrega').click() })
    await act(async () => { botao('Salvar alterações').click() })
    expect(api.passivoSalvar).toHaveBeenCalledWith(7, { sla_resposta_min: 5 })
    expect(api.passivoSalvar).toHaveBeenCalledWith(7, { horario: expect.objectContaining({ semana: { 1: [['11:00', '23:00']], 2: [['11:00', '23:00']], 3: [['11:00', '23:00']], 4: [['11:00', '23:00']], 5: [['11:00', '23:00']] } }) })
    expect(api.pesquisaSalvar).toHaveBeenCalledWith(7, { ativa: true, atraso_min: 30, mensagem: '', link: '' })
    expect(api.salvar).not.toHaveBeenCalled()
    expect(botao('Salvar alterações')).toBeUndefined()
  })

  it('servidor fora do ar aparece como alerta', async () => {
    await montar({ api: { status: async () => ({ config: conectado, erro_servidor: 'sem conexão' }) } })
    expect(container.querySelector('[role=alert]').textContent).toContain('sem conexão')
  })
})

describe('ritmo de resposta do robô', () => {
  it('trocar o ritmo gera alteração pendente e grava ao salvar', async () => {
    const configInicial = { ...conectado, ritmo: 'natural' }
    const api = {
      status: vi.fn(async () => ({ config: configInicial })),
      salvar: vi.fn(async (_l, c) => ({ config: { ...conectado, ...c } })),
    }
    await montar({ api })
    await aba('Robô e IA')
    const opcaoNatural = container.querySelector('[data-testid=ritmo-natural]')
    expect(opcaoNatural.getAttribute('aria-checked')).toBe('true')
    const opcaoRapida = container.querySelector('[data-testid=ritmo-rapido]')
    await act(async () => {
      opcaoRapida.click()
    })
    await act(async () => {
      botao('Salvar alterações').click()
    })
    expect(api.salvar).toHaveBeenCalledWith(7, expect.objectContaining({ ritmo: 'rapido' }))
  })

  describe('privacidade: aparelho/região do cliente (migration 251)', () => {
    const chave = () => container.querySelector('[data-testid=aba-privacidade] [role=switch]')
    it('loja comum vê bloqueado e não consegue liberar', async () => {
      const api = { status: vi.fn(async () => ({ config: conectado })), exibirOrigem: vi.fn(async () => false), definirExibirOrigem: vi.fn() }
      await montar({ api })
      await aba('Privacidade')
      expect(chave().getAttribute('aria-checked')).toBe('false')
      expect(chave().disabled).toBe(true)
      expect(container.textContent).toContain('Marca e modelo não são enviados')
      expect(container.textContent).toContain('Só o administrador geral do Pedido Prime pode liberar')
    })
    it('super admin libera e bloqueia pela chave', async () => {
      const api = { status: vi.fn(async () => ({ config: conectado })), exibirOrigem: vi.fn(async () => false), definirExibirOrigem: vi.fn(async (_l, v) => v) }
      await montar({ api, superAdmin: true })
      await aba('Privacidade')
      expect(chave().disabled).toBe(false)
      await act(async () => { chave().click() })
      expect(api.definirExibirOrigem).toHaveBeenCalledWith(7, true)
      expect(chave().getAttribute('aria-checked')).toBe('true')
      expect(container.textContent).toContain('Exibição liberada para esta loja.')
      await act(async () => { chave().click() })
      expect(api.definirExibirOrigem).toHaveBeenLastCalledWith(7, false)
      expect(chave().getAttribute('aria-checked')).toBe('false')
    })
    it('sem a 251 no banco mostra o erro sem quebrar', async () => {
      const api = { status: vi.fn(async () => ({ config: conectado })), definirExibirOrigem: vi.fn(async () => { throw new Error('falta a atualização 251') }) }
      await montar({ api, superAdmin: true })
      await aba('Privacidade')
      await act(async () => { chave().click() })
      expect(container.textContent).toContain('falta a atualização 251')
      expect(chave().getAttribute('aria-checked')).toBe('false')
    })
  })

  it('lembrete de inatividade: escolher 10 min marca alteração e salva', async () => {
    const api = { status: vi.fn(async () => ({ config: { ...conectado, lembrete_inatividade_min: 5, lembrete_disponivel: true } })), salvar: vi.fn(async (_l, c) => ({ config: { ...conectado, ...c, lembrete_disponivel: true } })) }
    await montar({ api })
    await aba('Robô e IA')
    expect(container.querySelector('[data-testid=lembrete-5]').getAttribute('aria-checked')).toBe('true')
    await act(async () => { container.querySelector('[data-testid=lembrete-10]').click() })
    await act(async () => { botao('Salvar alterações').click() })
    expect(api.salvar).toHaveBeenCalledWith(7, expect.objectContaining({ lembrete_inatividade_min: 10 }))
  })

  it('lembrete de inatividade fica indisponível sem a 252 no banco', async () => {
    const api = { status: vi.fn(async () => ({ config: { ...conectado, lembrete_disponivel: false } })) }
    await montar({ api })
    await aba('Robô e IA')
    expect(container.querySelector('[data-testid=lembrete-5]').disabled).toBe(true)
    expect(container.textContent).toContain('Ainda não disponível neste ambiente')
  })
})

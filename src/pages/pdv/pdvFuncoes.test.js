// Catálogo de funções do PDV (paleta de comandos): disponibilidade, atalhos, busca e atalho configurável da paleta.
import { it, describe, expect, vi, beforeEach } from 'vitest'
import { ATALHO_FUNCOES_PADRAO, CHAVE_ATALHO_FUNCOES, catalogoFuncoes, filtrarFuncoes,
  funcaoPorCodigo, agruparFuncoes, normalizarBusca, teclaAbrePaleta, teclaReservada,
  lerAtalhoFuncoes, salvarAtalhoFuncoes } from './pdvFuncoes'

// ---------------------------------------------------------------- Apoio
// Ambiente node (sem jsdom): localStorage mínimo, só para estes testes.
function instalarLocalStorageFalso() {
  const armazenado = new Map()
  const armazenamentoFalso = {
    getItem: (chave) => (armazenado.has(chave) ? armazenado.get(chave) : null),
    setItem: (chave, valor) => armazenado.set(chave, String(valor)),
    removeItem: (chave) => armazenado.delete(chave),
  }
  globalThis.localStorage = armazenamentoFalso
}

const criarAcao = () => vi.fn()
const NOMES_DAS_ACOES = [
  'incluirProduto', 'buscar', 'pesagemComanda', 'transferir', 'separar', 'observacoes', 'historico', 'dividir', 'desconto', 'acrescimo',
  'alternarTaxa', 'cupom', 'pontos', 'registrarParcial', 'identificarCliente', 'cpfNaNota', 'nfe', 'preConta', 'comprovante', 'cozinha',
  'reimprimirNfce', 'recuperarCupom', 'notasEmitidas', 'cancelarNfce', 'xmls', 'cancelarNfe', 'fecharConta', 'resumoTurno', 'mesas', 'ajuda', 'atalhos',
]
const criarAcoes = () => Object.fromEntries(NOMES_DAS_ACOES.map((nome) => [nome, criarAcao()]))
// Estado do PDV com tudo disponível; `alteracoes` desliga ou liga o que o cenário precisa.
const criarEstado = (alteracoes = {}) => ({
  temConta: true, emiteNota: true, nfeDisponivel: true, temItensParaSeparar: true, temUltimaNota: true, souAdmin: true, ...alteracoes,
})
const catalogoComEstado = (alteracoes) => catalogoFuncoes({ a: criarAcoes(), e: criarEstado(alteracoes) })
const funcaoDoCatalogo = (codigo, alteracoes) => catalogoComEstado(alteracoes).find((funcao) => funcao.codigo === codigo)

describe('catálogo de funções do PDV', () => {
  it('todas as funções do PDV atual existem, cada uma com código único de 2 dígitos', () => {
    const funcoes = catalogoFuncoes({ a: criarAcoes(), e: criarEstado() })
    expect(funcoes).toHaveLength(NOMES_DAS_ACOES.length)
    const codigos = funcoes.map((funcao) => funcao.codigo)
    const codigosDistintos = new Set(codigos)
    expect(codigosDistintos.size).toBe(codigos.length)
    expect(codigos.every((codigo) => /^\d{2}$/.test(codigo))).toBe(true)
    const nomesEsperados = [
      'Incluir produto', 'Dividir pagamento', 'Desconto', 'Acréscimo', 'Cupom de desconto', 'Pré-conta', 'Comprovante', 'Cupom da cozinha',
      'Transferir mesa', 'Separar itens', 'Observações da conta', 'Histórico da conta', 'Fechar conta', 'CPF/CNPJ na nota', 'NF-e para empresa',
    ]
    for (const nome of nomesEsperados) {
      expect(funcoes.map((funcao) => funcao.nome), nome).toContain(nome)
    }
  })

  it('função sem ação correspondente não aparece', () => {
    const acoes = criarAcoes()
    delete acoes.xmls
    expect(catalogoFuncoes({ a: acoes, e: criarEstado() }).some((funcao) => funcao.codigo === '42')).toBe(false)
  })

  it('os atalhos de teclado seguem a seção 6 da V3, já com o remapeamento F5–F9 (mockup de 04/12/2026)', () => {
    const funcoes = catalogoComEstado()
    const atalhoDe = (codigo) => funcoes.find((funcao) => funcao.codigo === codigo).atalho
    expect([atalhoDe('02'), atalhoDe('10'), atalhoDe('11'), atalhoDe('12'), atalhoDe('14'), atalhoDe('30'), atalhoDe('50'), atalhoDe('52'), atalhoDe('90')])
      .toEqual(['F2', 'F8', 'F5', 'F6', 'F7', 'F10', 'F9', 'Alt+M', 'F1'])
    expect(atalhoDe('01')).toBeFalsy() // "incluir produto" não tem tecla fixa (abre pelo "Adicionar item" da tela)
    expect(atalhoDe('16')).toBeFalsy() // "registrar valor parcial" não tem mais tecla fixa (F5 agora é Desconto)
  })

  it('sem conta aberta, as funções que dependem dela ficam bloqueadas com o motivo e as gerais seguem livres', () => {
    const funcoes = catalogoComEstado({ temConta: false })
    const funcaoDe = (codigo) => funcoes.find((funcao) => funcao.codigo === codigo)
    expect(funcaoDe('11')).toMatchObject({ disponivel: false, bloqueio: 'Escolha uma conta primeiro' })
    expect(funcaoDe('50').disponivel).toBe(false)
    expect(funcaoDe('02').disponivel).toBe(true) // buscar
    expect(funcaoDe('40').disponivel).toBe(true) // notas emitidas
    expect(funcaoDe('90').disponivel).toBe(true) // ajuda
  })

  it('motivos específicos de bloqueio: conta externa, sem itens para separar, sem pontos, nota desligada, sem última NFC-e', () => {
    expect(funcaoDoCatalogo('03', { externo: true }).bloqueio).toMatch(/Só para contas de mesa/)
    expect(funcaoDoCatalogo('04', { temItensParaSeparar: false }).bloqueio).toMatch(/Não há itens/)
    expect(funcaoDoCatalogo('15', { semPontos: true }).bloqueio).toMatch(/Fidelidade/)
    expect(funcaoDoCatalogo('21', { emiteNota: false }).bloqueio).toMatch(/desligada/)
    expect(funcaoDoCatalogo('22', { nfeDisponivel: false }).bloqueio).toMatch(/NF-e não habilitada/)
    expect(funcaoDoCatalogo('33', { temUltimaNota: false }).bloqueio).toMatch(/Nenhuma NFC-e/)
    expect(funcaoDoCatalogo('10', { semRestante: true }).bloqueio).toBe('Nada a receber')
  })

  it('o nome da taxa de serviço muda conforme ela esteja aplicada ou removida', () => {
    const nomeDaTaxa = (alteracoes) => funcaoDoCatalogo('13', alteracoes).nome
    expect(nomeDaTaxa({ taxaRemovida: false })).toBe('Taxa de serviço (remover)')
    expect(nomeDaTaxa({ taxaRemovida: true })).toBe('Taxa de serviço (aplicar)')
  })

  it('as funções novas (reimprimir NFC-e, recuperar cupom, cancelar NFC-e, XMLs, cancelar NF-e) vêm marcadas', () => {
    expect(catalogoComEstado().filter((funcao) => funcao.novo).map((funcao) => funcao.codigo)).toEqual(['09', '33', '34', '41', '42', '43'])
  })

  it('recuperar cupom (34) está sempre disponível, sem exigir conta aberta, com o atalho Alt+R', () => {
    const funcao = funcaoDoCatalogo('34', { temConta: false })
    expect(funcao.disponivel).toBe(true)
    expect(funcao.atalho).toBe('Alt+R')
  })

  it('cancelar NF-e só fica disponível com a NF-e habilitada', () => {
    expect(funcaoDoCatalogo('43', {}).disponivel).toBe(true)
    expect(funcaoDoCatalogo('43', { nfeDisponivel: false }).bloqueio).toMatch(/NF-e não habilitada/)
  })

  it('as telas fiscais externas 40, 42 e 43 só ficam disponíveis para administrador', () => {
    for (const codigo of ['40', '42', '43']) {
      expect(funcaoDoCatalogo(codigo, {}).disponivel, `código ${codigo} com souAdmin:true`).toBe(true)
      const bloqueada = funcaoDoCatalogo(codigo, { souAdmin: false })
      expect(bloqueada.disponivel, `código ${codigo} com souAdmin:false`).toBe(false)
      expect(bloqueada.bloqueio).toBe('Somente administrador')
    }
    // NF-e desligada continua bloqueando o código 43 mesmo para administrador.
    expect(funcaoDoCatalogo('43', { souAdmin: true, nfeDisponivel: false }).bloqueio).toMatch(/NF-e não habilitada/)
  })

  it('41 Cancelar NFC-e: o texto só fala em PIN quando a loja exige (parâmetro 357)', () => {
    expect(funcaoDoCatalogo('41', { souAdmin: false }).descricao).toMatch(/pede o PIN/)
    expect(funcaoDoCatalogo('41', { souAdmin: false, pinExigido: true }).descricao).toMatch(/pede o PIN/)
    expect(funcaoDoCatalogo('41', { souAdmin: false, pinExigido: false }).descricao).not.toMatch(/PIN/)
  })

  it('41 Cancelar NFC-e também fica disponível para o caixa (janela no PDV com PIN do supervisor, migration 304)', () => {
    expect(funcaoDoCatalogo('41', {}).disponivel).toBe(true)
    const paraCaixa = funcaoDoCatalogo('41', { souAdmin: false })
    expect(paraCaixa.disponivel).toBe(true)
    expect(paraCaixa.descricao).toMatch(/PIN do supervisor/)
  })

  it('09 Pesagem por comanda: disponível com produto vendido por peso e bloqueada sem nenhum', () => {
    expect(funcaoDoCatalogo('09', { temProdutoPorPeso: true }).disponivel).toBe(true)
    expect(funcaoDoCatalogo('09', { temProdutoPorPeso: false }).bloqueio).toMatch(/Nenhum produto vendido por peso/)
  })

  it('executar dispara a ação real da função', () => {
    const acoes = criarAcoes()
    catalogoFuncoes({ a: acoes, e: criarEstado() }).find((funcao) => funcao.codigo === '30').executar()
    expect(acoes.preConta).toHaveBeenCalledTimes(1)
  })
})

describe('busca dentro da paleta', () => {
  const funcoes = catalogoComEstado()

  it('acha por código (começa com), por nome e por descrição, sem diferenciar acento', () => {
    expect(filtrarFuncoes(funcoes, '1').map((funcao) => funcao.codigo)).toEqual(['10', '11', '12', '13', '14', '15', '16'])
    expect(filtrarFuncoes(funcoes, '11').map((funcao) => funcao.nome)).toEqual(['Desconto'])
    expect(filtrarFuncoes(funcoes, 'acrescimo').map((funcao) => funcao.codigo)).toEqual(['12'])
    expect(filtrarFuncoes(funcoes, 'COZINHA').map((funcao) => funcao.codigo)).toContain('32')
    expect(filtrarFuncoes(funcoes, 'cupom').map((funcao) => funcao.codigo)).toEqual(expect.arrayContaining(['14', '32'].slice(0, 1)))
    expect(filtrarFuncoes(funcoes, 'pontos').map((funcao) => funcao.codigo)).toContain('15')
    expect(filtrarFuncoes(funcoes, 'zzzz')).toEqual([])
  })

  it('busca vazia devolve tudo na ordem do catálogo', () => {
    expect(filtrarFuncoes(funcoes, '  ')).toHaveLength(funcoes.length)
  })

  it('o código completo de 2 dígitos acha a função; qualquer outro texto não', () => {
    expect(funcaoPorCodigo(funcoes, '11').nome).toBe('Desconto')
    expect(funcaoPorCodigo(funcoes, ' 50 ').nome).toBe('Fechar conta')
    expect(funcaoPorCodigo(funcoes, '1')).toBeNull()
    expect(funcaoPorCodigo(funcoes, '99')).toBeNull()
    expect(funcaoPorCodigo(funcoes, 'des')).toBeNull()
  })

  it('os grupos seguem a ordem Conta, Pagamento, Cliente e nota, Impressão, Fiscal, Caixa, Ajuda', () => {
    expect(agruparFuncoes(funcoes).map((grupo) => grupo.grupo)).toEqual(['Conta', 'Pagamento', 'Cliente e nota', 'Impressão', 'Fiscal', 'Caixa', 'Ajuda'])
    const buscaComAcento = '  AÇÃO '
    expect(normalizarBusca(buscaComAcento)).toBe('acao')
  })
})

describe('qual tecla abre a paleta', () => {
  const evento = (key, extras = {}) => ({ key, target: { tagName: 'DIV' }, ...extras })

  it('* e Ctrl+K abrem a paleta (F12 agora é a tecla fixa Finalizar, seção 6 da V3, e não abre mais a paleta)', () => {
    expect(teclaAbrePaleta(evento('*'))).toBe(true)
    expect(teclaAbrePaleta(evento('F12'))).toBe(false)
    expect(teclaAbrePaleta(evento('k', { ctrlKey: true }))).toBe(true)
    expect(teclaAbrePaleta(evento('K', { ctrlKey: true }))).toBe(true)
  })

  it('* não abre enquanto o operador digita em um campo', () => {
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) expect(teclaAbrePaleta(evento('*', { target: { tagName } }))).toBe(false);
    expect(teclaAbrePaleta(evento('*', { target: { tagName: 'DIV', isContentEditable: true } }))).toBe(false)
    expect(teclaAbrePaleta(evento('k', { ctrlKey: true, target: { tagName: 'INPUT' } }))).toBe(true) // Ctrl+K vale em qualquer lugar
  })

  it('nenhuma outra tecla ou combinação abre a paleta', () => {
    expect(teclaAbrePaleta(evento('a'))).toBe(false)
    expect(teclaAbrePaleta(evento('*', { ctrlKey: true }))).toBe(false)
    expect(teclaAbrePaleta(evento('k'))).toBe(false)
    const semEvento = null
    expect(teclaAbrePaleta(semEvento)).toBe(false)
  })

  it('o atalho configurável (ex.: "f") também abre, com a mesma proteção de campo de texto; sem atalho configurado nada muda', () => {
    expect(teclaAbrePaleta(evento('f'), 'f')).toBe(true)
    expect(teclaAbrePaleta(evento('F'), 'f')).toBe(true) // maiúscula ou minúscula tanto faz
    expect(teclaAbrePaleta(evento('f', { target: { tagName: 'INPUT' } }), 'f')).toBe(false) // digitando em campo, não abre
    expect(teclaAbrePaleta(evento('g'), 'f')).toBe(false) // tecla diferente da configurada
    expect(teclaAbrePaleta(evento('f'))).toBe(false) // sem atalho configurado (2º argumento ausente) = comportamento antigo
  })
})

describe('atalho configurável da paleta (localStorage do aparelho)', () => {
  beforeEach(() => { instalarLocalStorageFalso() })

  it('as teclas reservadas (F1–F6, F12, Esc, Enter, Tab, setas) nunca podem ser o atalho', () => {
    for (const tecla of ['F1', 'f5', 'F12', 'Escape', 'Enter', 'Tab', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight']) {
      expect(teclaReservada(tecla)).toBe(true)
    }
    for (const tecla of ['f', 'x']) expect(teclaReservada(tecla)).toBe(false);
  })

  it('sem nenhum atalho salvo vale o padrão "f"', () => {
    const atalhoLido = lerAtalhoFuncoes()
    expect(atalhoLido).toBe(ATALHO_FUNCOES_PADRAO)
  })

  it('salvar e ler fecha o ciclo (em minúsculo, sem acento)', () => {
    const salvou = salvarAtalhoFuncoes('G')
    expect(salvou).toBe(true)
    expect(lerAtalhoFuncoes()).toBe('g')
    expect(localStorage.getItem(CHAVE_ATALHO_FUNCOES)).toBe('g')
  })

  it('recusa tecla reservada, vazia ou com mais de 1 caractere, sem gravar nem apagar o atalho anterior', () => {
    salvarAtalhoFuncoes('g')
    for (const invalido of ['F1', '', 'ab']) expect(salvarAtalhoFuncoes(invalido)).toBe(false);
    expect(lerAtalhoFuncoes()).toBe('g') // o atalho anterior permanece salvo
  })

  it('valor salvo inválido (por exemplo, de uma versão antiga) volta ao padrão na leitura', () => {
    localStorage.setItem(CHAVE_ATALHO_FUNCOES, 'F1')
    const atalhoAposLeitura = lerAtalhoFuncoes()
    expect(atalhoAposLeitura).toBe(ATALHO_FUNCOES_PADRAO)
  })
})

// F12 é "Fechar caixa"; o "Fechar conta" da paleta usa o F9 (mesma ação do teclado).
describe('atalho anunciado do Fechar conta', () => {
  it('é F9, e nenhuma função da paleta anuncia F12', () => {
    const todas = catalogoFuncoes({ a: new Proxy({}, { get: () => () => {} }), e: {} })
    expect(funcaoPorCodigo(todas, '50').atalho).toBe('F9')
    expect(todas.filter((f) => f.atalho === 'F12')).toEqual([])
  })
})

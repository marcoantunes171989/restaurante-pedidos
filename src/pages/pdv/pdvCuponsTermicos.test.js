// Cupons térmicos de 80 mm do PDV: setor dos itens, cupom do cliente, entrega, pré-conta, divisão e padrão visual.
import { it, describe, expect } from 'vitest'
import { setorDoItemCupom, agruparItensPorSetor, linhasModificadores, montarCtxConta,
  htmlCupomClienteSimplificado, htmlComprovanteCompletoPagamento, htmlComprovanteEntregaRetirada,
  htmlComprovanteConvenio, htmlComprovanteSangria, htmlConferenciaMesa, htmlPedidoProducao,
  htmlPreConta, htmlPreContaPorParte } from './pdvCuponsTermicos'

const LOJA_DE_TESTE = { nome: 'Burger Station' }

describe('cupons térmicos: setor dos itens', () => {
  const criarSetor = (id, nome) => ({ id, nome, ativo: true })
  const SETORES = [criarSetor(1, 'Cozinha'), criarSetor(2, 'Bar')]
  const PRODUTOS = [
    { name: 'X-Burger', id: 10, setorId: 1 },
    { name: 'Suco', id: 11, setorId: 2 },
    { name: 'Brownie', id: 12, category: 'Sobremesas' },
  ]

  it.each([
    ['X-Burger', 'Cozinha'],
    ['Suco', 'Bar'],
  ])('o setor de %s sai do vínculo do produto: %s', (nomeDoItem, setorEsperado) => {
    expect(setorDoItemCupom({ name: nomeDoItem }, PRODUTOS, SETORES)).toBe(setorEsperado)
  })

  it('sem setor cadastrado para o produto, vale a heurística da categoria', () => {
    expect(setorDoItemCupom({ name: 'Brownie' }, PRODUTOS, SETORES)).toBe('Sobremesa')
  })

  it('o setor do produto tem prioridade; sem ele vale o setor da categoria cadastrada', () => {
    const categorias = [{ id: 5, nome: 'Bebidas', setorId: 2 }]
    const produtosDeBebida = [
      { name: 'Água', id: 1, categoriaId: 5, category: 'Bebidas' },
      { name: 'Chopp', id: 2, setorId: 1, categoriaId: 5, category: 'Bebidas' },
    ]

    expect(setorDoItemCupom({ name: 'Água' }, produtosDeBebida, SETORES, categorias)).toBe('Bar')
    expect(setorDoItemCupom({ name: 'Chopp' }, produtosDeBebida, SETORES, categorias)).toBe('Cozinha')
  })

  it('agrupa os itens por setor seguindo a ordem do cadastro', () => {
    const itensDoPedido = [
      { quantity: 1, name: 'Suco' },
      { quantity: 2, name: 'X-Burger' },
      { quantity: 1, name: 'Brownie' },
    ]

    const grupos = agruparItensPorSetor(itensDoPedido, PRODUTOS, SETORES)

    expect(grupos.map((grupo) => grupo.setor)).toEqual(['Cozinha', 'Bar', 'Sobremesa'])
    const [grupoDaCozinha] = grupos
    expect(grupoDaCozinha.itens).toHaveLength(1)
    expect(grupoDaCozinha.itens[0].name).toBe('X-Burger')
  })

  it('os modificadores saem com + e -', () => {
    const linhas = linhasModificadores({
      observation: 'Bem passado',
      removedIngredients: ['Cebola'],
      extraIngredients: ['Bacon'],
    })

    expect(linhas).toEqual(['+ Bacon', '- Sem Cebola', 'Obs: Bem passado'])
  })

  it('a opção escolhida (ponto da carne, tamanho) sai antes dos outros modificadores', () => {
    const item = {
      name: 'Burger', quantity: 1, price: 34.9, extraIngredients: ['Bacon'],
      selectedOptions: [{ grupo: 'Ponto da carne', nome: 'Ao ponto' }, { grupo: 'Tamanho', nome: '' }],
    }
    expect(linhasModificadores(item)).toEqual(['> Ao ponto', '+ Bacon'])
    expect(htmlPedidoProducao({ setor: 'Cozinha', pedidoNumero: '7', itens: [item] })).toContain('Ao ponto')
  })
})

describe('cupons térmicos: cupom do cliente, entrega e comprovante completo', () => {
  const UM_BURGER = [{ name: 'Burger', quantity: 1, price: 34.9 }]

  it('o cupom simplificado traz a marca, o aviso de documento não fiscal e o desconto do cupom', () => {
    const loja = { nome: 'Burger Station', documento: '12345678000199' }
    const valores = { subtotal: 34.9, desconto: 3.49, total: 31.41 }
    const html = htmlCupomClienteSimplificado({ ...valores, lojaInfo: loja, pedidoNumero: '1024', itens: UM_BURGER, cupomCodigo: 'PRIME10', formaPagamento: 'PIX' })

    for (const trecho of [/PEDIDO PRIME/, /CUPOM DO CLIENTE/, /PRIME10/, /NÃO FISCAL/i]) {
      expect(html).toMatch(trecho)
    }
  })

  it('o cupom simplificado mostra a mesa quando ela é informada e omite a linha em delivery ou balcão', () => {
    const pedidoSemMesa = { lojaInfo: LOJA_DE_TESTE, pedidoNumero: '1024', itens: UM_BURGER, subtotal: 34.9, total: 34.9 }

    expect(htmlCupomClienteSimplificado({ ...pedidoSemMesa, mesa: 'Mesa 07' })).toContain(
      '<span>Mesa</span><span class="b">Mesa 07</span>',
    )
    expect(htmlCupomClienteSimplificado(pedidoSemMesa)).not.toContain('<span>Mesa</span>')
  })

  it('o comprovante de entrega imprime o endereço (escapado); o de retirada e o sem endereço não', () => {
    const dadosDoPedido = {
      lojaInfo: LOJA_DE_TESTE,
      pedidoNumero: '7351',
      endereco: 'Avenida Paulista, 1000 · <b>Bela Vista</b>',
      itens: [],
    }

    const comprovanteDeEntrega = htmlComprovanteEntregaRetirada({ ...dadosDoPedido, tipo: 'entrega' })

    expect(comprovanteDeEntrega).toMatch(/COMPROVANTE DE ENTREGA/)
    expect(comprovanteDeEntrega).toContain('Endereço')
    expect(comprovanteDeEntrega).toContain('Avenida Paulista, 1000 · &lt;b&gt;Bela Vista&lt;/b&gt;')
    expect(htmlComprovanteEntregaRetirada({ ...dadosDoPedido, tipo: 'retirada' })).not.toContain('Avenida Paulista')
    expect(htmlComprovanteEntregaRetirada({ ...dadosDoPedido, tipo: 'entrega', endereco: '' })).not.toContain('Endereço')
  })

  it('o comprovante completo lista os pagamentos e o controle interno', () => {
    const dobroDoBurger = { name: 'Burger', quantity: 2, price: 34.9 }
    const cupomHtml = htmlComprovanteCompletoPagamento({
      lojaInfo: LOJA_DE_TESTE, mesa: 'Mesa 07', comanda: 'CMD-1', operador: 'Ana', pagamentoId: 'PAG-123',
      itens: [dobroDoBurger], subtotal: 69.8, total: 69.8, pagamentos: [{ forma: 'PIX', valor: 69.8 }],
    })

    for (const trecho of [/COMPROVANTE COMPLETO/, /PIX/, /CONTROLE INTERNO/, /PAG-123/]) {
      expect(cupomHtml).toMatch(trecho)
    }
  })
})

// Mockup do usuário (04/12/2026): itens por comanda (com cliente ou "Sem identificação"), itens compartilhados
// da mesa, divisão sugerida por comanda e por pessoa, e CPF mascarado no papel.
describe('cupons térmicos: pré-conta (mockup de 04/12/2026)', () => {
  const PEDIDOS_DA_MESA = [
    {
      id: 'P1', command: '101', customer: 'Maria Fernandes', createdAtISO: '2026-12-04T19:42:00Z', garcom: 'Carlos',
      items: [{ name: 'Burger Bacon Duplo', quantity: 2, price: 38.9 }],
    },
    { id: 'P2', command: '102', items: [{ name: 'Pizza Média Calabresa', quantity: 1, price: 54.9 }] },
    // Sem comanda: entram como itens da mesa.
    { id: 'P3', items: [{ name: 'Porção Batata Rústica', quantity: 1, price: 32 }] },
  ]
  const SUBTOTAL_DA_MESA = 2 * 38.9 + 54.9 + 32

  /** Pré-conta da Mesa 12 com 4 pessoas, cupom de 10, serviço de 10% (15) e CPF do cliente. */
  const gerarPreContaDaMesa12 = () => htmlPreConta(montarCtxConta({
    lojaInfo: LOJA_DE_TESTE,
    conta: { mesa: 'Mesa 12', aberturaISO: '2026-12-04T19:42:00Z' },
    pedidos: PEDIDOS_DA_MESA,
    currentUser: { name: 'Ana Souza' },
    pessoas: 4,
    garcom: 'Carlos',
    cpfCliente: '52998224725',
    financeiros: {
      subtotal: SUBTOTAL_DA_MESA,
      desconto: 10,
      cupomCodigo: 'PRIME10',
      acrescimo: 0,
      taxaServico: 15,
      taxaServicoPct: 10,
      total: SUBTOTAL_DA_MESA - 10 + 15,
    },
  }))

  it(`agrupa por comanda, com o nome do cliente ou 'Sem identificação'`, () => {
    const html = gerarPreContaDaMesa12()

    for (const trecho of [
      'COMANDA 101', 'MARIA FERNANDES', 'COMANDA 102', 'SEM IDENTIFICAÇÃO', 'ITENS DA MESA', 'COMPARTILHADOS',
    ]) {
      expect(html).toContain(trecho)
    }
    expect(html).toMatch(/Subtotal comanda 101/)
    expect(html).toMatch(/Subtotal itens da mesa/)
  })

  it('mostra o bloco financeiro com os rótulos do mockup', () => {
    const html = gerarPreContaDaMesa12()

    expect(html).toMatch(/VALOR A PAGAR/)
    expect(html).toMatch(/Sem a taxa de serviço/)
    expect(html).toContain('PRIME10')
    expect(html).not.toMatch(/Acréscimo/) // zerado não ocupa papel
    expect(html).toMatch(/Taxa de serviço 10% \(opcional\)/)
  })

  it('sugere divisão igual por pessoa e por comanda (com a fração dos itens da mesa)', () => {
    const html = gerarPreContaDaMesa12()

    expect(html).toMatch(/Igual por 4 pessoas/)
    expect(html).toMatch(/Comanda 101 \+ 1\/2 mesa/)
    expect(html).toMatch(/Comanda 102 \+ 1\/2 mesa/)
  })

  it.each([
    [1, false],
    [2, true],
  ])('com %s pessoa(s), a divisão igual por pessoa aparece? %s', (quantidadeDePessoas, deveAparecer) => {
    const html = htmlPreConta(montarCtxConta({
      lojaInfo: LOJA_DE_TESTE,
      conta: { mesa: 'Mesa 12' },
      pedidos: PEDIDOS_DA_MESA,
      pessoas: quantidadeDePessoas,
      financeiros: { subtotal: SUBTOTAL_DA_MESA, total: SUBTOTAL_DA_MESA },
    }))

    expect(/Igual por \d+ pessoas/.test(html)).toBe(deveAparecer)
  })

  it('mascara o CPF do cliente: o documento completo nunca aparece no papel', () => {
    const html = gerarPreContaDaMesa12()

    expect(html).toContain('***.982.247-**')
    expect(html).not.toContain('52998224725')
  })

  it('sem nenhuma comanda (balcão ou mesa direta) lista os itens direto, sem grupos', () => {
    const html = htmlPreConta(montarCtxConta({
      lojaInfo: LOJA_DE_TESTE,
      conta: { mesa: 'Balcão' },
      pedidos: [{ id: 'P9', items: [{ name: 'Água', quantity: 1, price: 5 }] }],
      financeiros: { subtotal: 5, total: 5 },
    }))

    expect(html).not.toContain('COMANDA')
    expect(html).not.toContain('ITENS DA MESA')
    expect(html).toContain('Água')
  })
})

// Pré-conta de UMA parte da divisão (04/12/2026): a tela Dividir a conta (PdvReceberDividido.jsx) calcula o valor
// de cada modo; o cupom só exibe o que ela manda, sem refazer a conta.
describe('cupons térmicos: pré-conta por parte (tela Dividir a conta)', () => {
  const DADOS_BASE = { lojaInfo: LOJA_DE_TESTE, mesa: 'Mesa 12', pedidoNumero: '1038', operador: 'Ana Souza' }
  const imprimirParte = (parte) => htmlPreContaPorParte({ ...DADOS_BASE, parte })

  it('partes iguais mostram o número da parte, o total de partes e o valor', () => {
    const html = imprimirParte({ modo: 'partesIguais', numeroParte: 2, totalPartes: 4, valor: 54.21 })

    expect(html).toContain('PARTE 2 DE 4')
    expect(html).toMatch(/VALOR DESTA PARTE/)
    expect(html).toMatch(/R\$\s54,21/)
  })

  it('por percentual mostra o percentual escolhido', () => {
    const html = imprimirParte({ modo: 'porPercentual', percentual: 60, valor: 130.08 })

    expect(html).toContain('POR PERCENTUAL')
    expect(html).toContain('60%')
  })

  it('item compartilhado lista os itens marcados e quantas pessoas dividem', () => {
    const html = imprimirParte({
      modo: 'itemCompartilhado',
      pessoas: 3,
      valor: 10.67,
      itens: [{ name: 'Porção de batata', quantity: 1, total: 32 }],
    })

    expect(html).toContain('ITEM COMPARTILHADO')
    expect(html).toContain('3 pessoas')
    expect(html).toContain('Porção de batata')
  })

  it('por itens lista os itens selecionados dessa parte', () => {
    const html = imprimirParte({
      modo: 'porItens',
      valor: 54.9,
      itens: [{ name: 'Pizza Média Calabresa', quantity: 1, total: 54.9 }],
    })

    expect(html).toContain('POR ITENS')
    expect(html).toContain('Pizza Média Calabresa')
  })

  it('por valor não lista itens, só o valor declarado', () => {
    const html = imprimirParte({ modo: 'porValor', valor: 40 })

    expect(html).toContain('VALOR DECLARADO')
    expect(html).not.toContain('DESCRIÇÃO')
    expect(html).toMatch(/R\$\s40,00/)
  })

  it('deixa claro que é só a pré-conta DESTA parte, não da conta inteira', () => {
    expect(imprimirParte({ modo: 'porValor', valor: 40 })).toMatch(/só a pré-conta DESTA parte/)
  })
})

describe('cupons térmicos: padrão visual e pagamentos', () => {
  // Todos os cupons de 80 mm seguem o padrão da pré-conta: escopo .pc e sem faixa preta.
  it.each([
    ['htmlCupomClienteSimplificado', htmlCupomClienteSimplificado],
    ['htmlComprovanteCompletoPagamento', htmlComprovanteCompletoPagamento],
    ['htmlConferenciaMesa', htmlConferenciaMesa],
    ['htmlComprovanteEntregaRetirada', htmlComprovanteEntregaRetirada],
    ['htmlComprovanteConvenio', htmlComprovanteConvenio],
    ['htmlComprovanteSangria', htmlComprovanteSangria],
    ['htmlPedidoProducao', htmlPedidoProducao],
  ])('%s usa o mesmo layout: escopo .pc, título, rodapé e nenhuma classe antiga', (_nome, gerarCupom) => {
    const html = gerarCupom({
      lojaInfo: LOJA_DE_TESTE,
      itens: [{ name: 'Burger', quantity: 2, price: 10 }],
      pagamentos: [],
    })

    expect(html).toMatch(/^<div class="pc">/)
    expect(html).toContain('BURGER STATION')
    expect(html).toContain('PEDIDO PRIME')
    expect(html).not.toMatch(/class="(box|cols|qr|sec)\b/)
  })

  it('o comprovante final informa quem pagou e o quê; a venda simples segue só com a forma de pagamento', () => {
    const pagamentosDetalhados = [
      { valor: 36.19, forma: 'PIX', itens: [{ nome: 'Smash Duplo', qtd: 1, valor: 36.19 }] },
      { valor: 11, forma: 'Dinheiro', pagador: '1 de 3 pessoas', itens: [{ nome: 'Porção de fritas', qtd: 1 / 3, valor: 11 }] },
      { valor: 20, forma: 'Cartão' },
    ]

    for (const gerarComprovante of [htmlComprovanteCompletoPagamento, htmlComprovanteEntregaRetirada]) {
      const html = gerarComprovante({ lojaInfo: LOJA_DE_TESTE, itens: [], pagamentos: pagamentosDetalhados })
      for (const trecho of ['1x Smash Duplo', 'Dinheiro · 1 de 3 pessoas', '⅓x Porção de fritas', 'Pagamento por valor']) {
        expect(html).toContain(trecho)
      }
    }

    const vendaSimples = { itens: [], pagamentos: [{ forma: 'PIX', valor: 10 }] }
    expect(htmlComprovanteCompletoPagamento(vendaSimples)).toContain('<div class="row"><span>PIX</span>')
    expect(htmlComprovanteEntregaRetirada(vendaSimples)).not.toContain('PAGAMENTOS')
  })
})

describe('layout por mesa: o código interno não sai no papel', () => {
  const ctx = montarCtxConta({
    conta: { mesa: 'Mesa 02', comandas: ['M02-XRXL'], cliente: 'Cliente' },
    pedidos: [{ id: 'PED-1', numero: 4, command: 'M02-XRXL', table: 'Mesa 02', items: [{ name: 'Coca', price: 7, quantity: 1 }] }],
  })

  it.each([
    ['pré-conta', htmlPreConta],
    ['conferência', htmlConferenciaMesa],
  ])('%s', (_nome, gerar) => {
    const html = gerar(ctx)
    expect(html).toContain('Coca')
    expect(html).not.toContain('M02-XRXL')
  })
})

import { describe as grupo, expect as esperar, it as caso } from 'vitest'
import { agruparItensPorSetorCadastro as agruparPorSetor, htmlTesteImpressora as htmlDeTeste,
  montarFilasImpressaoPedido as montarFilas, resolverImpressoraDoItem as impressoraDoItem,
  resolverSetorDoItem as setorDoItem, rotuloStatusImpressao as rotuloStatus,
  rotuloTipoImpressora as rotuloTipo, TIPOS_IMPRESSORA } from './impressaoCozinha'

const CLASSES_CHIP_NEUTRO = 'bg-[#EDF0F4] text-[#52606D]'

grupo('impressão da cozinha: roteamento por setor e impressora', () => {
  // Loja de exemplo com três setores, cada um ligado à sua impressora.
  const SETORES_DA_LOJA = [
    { id: 1, nome: 'Cozinha', ativo: true }, { id: 2, nome: 'Bar', ativo: true },
    { id: 3, nome: 'Sobremesa', ativo: true },
  ]
  const IMPRESSORAS_DA_LOJA = [
    { id: 201, nome: 'Imp Cozinha', destino: 'EPSON-TM', impressaoAuto: true, ativo: true },
    { id: 202, nome: 'Imp Bar', destino: '\\\\BAR\\Fila', impressaoAuto: true, ativo: true },
    { id: 203, nome: 'Imp Doce', destino: '192.168.0.20:9100', impressaoAuto: false, ativo: true },
  ]
  const CATEGORIAS_DA_LOJA = [
    { id: 10, nome: 'Bebidas', setorId: 2, impressoraId: 202 },
    { id: 11, nome: 'Sobremesas', setorId: 3, impressoraId: 203 },
    { id: 12, nome: 'Lanches', setorId: 1, impressoraId: 201 },
  ]
  const PRODUTOS_DA_LOJA = [
    { id: 100, name: 'X-Burger', setorId: 1, categoriaId: 12, category: 'Lanches' },
    { id: 101, name: 'Suco', categoriaId: 10, category: 'Bebidas' },
    { id: 102, name: 'Brownie', setorId: 3, categoriaId: 11, category: 'Sobremesas' },
    { id: 103, name: 'Drink Especial', setorId: 2, categoriaId: 10, category: 'Bebidas', impressoraId: 201 },
  ]
  const CADASTRO = { products: PRODUTOS_DA_LOJA, categories: CATEGORIAS_DA_LOJA, setores: SETORES_DA_LOJA, impressoras: IMPRESSORAS_DA_LOJA }

  grupo('resolução do setor do item', () => {
    caso('o setor definido no produto tem prioridade sobre o da categoria', () => {
      const setor = setorDoItem({ name: 'Brownie' }, CADASTRO)

      esperar(setor).toMatchObject({ setorId: 3, origem: 'produto' })
    })

    caso('sem setor no produto, vale o setor da categoria', () => {
      const setor = setorDoItem({ name: 'Suco' }, CADASTRO)

      esperar(setor).toMatchObject({ setorId: 2, origem: 'categoria' })
    })
  })

  grupo('resolução da impressora do item', () => {
    caso('herda da categoria quando o produto não define uma', () => {
      const destino = impressoraDoItem({ name: 'Suco' }, CADASTRO)

      esperar(destino.impressoraId).toBe(202)
      esperar(destino.origemImpressora).toBe('categoria')
      esperar(destino.impressora.nome).toBe('Imp Bar')
    })

    caso('produto, depois setor, depois categoria; inativa passa para a próxima', () => {
      const comSetor = (impressoraId, impressoras = IMPRESSORAS_DA_LOJA) => ({ ...CADASTRO, impressoras, setores: SETORES_DA_LOJA.map((s) => (s.id === 2 ? { ...s, impressoraId } : s)) })
      const de = (name, ctx) => { const r = impressoraDoItem({ name }, ctx); return [r.impressoraId, r.origemImpressora] }
      esperar(de('Suco', comSetor(203))).toEqual([203, 'setor'])
      esperar(de('Drink Especial', comSetor(203))).toEqual([201, 'produto'])
      esperar(de('Suco', comSetor(null))).toEqual([202, 'categoria'])
      const inativar = (id) => IMPRESSORAS_DA_LOJA.map((i) => (i.id === id ? { ...i, ativo: false } : i))
      esperar(de('Drink Especial', comSetor(203, inativar(201)))).toEqual([203, 'setor'])
      esperar(de('Suco', comSetor(203, inativar(203)))).toEqual([202, 'categoria'])
      const { filas } = montarFilas({ id: 1, items: [{ name: 'Suco', quantity: 1 }, { name: 'Drink Especial', quantity: 1 }] }, comSetor(203))
      esperar(filas.map((f) => [f.setorNome, f.impressoraId, f.itens.map((i) => i.name)])).toEqual([['Bar', 201, ['Drink Especial']], ['Bar', 203, ['Suco']]])
    })

    caso('a impressora do produto tem prioridade sobre a da categoria', () => {
      const destino = impressoraDoItem({ name: 'Drink Especial' }, CADASTRO)

      esperar(destino.impressoraId).toBe(201)
      esperar(destino.origemImpressora).toBe('produto')
      esperar(destino.setorId).toBe(2)
    })

    caso('usa a impressora legada do setor se o cadastro novo de impressoras estiver vazio', () => {
      const setorComImpressoraLegada = {
        id: 1,
        nome: 'Cozinha',
        impressoraNome: 'Legado Cozinha',
        impressoraDestino: 'USB001',
        impressaoAuto: true,
        ativo: true,
      }
      const destino = impressoraDoItem(
        { name: 'X-Burger' },
        {
          products: [{ id: 100, name: 'X-Burger', setorId: 1 }], categories: [],
          setores: [setorComImpressoraLegada],
          impressoras: [],
        },
      )

      esperar(destino.origemImpressora).toBe('setor-legado')
      esperar(destino.impressora.nome).toBe('Legado Cozinha')
    })
  })

  caso('lanche, bebida e sobremesa viram três filas, cada qual na sua impressora', () => {
    const itensDoPedido = [
      { name: 'X-Burger', quantity: 1 }, { name: 'Suco', quantity: 1 },
      { name: 'Brownie', quantity: 1 },
    ]

    const { grupos: filasPorSetor, semSetor } = agruparPorSetor(itensDoPedido, CADASTRO)

    esperar(semSetor).toHaveLength(0)
    esperar(filasPorSetor.map((g) => g.setorNome)).toEqual(['Cozinha', 'Bar', 'Sobremesa'])
    esperar(filasPorSetor.map((g) => g.impressoraNome)).toEqual(['Imp Cozinha', 'Imp Bar', 'Imp Doce'])
    esperar(filasPorSetor[2].impressaoAuto).toBe(false)
  })

  caso('as filas do pedido saem com a mesa e a impressora cadastrada', () => {
    const pedidoDaMesa = {
      id: 'PED-99', table: 'Mesa 07', command: 'HAM-1',
      items: [{ name: 'X-Burger', quantity: 2 }, { name: 'Suco', quantity: 1 }], lojaId: 1,
    }

    const { filas } = montarFilas(pedidoDaMesa, CADASTRO, 'tablet')

    esperar(filas).toHaveLength(2)
    const [filaDaCozinha, filaDoBar] = filas
    esperar(filaDaCozinha.mesa).toBe('Mesa 07')
    esperar(filaDaCozinha.impressoraId).toBe(201)
    esperar(filaDaCozinha.impressoraNome).toBe('Imp Cozinha')
    esperar(filaDoBar.origem).toBe('tablet')
  })
})

grupo('impressão da cozinha: rótulos, cupom de teste e detalhes do roteamento', () => {
  const SETORES = [
    { id: 1, nome: 'Cozinha' },
    { id: 2, nome: 'Bar' },
    { id: 3, nome: 'Extra', ativo: false },
  ]
  const IMPRESSORAS = [{ id: 7, nome: 'Zeta' }, { id: 8, nome: 'Alfa' }]
  const PRODUTOS = [
    { id: 1, name: 'A', setorId: 3, impressoraId: 7 },
    { id: 2, name: 'B', setorId: 1, impressoraId: 7 },
    { id: 3, name: 'C', setorId: 1, impressoraId: 8 },
    { id: 4, name: 'D', setorId: 2 },
  ]
  const CADASTRO = { products: PRODUTOS, categories: [], setores: SETORES, impressoras: IMPRESSORAS }

  caso('ordena por setores ativos e depois pelo nome da impressora, com o setor inativo no fim', () => {
    const itensMistos = [
      { name: 'A' },
      { name: 'D' },
      { name: 'B' },
      { name: 'C' },
      { name: 'X' },
      { name: 'B', unidade: 'kg' },
    ]

    const { grupos: filasPorSetor, semSetor } = agruparPorSetor(itensMistos, CADASTRO)

    const sequencia = filasPorSetor.map((g) => `${g.setorNome}/${g.impressoraNome}`)
    esperar(sequencia).toEqual(['Cozinha/Alfa', 'Cozinha/Zeta', 'Bar/', 'Extra/Zeta'])
    const filaSemImpressora = filasPorSetor[2]
    esperar(filaSemImpressora).toMatchObject({ impressoraId: null, impressaoAuto: true, origemImpressora: null })
    esperar(semSetor).toEqual([{ name: 'X', _idx: 4 }])
  })

  caso('preenche atendimento e número e marca intervenção quando falta impressora', () => {
    const pedidoIfood = {
      id: 'PED-123456',
      numero: 12,
      table: 'Externo · Retirada',
      origem: 'ifood',
      items: [{ name: 'D', quantity: 1 }],
    }

    const { filas } = montarFilas(pedidoIfood, { ...CADASTRO, lojaId: 5, garcom: 'Ana' })

    esperar(filas[0]).toMatchObject({
      lojaId: 5,
      pedidoId: 'PED-123456',
      pedidoNumero: '12',
      atendimento: 'iFood · Delivery · Pedido Nº 12',
      garcom: 'Ana',
      comanda: '',
      precisaIntervencao: true,
      origem: 'sistema',
      status: 'pendente',
      tentativas: 0,
    })
    esperar(filas[0].itens).toEqual([
      {
        name: 'D',
        quantity: 1,
        observation: '',
        removedIngredients: [],
        extraIngredients: [],
        selectedOptions: [],
        origemVinculo: 'produto',
        origemImpressora: null,
      },
    ])
  })

  grupo('rótulos', () => {
    caso('status conhecido tem texto e cor próprios; desconhecido ou ausente usa o neutro', () => {
      esperar(rotuloStatus('erro')).toEqual({ label: 'Erro', chip: 'bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)]' })
      esperar(rotuloStatus('outro')).toEqual({ label: 'outro', chip: CLASSES_CHIP_NEUTRO })
      esperar(rotuloStatus()).toEqual({ label: '—', chip: CLASSES_CHIP_NEUTRO })
    })

    caso('tipo de impressora conhecido tem rótulo; desconhecido volta como veio e ausente é Local', () => {
      esperar(TIPOS_IMPRESSORA.map((t) => t.id)).toEqual(['local', 'rede', 'compartilhada'])
      esperar(rotuloTipo('rede')).toBe('Rede (IP / porta)')
      esperar(rotuloTipo('usb')).toBe('usb')
      esperar(rotuloTipo()).toBe('Local')
    })
  })

  caso('o cupom de teste escapa o HTML vindo do cadastro', () => {
    const impressoraComHtml = { nome: '<b>"A&B"</b>', tipo: 'rede', impressaoAuto: false }
    const html = htmlDeTeste(impressoraComHtml, { nome: 'Loja <1>' })

    esperar(html).toContain('&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;')
    esperar(html).toContain('Loja &lt;1&gt;')
    esperar(html).toContain('Destino: —')
    esperar(html).toContain('Auto: manual')
    esperar(htmlDeTeste(null)).toContain('Pedido Prime')
  })
})

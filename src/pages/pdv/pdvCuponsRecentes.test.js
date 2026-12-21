// Cupons recentes do caixa ("Recuperar cupom"): guardar, listar por loja/validade e buscar.
import { describe, it, expect } from 'vitest'
import { guardarCupomRecente, listarCuponsRecentes, filtrarCuponsRecentes } from './pdvCuponsRecentes'

const criarStorage = () => {
  const mapa = new Map()
  return { getItem: (k) => (mapa.has(k) ? mapa.get(k) : null), setItem: (k, v) => mapa.set(k, String(v)) }
}
const venda = (codigo, extra = {}) => ({ codigo, total: 50, mesa: 'Mesa 3', itens: [], ...extra })
const HORA = 1_700_000_000_000

describe('cupons recentes do caixa', () => {
  it('guarda e lista da mais nova para a mais antiga', () => {
    const storage = criarStorage()
    guardarCupomRecente(1, venda('A'), { storage, agora: HORA })
    guardarCupomRecente(1, venda('B'), { storage, agora: HORA + 1000 })
    expect(listarCuponsRecentes(1, { storage, agora: HORA + 2000 }).map((v) => v.codigo)).toEqual(['B', 'A'])
  })

  it('repetir o código troca o registro em vez de duplicar', () => {
    const storage = criarStorage()
    guardarCupomRecente(1, venda('A', { total: 10 }), { storage, agora: HORA })
    guardarCupomRecente(1, venda('A', { total: 99 }), { storage, agora: HORA + 1 })
    const lista = listarCuponsRecentes(1, { storage, agora: HORA + 2 })
    expect(lista).toHaveLength(1)
    expect(lista[0].dados.total).toBe(99)
  })

  it('cada loja só vê as próprias vendas', () => {
    const storage = criarStorage()
    guardarCupomRecente(1, venda('A'), { storage, agora: HORA })
    guardarCupomRecente(2, venda('B'), { storage, agora: HORA })
    expect(listarCuponsRecentes(2, { storage, agora: HORA }).map((v) => v.codigo)).toEqual(['B'])
  })

  it('esquece vendas com mais de 3 dias', () => {
    const storage = criarStorage()
    guardarCupomRecente(1, venda('A'), { storage, agora: HORA })
    const depois = HORA + 3 * 24 * 60 * 60 * 1000 + 1
    expect(listarCuponsRecentes(1, { storage, agora: depois })).toEqual([])
  })

  it('mantém só as 40 últimas', () => {
    const storage = criarStorage()
    for (let i = 0; i < 45; i += 1) guardarCupomRecente(1, venda(`V${i}`), { storage, agora: HORA + i })
    const lista = listarCuponsRecentes(1, { storage, agora: HORA + 100 })
    expect(lista).toHaveLength(40)
    expect(lista[0].codigo).toBe('V44')
  })

  it('recusa venda sem código ou loja, e storage quebrado não lança', () => {
    const storage = criarStorage()
    expect(guardarCupomRecente(null, venda('A'), { storage })).toBe(false)
    expect(guardarCupomRecente(1, { total: 5 }, { storage })).toBe(false)
    const quebrado = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
    expect(guardarCupomRecente(1, venda('A'), { storage: quebrado })).toBe(false)
    expect(listarCuponsRecentes(1, { storage: quebrado })).toEqual([])
  })

  it('busca por mesa, comanda, cliente e valor, ignorando acento', () => {
    const storage = criarStorage()
    guardarCupomRecente(1, venda('A', { mesa: 'Mesa 3', total: 50 }), { storage, agora: HORA })
    guardarCupomRecente(1, venda('B', { mesa: '', comandas: ['C-12'], cliente: 'José', total: 77.8 }), { storage, agora: HORA + 1 })
    const lista = listarCuponsRecentes(1, { storage, agora: HORA + 2 })
    expect(filtrarCuponsRecentes(lista, 'jose').map((v) => v.codigo)).toEqual(['B'])
    expect(filtrarCuponsRecentes(lista, 'c-12').map((v) => v.codigo)).toEqual(['B'])
    expect(filtrarCuponsRecentes(lista, 'mesa 3').map((v) => v.codigo)).toEqual(['A'])
    expect(filtrarCuponsRecentes(lista, '77,80').map((v) => v.codigo)).toEqual(['B'])
    expect(filtrarCuponsRecentes(lista, '  ')).toHaveLength(2)
  })
})

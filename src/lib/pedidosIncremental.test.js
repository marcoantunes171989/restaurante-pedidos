import { describe, it, expect, vi } from 'vitest'
import { criarLeitorPedidos, COMPLETA_MS, FOLGA_MS } from './pedidosIncremental'

const T = Date.parse('2026-12-16T12:00:00Z')
const iso = (ms) => new Date(T + ms).toISOString()
const pedido = (id, criado, atualizado = criado, status = 'recebido') =>
  ({ id, status, criado_em: iso(criado), atualizado_em: iso(atualizado) })

function montar(linhas) {
  const relogio = { agora: T, quem: 'u1' }
  const lerTudo = vi.fn(async () => linhas.slice())
  const lerAlterados = vi.fn(async () => [])
  const leitor = criarLeitorPedidos({ lerTudo, lerAlterados, identidade: async () => relogio.quem, agora: () => relogio.agora })
  return { leitor, lerTudo, lerAlterados, relogio }
}

describe('leitura incremental de pedidos', () => {
  it('baixa tudo na primeira vez e depois só o que mudou, com folga', async () => {
    const { leitor, lerTudo, lerAlterados } = montar([pedido('B', 2000), pedido('A', 1000)])
    await leitor.ler()
    lerAlterados.mockResolvedValueOnce([pedido('C', 3000), pedido('A', 1000, 3000, 'pronto')])
    const lista = await leitor.ler()
    expect(lerTudo).toHaveBeenCalledTimes(1)
    expect(lerAlterados).toHaveBeenCalledWith(iso(2000 - FOLGA_MS))
    expect(lista.map((p) => [p.id, p.status])).toEqual([['C', 'recebido'], ['B', 'recebido'], ['A', 'pronto']])
  })

  it('não deixa uma versão antiga sobrescrever a nova', async () => {
    const { leitor, lerAlterados } = montar([pedido('A', 1000, 5000, 'pronto')])
    await leitor.ler()
    lerAlterados.mockResolvedValueOnce([pedido('A', 1000, 2000, 'recebido')])
    expect((await leitor.ler())[0].status).toBe('pronto')
  })

  it('relê tudo depois do prazo, ao invalidar e ao trocar de usuário', async () => {
    const linhas = [pedido('B', 2000), pedido('A', 1000)]
    const { leitor, lerTudo, relogio } = montar(linhas)
    await leitor.ler()
    relogio.agora += COMPLETA_MS
    linhas.pop()
    expect((await leitor.ler()).map((p) => p.id)).toEqual(['B'])
    leitor.invalidar()
    await leitor.ler()
    relogio.quem = 'u2'
    await leitor.ler()
    expect(lerTudo).toHaveBeenCalledTimes(4)
  })

  it('cai para a leitura completa se a parcial falhar, e lista vazia sempre relê', async () => {
    const { leitor, lerTudo, lerAlterados } = montar([pedido('A', 1000)])
    await leitor.ler()
    lerAlterados.mockRejectedValueOnce(new Error('sem rede'))
    expect(await leitor.ler()).toHaveLength(1)
    expect(lerTudo).toHaveBeenCalledTimes(2)

    const vazio = montar([])
    await vazio.leitor.ler()
    await vazio.leitor.ler()
    expect(vazio.lerTudo).toHaveBeenCalledTimes(2)
  })
})

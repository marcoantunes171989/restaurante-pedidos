import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const app = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8')
const cozinha = readFileSync(new URL('./app/CozinhaKds.jsx', import.meta.url), 'utf8')
// A troca de status saiu do App: vive nas ações de pedidos.
const acoesPedidos = readFileSync(new URL('./app/acoesPedidos.js', import.meta.url), 'utf8')

const isolarUpdateOrderStatus = () => {
  const inicio = acoesPedidos.indexOf('async function updateOrderStatus(oid, status)')

  const fim = acoesPedidos.indexOf('// Devolve { blocked, motivo }', inicio)

  if (Math.min(inicio, fim) < 0 || fim <= inicio) {
    throw new Error('Não foi possível isolar updateOrderStatus em acoesPedidos.js')
  }

  return acoesPedidos.substring(inicio, fim)
}

describe('KitchenView — status autoritativo', () => {
  it('possui trava síncrona por ID do pedido', () => {
    const trecho = isolarUpdateOrderStatus()

    expect(trecho).toContain('statusAtualizandoRef().current.has(oid)')

    expect(trecho).toContain('statusAtualizandoRef().current.add(oid)')

    expect(trecho).toContain('statusAtualizandoRef().current.delete(oid)')
  })

  it('não atualiza orders antes da confirmação da RPC em modo DB', () => {
    const trecho = isolarUpdateOrderStatus()

    const rpc = trecho.indexOf('await servicos.atualizarStatusPedido(oid, statusDb)')

    const primeiroSetOrders = trecho.indexOf('setOrders')

    expect(rpc).toBeGreaterThanOrEqual(0)
    expect(rpc).toBeLessThan(primeiroSetOrders)
  })

  it('usa o pedido confirmado pelo servidor na interface', () => {
    const trecho = isolarUpdateOrderStatus()

    expect(trecho).toContain('const pedidoAtualizado = await servicos.atualizarStatusPedido(oid, statusDb)')

    expect(trecho).toContain('ctx.setOrders(comStatus(oid, pedidoAtualizado))')
  })

  it('falha de RPC mantém o estado anterior e gera feedback', () => {
    const trecho = isolarUpdateOrderStatus()

    expect(trecho).toContain('ctx.notify("error", "Não foi possível alterar o status do pedido. Tente novamente.")')
  })

  it('KitchenView bloqueia somente o pedido que está sendo alterado', () => {
    expect(cozinha).toContain(
      'statusAtualizandoIds?.has(pedido.id)',
    )

    expect(app).toContain('statusAtualizandoIds={statusAtualizandoIds}')

    expect(cozinha).toContain(
      `"Alterando…"`,
    )
  })
})
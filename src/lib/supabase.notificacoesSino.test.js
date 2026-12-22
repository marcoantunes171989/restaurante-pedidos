/** @vitest-environment jsdom */
import { vi, it, expect, describe, beforeEach } from 'vitest'

// Contexto (22/12/2026): a policy notificacoes_select_dono deixa o SUPER ver as notificações de
// todos os usuários. O sino listava as 12 cópias de cada pedido e o "Marcar todas como lidas"
// apagava o aviso dos outros. O sino agora filtra sempre pelo usuário logado (app_usuario_id()).
// O cliente Supabase inteiro é simulado: nenhuma chamada de rede acontece.

const chamadas = []
let usuarioDaSessao = 'auth-1'
let idDoUsuario = 7
const rpcSimulada = vi.fn(async () => ({ data: idDoUsuario, error: null }))

// Construtor encadeável: registra cada passo e resolve como uma consulta do Supabase.
function consultaFalsa(tabela) {
  const passos = []
  const consulta = {
    select: (...a) => { passos.push(['select', ...a]); return consulta },
    update: (...a) => { passos.push(['update', ...a]); return consulta },
    eq: (...a) => { passos.push(['eq', ...a]); return consulta },
    is: (...a) => { passos.push(['is', ...a]); return consulta },
    order: (...a) => { passos.push(['order', ...a]); return consulta },
    limit: (...a) => { passos.push(['limit', ...a]); return consulta },
    then: (ok, erro) => { chamadas.push({ tabela, passos }); return Promise.resolve({ data: [], error: null }).then(ok, erro) },
  }
  return consulta
}

vi.mock('@supabase/supabase-js', () => {
  const montarClienteFalso = () => ({
    rpc: rpcSimulada,
    from: (tabela) => consultaFalsa(tabela),
    auth: { getSession: async () => ({ data: { session: { user: { id: usuarioDaSessao } } } }) },
    storage: { from: () => ({}) },
    channel: () => ({ on: () => ({ subscribe: () => undefined }) }),
    removeChannel: () => undefined,
  })
  return { createClient: montarClienteFalso }
})

const { fetchNotificacoes, marcarNotificacaoLida, marcarTodasNotificacoesLidas } = await import('./supabase.js')

const filtrosEq = () => chamadas.at(-1).passos.filter(([p]) => p === 'eq').map(([, coluna, valor]) => [coluna, valor])

beforeEach(() => {
  chamadas.length = 0
  rpcSimulada.mockClear()
  usuarioDaSessao = 'auth-1'
  idDoUsuario = 7
})

describe('sino de notificações: só as linhas de quem está logado', () => {
  it('a lista filtra por usuario_id mesmo para super', async () => {
    await fetchNotificacoes()
    expect(rpcSimulada).toHaveBeenCalledWith('app_usuario_id')
    expect(chamadas.at(-1).tabela).toBe('tab_notificacoes')
    expect(filtrosEq()).toEqual([['usuario_id', 7]])
  })

  it('"Marcar todas como lidas" só atinge as linhas do próprio usuário', async () => {
    await marcarTodasNotificacoesLidas()
    const passos = chamadas.at(-1).passos
    expect(passos[0][0]).toBe('update')
    expect(filtrosEq()).toEqual([['usuario_id', 7]])
    expect(passos.some(([p, coluna]) => p === 'is' && coluna === 'lido_em')).toBe(true)
  })

  it('marcar uma notificação como lida também confere o dono', async () => {
    await marcarNotificacaoLida(99)
    expect(filtrosEq()).toEqual([['id', 99], ['usuario_id', 7]])
  })

  it('guarda o id por sessão: a segunda chamada não repete a RPC', async () => {
    usuarioDaSessao = 'auth-cache'
    await fetchNotificacoes()
    await fetchNotificacoes()
    expect(rpcSimulada).toHaveBeenCalledTimes(1)
  })

  it('outro usuário logado no mesmo navegador não herda o id do anterior', async () => {
    usuarioDaSessao = 'auth-a'
    idDoUsuario = 11
    await fetchNotificacoes()
    usuarioDaSessao = 'auth-b'
    idDoUsuario = 22
    await fetchNotificacoes()
    expect(filtrosEq()).toEqual([['usuario_id', 22]])
  })

  it('usuário sem cadastro em tab_usuarios: lista vazia e nada é alterado', async () => {
    usuarioDaSessao = 'auth-sem-cadastro'
    idDoUsuario = null
    expect(await fetchNotificacoes()).toEqual([])
    await marcarTodasNotificacoesLidas()
    await marcarNotificacaoLida(5)
    expect(chamadas).toEqual([])
  })

  it('erro da RPC não vira lista vazia silenciosa: sobe para o sino mostrar a falha', async () => {
    usuarioDaSessao = 'auth-erro'
    rpcSimulada.mockImplementationOnce(async () => ({ data: null, error: { message: 'falhou' } }))
    await expect(fetchNotificacoes()).rejects.toMatchObject({ message: 'falhou' })
  })
})

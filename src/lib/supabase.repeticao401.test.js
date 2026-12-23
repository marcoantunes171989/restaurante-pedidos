/** @vitest-environment jsdom */
import { vi, it, expect, describe, beforeEach, afterEach } from 'vitest'

// Contexto (22/12/2026): numa aba com sessão cujo token venceu sem ser renovado, as chamadas às RPCs
// públicas (pub_*) voltavam 401 e o cardápio mostrava "Empresa não encontrada". O cliente agora repete
// UMA vez como visitante. O cliente Supabase é simulado; nenhuma chamada de rede acontece.

let opcoesDoCliente = null
vi.mock('@supabase/supabase-js', () => ({
  createClient: (_url, _chave, opcoes) => {
    opcoesDoCliente = opcoes
    return { rpc: vi.fn(), from: vi.fn(), auth: {}, storage: { from: () => ({}) }, channel: () => ({ on: () => ({ subscribe: () => undefined }) }), removeChannel: () => undefined }
  },
}))

const { fetchComRepeticaoAnonimaEm401 } = await import('./supabase.js')

const URL_PUBLICA = 'https://x.supabase.co/rest/v1/rpc/pub_loja_por_prefixo'
const URL_PRIVADA = 'https://x.supabase.co/rest/v1/rpc/app_listar_promocoes'
const URL_TABELA = 'https://x.supabase.co/rest/v1/tab_pedidos?select=*'
const resposta = (status) => new Response(status === 200 ? '[]' : '{}', { status })
const chaveAnonima = import.meta.env.VITE_SUPABASE_ANON_KEY

let fetchSimulado
beforeEach(() => {
  fetchSimulado = vi.fn()
  vi.stubGlobal('fetch', fetchSimulado)
})
afterEach(() => vi.unstubAllGlobals())

const autorizacaoDaChamada = (n) => new Headers(fetchSimulado.mock.calls[n][1].headers).get('Authorization')

describe('repetição como visitante em 401 nas RPCs públicas', () => {
  it('o cliente usa esse fetch', () => {
    expect(opcoesDoCliente.global.fetch).toBe(fetchComRepeticaoAnonimaEm401)
  })

  it('pub_* com token de sessão vencido: repete uma vez com a chave anônima e devolve o resultado', async () => {
    fetchSimulado.mockResolvedValueOnce(resposta(401)).mockResolvedValueOnce(resposta(200))
    const r = await fetchComRepeticaoAnonimaEm401(URL_PUBLICA, { method: 'POST', body: '{"p_prefixo":"HAM"}', headers: { Authorization: 'Bearer token-vencido', apikey: chaveAnonima } })
    expect(r.status).toBe(200)
    expect(fetchSimulado).toHaveBeenCalledTimes(2)
    expect(autorizacaoDaChamada(0)).toBe('Bearer token-vencido')
    expect(autorizacaoDaChamada(1)).toBe(`Bearer ${chaveAnonima}`)
    expect(fetchSimulado.mock.calls[1][1].body).toBe('{"p_prefixo":"HAM"}')
  })

  it('se a chave anônima também for recusada, devolve o 401 da segunda tentativa (sem laço)', async () => {
    fetchSimulado.mockResolvedValue(resposta(401))
    const r = await fetchComRepeticaoAnonimaEm401(URL_PUBLICA, { headers: { Authorization: 'Bearer token-vencido' } })
    expect(r.status).toBe(401)
    expect(fetchSimulado).toHaveBeenCalledTimes(2)
  })

  it('chamada que já usava a chave anônima não é repetida', async () => {
    fetchSimulado.mockResolvedValue(resposta(401))
    const r = await fetchComRepeticaoAnonimaEm401(URL_PUBLICA, { headers: { Authorization: `Bearer ${chaveAnonima}` } })
    expect(r.status).toBe(401)
    expect(fetchSimulado).toHaveBeenCalledTimes(1)
  })

  it('RPC privada (app_*) e tabelas: o 401 continua 401, sem repetir como visitante', async () => {
    fetchSimulado.mockResolvedValue(resposta(401))
    expect((await fetchComRepeticaoAnonimaEm401(URL_PRIVADA, { headers: { Authorization: 'Bearer t' } })).status).toBe(401)
    expect((await fetchComRepeticaoAnonimaEm401(URL_TABELA, { headers: { Authorization: 'Bearer t' } })).status).toBe(401)
    expect(fetchSimulado).toHaveBeenCalledTimes(2)
  })

  it('respostas que não são 401 passam direto', async () => {
    fetchSimulado.mockResolvedValue(resposta(200))
    expect((await fetchComRepeticaoAnonimaEm401(URL_PUBLICA, { headers: { Authorization: 'Bearer t' } })).status).toBe(200)
    fetchSimulado.mockResolvedValue(resposta(403))
    expect((await fetchComRepeticaoAnonimaEm401(URL_PUBLICA, { headers: { Authorization: 'Bearer t' } })).status).toBe(403)
    expect(fetchSimulado).toHaveBeenCalledTimes(2)
  })

  it('aceita cabeçalhos no formato Headers (como o supabase-js envia)', async () => {
    fetchSimulado.mockResolvedValueOnce(resposta(401)).mockResolvedValueOnce(resposta(200))
    const cabecalhos = new Headers({ Authorization: 'Bearer token-vencido', 'Content-Type': 'application/json' })
    const r = await fetchComRepeticaoAnonimaEm401(URL_PUBLICA, { method: 'POST', body: '{}', headers: cabecalhos })
    expect(r.status).toBe(200)
    expect(autorizacaoDaChamada(1)).toBe(`Bearer ${chaveAnonima}`)
    expect(new Headers(fetchSimulado.mock.calls[1][1].headers).get('Content-Type')).toBe('application/json')
  })

  it('erro de rede na primeira chamada sobe como antes', async () => {
    fetchSimulado.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(fetchComRepeticaoAnonimaEm401(URL_PUBLICA, {})).rejects.toThrow('Failed to fetch')
    expect(fetchSimulado).toHaveBeenCalledTimes(1)
  })
})

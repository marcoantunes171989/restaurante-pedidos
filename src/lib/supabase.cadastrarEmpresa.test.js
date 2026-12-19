import { describe as grupo, expect as esperar, it as caso, vi } from 'vitest'

// cadastrarEmpresa() cria 5 categorias padrão em toda loja nova (a migration
// 124 trocou o insert direto em tab_categorias pela RPC app_criar_categoria).
// Aqui se garante que a numeração sequencial original (1..5, anterior à 124)
// segue sendo enviada de forma explícita em p_ordem: sem isso as 5 categorias
// ficariam no default da coluna (ordem=0, migration 010) e apareceriam
// empatadas e fora de ordem no cardápio.
//
// O @supabase/supabase-js inteiro é simulado: nenhuma chamada real de rede
// acontece (suíte de DEV, sem acesso a HML/PROD).
const ID_DA_LOJA_CRIADA = 42
const NOMES_DAS_CATEGORIAS_PADRAO = ['Entradas', 'Pratos principais', 'Lanches', 'Bebidas', 'Sobremesas']

const rpcSimulada = vi.fn(async (nomeDaRpc, parametros) => {
  if (nomeDaRpc === 'app_criar_loja') {
    return { data: { id: 42, nome: parametros.p_nome, prefixo: parametros.p_prefixo, ativo: true, plano: parametros.p_plano }, error: null }
  }
  if (nomeDaRpc === 'app_criar_categoria') {
    return { data: { id: Math.random(), nome: parametros.p_nome, ativo: true, ordem: parametros.p_ordem, loja_id: parametros.p_loja_id }, error: null }
  }
  return { data: null, error: null }
})

vi.mock('@supabase/supabase-js', () => {
  const tabelaFalsa = {
    insert: () => Promise.resolve({ data: null, error: { message: 'not mocked' } }),
    select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }),
  }
  const montarClienteFalso = () => ({
    rpc: rpcSimulada,
    from: () => tabelaFalsa,
    storage: { from: () => ({}) }, channel: () => ({ on: () => ({ subscribe: () => undefined }) }),
    removeChannel: () => undefined,
  })
  return { createClient: montarClienteFalso }
})

// O import.meta.env já fornece VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY válidas
// (mesmo carregamento do Vite no `npm run dev`/build); o supabase.js falha
// logo no import se elas faltarem ou forem inválidas.
const { cadastrarEmpresa } = await import('./supabase.js')

grupo('cadastrarEmpresa: categorias padrão da loja nova', () => {
  caso('mantém a numeração original (1..5) das 5 categorias padrão', async () => {
    rpcSimulada.mockClear()

    await cadastrarEmpresa({ nomeLoja: 'Loja Teste', prefixo: 'TST' })

    const criacoesDeCategoria = rpcSimulada.mock.calls.filter(([nome]) => nome === 'app_criar_categoria')

    esperar(criacoesDeCategoria).toHaveLength(5)
    esperar(criacoesDeCategoria.map(([, parametros]) => parametros.p_nome)).toEqual(NOMES_DAS_CATEGORIAS_PADRAO)
    esperar(criacoesDeCategoria.map(([, parametros]) => parametros.p_ordem)).toEqual([1, 2, 3, 4, 5])
    // Todas pertencem à loja recém-criada (id devolvido por app_criar_loja), nunca a outra.
    criacoesDeCategoria.forEach(([, parametros]) => esperar(parametros.p_loja_id).toBe(ID_DA_LOJA_CRIADA))
  })
})

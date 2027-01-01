import { createClient as criarClienteSupabase } from '@supabase/supabase-js'
import { CAMPOS_EMITENTE_109, dbParaEmitente, emitenteParaDb, normalizarDocumentoFiscal } from './emitenteFiscalService'
import { fidelidadeHabilitada, numeroFidelidade, transacaoDoBanco } from './fidelidade'
import { comVencimentoDoLote } from './contas.js'
import { completarPaginas, lerAte } from './leituraPaginada'
import { criarLeitorPedidos } from './pedidosIncremental'
import { pedidosRealtimeGuard } from "./pedidosRealtimeGuard"
import { repetirLeitura } from './releituras'
import { estadoSessaoAuth } from './sessaoAuth'
import { aoAssinar, emLote } from './tempoReal'
import { ACCESS_SESSION_KEY } from "./accessControl/constants.js"
import { acessosIniciaisDoPerfil } from "./usuarioForm"
import { numeroDeTexto } from "./valorEmReais.js"

// Configuração fail-closed: URL e chave do Supabase vêm exclusivamente das
// variáveis de ambiente, sem valor embutido. Se faltarem ou forem inválidas o
// módulo falha na hora, em vez de apontar em silêncio para outro ambiente
// (HML no lugar de produção, ou o contrário).
const urlSupabase = import.meta.env.VITE_SUPABASE_URL
const chaveAnonima = import.meta.env.VITE_SUPABASE_ANON_KEY

// HTTP só é aceito em modo DEV do Vite (import.meta.env.DEV) e exclusivamente
// para o gateway do Supabase DEV dedicado deste repositório
// (127.0.0.1/localhost:54421, isolado da stack antiga em 54321) — nunca em
// build de produção, mesmo que a env var esteja malconfigurada.
// Origens extras (opt-in) via VITE_PP_EXTRA_LOCAL_HTTP_ORIGINS (CSV) permitem
// clones efêmeros isolados em pacotes operacionais DEV (ex.: PP-DEV05-R3),
// sem relaxar o default 54421 do guard permanente.
const ORIGENS_HTTP_LOCAIS_BASE = ['http://127.0.0.1:54421', 'http://localhost:54421']
const ORIGENS_HTTP_LOCAIS_EXTRA = String(import.meta.env.VITE_PP_EXTRA_LOCAL_HTTP_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
const ORIGENS_HTTP_LOCAIS_PERMITIDAS = new Set([...ORIGENS_HTTP_LOCAIS_BASE, ...ORIGENS_HTTP_LOCAIS_EXTRA])

// `isDev` é parametrizável (default = import.meta.env.DEV real) só para permitir
// testar o gate de produção de forma determinística, sem mudar o comportamento
// em runtime.
function interpretarUrl(texto) {
  try { return new URL(texto) } catch { return null }
}

export function ehUrlSupabaseValida(url, isDev = import.meta.env.DEV) {
  const alvo = interpretarUrl(url)
  if (!alvo) return false
  if (alvo.protocol === 'https:') return true
  return !!isDev && alvo.protocol === 'http:' && ORIGENS_HTTP_LOCAIS_PERMITIDAS.has(alvo.origin)
}

if (!urlSupabase || !ehUrlSupabaseValida(urlSupabase)) {
  throw new Error('VITE_SUPABASE_URL ausente ou inválida: defina uma URL HTTPS do Supabase (ou HTTP local em DEV: 127.0.0.1/localhost:54421) nas variáveis de ambiente.')
}
if (!chaveAnonima) throw new Error('VITE_SUPABASE_ANON_KEY ausente: defina a chave nas variáveis de ambiente.')

// Sessão do Supabase Auth isolada por ABA: por padrão o supabase-js guarda o
// JWT em localStorage (compartilhado entre abas da mesma origem) e sincroniza
// login/logout entre elas via BroadcastChannel/evento "storage" — nomeados
// pelo `storageKey`. Usando sessionStorage (não copiado entre abas, exceto ao
// duplicar a aba) com uma `storageKey` única por aba (gerada uma vez e
// guardada na própria sessionStorage, nunca rotacionada), cada aba fica com
// seu próprio canal de broadcast: abrir uma 2ª aba não herda o login da 1ª, e
// sair de uma não desloga as outras.
const sessionStorageDaAba = typeof window !== 'undefined' ? window.sessionStorage : undefined

function chaveSessaoAuthDaAba() {
  const CHAVE = 'pp_aba_auth_id'
  try {
    let id = sessionStorageDaAba.getItem(CHAVE)
    if (!id) {
      id = (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`)
      sessionStorageDaAba.setItem(CHAVE, id)
    }
    return `sb-pp-auth-${id}`
  } catch {
    return 'sb-pp-auth-sem-sessionstorage'
  }
}

// RPCs públicas (pub_*) existem para visitante sem login. Numa aba com sessão cujo token de acesso
// venceu e ainda não foi renovado (aba em segundo plano, tela dormindo), o supabase-js manda esse token
// vencido e o servidor responde 401: o cardápio público mostrava "Empresa não encontrada". Nesse caso
// a chamada é repetida uma vez como visitante (chave anônima). Um 401 acontece antes da execução, então
// repetir também é seguro para as que gravam (pub_criar_pedido etc.).
const ROTA_RPC_PUBLICA = /\/rest\/v1\/rpc\/pub_[a-z0-9_]+/i
export async function fetchComRepeticaoAnonimaEm401(entrada, init) {
  const resposta = await globalThis.fetch(entrada, init)
  if (resposta.status !== 401) return resposta
  const url = typeof entrada === 'string' ? entrada : entrada?.url
  if (!url || !ROTA_RPC_PUBLICA.test(url) || typeof entrada !== 'string') return resposta
  const cabecalhos = new Headers(init?.headers)
  if (cabecalhos.get('Authorization') === `Bearer ${chaveAnonima}`) return resposta
  cabecalhos.set('Authorization', `Bearer ${chaveAnonima}`)
  return globalThis.fetch(entrada, { ...init, headers: cabecalhos })
}

export const supabase = criarClienteSupabase(urlSupabase, chaveAnonima, {
  auth: { storage: sessionStorageDaAba, storageKey: chaveSessaoAuthDaAba(), persistSession: true, autoRefreshToken: true },
  global: { fetch: fetchComRepeticaoAnonimaEm401 },
})

// Lista lida pela RPC (SECURITY DEFINER), com o SELECT como contingência.
// Uma RPC que volta vazia não encerra a busca: o SELECT ainda é tentado, para
// a tela não ficar "apagada" por uma RLS frouxa. Só leitura.
//
// Observação de auditoria (anterior à 123): o SELECT de contingência não filtra
// por loja e serve apenas aos fluxos de equipe (authenticated), que ficam fora
// da migration 123. Se a RLS dessas tabelas não negar tudo quando a RPC falha,
// uma indisponibilidade passageira dela reabre a leitura entre empresas. Foi
// mantido de propósito (mudar a regra global poderia quebrar módulos da
// equipe) e fica para a migration 125. O caminho público (fetchLojaPublica,
// fetchCategoriasPublicas, fetchProdutosPublicos, fetchGruposOpcoesPublicos,
// fetchOpcoesPublicas) NÃO usa este helper: lá é só RPC e o erro sempre sobe.
async function lerRpcOuSelect(nomeRpc, lerDaTabela) {
  // 1) RPC: quando traz linhas ela vence, e completa o que a API cortou em 1.000.
  let linhasDaRpc = null
  try { // sem a RPC neste banco, o catch segue para o SELECT
    const resposta = await supabase.rpc(nomeRpc)
    if (!resposta.error && Array.isArray(resposta.data)) {
      if (resposta.data.length) return await completarPaginas(resposta.data, (de, ate) => supabase.rpc(nomeRpc).range(de, ate))
      linhasDaRpc = resposta.data
    }
  } catch { /* esta RPC não existe neste banco: segue para o SELECT */ }
  // 2) SELECT: com linhas ele vence; vazio, devolve o que a RPC trouxe.
  try { // um erro aqui só sobe quando a RPC também não trouxe nada
    const linhas = await lerDaTabela()
    if (Array.isArray(linhas) && linhas.length) return linhas
    return linhasDaRpc ?? (Array.isArray(linhas) ? linhas : [])
  } catch (falha) {
    if (linhasDaRpc) return linhasDaRpc
    throw falha
  }
}

/** Monta o SELECT da lista inteira, usado como contingência de lerRpcOuSelect. */
function selecaoLista(tabela, colunas, ordem = null) {
  return async () => {
    let consulta = supabase.from(tabela).select(colunas)
    if (ordem) consulta = consulta.order(ordem.coluna, { ascending: ordem.crescente })
    return (await resolverConsulta(consulta)) || []
  }
}

/**
 * Parente de lerRpcOuSelect para as listas que o app mapeia no cliente
 * (cargos, usuários, lojas): RPC com linhas vence; RPC vazia só vale se o
 * SELECT também vier vazio; o erro do SELECT só sobe quando a RPC não
 * respondeu um array.
 */
async function listarRpcComFallback(rpcName, consultarTabela, mapear) {
  let linhasDaRpc = null
  try { // sem a RPC neste banco, segue para o SELECT
    const resposta = await supabase.rpc(rpcName)
    if (!resposta.error && Array.isArray(resposta.data)) {
      if (resposta.data.length > 0) return resposta.data.map(mapear)
      linhasDaRpc = resposta.data
    }
  } catch { /* sem a RPC neste banco → SELECT */ }
  const { data, error } = await consultarTabela()
  if (!error && Array.isArray(data) && data.length > 0) return data.map(mapear)
  if (linhasDaRpc) return linhasDaRpc.map(mapear)
  if (error) throw error
  return (data || []).map(mapear)
}

const ehTabelaAusente = (error) => /does not exist|relation|column/i.test(error?.message || '')

/** Chama uma RPC e devolve só o `data`; qualquer erro do banco sobe como exceção. */
async function chamarRpc(nome, ...parametros) {
  const { data, error } = await supabase.rpc(nome, ...parametros)
  if (error) throw error
  return data
}

/** Aguarda uma consulta do PostgREST e devolve só o `data`; erro do banco sobe como exceção. */
async function resolverConsulta(consulta) {
  const resposta = await consulta
  if (resposta.error) throw resposta.error
  return resposta.data
}

/** Executa a ação e, se ela falhar por qualquer motivo, devolve o valor padrão em vez de lançar. */
async function tentarOuPadrao(acao, padrao) {
  try { return await acao() } catch { return padrao }
}

/** Token (JWT) da sessão atual; sem sessão, lança o erro padrão de "faça login de novo". */
async function exigirTokenDaSessao() {
  const { data: sessao } = await supabase.auth.getSession()
  const token = sessao?.session?.access_token
  if (!token) throw new Error('Sessão inválida — faça login novamente.')
  return token
}

/** Insere uma linha e devolve a linha gravada (já com os defaults do banco). */
async function inserirUm(tabela, linha) {
  const { data, error } = await supabase.from(tabela).insert([linha]).select().single()
  if (error) throw error
  return data
}

/** Realtime que ignora lista vazia: RLS, JWT ou rede instáveis não apagam a tela. */
function recarregarSemZerar(buscar, onMudanca) {
  const entregarSeNaoVazia = (lista) => {
    const vazia = Array.isArray(lista) && lista.length === 0
    if (!vazia) onMudanca(lista)
  }
  return async () => {
    try { entregarSeNaoVazia(await buscar()) } catch { /* silencioso */ }
  }
}

/** Realtime que entrega sempre o resultado, inclusive o vazio. */
function recarregarSempre(buscar, onMudanca) {
  return async () => {
    try {
      onMudanca(await buscar())
    } catch { /* ignora: o próximo evento recarrega */ }
  }
}

/** Para tabelas já fechadas ao Realtime: só a carga inicial, sem assinatura. */
function cargaInicialSemAssinatura(buscar, onMudanca) {
  buscar().then(onMudanca).catch(() => {})
  return () => {}
}

/** Assina o postgres_changes de uma tabela, relê a cada evento e devolve o cancelamento. */
function assinarTabela(prefixoCanal, tabela, reload, { eventos = ['*'], emLoteMs, aoSubscrever = aoAssinar(reload) } = {}) {
  let canal = supabase.channel(prefixoCanal + Math.random().toString(36).slice(2))
  for (const event of eventos) {
    canal = canal.on('postgres_changes', { event, schema: 'public', table: tabela }, emLote(reload, emLoteMs))
  }
  canal = canal.subscribe(aoSubscrever)
  const cancelar = () => supabase.removeChannel(canal)
  return cancelar
}
const EVENTOS_CRUD = ['INSERT', 'UPDATE', 'DELETE']

/** Converte `origem` em patch parcial: só toca nas chaves presentes (≠ undefined). */
function patchParcial(origem, regras, base = {}) {
  const campos = { ...base }
  for (const [chave, coluna, converter] of regras) {
    if (origem[chave] !== undefined) campos[coluna] = converter(origem[chave])
  }
  return campos
}

// ── Mapeadores por tabela de campos ─────────────────────────────────────
// Cada tabela lista [chave no app, coluna no banco, conversão] na ordem em que
// o objeto de saída é montado. A conversão recebe o valor e a linha inteira.
const conv = {
  cru: (v) => v,
  ouNulo: (v) => v ?? null,
  ou: (padrao) => (v) => v ?? padrao,
  ouNovo: (fabricar) => (v) => v ?? fabricar(),
  seVazio: (padrao) => (v) => v || padrao,
  naoFalso: (v) => v !== false,
  ehTrue: (v) => v === true,
  bool: (v) => !!v,
  lista: (v) => (Array.isArray(v) ? v : []),
  numeroOuZero: (v) => Number(v) || 0,
  numeroOuNulo: (v) => (v != null ? Number(v) : null),
}
const ouNulo = conv.ouNulo
/** Linha do banco → objeto do app. */
function doBanco(linha, tabela) {
  const saida = {}
  for (const [chave, coluna, converter] of tabela) saida[chave] = converter(linha[coluna], linha)
  return saida
}
/** Objeto do app → colunas do banco (a chave do app vem primeiro na tabela). */
function paraBanco(origem, tabela) {
  const saida = {}
  for (const [chave, coluna, converter] of tabela) saida[coluna] = converter(origem[chave], origem)
  return saida
}
/** Coluna opcional: só entra no payload quando o valor foi informado (≠ null/undefined). */
const colunaSeHouver = (coluna, valor) => (valor != null ? { [coluna]: valor } : {})
/** Coluna opcional que só entra quando o valor é verdadeiro (ex.: loja_id vazio ou 0 não é enviado). */
const colunaSeVerdadeira = (coluna, valor) => (valor ? { [coluna]: valor } : {})
const emailNormalizado = (v) => (v || '').trim().toLowerCase()

/** DELETE por id; erro do banco sempre propaga. */
async function excluirLinha(tabela, id) {
  const { error } = await supabase.from(tabela).delete().eq('id', id)
  if (error) throw error
}
/** UPDATE por id com os campos já em colunas do banco; erro do banco sempre propaga. */
async function atualizarLinha(tabela, id, campos) {
  const { error } = await supabase.from(tabela).update(campos).eq('id', id)
  if (error) throw error
}

// ─── Storage: upload de imagens de produtos ───
const BUCKET = 'produto-imagens'
const MAX_BYTES = 2 * 1024 * 1024           // 2 MB
const EXTS_OK   = ['image/jpeg', 'image/png', 'image/jpg']

export function validarImagemProduto(file) {
  if (!file) return 'Nenhum arquivo selecionado.'
  if (!EXTS_OK.includes(file.type))
    return 'Formato inválido. Use PNG ou JPEG.'
  if (file.size > MAX_BYTES)
    return `Arquivo muito grande (${(file.size / 1024 / 1024).toFixed(1)} MB). Máximo: 2 MB.`
  return null // ok
}

export async function uploadImagemProduto(file, lojaId = 'geral') {
  const erro = validarImagemProduto(file)
  if (erro) throw new Error(erro)

  // Garante que o bucket existe (ignora erro se já existir)
  await supabase.storage.createBucket(BUCKET, { public: true }).catch(() => {})

  const ext = file.type === 'image/png' ? 'png' : 'jpg'
  const nome = `${lojaId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`

  const { error } = await supabase.storage.from(BUCKET).upload(nome, file, {
    cacheControl: '3600', upsert: false, contentType: file.type,
  })
  if (error) throw new Error('Falha no upload: ' + error.message)

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(nome)
  return data.publicUrl
}

// ─── tab_produtos: CRUD e Realtime ───
async function fetchProdutos() {
  const linhas = await lerRpcOuSelect(
    'app_listar_produtos',
    selecaoLista('tab_produtos', '*', { coluna: 'id', crescente: true }),
  )
  return linhas.map(dbParaProduto)
}

// Erro de coluna inexistente (ex.: 'adicionais' sem a migration 029)
function ehColunaAusente(err, coluna) {
  const m = String(err?.message || '').toLowerCase();
  return m.includes(coluna) || err?.code === 'PGRST204' || m.includes('column');
}
// Migration 124: a escrita em tab_produtos foi fechada a authenticated/anon (a
// leitura já passava por app_listar_produtos desde a 120). Criar e atualizar
// usam app_criar_produto e app_atualizar_produto, que recebem um jsonb com
// allowlist no servidor (as mesmas colunas de produtoParaDb). O loja_id segue
// como parâmetro separado, nunca dentro do jsonb, e o servidor o valida.
async function inserirProduto(p) {
  const { loja_id: lojaDoProduto, ...dados } = produtoParaDb(p)
  const criado = await chamarRpc('app_criar_produto', { p_loja_id: lojaDoProduto ?? null, p_dados: dados })
  return dbParaProduto(criado)
}

async function atualizarProduto(id, campos) {
  // loja_id é imutável na RPC (a allowlist do servidor nem o aceita); sai do
  // patch aqui também só para deixar isso explícito.
  const { loja_id: _lojaImutavel, ...patch } = campos || {}
  await chamarRpc('app_atualizar_produto', { p_produto_id: id, p_patch: patch })
}

// Migration 255 — dias da semana em que o produto vende (null/[] = todos os
// dias). RPC dedicada e estreita (app_atualizar_disponibilidade_dias),
// propositalmente separada de atualizarProduto/inserirProduto: essas duas
// chamam app_atualizar_produto/app_criar_produto, que são rastreadas pelo
// write fence do PDB (congelado) — ver comentário na Migration 255.
export async function atualizarDisponibilidadeDiasProduto(id, dias) {
  const payload = Array.isArray(dias) && dias.length ? dias : null
  const { error } = await supabase.rpc('app_atualizar_disponibilidade_dias', { p_produto_id: id, p_dias: payload })
  if (error) throw error
}

// Atualização fiscal em lote (migrations 081/082/124): aplica os mesmos
// vínculos fiscais (ncm, cfop, pis, cofins, ipi, cest e regra fiscal da loja) a
// vários produtos de uma vez, por app_atualizar_produtos_fiscal_lote. O tenant
// é resolvido no servidor e o WHERE por loja impede que o id de um produto de
// outra empresa seja alterado, mesmo que apareça em `ids` por engano. O
// `patch` já chega com os nomes de coluna do banco.
async function atualizarProdutosFiscalLote(ids, patch, lojaId = null) {
  const nadaParaAplicar = !Array.isArray(ids) || ids.length === 0 || !patch || Object.keys(patch).length === 0
  if (nadaParaAplicar) return
  await chamarRpc('app_atualizar_produtos_fiscal_lote', {
    p_loja_id: lojaId ?? null,
    p_produto_ids: ids,
    p_patch: patch,
  })
}

// Lote e reversão numa transação só (migration 385). Função ausente no banco → null, e quem chama usa o caminho antigo.
const rpcFiscalAusente = (erro) => erro?.code === 'PGRST202' || erro?.code === '42883'
async function chamarRpcSeExistir(nome, parametros) {
  try { return await chamarRpc(nome, parametros) } catch (erro) { if (rpcFiscalAusente(erro)) return null; throw erro }
}
export async function aplicarFiscalLoteSeguro({ lojaId, ids, patch, justificativa }) {
  const r = await chamarRpcSeExistir('app_fiscal_lote_aplicar', { p_loja_id: lojaId, p_produto_ids: ids, p_patch: patch, p_justificativa: justificativa })
  return r && { ...r, registros: (r.registros || []).map(dbParaLoteLog) }
}
export async function reverterFiscalLoteSeguro({ lojaId, logIds, confirmar }) {
  return chamarRpcSeExistir('app_fiscal_lote_reverter', { p_loja_id: lojaId, p_log_ids: logIds, p_confirmar: confirmar === true })
}

// Histórico fiscal do produto, com antes e depois (migration 385). Tabela ausente ou sem permissão → lista vazia.
export async function fetchHistoricoFiscalProduto(produtoId) {
  if (produtoId == null) return []
  const { data, error } = await supabase.from('tab_fiscal_historico').select('id, antes, depois, usuario_email, criado_em')
    .eq('entidade', 'produto').eq('entidade_id', produtoId).order('criado_em', { ascending: false }).limit(20)
  if (error) return []
  return (data || []).map((r) => ({ id: r.id, antes: r.antes || {}, depois: r.depois || {}, usuario: r.usuario_email || '', criadoEm: r.criado_em }))
}

// ── Histórico das atualizações fiscais em lote (migration 084) ──
function dbParaLoteLog(r) {
  return {
    id: r.id, lojaId: r.loja_id ?? null, loteId: r.lote_id, produtoId: r.produto_id,
    produtoNome: r.produto_nome ?? '', campo: r.campo,
    valorAnterior: r.valor_anterior ?? null, valorPosterior: r.valor_posterior ?? null,
    usuarioId: r.usuario_id ?? null, usuarioNome: r.usuario_nome ?? '—', justificativa: r.justificativa ?? '',
    criadoEm: r.criado_em, revertido: r.revertido === true, revertidoEm: r.revertido_em ?? null,
  }
}
export async function inserirFiscalLoteLog(registros) {
  if (!Array.isArray(registros) || registros.length === 0) return []
  const payload = registros.map((x) => ({
    loja_id: x.lojaId ?? null, lote_id: x.loteId, produto_id: x.produtoId, produto_nome: x.produtoNome || null,
    campo: x.campo, valor_anterior: x.valorAnterior ?? null, valor_posterior: x.valorPosterior ?? null,
    usuario_id: x.usuarioId ?? null, usuario_nome: x.usuarioNome || null,
  }))
  const { data, error } = await supabase.from('tab_fiscal_lote_log').insert(payload).select()
  if (error) throw error
  return (data || []).map(dbParaLoteLog)
}
export async function fetchFiscalLoteLog(lojaId = null, limite = 2000) {
  const { data, error } = await lerAte(() => {
    const q = supabase.from('tab_fiscal_lote_log').select('*').order('criado_em', { ascending: false })
    return lojaId != null ? q.eq('loja_id', lojaId) : q
  }, limite)
  if (error) return []
  return (data || []).map(dbParaLoteLog)
}
export async function marcarFiscalLoteLogRevertido(ids) {
  if (!ids?.length) return
  const { error } = await supabase.from('tab_fiscal_lote_log').update({ revertido: true, revertido_em: new Date().toISOString() }).in('id', ids)
  if (error) throw error
}
export function escutarFiscalLoteLog(onMudanca) {
  // Se a migration 084 ainda não existe, a releitura falha em silêncio.
  const reload = recarregarSempre(() => fetchFiscalLoteLog(), onMudanca)
  return assinarTabela('ch_fiscal_lote_log_', 'tab_fiscal_lote_log', reload)
}

function escutarProdutos(onMudanca) {
  // Uma leitura vazia (rede ou RLS transitórios) não zera os produtos da tela.
  const reload = recarregarSemZerar(fetchProdutos, onMudanca)
  return assinarTabela('ch_produtos_', 'tab_produtos', reload, { eventos: EVENTOS_CRUD })
}

// Baixa de estoque: subtrai a quantidade vendida de cada produto (casando pelo
// nome DENTRO da loja, para não atingir homônimos de outra empresa) e registra
// a movimentação (estoque antes/depois) para o relatório gerencial.
// Migration 124: com tab_produtos fechada, a baixa (SELECT + UPDATE do
// estoque) passa por app_baixar_estoque_produto (security definer,
// OPERACIONAL: não exige perfil admin, faz parte da confirmação de pagamento).
// O 3º argumento histórico (`comandas`) não é mais usado nem gravado em
// tab_estoque_mov (fora da allowlist de escrita da RPC); quem ainda o passa
// (App.jsx) continua funcionando, pois o JS ignora argumentos extras.
async function baixarEstoque(itensVendidos, lojaId = null) {
  // itensVendidos: lista de { name, quantity }
  const quantidadePorNome = {}
  itensVendidos.forEach((item) => {
    quantidadePorNome[item.name] = (quantidadePorNome[item.name] || 0) + item.quantity
  })
  const itens = Object.entries(quantidadePorNome).map(([nome, quantidade]) => ({ nome, quantidade }))
  if (itens.length === 0) return { movimentos: [], alertas: [] }
  const retorno = await chamarRpc('app_baixar_estoque_produto', { p_loja_id: lojaId ?? null, p_itens: itens })
  return { movimentos: retorno?.movimentos || [], alertas: retorno?.alertas || [] }
}

// Histórico de movimentações de estoque (tolerante: [] se a tabela não existir)
export async function fetchMovimentosEstoque(lojaId = null) {
  const { data, error } = await lerAte(() => {
    const q = supabase.from('tab_estoque_mov').select('*').order('criado_em', { ascending: false })
    return lojaId != null ? q.eq('loja_id', lojaId) : q
  }, 2000)
  if (error || !data) return []
  return data.map((r) => ({ id: r.id, lojaId: r.loja_id, produtoId: r.produto_id, produtoNome: r.produto_nome, quantidade: r.quantidade, estoqueAntes: r.estoque_antes, estoqueDepois: r.estoque_depois, comandas: r.comandas, origem: r.origem, criadoEmISO: r.criado_em }))
}

// ════════════════════════════════════════════════════════════
//  SaaS — Planos, Módulos e Assinaturas (migration 037)
//  TODAS tolerantes: retornam [] se a tabela ainda não existir,
//  para não afetar o app de empresas que não rodaram a migration.
// ════════════════════════════════════════════════════════════
export async function fetchPlanos() {
  const { data, error } = await supabase.from('tab_planos').select('*').order('ordem', { ascending: true })
  if (error || !data) return []
  return data.map((r) => ({ id: r.id, nome: r.nome, slug: r.slug, descricao: r.descricao, precoBase: r.preco_base != null ? Number(r.preco_base) : null, isPersonalizado: r.is_personalizado === true, ordem: r.ordem, ativo: r.ativo !== false }))
}
export async function fetchModulos() {
  const { data, error } = await supabase.from('tab_modulos').select('*').order('ordem', { ascending: true })
  if (error || !data) return []
  return data.map((r) => ({ id: r.id, nome: r.nome, slug: r.slug, descricao: r.descricao, icone: r.icone, ordem: r.ordem, ativo: r.ativo !== false }))
}
export async function fetchPlanoModulos() {
  // Join com tab_modulos para já trazer o slug do módulo
  const { data, error } = await supabase.from('tab_plano_modulos').select('id, plano_id, modulo_id, pode_acessar, tab_modulos(slug)')
  if (error || !data) return []
  return data.map((r) => ({ id: r.id, planoId: r.plano_id, moduloId: r.modulo_id, podeAcessar: r.pode_acessar !== false, moduloSlug: r.tab_modulos?.slug ?? null }))
}
export async function fetchAssinaturas() {
  const { data, error } = await supabase.from('tab_assinaturas').select('*')
  if (error || !data) return []
  return data.map(dbParaAssinatura)
}
function dbParaAssinatura(r) {
  return { id: r.id, lojaId: r.loja_id, planoId: r.plano_id, status: r.status ?? 'active', dataInicio: r.data_inicio, dataFim: r.data_fim, dataTrialFim: r.data_trial_fim, precoMensal: r.preco_mensal != null ? Number(r.preco_mensal) : null, observacoes: r.observacoes ?? '', atualizadoEm: r.atualizado_em }
}
export function escutarAssinaturas(onMudanca) {
  const reload = recarregarSempre(() => fetchAssinaturas(), onMudanca)
  return assinarTabela('ch_assinaturas_', 'tab_assinaturas', reload)
}
// ════════════════════════════════════════════════════════════
//  Promoções (migration 039) — CRUD + Realtime (tolerante)
// ════════════════════════════════════════════════════════════
function dbParaPromocao(r) {
  return { id: r.id, lojaId: r.loja_id, nome: r.nome, descricao: r.descricao ?? "", tipo: r.tipo ?? "percentual",
    descontoPercent: r.desconto_percent != null ? Number(r.desconto_percent) : null,
    descontoValor: r.desconto_valor != null ? Number(r.desconto_valor) : null,
    produtoId: r.produto_id ?? null, categoriaId: r.categoria_id ?? null,
    produtoIds: Array.isArray(r.produto_ids) && r.produto_ids.length ? r.produto_ids : (r.produto_id ? [r.produto_id] : []),
    dataInicio: r.data_inicio, dataFim: r.data_fim, horaInicio: r.hora_inicio, horaFim: r.hora_fim,
    diasSemana: Array.isArray(r.dias_semana) ? r.dias_semana : null,
    mostrarCardapio: r.mostrar_cardapio !== false, mostrarTablet: r.mostrar_tablet !== false, ativo: r.ativo !== false }
}
// Converte número em formato BR ("49,99" / "1.299,90" / "49.99" / 49.99) para Number, ou null.
function numBR(v) {
  return typeof v === 'number' ? (isFinite(v) ? Math.abs(v) : null) : numeroDeTexto(v) // sem sinal: desconto e mínimo nunca são negativos
}
function promocaoParaDb(p) {
  return { loja_id: p.lojaId ?? null, nome: p.nome, descricao: p.descricao || null, tipo: p.tipo || 'percentual',
    desconto_percent: numBR(p.descontoPercent),
    desconto_valor: numBR(p.descontoValor),
    produto_id: (Array.isArray(p.produtoIds) && p.produtoIds.length ? p.produtoIds[0] : p.produtoId) || null,
    produto_ids: Array.isArray(p.produtoIds) ? p.produtoIds : (p.produtoId ? [p.produtoId] : []),
    categoria_id: p.categoriaId || null,
    data_inicio: p.dataInicio || null, data_fim: p.dataFim || null, hora_inicio: p.horaInicio || null, hora_fim: p.horaFim || null,
    dias_semana: Array.isArray(p.diasSemana) ? p.diasSemana : null,
    mostrar_cardapio: p.mostrarCardapio !== false, mostrar_tablet: p.mostrarTablet !== false, ativo: p.ativo !== false }
}
// Migration 124: tab_promocoes foi fechada a authenticated/anon (mesmo motivo
// de tab_cupons na 121). Listar, criar, atualizar e excluir passam por
// app_listar_promocoes, app_criar_promocao, app_atualizar_promocao e
// app_excluir_promocao (security definer, tenant resolvido no servidor).
async function fetchPromocoes(lojaId = null) {
  const lista = await chamarRpc('app_listar_promocoes', { p_loja_id: lojaId ?? null })
  return (lista || []).map(dbParaPromocao)
}
// Parâmetros da promoção em comum entre criar e atualizar, na ordem da assinatura da RPC.
const parametrosDaPromocao = (linha) => ({
  p_nome: linha.nome,
  p_descricao: linha.descricao,
  p_tipo: linha.tipo,
  p_desconto_percent: linha.desconto_percent,
  p_desconto_valor: linha.desconto_valor,
  p_produto_id: linha.produto_id,
  p_produto_ids: linha.produto_ids ?? [],
  p_categoria_id: linha.categoria_id,
  p_data_inicio: linha.data_inicio,
  p_data_fim: linha.data_fim,
  p_hora_inicio: linha.hora_inicio,
  p_hora_fim: linha.hora_fim,
  p_dias_semana: linha.dias_semana,
  p_mostrar_cardapio: linha.mostrar_cardapio,
  p_mostrar_tablet: linha.mostrar_tablet, p_ativo: linha.ativo,
})
export async function inserirPromocao(p) {
  const linha = promocaoParaDb(p)
  const criada = await chamarRpc('app_criar_promocao', { p_loja_id: linha.loja_id ?? null, ...parametrosDaPromocao(linha) })
  return dbParaPromocao(criada)
}
export async function atualizarPromocao(id, p) {
  const linha = promocaoParaDb(p)
  await chamarRpc('app_atualizar_promocao', { p_promocao_id: id, ...parametrosDaPromocao(linha) })
}
export async function excluirPromocao(id) {
  await chamarRpc('app_excluir_promocao', { p_promocao_id: id })
}
// O Realtime direto em tab_promocoes deixou de funcionar na migration 124 (a
// RLS deny-all bloqueia o SELECT e o postgres_changes nunca entrega o evento).
// Resta a carga inicial por app_listar_promocoes, sem assinatura: as próprias
// ações de CRUD já atualizam o estado local de quem chama (App.jsx).
export function escutarPromocoes(onMudanca) {
  return cargaInicialSemAssinatura(() => fetchPromocoes(), onMudanca)
}

// ══════════════════════════════════════════════════════════
//  tab_cupons — cupons de desconto por loja (migrations 075/121)
//  Todo o CRUD administrativo passa por RPC SECURITY DEFINER (migration 121):
//  o servidor resolve loja e permissão pelo JWT, o cliente não informa o
//  tenant. Não há SELECT/INSERT/UPDATE/DELETE direto — tab_cupons e
//  tab_cupom_usos estão fechadas a anon/authenticated. Erro de RPC sempre
//  vira exceção (nunca [] silencioso) e quem chama decide o aviso.
//  Validar e consumir no PDV seguem em cupom_validar/cupom_consumir (075/076).
// ══════════════════════════════════════════════════════════
const CANAIS_CUPOM = ['interno', 'externo', 'ambos']
const canalDoCupom = (canal) => (CANAIS_CUPOM.includes(canal) ? canal : 'ambos')
// Validar/consumir só distinguem o canal externo; qualquer outro valor é interno.
const canalDaConsulta = (canal) => (canal === 'externo' ? 'externo' : 'interno')
const valorOuZero = (v) => Number(v) || 0

/** Aceita "H:MM" ou "H:MM:SS" e devolve "HH:MM:00" (hora até 23, minuto até 59); vazio ou fora do formato vira null. */
function normalizarHoraCupom(valor) {
  if (valor == null || valor === '') return null
  const partes = String(valor).trim().match(/^(\d{1,2}):(\d{2})/)
  if (!partes) return null
  const doisDigitos = (texto, teto) => String(Math.min(teto, Number(texto))).padStart(2, '0')
  return `${doisDigitos(partes[1], 23)}:${doisDigitos(partes[2], 59)}:00`
}
const hhmmDoCupom = (v) => (v != null ? String(v).slice(0, 5) : '')
const CAMPOS_CUPOM = [
  ['id', 'id', conv.cru],
  ['lojaId', 'loja_id', ouNulo],
  ['codigo', 'codigo', conv.cru],
  ['descricao', 'descricao', conv.ou('')],
  ['tipo', 'tipo', conv.ou('percentual')],
  ['valor', 'valor', conv.numeroOuZero],
  ['minimoCompra', 'minimo_compra', conv.numeroOuZero],
  ['quantidadeTotal', 'quantidade_total', conv.numeroOuNulo],
  ['quantidadeUsada', 'quantidade_usada', conv.numeroOuZero],
  ['inicioEm', 'inicio_em', ouNulo],
  ['fimEm', 'fim_em', ouNulo],
  ['ativo', 'ativo', conv.naoFalso],
  ['canal', 'canal', canalDoCupom],
  ['horaInicio', 'hora_inicio', hhmmDoCupom],
  ['horaFim', 'hora_fim', hhmmDoCupom],
]
function dbParaCupom(linha) {
  void linha.canal // linha nula falha na mesma propriedade do mapeador anterior
  return doBanco(linha, CAMPOS_CUPOM)
}
// Total vazio = sem limite de uso; senão inteiro >= 0.
const limiteDoCupom = (v) => (v == null || v === '' ? null : Math.max(0, parseInt(v, 10) || 0))
const CAMPOS_CUPOM_RPC = [
  ['codigo', 'p_codigo', (v) => String(v || '').trim().toUpperCase()],
  ['descricao', 'p_descricao', conv.seVazio(null)],
  ['tipo', 'p_tipo', (v) => (v === 'valor' ? 'valor' : 'percentual')],
  ['valor', 'p_valor', (v) => numBR(v) ?? 0],
  ['minimoCompra', 'p_minimo_compra', (v) => numBR(v) ?? 0],
  ['quantidadeTotal', 'p_quantidade_total', limiteDoCupom],
  ['inicioEm', 'p_inicio_em', conv.seVazio(null)],
  ['fimEm', 'p_fim_em', conv.seVazio(null)],
  ['ativo', 'p_ativo', conv.naoFalso],
  ['canal', 'p_canal', canalDoCupom],
  ['horaInicio', 'p_hora_inicio', normalizarHoraCupom],
  ['horaFim', 'p_hora_fim', normalizarHoraCupom],
]
const cupomParaRpc = (c) => paraBanco(c, CAMPOS_CUPOM_RPC)
// Cupons da loja autorizada (RPC app_listar_cupons, migration 121). O lojaId é
// a "empresa em foco": o super admin precisa informá-lo (sem ele a RPC nega e
// devolve zero linhas); para os demais a RPC ignora o parâmetro e usa a loja
// do JWT. Falta de permissão ou de RPC sobe como exceção.
async function fetchCupons(lojaId = null) {
  const lista = await chamarRpc('app_listar_cupons', { p_loja_id: lojaId ?? null })
  return Array.isArray(lista) ? lista.map(dbParaCupom) : []
}
/** Cria o cupom (app_criar_cupom); a RPC só usa lojaId quando quem chama é super admin. */
async function inserirCupom(c, lojaId = null) {
  const criado = await chamarRpc('app_criar_cupom', { p_loja_id: lojaId ?? c.lojaId ?? null, ...cupomParaRpc(c) })
  return dbParaCupom(criado)
}
/** Atualiza o cupom (app_atualizar_cupom); a loja é imutável, então não vai no payload. */
async function atualizarCupom(id, c) {
  const atualizado = await chamarRpc('app_atualizar_cupom', { p_cupom_id: id, ...cupomParaRpc(c) })
  return dbParaCupom(atualizado)
}
async function excluirCupom(id) {
  return chamarRpc('app_excluir_cupom', { p_cupom_id: id })
}
// Sem Realtime em tab_cupons desde a migration 121: a tabela foi fechada a
// anon/authenticated e a policy que deixava o postgres_changes repassar linhas
// virou "deny all". Enquanto não houver Realtime autenticado (por exemplo,
// broadcast via RPC) existe só a carga inicial por app_listar_cupons. Quem
// chama (App.jsx) refaz a carga quando a loja em foco muda e após cada escrita.
function escutarCupons(onMudanca, lojaId = null) {
  return cargaInicialSemAssinatura(() => fetchCupons(lojaId), onMudanca)
}
/** Valida o código sem consumir: devolve { ok, motivo } ou os dados do desconto. */
async function validarCupom({ lojaId = null, codigo, valorConta = 0, canal = 'interno' }) {
  const resposta = await chamarRpc('cupom_validar', {
    p_loja_id: lojaId, p_codigo: String(codigo || '').trim(),
    p_valor_conta: valorOuZero(valorConta),
    p_canal: canalDaConsulta(canal),
  })
  return resposta || { ok: false, motivo: 'Não foi possível validar o cupom.' }
}
/** Consome uma unidade do cupom no fechamento (operação atômica) e registra o uso. */
export async function consumirCupom({ cupomId, lojaId = null, valorConta = 0, valorDesconto = 0, mesa = null, comandas = null, clienteTelefone = null, canal = 'interno' }) {
  const resposta = await chamarRpc('cupom_consumir', {
    p_cupom_id: cupomId,
    p_loja_id: lojaId,
    p_valor_conta: valorOuZero(valorConta),
    p_valor_desconto: valorOuZero(valorDesconto),
    p_mesa: mesa,
    p_comandas: comandas,
    p_cliente_telefone: clienteTelefone,
    p_canal: canalDaConsulta(canal),
  })
  return resposta || { ok: false, motivo: 'Não foi possível registrar o uso do cupom.' }
}

// ════════════════════════════════════════════════════════════
//  Adicionais e Variações (migration 040) — grupos + opções
//  Tolerante: [] se as tabelas ainda não existirem.
// ════════════════════════════════════════════════════════════
function dbParaGrupo(r) {
  return { id: r.id, lojaId: r.loja_id, produtoId: r.produto_id, nome: r.nome, minSelect: r.min_select ?? 0, maxSelect: r.max_select ?? 1, obrigatorio: r.obrigatorio === true, ordem: r.ordem ?? 0, ativo: r.ativo !== false }
}
function dbParaOpcao(r) {
  return { id: r.id, lojaId: r.loja_id, grupoId: r.grupo_id, nome: r.nome, descricao: r.descricao ?? "", precoDelta: r.preco_delta != null ? Number(r.preco_delta) : 0, ordem: r.ordem ?? 0, ativo: r.ativo !== false }
}
// Migration 124: tab_grupos_opcoes e tab_opcoes foram fechadas a
// authenticated/anon. Listar, criar, atualizar e excluir passam por
// app_listar_grupos_opcoes, app_criar_grupo_opcoes, app_atualizar_grupo_opcoes
// e app_excluir_grupo_opcoes, mais os equivalentes app_*_opcao (security
// definer, tenant resolvido no servidor). A listagem é OPERACIONAL: Tablet e
// ProdutoModal também a consomem.
export async function fetchGruposOpcoes(lojaId = null) {
  const grupos = await chamarRpc('app_listar_grupos_opcoes', { p_loja_id: lojaId ?? null })
  return (grupos || []).map(dbParaGrupo)
}
export async function fetchOpcoes(lojaId = null) {
  const opcoes = await chamarRpc('app_listar_opcoes', { p_loja_id: lojaId ?? null })
  return (opcoes || []).map(dbParaOpcao)
}
export async function inserirGrupoOpcoes(g) {
  const criado = await chamarRpc('app_criar_grupo_opcoes', {
    p_loja_id: g.lojaId ?? null,
    p_produto_id: g.produtoId,
    p_nome: g.nome,
    p_min_select: g.minSelect ?? 0,
    p_max_select: g.maxSelect ?? 1,
    p_obrigatorio: !!g.obrigatorio,
    p_ordem: g.ordem ?? 0,
  })
  return dbParaGrupo(criado)
}
export async function atualizarGrupoOpcoes(id, g) {
  await chamarRpc('app_atualizar_grupo_opcoes', {
    p_grupo_id: id,
    p_nome: g.nome,
    p_min_select: g.minSelect ?? 0,
    p_max_select: g.maxSelect ?? 1,
    p_obrigatorio: !!g.obrigatorio,
    p_ativo: g.ativo !== false,
  })
}
export async function excluirGrupoOpcoes(id) {
  await chamarRpc('app_excluir_grupo_opcoes', { p_grupo_id: id })
}
export async function inserirOpcao(o) {
  const criada = await chamarRpc('app_criar_opcao', {
    p_loja_id: o.lojaId ?? null,
    p_grupo_id: o.grupoId,
    p_nome: o.nome,
    p_descricao: o.descricao || null,
    p_preco_delta: Number(o.precoDelta) || 0,
    p_ordem: o.ordem ?? 0,
  })
  return dbParaOpcao(criada)
}
export async function atualizarOpcao(id, o) {
  await chamarRpc('app_atualizar_opcao', {
    p_opcao_id: id,
    p_nome: o.nome,
    p_descricao: o.descricao || null,
    p_preco_delta: Number(o.precoDelta) || 0,
    p_ativo: o.ativo !== false,
  })
}
export async function excluirOpcao(id) {
  await chamarRpc('app_excluir_opcao', { p_opcao_id: id })
}
// O Realtime direto em tab_grupos_opcoes e tab_opcoes deixou de funcionar na
// migration 124 (RLS deny-all bloqueia o SELECT, então o postgres_changes não
// entrega eventos). Fica só a carga inicial por RPC, sem assinatura: as ações
// de CRUD já atualizam o estado local de quem chama (App.jsx).
export function escutarGruposOpcoes(onMudanca) {
  return cargaInicialSemAssinatura(() => fetchGruposOpcoes(), onMudanca)
}
export function escutarOpcoes(onMudanca) {
  return cargaInicialSemAssinatura(() => fetchOpcoes(), onMudanca)
}

// ════════════════════════════════════════════════════════════
//  Perfis fiscais reutilizáveis (migration 080) — CRUD + Realtime (tolerante)
// ════════════════════════════════════════════════════════════
function dbParaFiscalPerfil(r) {
  return { id: r.id, lojaId: r.loja_id ?? null, nome: r.nome, dados: (r.dados && typeof r.dados === 'object') ? r.dados : {}, ativo: r.ativo !== false }
}
export async function fetchFiscalPerfis(lojaId = null) {
  let q = supabase.from('tab_fiscal_perfis').select('*').order('nome', { ascending: true })
  if (lojaId != null) q = q.eq('loja_id', lojaId)
  const { data, error } = await q
  if (error) return []
  return (data || []).map(dbParaFiscalPerfil)
}
export async function inserirFiscalPerfil(p) {
  const { data, error } = await supabase.from('tab_fiscal_perfis')
    .insert([{ loja_id: p.lojaId ?? null, nome: p.nome, dados: p.dados || {}, ativo: p.ativo !== false }])
    .select().single()
  if (error) throw error
  return dbParaFiscalPerfil(data)
}
export async function atualizarFiscalPerfil(id, campos) {
  const patch = {}
  if (campos.nome !== undefined) patch.nome = campos.nome
  if (campos.dados !== undefined) patch.dados = campos.dados
  if (campos.ativo !== undefined) patch.ativo = campos.ativo
  patch.atualizado_em = new Date().toISOString()
  const { error } = await supabase.from('tab_fiscal_perfis').update(patch).eq('id', id)
  if (error) throw error
}
export async function excluirFiscalPerfil(id) {
  const { error } = await supabase.from('tab_fiscal_perfis').delete().eq('id', id)
  if (error) throw error
}
export function escutarFiscalPerfis(onMudanca) {
  const reload = recarregarSempre(() => fetchFiscalPerfis(), onMudanca)
  return assinarTabela('ch_fiscal_perfis_', 'tab_fiscal_perfis', reload)
}

// ════════════════════════════════════════════════════════════
//  Cadastros fiscais normalizados (migration 081) — Regras de ICMS
//  e NCM. CRUD + Realtime, tolerantes se a 081 não foi aplicada.
//  Relação: Produto → NCM → Regra de ICMS.
// ════════════════════════════════════════════════════════════
const _num = (v) => (v === '' || v == null ? 0 : Number(String(v).replace(',', '.')) || 0)

function dbParaIcms(r) {
  return {
    id: r.id, lojaId: r.loja_id ?? null, nome: r.nome,
    origem: r.origem ?? '', cst: r.cst ?? '', csosn: r.csosn ?? '',
    aliquota: Number(r.aliquota ?? 0), reducaoBase: Number(r.reducao_base ?? 0),
    icmsSt: r.icms_st === true, mva: Number(r.mva ?? 0), fcp: Number(r.fcp ?? 0),
    ufOrigem: r.uf_origem ?? '', ufDestino: r.uf_destino ?? '', ativo: r.ativo !== false,
  }
}
function icmsParaDb(p) {
  return {
    ...(p.lojaId != null ? { loja_id: p.lojaId } : {}),
    nome: p.nome, origem: p.origem || null, cst: p.cst || null, csosn: p.csosn || null,
    aliquota: _num(p.aliquota), reducao_base: _num(p.reducaoBase), icms_st: !!p.icmsSt,
    mva: _num(p.mva), fcp: _num(p.fcp), uf_origem: p.ufOrigem || null, uf_destino: p.ufDestino || null,
    ativo: p.ativo !== false,
  }
}
export async function fetchFiscalIcms(lojaId = null) {
  let q = supabase.from('tab_fiscal_icms').select('*').order('nome', { ascending: true })
  if (lojaId != null) q = q.eq('loja_id', lojaId)
  const { data, error } = await q
  if (error) return []
  return (data || []).map(dbParaIcms)
}
export async function inserirFiscalIcms(p) {
  const { data, error } = await supabase.from('tab_fiscal_icms').insert([icmsParaDb(p)]).select().single()
  if (error) throw error
  return dbParaIcms(data)
}
export async function atualizarFiscalIcms(id, campos) {
  const patch = icmsParaDb(campos); delete patch.loja_id; patch.atualizado_em = new Date().toISOString()
  const { error } = await supabase.from('tab_fiscal_icms').update(patch).eq('id', id)
  if (error) throw error
}
export async function excluirFiscalIcms(id) {
  const { error } = await supabase.from('tab_fiscal_icms').delete().eq('id', id)
  if (error) throw error
}
export function escutarFiscalIcms(onMudanca) {
  const reload = recarregarSempre(() => fetchFiscalIcms(), onMudanca)
  return assinarTabela('ch_fiscal_icms_', 'tab_fiscal_icms', reload)
}

const dbParaNcm = (linha) => ({
  id: linha.id, lojaId: linha.loja_id ?? null, codigo: linha.codigo, descricao: linha.descricao ?? '',
  exTipi: linha.ex_tipi ?? '', unidade: linha.unidade ?? '', cest: linha.cest ?? '',
  tipo: linha.tipo ?? '', // migration 083 (TIPI: alíquota ou "NT")
  icmsId: linha.icms_id ?? null, ativo: linha.ativo !== false,
})
function ncmParaDb(p) {
  return {
    ...(p.lojaId != null ? { loja_id: p.lojaId } : {}),
    codigo: p.codigo, descricao: p.descricao || null, ex_tipi: p.exTipi || null,
    unidade: p.unidade || null, cest: p.cest || null,
    ...(p.tipo !== undefined ? { tipo: p.tipo || null } : {}),
    icms_id: p.icmsId != null ? p.icmsId : null, ativo: p.ativo !== false,
  }
}
// A API corta a resposta em 1.000 linhas (leituraPaginada.js). Lojas que já
// importaram a TIPI mais de uma vez passam disso com facilidade e, sem
// paginar, a lista chegava cortada no meio do catálogo: nenhum NCM do capítulo
// 12 em diante aparecia para vincular a um produto (caso de 2026-11-30, quando
// uma loja com várias importações nunca via o NCM de comida preparada, do
// capítulo 21, no seletor).
// `ids`: traz só esses NCMs (os dos produtos), sem baixar a tabela inteira.
export async function fetchFiscalNcm(lojaId = null, { ids = null, limite = 20000 } = {}) {
  if (ids && !ids.length) return []
  // O desempate por `id` é necessário: há muitos códigos repetidos (EX TIPI) e,
  // ordenando só pelo código, a paginação perdia linhas.
  const montarConsulta = () => {
    const base = supabase.from('tab_fiscal_ncm').select('*').order('codigo', { ascending: true }).order('id', { ascending: true })
    const daLoja = lojaId != null ? base.eq('loja_id', lojaId) : base
    return ids ? daLoja.in('id', ids) : daLoja
  }
  const { data, error } = await lerAte(montarConsulta, limite)
  return error || !data ? [] : data.map(dbParaNcm)
}
export async function inserirFiscalNcm(p) {
  const { data, error } = await supabase.from('tab_fiscal_ncm').insert([ncmParaDb(p)]).select().single()
  if (error) throw error
  return dbParaNcm(data)
}
// Inserção em lote (importação TIPI). Tolerante à coluna `tipo` ausente
// (migration 083 não aplicada) — reenvia sem o campo nesse caso.
export async function inserirFiscalNcmLote(linhas) {
  if (!Array.isArray(linhas) || linhas.length === 0) return []
  const payload = linhas.map(ncmParaDb)
  let { data, error } = await supabase.from('tab_fiscal_ncm').insert(payload).select()
  if (error && ehColunaAusente(error, 'column')) {
    const semTipo = payload.map((p) => { const q = { ...p }; delete q.tipo; return q })
    ;({ data, error } = await supabase.from('tab_fiscal_ncm').insert(semTipo).select())
  }
  if (error) throw error
  return (data || []).map(dbParaNcm)
}
export async function atualizarFiscalNcm(id, campos) {
  const patch = ncmParaDb(campos); delete patch.loja_id; patch.atualizado_em = new Date().toISOString()
  const { error } = await supabase.from('tab_fiscal_ncm').update(patch).eq('id', id)
  if (error) throw error
}
// Operações de NCM em lote (perf) — exclusão e ativar/inativar de vários ids.
export async function excluirFiscalNcmLote(ids) {
  if (!ids?.length) return
  const { error } = await supabase.from('tab_fiscal_ncm').delete().in('id', ids)
  if (error) throw error
}
export async function atualizarFiscalNcmLoteAtivo(ids, ativo) {
  if (!ids?.length) return
  const { error } = await supabase.from('tab_fiscal_ncm').update({ ativo: !!ativo, atualizado_em: new Date().toISOString() }).in('id', ids)
  if (error) throw error
}
export async function excluirFiscalNcm(id) {
  const { error } = await supabase.from('tab_fiscal_ncm').delete().eq('id', id)
  if (error) throw error
}
export function escutarFiscalNcm(onMudanca, lojaId = null, { ids = null } = {}) {
  const reload = recarregarSempre(() => fetchFiscalNcm(lojaId, { ids }), onMudanca)
  // Quem chama acabou de ler a lista, então a 1ª conexão não relê (eram vários
  // MB lidos em dobro). Uma reconexão relê.
  let primeiraConexao = true
  const aoConectar = (situacao) => {
    if (situacao !== 'SUBSCRIBED') return
    if (!primeiraConexao) reload()
    primeiraConexao = false
  }
  return assinarTabela('ch_fiscal_ncm_', 'tab_fiscal_ncm', reload, { aoSubscrever: aoConectar })
}

// ════════════════════════════════════════════════════════════
//  Cadastros fiscais — Fase 2 (migration 082): CFOP, PIS, COFINS,
//  IPI e CEST. Fábrica genérica de CRUD + Realtime (tolerante à 082).
// ════════════════════════════════════════════════════════════
function crudFiscal(tabela, ordemCol, dbPara, paraDb) {
  const fetchAll = async (lojaId = null) => {
    let q = supabase.from(tabela).select('*').order(ordemCol, { ascending: true })
    if (lojaId != null) q = q.eq('loja_id', lojaId)
    const { data, error } = await q
    if (error) return []
    return (data || []).map(dbPara)
  }
  const inserir = async (p) => {
    const { data, error } = await supabase.from(tabela).insert([paraDb(p)]).select().single()
    if (error) throw error
    return dbPara(data)
  }
  const atualizar = async (id, campos) => {
    const patch = paraDb(campos); delete patch.loja_id; patch.atualizado_em = new Date().toISOString()
    const { error } = await supabase.from(tabela).update(patch).eq('id', id)
    if (error) throw error
  }
  const excluir = async (id) => {
    const { error } = await supabase.from(tabela).delete().eq('id', id)
    if (error) throw error
  }
  const escutar = (onMudanca) => {
    const reload = recarregarSempre(() => fetchAll(), onMudanca)
    return assinarTabela('ch_' + tabela + '_', tabela, reload)
  }
  return { fetchAll, inserir, atualizar, excluir, escutar }
}

// CFOP — campos próprios (tipo/operação/finalidade)
const dbParaCfop = (r) => ({ id: r.id, lojaId: r.loja_id ?? null, codigo: r.codigo, descricao: r.descricao ?? '', tipo: r.tipo ?? '', operacao: r.operacao ?? '', finalidade: r.finalidade ?? '', ativo: r.ativo !== false })
const cfopParaDb = (p) => ({ ...(p.lojaId != null ? { loja_id: p.lojaId } : {}), codigo: p.codigo, descricao: p.descricao || null, tipo: p.tipo || null, operacao: p.operacao || null, finalidade: p.finalidade || null, ativo: p.ativo !== false })
const _cfop = crudFiscal('tab_fiscal_cfop', 'codigo', dbParaCfop, cfopParaDb)
export const fetchFiscalCfop = _cfop.fetchAll, inserirFiscalCfop = _cfop.inserir, atualizarFiscalCfop = _cfop.atualizar, excluirFiscalCfop = _cfop.excluir, escutarFiscalCfop = _cfop.escutar

// PIS / COFINS / IPI — mesma estrutura (código, descrição, CST, tipo cálculo, alíquota)
const dbParaTrib = (r) => ({ id: r.id, lojaId: r.loja_id ?? null, codigo: r.codigo ?? '', descricao: r.descricao ?? '', cst: r.cst ?? '', tipoCalculo: r.tipo_calculo ?? '', aliquota: Number(r.aliquota ?? 0), ativo: r.ativo !== false })
const tribParaDb = (p) => ({ ...(p.lojaId != null ? { loja_id: p.lojaId } : {}), codigo: p.codigo || null, descricao: p.descricao, cst: p.cst || null, tipo_calculo: p.tipoCalculo || null, aliquota: _num(p.aliquota), ativo: p.ativo !== false })
const _pis = crudFiscal('tab_fiscal_pis', 'descricao', dbParaTrib, tribParaDb)
export const fetchFiscalPis = _pis.fetchAll, inserirFiscalPis = _pis.inserir, atualizarFiscalPis = _pis.atualizar, excluirFiscalPis = _pis.excluir, escutarFiscalPis = _pis.escutar
const _cofins = crudFiscal('tab_fiscal_cofins', 'descricao', dbParaTrib, tribParaDb)
export const fetchFiscalCofins = _cofins.fetchAll, inserirFiscalCofins = _cofins.inserir, atualizarFiscalCofins = _cofins.atualizar, excluirFiscalCofins = _cofins.excluir, escutarFiscalCofins = _cofins.escutar
const _ipi = crudFiscal('tab_fiscal_ipi', 'descricao', dbParaTrib, tribParaDb)
export const fetchFiscalIpi = _ipi.fetchAll, inserirFiscalIpi = _ipi.inserir, atualizarFiscalIpi = _ipi.atualizar, excluirFiscalIpi = _ipi.excluir, escutarFiscalIpi = _ipi.escutar

// CEST — código + descrição
const dbParaCest = (r) => ({ id: r.id, lojaId: r.loja_id ?? null, codigo: r.codigo, descricao: r.descricao ?? '', ativo: r.ativo !== false })
const cestParaDb = (p) => ({ ...(p.lojaId != null ? { loja_id: p.lojaId } : {}), codigo: p.codigo, descricao: p.descricao || null, ativo: p.ativo !== false })
const _cest = crudFiscal('tab_fiscal_cest', 'codigo', dbParaCest, cestParaDb)
export const fetchFiscalCest = _cest.fetchAll, inserirFiscalCest = _cest.inserir, atualizarFiscalCest = _cest.atualizar, excluirFiscalCest = _cest.excluir, escutarFiscalCest = _cest.escutar

// ════════════════════════════════════════════════════════════
//  CENTRAL FISCAL PRIME (migration 085) — catálogos GLOBAIS de
//  referência, administrados só pelo Super Admin. Independentes de
//  loja (sem loja_id). Fábrica genérica de CRUD + Realtime, tolerante
//  à migration ausente (retorna [] e ignora se a 085 não foi aplicada).
// ════════════════════════════════════════════════════════════
function crudCatalogoGlobal(tabela, ordemCol, dbPara, paraDb) {
  const fetchAll = async () => {
    const { data, error } = await supabase.from(tabela).select('*').order(ordemCol, { ascending: true })
    if (error) return []
    return (data || []).map(dbPara)
  }
  const inserir = async (p) => {
    const linha = paraDb(p)
    if (p.criadoPor != null) linha.criado_por = p.criadoPor
    const { data, error } = await supabase.from(tabela).insert([linha]).select().single()
    if (error) throw error
    return dbPara(data)
  }
  const atualizar = async (id, campos) => {
    const patch = paraDb(campos)
    patch.atualizado_em = new Date().toISOString()
    if (campos.atualizadoPor != null) patch.atualizado_por = campos.atualizadoPor
    const { error } = await supabase.from(tabela).update(patch).eq('id', id)
    if (error) throw error
  }
  const excluir = async (id) => {
    const { error } = await supabase.from(tabela).delete().eq('id', id)
    if (error) throw error
  }
  const escutar = (onMudanca) => {
    const reload = recarregarSempre(() => fetchAll(), onMudanca)
    return assinarTabela('ch_' + tabela + '_', tabela, reload)
  }
  return { fetchAll, inserir, atualizar, excluir, escutar }
}

// Base comum (código + descrição + fonte + observação + ativo)
const catBaseDb = (r) => ({
  id: r.id, codigo: r.codigo ?? '', descricao: r.descricao ?? '',
  fonte: r.fonte ?? '', observacao: r.observacao ?? '', ativo: r.ativo !== false,
  criadoEmISO: r.criado_em ?? null, atualizadoEmISO: r.atualizado_em ?? null,
})
const catBaseParaDb = (p) => ({
  codigo: p.codigo, descricao: p.descricao || null,
  fonte: p.fonte || null, observacao: p.observacao || null, ativo: p.ativo !== false,
})

// NCM global — campos próprios (unidade, ex_tipi, tipo/TIPI, CEST sugerido)
const dbParaCatNcm = (r) => ({ ...catBaseDb(r), unidade: r.unidade ?? '', exTipi: r.ex_tipi ?? '', tipo: r.tipo ?? '', cestSugerido: r.cest_sugerido ?? '' })
const catNcmParaDb = (p) => ({ ...catBaseParaDb(p), unidade: p.unidade || null, ex_tipi: p.exTipi || null, tipo: p.tipo || null, cest_sugerido: p.cestSugerido || null })
const _catNcm = crudCatalogoGlobal('fiscal_catalogo_ncm', 'codigo', dbParaCatNcm, catNcmParaDb)
export const fetchCatNcm = _catNcm.fetchAll, inserirCatNcm = _catNcm.inserir, atualizarCatNcm = _catNcm.atualizar, excluirCatNcm = _catNcm.excluir, escutarCatNcm = _catNcm.escutar

// CEST global — + NCM de referência e segmento
const dbParaCatCest = (r) => ({ ...catBaseDb(r), ncmRef: r.ncm_ref ?? '', segmento: r.segmento ?? '' })
const catCestParaDb = (p) => ({ ...catBaseParaDb(p), ncm_ref: p.ncmRef || null, segmento: p.segmento || null })
const _catCest = crudCatalogoGlobal('fiscal_catalogo_cest', 'codigo', dbParaCatCest, catCestParaDb)
export const fetchCatCest = _catCest.fetchAll, inserirCatCest = _catCest.inserir, atualizarCatCest = _catCest.atualizar, excluirCatCest = _catCest.excluir, escutarCatCest = _catCest.escutar

// CFOP global — + tipo/operação/finalidade
const dbParaCatCfop = (r) => ({ ...catBaseDb(r), tipo: r.tipo ?? '', operacao: r.operacao ?? '', finalidade: r.finalidade ?? '' })
const catCfopParaDb = (p) => ({ ...catBaseParaDb(p), tipo: p.tipo || null, operacao: p.operacao || null, finalidade: p.finalidade || null })
const _catCfop = crudCatalogoGlobal('fiscal_catalogo_cfop', 'codigo', dbParaCatCfop, catCfopParaDb)
export const fetchCatCfop = _catCfop.fetchAll, inserirCatCfop = _catCfop.inserir, atualizarCatCfop = _catCfop.atualizar, excluirCatCfop = _catCfop.excluir, escutarCatCfop = _catCfop.escutar

// CST ICMS / CSOSN / CST PIS / CST COFINS — só base (código + descrição)
const _catCstIcms = crudCatalogoGlobal('fiscal_catalogo_cst_icms', 'codigo', catBaseDb, catBaseParaDb)
export const fetchCatCstIcms = _catCstIcms.fetchAll, inserirCatCstIcms = _catCstIcms.inserir, atualizarCatCstIcms = _catCstIcms.atualizar, excluirCatCstIcms = _catCstIcms.excluir, escutarCatCstIcms = _catCstIcms.escutar
const _catCsosn = crudCatalogoGlobal('fiscal_catalogo_csosn', 'codigo', catBaseDb, catBaseParaDb)
export const fetchCatCsosn = _catCsosn.fetchAll, inserirCatCsosn = _catCsosn.inserir, atualizarCatCsosn = _catCsosn.atualizar, excluirCatCsosn = _catCsosn.excluir, escutarCatCsosn = _catCsosn.escutar
const _catCstPis = crudCatalogoGlobal('fiscal_catalogo_cst_pis', 'codigo', catBaseDb, catBaseParaDb)
export const fetchCatCstPis = _catCstPis.fetchAll, inserirCatCstPis = _catCstPis.inserir, atualizarCatCstPis = _catCstPis.atualizar, excluirCatCstPis = _catCstPis.excluir, escutarCatCstPis = _catCstPis.escutar
const _catCstCofins = crudCatalogoGlobal('fiscal_catalogo_cst_cofins', 'codigo', catBaseDb, catBaseParaDb)
export const fetchCatCstCofins = _catCstCofins.fetchAll, inserirCatCstCofins = _catCstCofins.inserir, atualizarCatCstCofins = _catCstCofins.atualizar, excluirCatCstCofins = _catCstCofins.excluir, escutarCatCstCofins = _catCstCofins.escutar

// ════════════════════════════════════════════════════════════
//  CENTRAL FISCAL PRIME — REGRAS FISCAIS + VERSÃO (migration 086)
//  Regra = cabeçalho (identidade) + versões. Cada versão traz o contexto
//  da operação, os tributos, a vigência e o status. Publicar uma versão
//  substitui a anterior (nunca sobrescreve). Globais, escrita só super.
// ════════════════════════════════════════════════════════════
function dbParaRegra(r) {
  return {
    id: r.id, nome: r.nome, descricao: r.descricao ?? '', segmento: r.segmento ?? '',
    regime: r.regime ?? '', versaoAtual: r.versao_atual ?? null, status: r.status ?? 'rascunho',
    fonte: r.fonte ?? '', ativo: r.ativo !== false, criadoEmISO: r.criado_em ?? null,
  }
}
function regraParaDb(p) {
  return {
    nome: p.nome, descricao: p.descricao || null, segmento: p.segmento || null,
    regime: p.regime || null, fonte: p.fonte || null, ativo: p.ativo !== false,
  }
}
function dbParaRegraVersao(r) {
  return {
    id: r.id, regraId: r.regra_id, versao: r.versao ?? 1, status: r.status ?? 'rascunho',
    tipoOperacao: r.tipo_operacao ?? '', modeloDocumento: r.modelo_documento ?? '',
    ufOrigem: r.uf_origem ?? '', ufDestino: r.uf_destino ?? '', ambito: r.ambito ?? '',
    consumidorFinal: r.consumidor_final === true, contribuinteIcms: r.contribuinte_icms === true,
    ncmCodigo: r.ncm_codigo ?? '', cestCodigo: r.cest_codigo ?? '', cfopCodigo: r.cfop_codigo ?? '',
    cstIcms: r.cst_icms ?? '', csosn: r.csosn ?? '',
    icmsAliquota: Number(r.icms_aliquota ?? 0), icmsReducao: Number(r.icms_reducao ?? 0),
    fcpAliquota: Number(r.fcp_aliquota ?? 0), icmsSt: r.icms_st === true, mva: Number(r.mva ?? 0),
    cstPis: r.cst_pis ?? '', pisAliquota: Number(r.pis_aliquota ?? 0),
    cstCofins: r.cst_cofins ?? '', cofinsAliquota: Number(r.cofins_aliquota ?? 0),
    ipiCst: r.ipi_cst ?? '', ipiAliquota: Number(r.ipi_aliquota ?? 0),
    ibsAliquota: Number(r.ibs_aliquota ?? 0), cbsAliquota: Number(r.cbs_aliquota ?? 0),
    impostoSeletivo: Number(r.imposto_seletivo ?? 0), beneficioCbenef: r.beneficio_cbenef ?? '',
    observacao: r.observacao ?? '', vigenciaInicio: r.vigencia_inicio ?? '', vigenciaFim: r.vigencia_fim ?? '',
    fonte: r.fonte ?? '', fonteReferencia: r.fonte_referencia ?? '',
    criadoEmISO: r.criado_em ?? null, publicadoEmISO: r.publicado_em ?? null,
  }
}
function _n2(v) { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0 }
function versaoParaDb(p) {
  return {
    tipo_operacao: p.tipoOperacao || null, modelo_documento: p.modeloDocumento || null,
    uf_origem: p.ufOrigem || null, uf_destino: p.ufDestino || null, ambito: p.ambito || null,
    consumidor_final: !!p.consumidorFinal, contribuinte_icms: !!p.contribuinteIcms,
    ncm_codigo: p.ncmCodigo || null, cest_codigo: p.cestCodigo || null, cfop_codigo: p.cfopCodigo || null,
    cst_icms: p.cstIcms || null, csosn: p.csosn || null,
    icms_aliquota: _n2(p.icmsAliquota), icms_reducao: _n2(p.icmsReducao), fcp_aliquota: _n2(p.fcpAliquota),
    icms_st: !!p.icmsSt, mva: _n2(p.mva),
    cst_pis: p.cstPis || null, pis_aliquota: _n2(p.pisAliquota),
    cst_cofins: p.cstCofins || null, cofins_aliquota: _n2(p.cofinsAliquota),
    ipi_cst: p.ipiCst || null, ipi_aliquota: _n2(p.ipiAliquota),
    ibs_aliquota: _n2(p.ibsAliquota), cbs_aliquota: _n2(p.cbsAliquota), imposto_seletivo: _n2(p.impostoSeletivo),
    beneficio_cbenef: p.beneficioCbenef || null, observacao: p.observacao || null,
    vigencia_inicio: p.vigenciaInicio || null, vigencia_fim: p.vigenciaFim || null,
    fonte: p.fonte || null, fonte_referencia: p.fonteReferencia || null,
  }
}

export async function fetchFiscalRegras() {
  const { data, error } = await supabase.from('fiscal_regra').select('*').order('nome', { ascending: true })
  if (error) return []
  return (data || []).map(dbParaRegra)
}
export async function fetchFiscalRegraVersoes() {
  const { data, error } = await supabase.from('fiscal_regra_versao').select('*').order('versao', { ascending: true })
  if (error) return []
  return (data || []).map(dbParaRegraVersao)
}
// Cria a regra + a versão 1 (rascunho). Retorna { regra, versao }.
export async function inserirFiscalRegra(regra, versaoInicial = {}) {
  const linha = regraParaDb(regra); if (regra.criadoPor != null) linha.criado_por = regra.criadoPor
  const { data: r, error } = await supabase.from('fiscal_regra').insert([linha]).select().single()
  if (error) throw error
  const v = versaoParaDb(versaoInicial); v.regra_id = r.id; v.versao = 1; v.status = 'rascunho'
  if (regra.criadoPor != null) v.criado_por = regra.criadoPor
  const { data: vr, error: e2 } = await supabase.from('fiscal_regra_versao').insert([v]).select().single()
  if (e2) throw e2
  return { regra: dbParaRegra(r), versao: dbParaRegraVersao(vr) }
}
export async function atualizarFiscalRegra(id, campos) {
  const patch = regraParaDb(campos); patch.atualizado_em = new Date().toISOString()
  if (campos.atualizadoPor != null) patch.atualizado_por = campos.atualizadoPor
  const { error } = await supabase.from('fiscal_regra').update(patch).eq('id', id)
  if (error) throw error
}
// Atualiza uma versão em RASCUNHO (guardado no front: publicadas não editam).
export async function atualizarFiscalRegraVersao(id, campos) {
  const { error } = await supabase.from('fiscal_regra_versao').update(versaoParaDb(campos)).eq('id', id)
  if (error) throw error
}
// Publica uma versão: marca a publicada anterior como "substituida", esta como
// "publicada" e atualiza o cabeçalho (versao_atual + status). Sem RPC → sequência.
export async function publicarFiscalRegraVersao({ regraId, versaoId, versao, usuarioId = null }) {
  await supabase.from('fiscal_regra_versao').update({ status: 'substituida' })
    .eq('regra_id', regraId).eq('status', 'publicada')
  const { error } = await supabase.from('fiscal_regra_versao')
    .update({ status: 'publicada', publicado_em: new Date().toISOString(), ...(usuarioId != null ? { publicado_por: usuarioId } : {}) })
    .eq('id', versaoId)
  if (error) throw error
  await supabase.from('fiscal_regra').update({ versao_atual: versao, status: 'publicada', atualizado_em: new Date().toISOString() }).eq('id', regraId)
}
// Nova versão: clona a versão base num novo rascunho (versao = max+1).
export async function novaVersaoFiscalRegra({ regraId, base, usuarioId = null }) {
  const { data: existentes } = await supabase.from('fiscal_regra_versao').select('versao').eq('regra_id', regraId)
  const prox = (existentes || []).reduce((m, x) => Math.max(m, x.versao || 0), 0) + 1
  const v = versaoParaDb(base); v.regra_id = regraId; v.versao = prox; v.status = 'rascunho'
  if (usuarioId != null) v.criado_por = usuarioId
  const { data: vr, error } = await supabase.from('fiscal_regra_versao').insert([v]).select().single()
  if (error) throw error
  // Só volta a regra para "rascunho" se ela nunca teve versão publicada: com uma
  // publicada, as lojas continuam vendo (e importando) essa versão na Biblioteca
  // enquanto o novo rascunho é preparado.
  const temPublicada = await supabase.from('fiscal_regra_versao').select('id').eq('regra_id', regraId).eq('status', 'publicada').limit(1)
  const patch = { atualizado_em: new Date().toISOString() }
  if (!(temPublicada.data || []).length) patch.status = 'rascunho'
  await supabase.from('fiscal_regra').update(patch).eq('id', regraId)
  return dbParaRegraVersao(vr)
}
export async function inativarFiscalRegra(regraId, inativa = true) {
  const st = inativa ? 'inativa' : 'rascunho'
  await supabase.from('fiscal_regra').update({ status: st, ativo: !inativa, atualizado_em: new Date().toISOString() }).eq('id', regraId)
  if (inativa) await supabase.from('fiscal_regra_versao').update({ status: 'inativa' }).eq('regra_id', regraId).neq('status', 'substituida')
}
export async function excluirFiscalRegra(regraId) {
  const { error } = await supabase.from('fiscal_regra').delete().eq('id', regraId)
  if (error) throw error
}
export function escutarFiscalRegras(onMudanca) {
  const reload = recarregarSempre(() => fetchFiscalRegras(), onMudanca)
  return assinarTabela('ch_fiscal_regra_', 'fiscal_regra', reload)
}
export function escutarFiscalRegraVersoes(onMudanca) {
  const reload = recarregarSempre(() => fetchFiscalRegraVersoes(), onMudanca)
  return assinarTabela('ch_fiscal_regra_versao_', 'fiscal_regra_versao', reload)
}

// ─── CENTRAL FISCAL PRIME: CONFIG FISCAL DA LOJA (migration 087) ───
//  Cópia PRÓPRIA da loja de uma regra publicada. Guarda a origem
//  (regra_global_id + versao_importada) para avisar sobre versões novas.
//  Só é editável localmente (loja_id) e nunca afeta a Central nem outra loja.
// Parâmetros tributários + contexto da operação (compartilhados com a versão
// global, mas SEM os campos fonte/fonte_referencia — a cópia da loja não tem).
function lojaTributosParaDb(p) {
  return {
    tipo_operacao: p.tipoOperacao || null, modelo_documento: p.modeloDocumento || null,
    uf_origem: p.ufOrigem || null, uf_destino: p.ufDestino || null, ambito: p.ambito || null,
    consumidor_final: !!p.consumidorFinal, contribuinte_icms: !!p.contribuinteIcms,
    ncm_codigo: p.ncmCodigo || null, cest_codigo: p.cestCodigo || null, cfop_codigo: p.cfopCodigo || null,
    cst_icms: p.cstIcms || null, csosn: p.csosn || null,
    icms_aliquota: _n2(p.icmsAliquota), icms_reducao: _n2(p.icmsReducao), fcp_aliquota: _n2(p.fcpAliquota),
    icms_st: !!p.icmsSt, mva: _n2(p.mva),
    cst_pis: p.cstPis || null, pis_aliquota: _n2(p.pisAliquota),
    cst_cofins: p.cstCofins || null, cofins_aliquota: _n2(p.cofinsAliquota),
    ipi_cst: p.ipiCst || null, ipi_aliquota: _n2(p.ipiAliquota),
    ibs_aliquota: _n2(p.ibsAliquota), cbs_aliquota: _n2(p.cbsAliquota), imposto_seletivo: _n2(p.impostoSeletivo),
    beneficio_cbenef: p.beneficioCbenef || null, observacao: p.observacao || null,
    vigencia_inicio: p.vigenciaInicio || null, vigencia_fim: p.vigenciaFim || null,
  }
}
function dbParaLojaRegra(r) {
  return {
    id: r.id, lojaId: r.loja_id ?? null, regraGlobalId: r.regra_global_id ?? null,
    regraNome: r.regra_nome ?? '', versaoImportada: r.versao_importada ?? null,
    ultimaVersaoChecada: r.ultima_versao_checada ?? null, customizada: r.customizada === true,
    tipoOperacao: r.tipo_operacao ?? '', modeloDocumento: r.modelo_documento ?? '',
    ufOrigem: r.uf_origem ?? '', ufDestino: r.uf_destino ?? '', ambito: r.ambito ?? '',
    consumidorFinal: r.consumidor_final === true, contribuinteIcms: r.contribuinte_icms === true,
    ncmCodigo: r.ncm_codigo ?? '', cestCodigo: r.cest_codigo ?? '', cfopCodigo: r.cfop_codigo ?? '',
    cstIcms: r.cst_icms ?? '', csosn: r.csosn ?? '',
    icmsAliquota: Number(r.icms_aliquota ?? 0), icmsReducao: Number(r.icms_reducao ?? 0),
    fcpAliquota: Number(r.fcp_aliquota ?? 0), icmsSt: r.icms_st === true, mva: Number(r.mva ?? 0),
    cstPis: r.cst_pis ?? '', pisAliquota: Number(r.pis_aliquota ?? 0),
    cstCofins: r.cst_cofins ?? '', cofinsAliquota: Number(r.cofins_aliquota ?? 0),
    ipiCst: r.ipi_cst ?? '', ipiAliquota: Number(r.ipi_aliquota ?? 0),
    ibsAliquota: Number(r.ibs_aliquota ?? 0), cbsAliquota: Number(r.cbs_aliquota ?? 0),
    impostoSeletivo: Number(r.imposto_seletivo ?? 0), beneficioCbenef: r.beneficio_cbenef ?? '',
    observacao: r.observacao ?? '', vigenciaInicio: r.vigencia_inicio ?? '', vigenciaFim: r.vigencia_fim ?? '',
    ativo: r.ativo !== false, importadoEmISO: r.importado_em ?? null,
  }
}
export async function fetchLojaFiscalRegras(lojaId = null) {
  let q = supabase.from('loja_fiscal_regra').select('*').order('importado_em', { ascending: false })
  if (lojaId != null) q = q.eq('loja_id', lojaId)
  const { data, error } = await q
  if (error) return []
  return (data || []).map(dbParaLojaRegra)
}
// Importa uma versão publicada da Central → cria a cópia própria da loja.
export async function importarLojaFiscalRegra({ lojaId, regraGlobalId, regraNome, versao, snapshot }) {
  const linha = {
    ...lojaTributosParaDb(snapshot || {}),
    loja_id: lojaId, regra_global_id: regraGlobalId, regra_nome: regraNome || null,
    versao_importada: versao ?? null, ultima_versao_checada: versao ?? null, customizada: false,
  }
  const { data, error } = await supabase.from('loja_fiscal_regra').insert([linha]).select().single()
  if (error) throw error
  return dbParaLojaRegra(data)
}
// Edição LOCAL da cópia da loja (marca customizada=true).
export async function atualizarLojaFiscalRegra(id, campos) {
  const patch = { ...lojaTributosParaDb(campos), customizada: true, atualizado_em: new Date().toISOString() }
  const { error } = await supabase.from('loja_fiscal_regra').update(patch).eq('id', id)
  if (error) throw error
}
// Aceita a nova versão da Central: sobrescreve o snapshot e zera "customizada".
export async function aplicarVersaoLojaFiscalRegra(id, { versao, snapshot }) {
  const patch = {
    ...lojaTributosParaDb(snapshot || {}),
    versao_importada: versao ?? null, ultima_versao_checada: versao ?? null,
    customizada: false, atualizado_em: new Date().toISOString(),
  }
  const { error } = await supabase.from('loja_fiscal_regra').update(patch).eq('id', id)
  if (error) throw error
}
// Manter/ignorar: só registra que a loja avaliou a versão (sem alterar dados).
export async function marcarChecadaLojaFiscalRegra(id, versao) {
  const { error } = await supabase.from('loja_fiscal_regra').update({ ultima_versao_checada: versao ?? null }).eq('id', id)
  if (error) throw error
}
export async function excluirLojaFiscalRegra(id) {
  const { error } = await supabase.from('loja_fiscal_regra').delete().eq('id', id)
  if (error) throw error
}
export function escutarLojaFiscalRegras(onMudanca, lojaId = null) {
  const reload = recarregarSempre(() => fetchLojaFiscalRegras(lojaId), onMudanca)
  return assinarTabela('ch_loja_fiscal_regra_', 'loja_fiscal_regra', reload)
}

// ════════════════════════════════════════════════════════════
//  CENTRAL FISCAL PRIME — TEMPLATES POR SEGMENTO (migration 104)
//  Agrupam regras da Central por segmento/UF/regime. A loja recebe
//  sugestões compatíveis (referência, não enquadramento automático).
//  Globais, escrita só super admin.
// ════════════════════════════════════════════════════════════
const dbParaTemplate = (r) => ({
  id: r.id, nome: r.nome, segmento: r.segmento ?? '', regime: r.regime ?? '', uf: r.uf ?? '',
  descricao: r.descricao ?? '', fonte: r.fonte ?? '', ativo: r.ativo !== false, criadoEmISO: r.criado_em ?? null,
})
const templateParaDb = (p) => ({
  nome: p.nome, segmento: p.segmento || null, regime: p.regime || null, uf: p.uf || null,
  descricao: p.descricao || null, fonte: p.fonte || null, ativo: p.ativo !== false,
})
export async function fetchFiscalTemplates() {
  const { data, error } = await supabase.from('fiscal_template').select('*').order('nome', { ascending: true })
  if (error) return []
  return (data || []).map(dbParaTemplate)
}
export async function fetchFiscalTemplateRegras() {
  const { data, error } = await supabase.from('fiscal_template_regra').select('*').order('ordem', { ascending: true })
  if (error) return []
  return (data || []).map((r) => ({ id: r.id, templateId: r.template_id, regraId: r.regra_id, ordem: r.ordem ?? 0 }))
}
export async function inserirFiscalTemplate(p) {
  const linha = templateParaDb(p); if (p.criadoPor != null) linha.criado_por = p.criadoPor
  const { data, error } = await supabase.from('fiscal_template').insert([linha]).select().single()
  if (error) throw error
  return dbParaTemplate(data)
}
export async function atualizarFiscalTemplate(id, campos) {
  const patch = templateParaDb(campos); patch.atualizado_em = new Date().toISOString()
  if (campos.atualizadoPor != null) patch.atualizado_por = campos.atualizadoPor
  const { error } = await supabase.from('fiscal_template').update(patch).eq('id', id)
  if (error) throw error
}
export async function excluirFiscalTemplate(id) {
  const { error } = await supabase.from('fiscal_template').delete().eq('id', id)
  if (error) throw error
}
export async function adicionarRegraTemplate(templateId, regraId, ordem = 0) {
  const { error } = await supabase.from('fiscal_template_regra').insert([{ template_id: templateId, regra_id: regraId, ordem }])
  if (error && !/duplicate|unique/i.test(error.message || '')) throw error
}
export async function removerRegraTemplate(vinculoId) {
  const { error } = await supabase.from('fiscal_template_regra').delete().eq('id', vinculoId)
  if (error) throw error
}
export function escutarFiscalTemplates(onMudanca) {
  const reload = recarregarSempre(() => fetchFiscalTemplates(), onMudanca)
  return assinarTabela('ch_fiscal_template_', 'fiscal_template', reload)
}
export function escutarFiscalTemplateRegras(onMudanca) {
  const reload = recarregarSempre(() => fetchFiscalTemplateRegras(), onMudanca)
  return assinarTabela('ch_fiscal_template_regra_', 'fiscal_template_regra', reload)
}

// ════════════════════════════════════════════════════════════
//  Setores de cozinha (migration 041) — CRUD + Realtime (tolerante)
// ════════════════════════════════════════════════════════════
const CAMPOS_SETOR = [
  ['id', 'id', conv.cru],
  ['lojaId', 'loja_id', conv.cru],
  ['nome', 'nome', conv.cru],
  ['descricao', 'descricao', conv.ou('')],
  ['ordem', 'ordem', conv.ou(0)],
  ['ativo', 'ativo', conv.naoFalso],
  ['impressoraId', 'impressora_id', conv.ouNulo], // migration 421
  ['impressoraNome', 'impressora_nome', conv.ou('')],
  ['impressoraDestino', 'impressora_destino', conv.ou('')],
  ['impressaoAuto', 'impressao_auto', conv.naoFalso],
]
const dbParaSetor = (r) => doBanco(r, CAMPOS_SETOR)
// Versão reduzida para o cardápio público (sem dados de impressão).
const CAMPOS_SETOR_PUBLICO = [
  ['id', 'id', conv.cru],
  ['lojaId', 'loja_id', conv.cru],
  ['nome', 'nome', conv.cru],
  ['ordem', 'ordem', conv.ou(0)],
  ['ativo', 'ativo', conv.naoFalso],
]
export async function fetchSetoresCozinha(lojaId = null) {
  const RPC = 'app_listar_setores_cozinha'
  const consultaBase = () => supabase.from('tab_setores_cozinha').select('*').order('ordem', { ascending: true })
  const lerTodos = async () => (await resolverConsulta(consultaBase())) || []
  // Sem loja: RPC 097 (security definer), com o SELECT como contingência.
  if (lojaId === null || lojaId === undefined) {
    return tentarOuPadrao(async () => (await lerRpcOuSelect(RPC, lerTodos)).map(dbParaSetor), [])
  }
  const { data, error } = await consultaBase().eq('loja_id', lojaId)
  if (!error && data) return data.map(dbParaSetor)
  // Contingência: a RPC traz tudo e o filtro por loja é feito aqui.
  const ehDaLoja = (linha) => linha.loja_id == null || Number(linha.loja_id) === Number(lojaId)
  return tentarOuPadrao(async () => (await lerRpcOuSelect(RPC, async () => [])).filter(ehDaLoja).map(dbParaSetor), [])
}
// Leitura pública REDUZIDA dos setores (migration 119, pub_setores_publico):
// id, lojaId, nome, ordem e ativo, SEM nenhum dado técnico de impressão. Só o
// cardápio público (CardapioPublico.jsx) a usa; o admin e a equipe seguem em
// fetchSetoresCozinha() (app_listar_setores_cozinha, autenticada). Tolerante:
// se a RPC ainda não existe neste banco, devolve [] sem quebrar a tela.
async function rpcSetoresPublico(lojaId) {
  return tentarOuPadrao(async () => {
    const resposta = await supabase.rpc('pub_setores_publico', { p_loja_id: lojaId ?? null })
    if (resposta.error || !resposta.data) return []
    return resposta.data.map((linha) => doBanco(linha, CAMPOS_SETOR_PUBLICO))
  }, [])
}
const CAMPOS_SETOR_DB = [
  ['lojaId', 'loja_id', conv.ouNulo],
  ['nome', 'nome', conv.cru],
  ['descricao', 'descricao', conv.seVazio(null)],
  ['ordem', 'ordem', conv.ou(0)],
  ['ativo', 'ativo', conv.naoFalso],
  ['impressoraNome', 'impressora_nome', (v, s) => v || s.nome || null],
  ['impressoraDestino', 'impressora_destino', conv.seVazio(null)],
  ['impressaoAuto', 'impressao_auto', conv.naoFalso],
]
export async function inserirSetorCozinha(s) {
  // Só envia a impressora escolhida: sem ela, o cadastro funciona também em banco sem a migration 421.
  const linha = { ...paraBanco(s, CAMPOS_SETOR_DB), ...(s.impressoraId ? { impressora_id: s.impressoraId } : {}) }
  const { data, error } = await supabase.from('tab_setores_cozinha').insert([linha]).select().single()
  if (error) throw error
  return dbParaSetor(data)
}
// Atualização PARCIAL: só toca nos campos enviados (evita zerar descricao/ordem
// ao alternar apenas o "ativo", por exemplo).
const REGRAS_SETOR = [
  ['nome', 'nome', (v) => v],
  ['descricao', 'descricao', (v) => v || null],
  ['ativo', 'ativo', (v) => v !== false],
  ['ordem', 'ordem', (v) => v ?? 0],
  ['impressoraId', 'impressora_id', (v) => v || null],
  ['impressoraNome', 'impressora_nome', (v) => v || null],
  ['impressoraDestino', 'impressora_destino', (v) => v || null],
  ['impressaoAuto', 'impressao_auto', (v) => v !== false],
]
export async function atualizarSetorCozinha(id, s) {
  const campos = patchParcial(s, REGRAS_SETOR, { atualizado_em: new Date().toISOString() })
  await atualizarLinha('tab_setores_cozinha', id, campos)
}
export async function excluirSetorCozinha(id) {
  await excluirLinha('tab_setores_cozinha', id)
}
export function escutarSetoresCozinha(onMudanca) {
  const reload = recarregarSemZerar(fetchSetoresCozinha, onMudanca)
  return assinarTabela('ch_setores_', 'tab_setores_cozinha', reload)
}

// ─── tab_impressoras: impressoras do setor (migration 078) ───
//  Diz ao app onde está o driver: local, em rede ou compartilhado.
const TIPOS_IMPRESSORA = ['local', 'rede', 'compartilhada']
const tipoImpressora = (t) => (TIPOS_IMPRESSORA.includes(t) ? t : 'local')
// Marcações de impressão automática [chave no app, coluna]: documentos
// fiscais e venda balcão (migration 241) e comprovante de pagamento de
// mesa/comanda (migration 270). No máximo uma impressora ativa por loja com
// cada marcação (índice único parcial no banco).
const FLAGS_IMPRESSORA = [
  ['imprimeNfce', 'imprime_nfce'],
  ['imprimeNfe', 'imprime_nfe'],
  ['imprimeVendaBalcao', 'imprime_venda_balcao'],
  ['imprimeComprovante', 'imprime_comprovante'],
]
const CAMPOS_IMPRESSORA = [
  ['id', 'id', conv.cru],
  ['lojaId', 'loja_id', conv.ouNulo],
  ['nome', 'nome', conv.cru],
  ['destino', 'destino', conv.ou('')],
  ['tipo', 'tipo', tipoImpressora],
  ['observacao', 'observacao', conv.ou('')],
  ['impressaoAuto', 'impressao_auto', conv.naoFalso],
  ['ativo', 'ativo', conv.naoFalso],
  ['ordem', 'ordem', conv.ou(0)],
  ...FLAGS_IMPRESSORA.map(([chave, coluna]) => [chave, coluna, conv.ehTrue]),
]
const dbParaImpressora = (r) => doBanco(r, CAMPOS_IMPRESSORA)
async function fetchImpressoras(lojaId = null) {
  let busca = supabase.from('tab_impressoras').select('*').order('ordem', { ascending: true }).order('nome', { ascending: true })
  if (lojaId != null) busca = busca.eq('loja_id', lojaId)
  const { data, error } = await busca
  if (error && !ehTabelaAusente(error)) throw error
  return error ? [] : (data || []).map(dbParaImpressora)
}
// Conversões do app para o banco; servem ao cadastro e à atualização parcial.
const REGRAS_IMPRESSORA = [
  ['nome', 'nome', (v) => String(v || '').trim()],
  ['destino', 'destino', (v) => String(v || '').trim()],
  ['tipo', 'tipo', tipoImpressora],
  ['observacao', 'observacao', conv.seVazio(null)],
  ['impressaoAuto', 'impressao_auto', conv.naoFalso],
  ['ativo', 'ativo', conv.naoFalso],
  ['ordem', 'ordem', conv.ou(0)],
  ...FLAGS_IMPRESSORA.map(([chave, coluna]) => [chave, coluna, conv.ehTrue]),
]
async function inserirImpressora(i) {
  const linha = { loja_id: i.lojaId ?? null, ...paraBanco(i, REGRAS_IMPRESSORA) }
  return dbParaImpressora(await inserirUm('tab_impressoras', linha))
}
async function atualizarImpressora(id, i = {}) {
  const campos = patchParcial(i, REGRAS_IMPRESSORA, { atualizado_em: new Date().toISOString() })
  await atualizarLinha('tab_impressoras', id, campos)
}
async function excluirImpressora(id) {
  await excluirLinha('tab_impressoras', id)
}
function escutarImpressoras(onMudanca, lojaId = null) {
  const reload = recarregarSempre(() => fetchImpressoras(lojaId), onMudanca)
  return assinarTabela('ch_impressoras_', 'tab_impressoras', reload)
}

// ════════════════════════════════════════════════════════════
//  Fechamento de Caixa (migration 042) — sessão + movimentações
//  Tolerante: null/[] quando as tabelas ainda não existem.
// ════════════════════════════════════════════════════════════
function dbParaCaixa(linha) {
  return { id: linha.id, lojaId: linha.loja_id, abertoPor: linha.aberto_por, fechadoPor: linha.fechado_por,
    valorAbertura: Number(linha.valor_abertura) || 0,
    valorFechamento: conv.numeroOuNulo(linha.valor_fechamento),
    valorEsperado: conv.numeroOuNulo(linha.valor_esperado),
    diferenca: conv.numeroOuNulo(linha.diferenca),
    status: linha.status ?? 'aberto', abertoEmISO: linha.aberto_em, fechadoEmISO: linha.fechado_em, observacoes: linha.observacoes,
    // Operador de caixa (migration 266): a pessoa que operou, distinta do usuário do painel.
    pdvId: linha.pdv_id ?? null,
    operadorAberturaId: linha.operador_abertura_id ?? null, operadorFechamentoId: linha.operador_fechamento_id ?? null,
    // Conferência cega por finalizadora no fechamento (migration 277): {"Dinheiro": 540, "Pix": 2380.4, ...}.
    valoresInformados: linha.valores_informados ?? null,
    // Conferência da tesouraria (migration 278); ver Relatório de Fechamento F12.
    codigoConferencia: linha.codigo_conferencia ?? null,
    tesourariaStatus: linha.tesouraria_status ?? 'pendente',
    tesourariaConferidoPor: linha.tesouraria_conferido_por ?? null,
    tesourariaConferidoEmISO: linha.tesouraria_conferido_em ?? null,
    proximoFundoTroco: conv.numeroOuNulo(linha.proximo_fundo_troco) }
}

// ─── tab_operadores_caixa: operador de caixa (migration 266) ───
//  Nome + código curto, distinto do usuário administrativo (tab_usuarios).
const COLUNAS_OPERADOR_CAIXA = 'id,loja_id,nome,codigo,ativo,criado_em,tem_senha'
function mapOperadorCaixa(linha) {
  return { id: linha.id, lojaId: linha.loja_id, nome: linha.nome, codigo: linha.codigo, ativo: linha.ativo !== false, criadoEm: linha.criado_em, temSenha: linha.tem_senha === true }
}
async function fetchOperadoresCaixa(lojaId = null) {
  // Colunas explícitas: senha_hash/senha_nova nunca são legíveis (migration 360).
  let busca = supabase.from('tab_operadores_caixa').select(COLUNAS_OPERADOR_CAIXA).order('nome', { ascending: true })
  if (lojaId != null) busca = busca.eq('loja_id', lojaId)
  const { data, error } = await busca
  if (error) return []
  return (data || []).map(mapOperadorCaixa)
}
// senha: vai numa coluna transitória; o banco grava só o hash bcrypt (migration 360).
async function inserirOperadorCaixa({ lojaId, nome, codigo, senha }) {
  const linha = { loja_id: lojaId, nome: String(nome || '').trim(), codigo: String(codigo || '').trim(), senha_nova: senha ? String(senha) : null }
  const { data, error } = await supabase.from('tab_operadores_caixa').insert([linha]).select(COLUNAS_OPERADOR_CAIXA).single()
  if (error) throw error
  return mapOperadorCaixa(data)
}
async function atualizarOperadorCaixa(id, { nome, codigo, ativo, senha }) {
  const patch = {}
  if (nome !== undefined) patch.nome = String(nome || '').trim()
  if (codigo !== undefined) patch.codigo = String(codigo || '').trim()
  if (ativo !== undefined) patch.ativo = !!ativo
  if (senha) patch.senha_nova = String(senha)
  const { data, error } = await supabase.from('tab_operadores_caixa').update(patch).eq('id', id).select(COLUNAS_OPERADOR_CAIXA).single()
  if (error) throw error
  return mapOperadorCaixa(data)
}
async function excluirOperadorCaixa(id) {
  await excluirLinha('tab_operadores_caixa', id)
}
// ════════════════════════════════════════════════════════════
//  Controle financeiro do caixa por loja + cadastro de PDV (migration 360)
//  politica = null → loja ainda não definiu (comportamento legado, nada é exigido).
// ════════════════════════════════════════════════════════════
export async function fetchCaixaPolitica(lojaId) {
  if (lojaId == null) return null;
  const { data, error } = await supabase.from('tab_caixa_politica').select('loja_id,controla').eq('loja_id', lojaId).maybeSingle();
  if (error || !data) return null;
  return { lojaId: data.loja_id, controla: data.controla === true };
}
export async function salvarCaixaPolitica(lojaId, controla) {
  const { data, error } = await supabase.from('tab_caixa_politica').upsert({ loja_id: lojaId, controla: !!controla }, { onConflict: 'loja_id' }).select('loja_id,controla').single();
  if (error) throw error;
  return { lojaId: data.loja_id, controla: data.controla === true };
}
function mapPdv(r) {
  return { id: r.id, lojaId: r.loja_id, numero: r.numero ?? null, codigo: r.codigo, nome: r.nome, ativo: r.ativo !== false, padrao: r.padrao === true, criadoEm: r.criado_em };
}
export async function fetchPdvs(lojaId = null) {
  let q = supabase.from('tab_pdvs').select('*').order('codigo', { ascending: true });
  if (lojaId != null) q = q.eq('loja_id', lojaId);
  const { data, error } = await q;
  if (error) return [];
  return (data || []).map(mapPdv);
}
export async function inserirPdv({ lojaId, numero, codigo, nome }) {
  const { data, error } = await supabase.from('tab_pdvs').insert([{ loja_id: lojaId, numero: Number(numero) || null, codigo: String(codigo || '').trim(), nome: String(nome || '').trim() }]).select().single();
  if (error) throw error;
  return mapPdv(data);
}
export async function atualizarPdv(id, { numero, codigo, nome, ativo }) {
  const patch = {};
  if (numero !== undefined) patch.numero = Number(numero) || null;
  if (codigo !== undefined) patch.codigo = String(codigo || '').trim();
  if (nome !== undefined) patch.nome = String(nome || '').trim();
  if (ativo !== undefined) patch.ativo = !!ativo;
  const { data, error } = await supabase.from('tab_pdvs').update(patch).eq('id', id).select().single();
  if (error) throw error;
  return mapPdv(data);
}
export async function excluirPdv(id) {
  const { error } = await supabase.from('tab_pdvs').delete().eq('id', id);
  if (error) throw error;
}
/** Define o PDV padrão da loja: tira a marca do atual e põe no novo (índice único = só um padrão). */
export async function definirPdvPadrao(lojaId, id) {
  const { error: e1 } = await supabase.from('tab_pdvs').update({ padrao: false }).eq('loja_id', lojaId).eq('padrao', true);
  if (e1) throw e1;
  const { error: e2 } = await supabase.from('tab_pdvs').update({ padrao: true }).eq('id', id);
  if (e2) throw e2;
}
/** Traduz o erro do banco (migration 360) em frase para o usuário. */
export function mensagemErroCaixa(e) {
  const t = String(e?.message || e || '') + ' ' + String(e?.details || '');
  const mapa = [
    ['caixa_ja_fechado', 'Este caixa já foi fechado. Atualize a tela.'],
    ['caixa_fechado', 'O caixa não está aberto. Atualize a tela.'],
    ['row-level security policy "caixa_', 'Seu usuário não tem permissão para movimentar o caixa.'],
    ['operador_senha_incorreta', 'Código ou senha do operador incorretos.'],
    ['operador_senha_obrigatoria', 'Informe a senha do operador.'],
    ['operador_senha_invalida', 'A senha deve ter de 4 a 40 caracteres.'],
    ['operador_codigo_obrigatorio', 'Informe o código do operador.'],
    ['operador_nome_obrigatorio', 'Informe o nome do operador.'],
    ['operador_invalido', 'Operador inválido ou inativo.'],
    ['operador_em_uso', 'Este operador já tem caixas registrados: inative-o em vez de excluir.'],
    ['pdv_com_caixa_aberto', 'Este PDV já está com o caixa aberto.'],
    ['pdv_obrigatorio', 'É preciso ao menos 1 PDV ativo cadastrado.'],
    ['pdv_invalido', 'PDV inválido ou inativo.'],
    ['pdv_padrao_inativo', 'O PDV padrão precisa estar ativo.'],
    ['pdv_em_uso', 'Este PDV já tem caixas registrados: inative-o em vez de excluir.'],
    ['caixa_aberto', 'Feche o caixa aberto antes de desligar o controle financeiro.'],
    ['caixa_nao_controlado', 'Esta empresa não controla abertura/fechamento de caixa.'],
    ['caixa_so_pela_funcao', 'Atualize a página: o caixa só é fechado pela versão atual do sistema.'],
    ['caixa_abertura_invalida', 'Valor de abertura inválido.'],
    ['caixa_abertura_imutavel', 'PDV e operador da abertura não podem ser alterados.'],
    ['tab_pdvs_numero_unico', 'Já existe um PDV com este número.'],
    ['tab_pdvs_codigo_unico', 'Já existe um PDV com este código.'],
    ['tab_operadores_caixa_codigo_unico', 'Já existe um operador com este código.'],
    ['row-level security', 'Somente a gestão pode fazer esta alteração.'],
  ];
  const achou = mapa.find(([k]) => t.includes(k));
  return achou ? achou[1] : (e?.message || String(e));
}
function escutarOperadoresCaixa(onMudanca, lojaId = null) {
  const reload = recarregarSempre(() => fetchOperadoresCaixa(lojaId), onMudanca)
  return assinarTabela('ch_operadores_caixa_', 'tab_operadores_caixa', reload)
}
function dbParaCaixaMov(r) {
  return { id: r.id, lojaId: r.loja_id, caixaId: r.caixa_id, tipo: r.tipo, valor: Number(r.valor) || 0, formaPagamentoId: r.forma_pagamento_id ?? null, descricao: r.descricao ?? "", usuarioId: r.usuario_id ?? null, criadoEmISO: r.criado_em, autorizadoPorNome: r.autorizado_por_nome ?? null }
}
export async function fetchCaixaAberto(lojaId) {
  let q = supabase.from('tab_caixas').select('*').eq('status', 'aberto').order('aberto_em', { ascending: false }).limit(1)
  if (lojaId != null) q = q.eq('loja_id', lojaId)
  const { data, error } = await q
  if (error || !data || !data.length) return null
  return dbParaCaixa(data[0])
}
export async function fetchCaixas(lojaId, limite = 60) {
  // Abertos primeiro: com vários caixas, um aberto há dias não pode ficar fora do limite.
  let q = supabase.from('tab_caixas').select('*').order('status', { ascending: true }).order('aberto_em', { ascending: false }).limit(limite)
  if (lojaId != null) q = q.eq('loja_id', lojaId)
  const { data, error } = await q
  if (error || !data) return []
  return data.map(dbParaCaixa)
}
/** Todas as movimentações do caixa, em páginas. A falha sobe: lista vazia faria o caixa fechar com o esperado errado. */
export async function fetchMovimentosCaixa(caixaId) {
  const consulta = () => supabase.from('tab_caixa_mov').select('*').eq('caixa_id', caixaId).order('criado_em', { ascending: true }).order('id', { ascending: true })
  const { data, error } = await lerAte(consulta, 100000)
  if (error) throw error
  return (data || []).map(dbParaCaixaMov)
}
async function abrirCaixa({ lojaId, valorAbertura, abertoPor, operadorAberturaId, observacoes, pdvId, senhaOperador }) {
  const linha = {
    loja_id: lojaId ?? null,
    valor_abertura: Number(valorAbertura) || 0,
    aberto_por: abertoPor ?? null,
    operador_abertura_id: operadorAberturaId ?? null,
    // pdv_id e senha_operador: exigidos pelo banco quando a loja controla o financeiro do caixa (migration 360).
    ...(pdvId != null ? { pdv_id: pdvId } : {}),
    ...(senhaOperador ? { senha_operador: String(senhaOperador) } : {}),
    observacoes: observacoes || null,
    status: 'aberto',
  }
  return dbParaCaixa(await inserirUm('tab_caixas', linha))
}
// Recusas de app_caixa_movimentar (migration 380).
const RECUSA_MOVIMENTO_CAIXA = {
  FORBIDDEN: 'Sem permissão para movimentar o caixa.',
  CASH_NOT_FOUND: 'Caixa não encontrado ou sem permissão para movimentá-lo.',
  CASH_CLOSED: 'Este caixa já foi fechado.',
  INVALID_TYPE: 'Tipo de movimento inválido.',
  INVALID_VALUE: 'Informe um valor maior que zero, com até 2 casas.',
  NOT_ENOUGH_CASH: 'Valor maior do que o dinheiro na gaveta.',
  INVALID_INPUT: 'Informe o PIN do supervisor (4 a 8 dígitos).',
  INVALID_PIN: 'PIN incorreto.',
  NO_SUPERVISOR: 'Nenhum supervisor ou fiscal de caixa com PIN cadastrado. Cadastre em Financeiro › Fiscal de Caixa ou mude o parâmetro para Não.',
  TOO_MANY_ATTEMPTS: 'Muitas tentativas de PIN. Aguarde alguns minutos.',
  DUPLICATE_KEY: 'Este lançamento não foi confirmado. Confira as movimentações e tente de novo.',
}
const funcaoAusenteNoBanco = (erro) => erro?.code === 'PGRST202' || erro?.code === '42883'
// Chave do lançamento sem resposta (internet caiu): repetir o mesmo movimento em até 10 minutos usa a mesma
// chave, e o servidor devolve o que já gravou em vez de lançar de novo (migration 393).
const chavesSemResposta = new Map()
const VALIDADE_DA_CHAVE_MS = 10 * 60 * 1000
function chaveDoMovimento(identidade) {
  const guardada = chavesSemResposta.get(identidade)
  if (guardada && Date.now() - guardada.em < VALIDADE_DA_CHAVE_MS) return guardada.chave
  const chave = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
  chavesSemResposta.set(identidade, { chave, em: Date.now() })
  return chave
}
export async function registrarMovimentoCaixa({ caixaId, lojaId, tipo, valor, formaPagamentoId, descricao, usuarioId, pin }) {
  // Sangria e suprimento são conferidos e gravados pelo servidor (migration 380); quem faz e quem autorizou saem de lá.
  if (tipo === 'sangria' || tipo === 'suprimento') {
    const argumentos = { p_caixa_id: caixaId, p_tipo: tipo, p_valor: Number(valor) || 0, p_descricao: descricao || null, p_pin: pin ? String(pin) : null }
    const identidade = JSON.stringify([caixaId, tipo, argumentos.p_valor, argumentos.p_descricao])
    let r = await supabase.rpc('app_caixa_movimentar', { ...argumentos, p_chave: chaveDoMovimento(identidade) })
    if (funcaoAusenteNoBanco(r.error)) r = await supabase.rpc('app_caixa_movimentar', argumentos) // banco com a 380, sem a 393
    if (!r.error) {
      chavesSemResposta.delete(identidade)
      if (!r.data?.ok) throw new Error(RECUSA_MOVIMENTO_CAIXA[r.data?.code] || 'O servidor recusou o movimento.')
      return dbParaCaixaMov(r.data.movimento)
    }
    if (!funcaoAusenteNoBanco(r.error)) throw r.error // banco sem a 380: como antes
    chavesSemResposta.delete(identidade)
  }
  const { data, error } = await supabase.from('tab_caixa_mov').insert([{ caixa_id: caixaId, loja_id: lojaId ?? null, tipo, valor: Number(valor) || 0, forma_pagamento_id: formaPagamentoId ?? null, descricao: descricao || null, usuario_id: usuarioId ?? null }]).select().single()
  if (error) throw error
  return dbParaCaixaMov(data)
}
export async function fecharCaixa(caixaId, { valorFechamento, valorEsperado, diferenca, fechadoPor, operadorFechamentoId, observacoes, valoresInformados, senhaOperador, pin }) {
  // O servidor confere o PIN, calcula o esperado e a diferença e grava quem fechou e quem autorizou (migration 393).
  const r = await supabase.rpc('app_caixa_fechar', {
    p_caixa_id: caixaId, p_valor_contado: Math.round((Number(valorFechamento) || 0) * 100) / 100, p_informados: valoresInformados ?? null,
    p_operador_id: operadorFechamentoId ?? null, p_senha_operador: senhaOperador ? String(senhaOperador) : null, p_pin: pin ? String(pin) : null,
  })
  if (!r.error) {
    if (!r.data?.ok) throw new Error(r.data?.code === 'OPERATOR' ? r.data.erro : r.data?.code === 'INVALID_VALUE' ? 'Valor contado inválido.' : RECUSA_MOVIMENTO_CAIXA[r.data?.code] || 'O servidor recusou o fechamento.')
    return { ...dbParaCaixa(r.data.caixa), gravadoNoServidor: true }
  }
  if (!funcaoAusenteNoBanco(r.error)) throw r.error // banco sem a 393: como antes
  // Código de conferência (migration 278) a partir do próprio id do caixa — nunca uma
  // sequência nova pra manter (cada caixa só fecha uma vez, então "-01" é sempre o mesmo).
  const codigoConferencia = `FC-${String(caixaId).padStart(4, '0')}-01`
  const { data, error } = await supabase.from('tab_caixas').update({ status: 'fechado', valor_fechamento: Number(valorFechamento) || 0, valor_esperado: valorEsperado != null ? Number(valorEsperado) : null, diferenca: diferenca != null ? Number(diferenca) : null, fechado_por: fechadoPor ?? null, operador_fechamento_id: operadorFechamentoId ?? null, fechado_em: new Date().toISOString(), ...(observacoes ? { observacoes } : {}), ...(valoresInformados ? { valores_informados: valoresInformados } : {}), codigo_conferencia: codigoConferencia, tesouraria_status: 'pendente', ...(senhaOperador ? { senha_operador: String(senhaOperador) } : {}) }).eq('id', caixaId).select().single()
  if (error) throw error
  return dbParaCaixa(data)
}
/** Tesouraria confere o dinheiro físico contra a fita e já define o fundo do próximo turno (migration 278). */
export async function conferirTesouraria(caixaId, { conferidoPor, proximoFundoTroco }) {
  const { data, error } = await supabase.from('tab_caixas').update({ tesouraria_status: 'conferido', tesouraria_conferido_por: conferidoPor ?? null, tesouraria_conferido_em: new Date().toISOString(), proximo_fundo_troco: proximoFundoTroco != null ? Number(proximoFundoTroco) : null }).eq('id', caixaId).select().single()
  if (error) throw error
  return dbParaCaixa(data)
}
export function escutarCaixas(onMudanca) {
  const reload = recarregarSempre(() => fetchCaixas(null), onMudanca)
  return assinarTabela('ch_caixas_', 'tab_caixas', reload)
}

// ════════════════════════════════════════════════════════════
//  Fidelidade (migration 043) — regras, recompensas, transações
//  Tolerante: [] quando as tabelas ainda não existem.
// ════════════════════════════════════════════════════════════
export async function fetchFidelidadeRegras() {
  const { data, error } = await supabase.from('tab_fidelidade_regras').select('*')
  if (error || !data) return []
  // pontos_por_real (migration 073): quantos pontos valem R$ 1 no RESGATE (default 100).
  // validade_dias (migration 228): temValidade diz se o banco já tem a coluna, para a tela mostrar o campo.
  return data.map((r) => ({ id: r.id, lojaId: r.loja_id, nome: r.nome, valorPorPonto: numeroFidelidade(r.valor_por_ponto, 1), pontosPorReal: numeroFidelidade(r.pontos_por_real, 100), ativo: r.ativo !== false, temValidade: r.validade_dias !== undefined, validadeDias: r.validade_dias ?? null }))
}
export async function salvarFidelidadeRegra(lojaId, campos) {
  // pontos_por_real só entra quando informado: tolera a coluna ausente
  // (migration 073 ainda não aplicada) sem quebrar o resto do salvamento.
  const extras = campos.pontosPorReal != null ? { pontos_por_real: numeroFidelidade(campos.pontosPorReal, 100) } : {}
  // Validade: undefined não mexe; vazio ou zero significa que não vence.
  if (campos.validadeDias !== undefined) {
    extras.validade_dias = Number(campos.validadeDias) > 0 ? Math.min(3650, Math.floor(Number(campos.validadeDias))) : null
  }
  // Upsert manual: se a loja já tem regra, atualiza; senão insere.
  const { data: existentes } = await supabase.from('tab_fidelidade_regras').select('id').eq('loja_id', lojaId).limit(1)
  const valoresBase = () => ({
    valor_por_ponto: numeroFidelidade(campos.valorPorPonto, 1),
    ativo: campos.ativo !== false,
    nome: campos.nome || 'Programa de Fidelidade',
  })
  if (existentes && existentes.length) {
    const { error } = await supabase.from('tab_fidelidade_regras')
      .update({ ...valoresBase(), ...extras, atualizado_em: new Date().toISOString() })
      .eq('id', existentes[0].id)
    if (error) throw error
    return { id: existentes[0].id }
  }
  const criada = await inserirUm('tab_fidelidade_regras', { loja_id: lojaId ?? null, ...valoresBase(), ...extras })
  return { id: criada.id }
}
export async function fetchFidelidadeRecompensas() {
  const { data, error } = await supabase.from('tab_fidelidade_recompensas').select('*').order('pontos_necessarios', { ascending: true })
  if (error || !data) return []
  return data.map((r) => ({ id: r.id, lojaId: r.loja_id, nome: r.nome, descricao: r.descricao ?? "", pontosNecessarios: r.pontos_necessarios ?? 0, ativo: r.ativo !== false }))
}
export async function inserirRecompensa(r) {
  const { data, error } = await supabase.from('tab_fidelidade_recompensas').insert([{ loja_id: r.lojaId ?? null, nome: r.nome, descricao: r.descricao || null, pontos_necessarios: Number(r.pontosNecessarios) || 0 }]).select().single()
  if (error) throw error
  return { id: data.id, lojaId: data.loja_id, nome: data.nome, descricao: data.descricao ?? "", pontosNecessarios: data.pontos_necessarios ?? 0, ativo: true }
}
export async function excluirRecompensa(id) {
  const { error } = await supabase.from('tab_fidelidade_recompensas').delete().eq('id', id)
  if (error) throw error
}
export async function atualizarRecompensa(id, campos) {
  const patch = {}
  if (campos.nome != null) patch.nome = campos.nome
  if (campos.descricao !== undefined) patch.descricao = campos.descricao || null
  if (campos.pontosNecessarios != null) patch.pontos_necessarios = Number(campos.pontosNecessarios) || 0
  if (typeof campos.ativo === 'boolean') patch.ativo = campos.ativo
  const { error } = await supabase.from('tab_fidelidade_recompensas').update(patch).eq('id', id)
  if (error) throw error
}
export async function fetchFidelidadeTransacoes(lojaId) {
  const { data, error } = await lerAte(() => {
    const q = supabase.from('tab_fidelidade_transacoes').select('*').order('criado_em', { ascending: false })
    return lojaId != null ? q.eq('loja_id', lojaId) : q
  }, 5000)
  if (error || !data) return []
  return data.map(transacaoDoBanco)
}
// Ajuste e resgate manual: o banco confere permissão, recompensa e saldo (migration 222).
export async function lancarPontosManual(t) {
  const r = await supabase.rpc('app_pontos_lancar', { p_cliente_id: t.clienteId, p_pontos: Number(t.pontos) || 0, p_tipo: t.tipo, p_descricao: t.descricao || null, p_recompensa_id: t.recompensaId ?? null })
  if (r.error?.code === 'PGRST202' || r.error?.code === '42883') return lancarFidelidadeTransacao(t) // banco sem a 222: como antes
  if (r.error) throw r.error
  return transacaoDoBanco(r.data)
}
// Gravação direta: só serve a banco sem a migration 222 (a 223 retira essa permissão).
export async function lancarFidelidadeTransacao(t) {
  const { data, error } = await supabase.from('tab_fidelidade_transacoes').insert([{ loja_id: t.lojaId ?? null, cliente_id: t.clienteId ?? null, order_id: t.orderId ?? null, pontos: Number(t.pontos) || 0, tipo: t.tipo || 'earn', descricao: t.descricao || null }]).select().single()
  if (error) throw error
  return transacaoDoBanco(data)
}
export function escutarFidelidadeTransacoes(onMudanca) {
  const reload = recarregarSempre(() => fetchFidelidadeTransacoes(null), onMudanca)
  return assinarTabela('ch_fid_trans_', 'tab_fidelidade_transacoes', reload)
}
// Realtime da REGRA de pontos: quando o admin altera o Programa de Fidelidade,
// qualquer sessão aberta (inclusive o PDV com uma comanda já carregada) recebe a
// nova regra na hora e recalcula os pontos automaticamente.
export function escutarFidelidadeRegras(onMudanca) {
  const reload = recarregarSempre(() => fetchFidelidadeRegras(), onMudanca)
  return assinarTabela('ch_fid_regras_', 'tab_fidelidade_regras', reload)
}

// ════════════════════════════════════════════════════════════
//  Chamados de mesa (migration 044) — CRUD + Realtime (tolerante)
// ════════════════════════════════════════════════════════════
function dbParaChamado(r) {
  return { id: r.id, lojaId: r.loja_id, mesa: r.mesa ?? "", comanda: r.comanda ?? "", tipo: r.tipo ?? "garcom", status: r.status ?? "pendente", criadoEmISO: r.criado_em, atendidoEmISO: r.atendido_em, atendidoPor: r.atendido_por ?? null }
}
export async function fetchChamados(lojaId) {
  let q = supabase.from('tab_chamados').select('*').order('criado_em', { ascending: false }).limit(200)
  if (lojaId != null) q = q.eq('loja_id', lojaId)
  const { data, error } = await q
  if (error || !data) return []
  return data.map(dbParaChamado)
}
export async function criarChamado(c) {
  const { data, error } = await supabase.from('tab_chamados').insert([{ loja_id: c.lojaId ?? null, mesa: c.mesa || null, comanda: c.comanda || null, tipo: c.tipo || 'garcom', status: 'pendente' }]).select().single()
  if (error) throw error
  return dbParaChamado(data)
}

export async function atualizarChamado(id, { status, atendidoPor }) {
  const campos = { status }
  if (status === 'atendido') campos.atendido_em = new Date().toISOString()
  if (atendidoPor != null) campos.atendido_por = atendidoPor
  const { error } = await supabase.from('tab_chamados').update(campos).eq('id', id)
  if (error) throw error
}
export function escutarChamados(onMudanca) {
  const reload = recarregarSempre(() => fetchChamados(null), onMudanca)
  const aoSubscrever = (estado) => { if (estado === 'SUBSCRIBED') reload() }
  return assinarTabela('ch_chamados_', 'tab_chamados', reload, { emLoteMs: 150, aoSubscrever })
}

// ════════════════════════════════════════════════════════════
//  Cardápio público via RPC (migration 050) — usado só quando
//  CARDAPIO_PUBLICO_VIA_RPC = true (após o enforce da RLS).
// ════════════════════════════════════════════════════════════
async function rpcCriarPedidoPublico({ lojaId, mesa, comanda, cliente, telefone, itens, pagForma = null, pagMomento = null, mesaNumero = null, mesaId = null, trocoPara = null }) {
  const assinaturaBase = { p_loja_id: lojaId, p_mesa: mesa || null, p_comanda: comanda || null, p_cliente: cliente || null, p_telefone: telefone || null, p_itens: itens || [] }
  const comPagamento = { ...assinaturaBase, p_pag_forma: pagForma || null, p_pag_momento: pagMomento || null }
  const comNumeroDaMesa = { ...comPagamento, p_mesa_numero: mesaNumero ?? null }
  const comIdDaMesa = { ...comNumeroDaMesa, p_mesa_id: mesaId ?? null }
  // Começa pela assinatura mais nova (migration 071, troco para dinheiro). Se a
  // migration ainda não foi aplicada neste banco, desce em cascata pelas
  // anteriores (066 → 065 → 061 → original): o pedido segue funcionando, sem o
  // troco, até a migration mais nova rodar.
  const tentativas = [
    { ...comIdDaMesa, p_troco_para: trocoPara ?? null },
    comIdDaMesa,
    comNumeroDaMesa,
    comPagamento,
    assinaturaBase,
  ]
  let resposta
  for (const parametros of tentativas) {
    resposta = await supabase.rpc('pub_criar_pedido', parametros)
    const erro = resposta.error
    const assinaturaAusente = erro && (erro.code === 'PGRST202' || /pub_criar_pedido/i.test(erro.message || ''))
    if (!assinaturaAusente) break
  }
  if (resposta.error) throw resposta.error
  return resposta.data
}
// Pedido público SEGURO V2 (migration 119, pub_criar_pedido_v2). O browser
// envia só identidade, quantidade e observação de cada item: preço, opções,
// adicionais, setor, impressora, regras de config_externo (aceita pedido,
// modalidade, pedido mínimo) e forma/momento de pagamento são resolvidos e
// validados por completo no servidor (correção P0.1: formaPagamentoId é só o ID
// semântico "pix" | "cartao" | "dinheiro"; o rótulo e o momento são derivados
// no banco, nunca aceitos como texto livre do cliente). SEM fallback para a
// RPC legada (pub_criar_pedido, hoje fechada a anon/authenticated): uma falha
// aqui é erro controlado ao cliente, nunca um downgrade de segurança silencioso.
export async function rpcCriarPedidoPublicoV2({ lojaId, canal, itens, mesaNumero = null, mesaId = null, comanda = null, cliente = null, telefone = null, tipoEntrega = null, formaPagamentoId = null, trocoPara = null, observacaoPedido = null }) {
  const resposta = await supabase.rpc('pub_criar_pedido_v2', {
    p_loja_id: lojaId, p_canal: canal, p_itens: itens || [], p_mesa_numero: mesaNumero, p_mesa_id: mesaId,
    p_comanda: comanda || null, p_cliente: cliente || null, p_telefone: telefone || null,
    p_tipo_entrega: tipoEntrega || null, p_forma_pagamento_id: formaPagamentoId || null,
    p_troco_para: trocoPara ?? null, p_observacao_pedido: observacaoPedido || null,
  })
  if (resposta.error) throw resposta.error
  return resposta.data
}
export async function rpcUpsertClientePublico({ lojaId, nome, telefone }) {
  const { error } = await supabase.rpc('pub_upsert_cliente', { p_loja_id: lojaId, p_nome: nome || null, p_telefone: telefone || null })
  if (error) throw error
}
// Pesquisa de satisfação (migration 059) — vinculada ao pedido. on conflict (pedido_id)
// do nothing evita duplicidade. Via RPC pública (modo RLS) ou insert direto (legado).
export async function rpcPesquisaSatisfacao({ pedidoId, lojaId, telefone, mesa, origem, notas, comentario }) {
  const { error } = await supabase.rpc('pub_pesquisa_satisfacao', {
    p_pedido_id: pedidoId || null, p_loja_id: lojaId, p_telefone: telefone || null,
    p_mesa: mesa || null, p_origem: origem || null, p_notas: notas || {}, p_comentario: comentario || null,
  })
  if (error) throw error
}
function dbParaPesquisa(r) {
  return { id: r.id, pedidoId: r.pedido_id, lojaId: r.loja_id, clienteTelefone: r.cliente_telefone ?? null, mesa: r.mesa ?? null, origem: r.origem ?? null,
    notas: { exp_geral: r.exp_geral, facilidade: r.facilidade, tempo: r.tempo, qualidade: r.qualidade, cardapio: r.cardapio, atendimento: r.atendimento, status_pedido: r.status_pedido, recomendacao: r.recomendacao },
    comentario: r.comentario ?? "", etiquetas: Array.isArray(r.etiquetas) ? r.etiquetas : [], criadoEmISO: r.criado_em }
}
// Nota que o cliente respondeu no WhatsApp (migration 314): é uma nota só, a da experiência com o pedido.
function dbParaPesquisaDoWhatsapp(r) {
  return { id: `whatsapp-${r.id}`, pedidoId: r.pedido_id, lojaId: r.loja_id, clienteTelefone: r.telefone ?? null, mesa: null, origem: 'whatsapp',
    notas: { exp_geral: r.nota }, comentario: r.comentario ?? "", etiquetas: [], criadoEmISO: r.respondida_em ?? r.enviada_em }
}
// Todas as pesquisas respondidas: as do cardápio e as do WhatsApp. Uma origem com falha não esconde a outra.
export async function fetchPesquisas() {
  const ler = async (montar, converter) => {
    try {
      const { data, error } = await lerAte(montar, 5000)
      return error || !data ? [] : data.map(converter)
    } catch { return [] }
  }
  const [doCardapio, doWhatsapp] = await Promise.all([
    ler(() => supabase.from('tab_pesquisa_satisfacao').select('*').order('criado_em', { ascending: false }), dbParaPesquisa),
    ler(() => supabase.from('tab_whatsapp_pesquisa').select('id, loja_id, pedido_id, telefone, nota, comentario, enviada_em, respondida_em').eq('status', 'respondida').order('respondida_em', { ascending: false }), dbParaPesquisaDoWhatsapp),
  ])
  return [...doCardapio, ...doWhatsapp]
}
export function escutarPesquisas(onMudanca) {
  const reload = async () => { onMudanca(await fetchPesquisas()) }
  return assinarTabela('ch_pesquisas_', 'tab_pesquisa_satisfacao', reload)
}
export async function inserirPesquisaSatisfacao({ pedidoId, lojaId, telefone, mesa, origem, notas, comentario }) {
  const n = notas || {}
  const { error } = await supabase.from('tab_pesquisa_satisfacao').insert([{
    pedido_id: pedidoId || null, loja_id: lojaId, cliente_telefone: telefone || null, mesa: mesa || null, origem: origem || null,
    exp_geral: n.exp_geral ?? null, facilidade: n.facilidade ?? null, tempo: n.tempo ?? null, qualidade: n.qualidade ?? null,
    cardapio: n.cardapio ?? null, atendimento: n.atendimento ?? null, status_pedido: n.status_pedido ?? null, recomendacao: n.recomendacao ?? null,
    comentario: comentario || null,
  }])
  if (error) throw error
}
// Identifica o cliente pelo telefone (migration 057). Tolerante: retorna null
// se a RPC ainda não existir ou não houver cadastro. Desde a 216 o banco sempre
// devolve vazio e o cardápio usa o nome lembrado no aparelho (lib/nomeNoAparelho).
export async function rpcBuscarClientePublico({ lojaId, telefone }) {
  const tel = String(telefone || '').replace(/\D/g, '')
  if (!tel) return null
  try {
    const { data, error } = await supabase.rpc('pub_buscar_cliente', { p_loja_id: lojaId, p_telefone: tel })
    if (error) return null
    return data ? { nome: data } : null
  } catch { return null }
}
// Status ao vivo da mesa (ocupada = tem pedido aberto não pago/cancelado
// nela, migration 067) — usado para o modal obrigatório de confirmação no
// QR por mesa. Tolerante: se a RPC ainda não existir nesse banco (migration
// não aplicada), retorna null e o app segue sem o aviso (não quebra o fluxo).
export async function rpcStatusMesa({ lojaId, mesaNumero, mesaId = null }) {
  try {
    const { data, error } = await supabase.rpc('pub_status_mesa', { p_loja_id: lojaId, p_mesa_numero: mesaNumero ?? null, p_mesa_id: mesaId ?? null })
    if (error || !data) return null
    return { existe: !!data.existe, ativa: !!data.ativa, ocupada: !!data.ocupada, numero: data.numero ?? null, nome: data.nome ?? '' }
  } catch { return null }
}
// Acompanhamento público dos pedidos (migration 195): RPC nova, enxuta e com
// tenant validado. As antigas (pub_pedidos_comanda e pub_pedidos_cliente)
// foram fechadas a anon pelas migrations de endurecimento ("permission denied
// for function"); só servem de reserva quando a nova ainda não existe no banco
// (PGRST202 ou 42883), para não quebrar ambientes onde a 195 não foi aplicada.
const funcaoAusente = (erro) => !!erro && (erro.code === 'PGRST202' || erro.code === '42883' || /could not find the function|does not exist/i.test(String(erro.message || '')))
// Vale só para a visão do CLIENTE: entrega confirmada pelo entregador com o
// código (migration 292) já aparece como "Entregue", mesmo antes de o caixa
// dar baixa no pedido (a baixa segue com o caixa).
export function entregaConfirmadaParaCliente(p) {
  if (!p?.entregueClienteEmISO || p.status === 'cancelled') return p
  return { ...p, status: 'delivered' }
}
async function acompanharPedidos({ lojaId, telefone = null, comanda = null }, aoFaltarRpcNova) {
  const resposta = await supabase.rpc('pub_acompanhar_pedidos', { p_loja_id: lojaId, p_telefone: telefone, p_comanda: comanda })
  if (!resposta.error) return (Array.isArray(resposta.data) ? resposta.data : []).map(dbParaPedido).map(entregaConfirmadaParaCliente)
  if (!funcaoAusente(resposta.error)) throw resposta.error
  return aoFaltarRpcNova()
}
// Estas duas propagam erro de rede e de RPC (diferente de "ainda sem pedidos",
// que é lista vazia): quem chama usa isso para detectar a perda de conexão
// em tempo real (ver pedidosOffline em CardapioPublico.jsx).
export async function rpcPedidosComanda({ lojaId, comanda }) {
  const lerPelaRpcAntiga = async () => {
    const pedidos = await chamarRpc('pub_pedidos_comanda', { p_loja_id: lojaId, p_comanda: comanda })
    return (pedidos || []).map(dbParaPedido)
  }
  return acompanharPedidos({ lojaId, comanda }, lerPelaRpcAntiga)
}
export async function rpcPedidosCliente({ lojaId, telefone }) {
  const lerPelaRpcAntiga = async () => {
    const pedidos = await chamarRpc('pub_pedidos_cliente', { p_loja_id: lojaId, p_telefone: telefone })
    return (pedidos || []).map(dbParaPedido)
  }
  return acompanharPedidos({ lojaId, telefone }, lerPelaRpcAntiga)
}
/**
 * Cliente cancela o próprio pedido do link (migration 286): só enquanto "recebido" e não pago.
 * Devolve { ok, codigo } do banco; { ok: false, codigo: "indisponivel" } quando a função ainda não existe no ambiente.
 */
export async function rpcCancelarPedidoPublico({ lojaId, pedidoId, telefone }) {
  const { data, error } = await supabase.rpc('pub_cancelar_pedido', { p_loja_id: lojaId, p_pedido_id: pedidoId, p_telefone: telefone })
  if (error) {
    if (funcaoAusente(error)) return { ok: false, codigo: 'indisponivel' }
    throw error
  }
  return { ok: data?.ok === true, codigo: String(data?.codigo || '') }
}
export async function rpcSolicitarContaPublico({ lojaId, comanda, usarPontos = false }) {
  // Variante com a intenção de pagar com pontos (migration 073). Só cai para a assinatura antiga (sem a flag) quando essa
  // variante não existe no banco; qualquer outro erro (limite de uso da 216, manutenção) sobe para a tela, sem repetir o pedido sem os pontos.
  if (usarPontos) {
    const { error: falha } = await supabase.rpc('pub_solicitar_conta', { p_loja_id: lojaId, p_comanda: comanda, p_usar_pontos: true })
    if (!falha) return
    if (!funcaoAusente(falha)) throw falha
  }
  const { error } = await supabase.rpc('pub_solicitar_conta', { p_loja_id: lojaId, p_comanda: comanda })
  if (error) throw error
}
// Saldo de pontos do cliente por telefone (leitura pública — migration 073).
// Retorna null se a RPC não existir ainda (feature degrada sem quebrar a tela).
export async function rpcSaldoFidelidade({ lojaId, telefone }) {
  try {
    const { data, error } = await supabase.rpc('pub_saldo_fidelidade', { p_loja_id: lojaId, p_telefone: telefone })
    if (error) return null
    return Number(data) || 0
  } catch { return null }
}
// Regra de fidelidade vigente (ganho + resgate) — leitura pública p/ o cardápio
// externo mostrar quantos pontos o cliente ganha na compra. Tolerante: se a RPC
// (migration 074) não existir, devolve null e a UI de pontos-a-ganhar fica oculta.
export async function rpcFidelidadeRegra({ lojaId }) {
  try {
    const { data, error } = await supabase.rpc('pub_fidelidade_regra', { p_loja_id: lojaId })
    if (error) return null
    const r = Array.isArray(data) ? data[0] : data
    if (!r) return null
    const regra = {
      valorPorPonto: numeroFidelidade(r.valor_por_ponto, 1),
      pontosPorReal: numeroFidelidade(r.pontos_por_real, 100),
      ativo: r.ativo !== false,
    }
    const habilitada = fidelidadeHabilitada(regra)
    return { ...regra, ativo: habilitada }
  } catch { return null }
}
export async function rpcCriarChamadoPublico({ lojaId, mesa, comanda, tipo }) {
  const { error } = await supabase.rpc('pub_criar_chamado', { p_loja_id: lojaId, p_mesa: mesa || null, p_comanda: comanda || null, p_tipo: tipo || 'garcom' })
  if (error) throw error
}

// ─── Cardápio público: leitura segura e isolada por loja (migration 123) ───
//  SÓ RPC, DE PROPÓSITO: nenhuma destas funções usa lerRpcOuSelect() nem cai
//  para SELECT direto quando a RPC dá erro ou volta []. O erro de RPC sempre
//  sobe (throw) e [] só aparece quando a RPC teve sucesso e realmente não há
//  linhas. lerRpcOuSelect() continua existindo para os fluxos internos da
//  equipe (fora do escopo desta migration; ver a nota acima da sua definição).
//
//  O contrato é SEPARADO do administrativo (app_listar_produtos e
//  app_listar_lojas, migration 120): a projeção pública é reduzida (nunca traz
//  custo, fiscal, estoque, documento, email_responsavel etc.; ver migration
//  123), por isso tem mapeadores próprios e não reaproveita dbParaProduto nem
//  dbParaLoja.
const dbParaLojaPublica = (linha) => ({
  id: linha.id, nome: linha.nome, prefixo: linha.prefixo,
  logoUrl: linha.logo_url ?? null, modoUso: linha.modo_uso ?? 'interno',
  configExterno: linha.config_externo ?? {}, funcionamento: linha.funcionamento ?? null,
})
/** Loja pública pelo prefixo da URL (RPC pub_loja_por_prefixo, migration 123); null se não existir ou estiver inativa. */
async function fetchLojaPublica(prefixo) {
  const retorno = await chamarRpc('pub_loja_por_prefixo', { p_prefixo: prefixo })
  const linha = Array.isArray(retorno) ? retorno[0] : retorno
  return linha ? dbParaLojaPublica(linha) : null
}
// Atualização ao vivo da loja pública. A migration 123 fechou o SELECT direto
// de tab_lojas para anon (GRANT revogado e RLS deny-all): o postgres_changes
// respeita a RLS de quem assina, então um canal realtime em tab_lojas nunca
// mais entregaria evento ao anon (morto em silêncio, não apenas "sem
// garantia"). Por isso deixou de assinar e passou a fazer POLLING com
// fetchLojaPublica (RPC isolada por loja, pub_loja_por_prefixo), o mesmo padrão
// do acompanhamento de pedidos em modo RPC (CardapioPublico.jsx). Assim não é
// preciso abrir GRANT/RLS só para viabilizar o realtime.
function escutarLojaPublica(prefixo, onMudanca) {
  let ativo = true
  const reload = async () => {
    try {
      const loja = await fetchLojaPublica(prefixo)
      if (ativo && loja) onMudanca(loja)
    } catch { /* silencioso */ }
  }
  void reload()
  const intervalo = setInterval(reload, 30000)
  return () => { ativo = false; clearInterval(intervalo) }
}
/** Categorias ATIVAS da loja (RPC pub_categorias_publico, migration 123): mesmo formato de dbParaCategoria, sem setor_id nem impressora_id. */
async function fetchCategoriasPublicas(lojaId) {
  const linhas = await chamarRpc('pub_categorias_publico', { p_loja_id: lojaId })
  // A RPC nunca projeta "ativo" (já devolve só categorias ativas); por isso é
  // sempre true aqui, igual a dbParaProdutoPublico logo abaixo.
  return Array.isArray(linhas) ? linhas.map((r) => ({ id: r.id, nome: r.nome, active: true, ordem: r.ordem, lojaId: r.loja_id ?? null })) : []
}
const dbParaProdutoPublico = (linha) => ({
  id: linha.id, name: linha.nome, category: linha.categoria, categoriaId: linha.categoria_id ?? null,
  ordemExibicao: linha.ordem_exibicao ?? null, price: Number(linha.preco),
  // A RPC nunca projeta "ativo" (já devolve só produtos ativos). O filtro
  // `p.active` do bootstrap do cardápio (CardapioPublico.jsx) continua
  // valendo porque este mapeador devolve sempre true para o que a RPC trouxe.
  active: true, time: linha.tempo_preparo, description: linha.descricao, badge: linha.destaque, imageUrl: linha.url_imagem,
  ingredients: Array.isArray(linha.ingredientes) ? linha.ingredientes : [],
  adicionais: Array.isArray(linha.adicionais) ? linha.adicionais : [],
  lojaId: linha.loja_id ?? null,
  visivelQr: linha.visivel_qr !== false, visivelExterno: linha.visivel_externo !== false,
  isFeatured: linha.is_featured === true, featuredLabel: linha.featured_label ?? null, featuredOrder: linha.featured_order ?? 0,
  disponivel: linha.disponivel !== false, setorId: linha.setor_id ?? null,
})
/** Produtos ATIVOS da loja (RPC pub_produtos_publico, migration 123): projeção reduzida, sem custo, fiscal, estoque nem campos de admin. */
async function fetchProdutosPublicos(lojaId) {
  const linhas = await chamarRpc('pub_produtos_publico', { p_loja_id: lojaId })
  return Array.isArray(linhas) ? linhas.map(dbParaProdutoPublico) : []
}
// Grupos de opções/adicionais ATIVOS da loja (RPC pub_grupos_opcoes_publico, migration 123).
async function fetchGruposOpcoesPublicos(lojaId) {
  const linhas = await chamarRpc('pub_grupos_opcoes_publico', { p_loja_id: lojaId })
  return Array.isArray(linhas) ? linhas.map(dbParaGrupo) : []
}
// Opções ATIVAS da loja (RPC pub_opcoes_publico, migration 123).
async function fetchOpcoesPublicas(lojaId) {
  const linhas = await chamarRpc('pub_opcoes_publico', { p_loja_id: lojaId })
  return Array.isArray(linhas) ? linhas.map(dbParaOpcao) : []
}
// Promoções ATIVAS e publicáveis no cardápio da loja (RPC pub_promocoes_publico,
// migration 123): mesmo formato de dbParaPromocao, sem loja_id, mostrar_cardapio
// nem mostrar_tablet (a RPC já filtra por loja e por mostrar_cardapio = true, e
// nenhum consumidor público lê esses campos de volta). Substitui o antigo
// fetchPromocoes() (SELECT direto em tab_promocoes) nesse fluxo: só RPC,
// isolada por loja desde a origem.
const dbParaPromocaoPublica = (linha) => ({
  id: linha.id, nome: linha.nome, descricao: linha.descricao ?? "", tipo: linha.tipo ?? "percentual",
  descontoPercent: linha.desconto_percent != null ? Number(linha.desconto_percent) : null,
  descontoValor: linha.desconto_valor != null ? Number(linha.desconto_valor) : null,
  produtoId: linha.produto_id ?? null, categoriaId: linha.categoria_id ?? null,
  produtoIds: Array.isArray(linha.produto_ids) && linha.produto_ids.length ? linha.produto_ids : (linha.produto_id ? [linha.produto_id] : []),
  dataInicio: linha.data_inicio, dataFim: linha.data_fim, horaInicio: linha.hora_inicio, horaFim: linha.hora_fim,
  diasSemana: Array.isArray(linha.dias_semana) ? linha.dias_semana : null,
  ativo: linha.ativo !== false,
})
async function fetchPromocoesPublicas(lojaId) {
  const linhas = await chamarRpc('pub_promocoes_publico', { p_loja_id: lojaId })
  return Array.isArray(linhas) ? linhas.map(dbParaPromocaoPublica) : []
}

// ════════════════════════════════════════════════════════════
//  Supabase Auth (transição para RLS real) — usado só quando o
//  AUTH_MODE = 'supabase' (src/lib/authMode.js). Inerte no modo legacy.
// ════════════════════════════════════════════════════════════
/** Tamanho mínimo de senha aceito pelo Supabase Auth e pelas RPCs de cadastro e de troca. */
export const SENHA_MIN_AUTH = 6 // caracteres

// Fase 7.2: colunas do usuário que o app lê, SEM `senha`. Os SELECT diretos de
// contingência usam esta lista para a senha nunca chegar ao cliente.
const USUARIO_COLS_SEM_SENHA = 'id,nome,email,perfil,ativo,ids_acesso,loja_id,cargo_id,super_admin,permissoes_acoes' // nunca inclui senha

/**
 * Login por USUÁRIO (migration 298): o banco confere empresa + usuário + senha
 * (senha_hash) e só então devolve o e-mail interno usado no Supabase Auth.
 * Nunca revela e-mail para quem não sabe a senha. Devolve
 * { ok:true, email } ou { ok:false, code } — code: INVALID_CREDENTIALS,
 * USER_INACTIVE, TOO_MANY_ATTEMPTS, INVALID_INPUT, NETWORK ou SERVER_ERROR.
 */
export async function resolverEmailDoUsuario({ lojaId = null, usuario, senha }) {
  try {
    const { data, error } = await supabase.rpc('pub_login_usuario', {
      p_loja_id: lojaId != null && lojaId !== '' ? Number(lojaId) : null,
      p_usuario: String(usuario || '').trim(),
      p_senha: senha != null ? String(senha) : '',
    })
    if (error) {
      const msg = String(error.message || '').toLowerCase()
      return { ok: false, code: /fetch|network|timeout|offline/.test(msg) ? 'NETWORK' : 'SERVER_ERROR' }
    }
    // migration 300: 'senha' diz qual forma conferiu (MAIUSCULA / DIGITADA /
    // MINUSCULA) — o login no Auth usa exatamente essa forma.
    if (data?.ok && data.email) return { ok: true, email: String(data.email).trim().toLowerCase(), senhaForma: data.senha || 'DIGITADA' }
    return { ok: false, code: data?.code || 'INVALID_CREDENTIALS' }
  } catch (e) {
    const msg = String(e?.message || '').toLowerCase()
    return { ok: false, code: /fetch|network|timeout|offline/.test(msg) ? 'NETWORK' : 'SERVER_ERROR' }
  }
}

export async function loginSupabaseAuth(email, senha) {
  try {
    const credenciais = { email: (email || '').trim().toLowerCase(), password: senha || '' }
    const { data, error } = await supabase.auth.signInWithPassword(credenciais)
    if (error) return { ok: false, error: error.message }
    return { ok: true, session: data?.session ?? null }
  } catch (e) { return { ok: false, error: e?.message || 'Falha na autenticação.' } }
}

/**
 * Identifica a empresa pelo CNPJ/CPF ANTES do login (nova etapa da tela de
 * login, migration 279: pub_identificar_empresa_login — RPC pública, sem
 * JWT, só leitura, nunca dado sensível). Usada para mostrar a empresa certa
 * (nome/logo) antes de pedir e-mail/senha, e para conferir depois que as
 * credenciais pertencem a essa mesma empresa.
 */
export async function identificarEmpresaLogin(documento) {
  const doc = String(documento || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase()
  if (doc.length < 11) return { ok: false, error: 'DOCUMENTO_INVALIDO' }
  try {
    const { data, error } = await supabase.rpc('pub_identificar_empresa_login', { p_documento: doc })
    if (error) return { ok: false, error: error.message }
    const row = Array.isArray(data) ? data[0] : data
    if (!row) return { ok: false, error: 'NAO_ENCONTRADA' }
    return {
      ok: true,
      empresa: {
        id: row.id,
        nome: row.nome,
        prefixo: row.prefixo ?? null,
        logoUrl: row.logo_url ?? null,
        ativo: row.ativo !== false,
        licencaBloqueada: row.licenca_bloqueada === true,
      },
    }
  } catch (e) {
    return { ok: false, error: e?.message || 'Não foi possível conferir o CNPJ agora.' }
  }
}

/**
 * A empresa deixa entrar com QR Code? (Parâmetros, migration 377). Consulta
 * pública antes do login. Qualquer falha vale "Não", que é o padrão.
 */
export async function loginPorQrLiberado(documento) {
  const doc = String(documento || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase()
  if (doc.length < 11) return false
  try {
    const { data, error } = await supabase.rpc('pub_login_qr_code', { p_documento: doc })
    return error ? null : data === true // null = não foi possível consultar
  } catch { return null }
}

// Confere e-mail e senha no cadastro (tab_usuarios é a fonte da verdade). Os
// caminhos, em ordem: RPC app_validar_login (security definer; funciona com
// RLS e sem service role) → API /api/login-banco (alinha o Auth em
// best-effort) → erro. Retorno: { ok, usuario (formato do app), authAlinhado? };
// uma recusa lança com `.code`. Os dois passos abaixo montam esse resultado.
function rejeitarLogin(code, message, status) {
  const recusa = Object.assign(new Error(message), { code })
  if (status) recusa.status = status
  throw recusa
}

/** 1) RPC no banco (migration 088), caminho principal. undefined = inconclusivo (segue para a API). */
const RECUSAS_DA_RPC_DE_LOGIN = ['INVALID_CREDENTIALS', 'INACTIVE']
async function loginPorRpc(email, senha) {
  try { // caminho principal
    const { data: resposta, error } = await supabase.rpc('app_validar_login', { p_email: email, p_senha: senha })
    if (error || !resposta || typeof resposta !== 'object') return undefined // função ausente ou erro
    if (resposta.ok && resposta.usuario) {
      return { ok: true, authAlinhado: false, usuario: mapUsuarioDb(resposta.usuario) }
    }
    if (resposta.code === 'INACTIVE') {
      rejeitarLogin('INACTIVE', 'Usuário inativo, entre em contato com o administrador do sistema.', 403)
    }
    if (resposta.code === 'INVALID_CREDENTIALS' || resposta.ok === false) {
      rejeitarLogin('INVALID_CREDENTIALS', 'E-mail ou senha incorretos.', 401)
    }
  } catch (falha) {
    if (RECUSAS_DA_RPC_DE_LOGIN.includes(falha?.code)) throw falha
  }
  return undefined
}

/** 2) API do servidor (valida no banco e tenta alinhar o Auth). undefined = inconclusivo (segue para o erro genérico). */
const RECUSAS_DA_API_DE_LOGIN = ['INVALID_CREDENTIALS', 'INACTIVE', 'TOO_MANY_ATTEMPTS']
async function loginPorApi(email, senha) {
  try { // segunda opção, quando a RPC não decide
    const resposta = await fetch('/api/login-banco', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, senha }),
    })
    if (!(resposta.headers.get('content-type') || '').includes('application/json')) return undefined
    const corpo = await resposta.json().catch(() => ({}))
    if (resposta.ok && corpo?.ok) {
      return { ok: true, authAlinhado: !!corpo.authAlinhado, usuario: corpo.usuario ? mapUsuarioDb(corpo.usuario) : null, raw: corpo }
    }
    // [código, aplica?, mensagem padrão, status]: a primeira que casar recusa o login.
    const recusa = [
      ['TOO_MANY_ATTEMPTS', corpo?.code === 'TOO_MANY_ATTEMPTS', 'Muitas tentativas. Aguarde alguns minutos.', 429],
      ['INVALID_CREDENTIALS', corpo?.code === 'INVALID_CREDENTIALS' || resposta.status === 401, 'E-mail ou senha incorretos.', 401],
      ['INACTIVE', corpo?.code === 'INACTIVE' || resposta.status === 403, 'Usuário inativo.', 403],
    ].find(([, aplica]) => aplica)
    if (recusa) rejeitarLogin(recusa[0], corpo?.error || recusa[2], recusa[3])
  } catch (falha) {
    if (RECUSAS_DA_API_DE_LOGIN.includes(falha?.code)) throw falha
  }
  return undefined
}

export async function validarLoginNoBanco(email, senha) {
  const emailNorm = (email || '').trim().toLowerCase()
  const senhaStr = senha != null ? String(senha) : ''
  if (!emailNorm || !senhaStr) rejeitarLogin('INVALID_INPUT', 'Informe e-mail e senha.')

  const viaRpc = await loginPorRpc(emailNorm, senhaStr)
  if (viaRpc) return viaRpc
  const viaApi = await loginPorApi(emailNorm, senhaStr)
  if (viaApi) return viaApi

  // Sem caminho seguro: a senha é SEMPRE conferida no servidor (RPC ou API;
  // a fase 7.2 tirou a comparação do cliente e tab_usuarios.senha nunca é lida
  // aqui). Se os dois falharam por indisponibilidade não há como validar com
  // segurança: erro genérico, sem revelar se a conta existe.
  return rejeitarLogin('DB_ERROR', 'Não foi possível validar o acesso agora. Tente novamente.')
}

// Nome antigo de validarLoginNoBanco, mantido para quem ainda o importa.
export const garantirLoginNoBanco = validarLoginNoBanco

// [chave do payload, chave da RPC, condição para enviar o campo].
const CAMPOS_RPC_USUARIO = [
  ['nome', 'nome', Boolean],
  ['email', 'email', Boolean],
  ['senha', 'senha', Boolean],
  ['perfil', 'perfil', Boolean],
  ['ativo', 'ativo', (v) => typeof v === 'boolean'],
  ['idsAcesso', 'ids_acesso', Array.isArray],
  ['cargoId', 'cargo_id', (v) => v != null && v !== ''],
  ['lojaId', 'loja_id', (v) => v != null && v !== ''],
  ['permissoesAcoes', 'permissoes_acoes', (v) => v != null],
]
function montarCamposRpcUsuario(carga) {
  const campos = {}
  for (const [chave, coluna, deveEnviar] of CAMPOS_RPC_USUARIO) {
    if (deveEnviar(carga[chave])) campos[coluna] = carga[chave]
  }
  return campos
}

// Fase 7.2: a confirmação de gravação da senha é SERVER-SIDE (as RPCs devolvem
// code 'SAVE_FAILED' quando a senha não persiste) e o cliente nunca recebe a
// senha de volta — por isso as funções abaixo só repassam o usuário salvo.

// Erro de "RPC inexistente neste banco" (segue para o próximo caminho).
const RPC_AUSENTE = /PGRST202|function|does not exist|404/i

/** E-mail/senha do admin logado normalizados; null se faltar algum. */
function credenciaisAdmin(adminCreds) {
  const email = emailNormalizado(adminCreds?.email)
  const senha = adminCreds?.password != null ? String(adminCreds.password) : ''
  return email && senha ? { email, senha } : null
}

/** Lê { ok, usuario, error, code } das RPCs de usuário: devolve o usuário; ok=false lança; resto = undefined. */
function usuarioDaRpc({ data, error }, falhaPadrao) {
  if (error) return undefined
  if (data?.ok && data.usuario) return mapUsuarioDb(data.usuario)
  if (data?.ok === false) throw Object.assign(new Error(data.error || falhaPadrao), { code: data.code })
  return undefined
}

/** Passo 1: RPC admin com as credenciais do admin (migration 090); grava a senha sem precisar do JWT do Auth. */
async function salvarUsuarioPorRpcAdmin(admin, usuarioId, rpcCampos) {
  try { // RPC ausente ou sem resposta: tenta o próximo passo
    const resposta = await supabase.rpc('app_admin_salvar_usuario', {
      p_admin_email: admin.email, p_admin_senha: admin.senha,
      p_usuario_id: Number(usuarioId), p_campos: rpcCampos,
    })
    return usuarioDaRpc(resposta, 'Falha ao salvar usuário.')
  } catch (e) {
    if (e?.code && !RPC_AUSENTE.test(String(e.code) + String(e.message || ''))) throw e
    return undefined
  }
}

/** Passo 2: API da Vercel (service role), quando existe a sessão Auth do admin. */
async function salvarUsuarioPelaApi(payload) {
  try { // só uma recusa de permissão interrompe a sequência
    const resposta = await gerenciarUsuarioAuth(payload)
    if (resposta?.usuario) return mapUsuarioDb(resposta.usuario)
    if (resposta?.ok) return (await fetchUsuarioPorEmail(payload.email || payload.emailAnterior)) || undefined
  } catch (falha) {
    // Só a recusa de permissão interrompe; qualquer outra falha segue para o passo seguinte.
    if (/Sem permissão|permissão administrativa|Só é possível/i.test(String(falha?.message || ''))) throw falha
  }
  return undefined
}

/** Passo 3: RPC com o JWT do operador (migration 089). */
async function salvarUsuarioPorRpcJwt(usuarioId, rpcCampos) {
  try { // sem a RPC ou sem JWT, cai no update direto
    const resposta = await supabase.rpc('app_salvar_usuario', { p_id: Number(usuarioId), p_campos: rpcCampos })
    return usuarioDaRpc(resposta, 'Falha ao salvar usuário.')
  } catch (e) {
    const ausente = e?.code === 'PGRST202' || /function|does not exist|404/i.test(String(e?.message || ''))
    if (e?.code && !ausente && e.code !== 'AUTH_REQUIRED') throw e
    return undefined
  }
}

/**
 * Passo 4: update direto. Fase 7.2.1: NUNCA grava senha em texto claro por
 * aqui — numa troca de senha que chegue neste passo a senha nova não persiste
 * (credencial só é gravada pelas RPCs/API que fazem o hash).
 */
async function salvarUsuarioPorUpdate(usuarioId, rpcCampos) {
  const { senha: _semSenha, ...camposDoBanco } = rpcCampos
  if (!Object.keys(camposDoBanco).length) throw new Error('Nenhum campo para salvar.')
  await atualizarUsuario(usuarioId, camposDoBanco)
  const { data: linha, error: erroDaLeitura } = await supabase.from('tab_usuarios').select(USUARIO_COLS_SEM_SENHA).eq('id', usuarioId).maybeSingle()
  if (erroDaLeitura) throw erroDaLeitura
  if (!linha) throw new Error('Usuário não encontrado após salvar.')
  return dbParaUsuario(linha)
}

/** Payload comum à API e às RPCs de perfil, a partir dos campos no formato do app (ou do banco). */
function payloadPerfilUsuario(usuarioId, campos) {
  return {
    acao: 'perfil', usuarioId, email: campos.email || '',
    emailAnterior: campos.emailAnterior || campos.email || '',
    senha: String(campos.password ?? campos.senha ?? ''),
    nome: campos.name ?? (campos.nome || ''),
    lojaId: campos.lojaId ?? campos.loja_id ?? null,
    perfil: campos.role ?? (campos.perfil || undefined),
    cargoId: campos.cargoId ?? campos.cargo_id ?? null,
    ativo: [campos.active, campos.ativo].find((v) => typeof v === 'boolean'),
    idsAcesso: [campos.accessIds, campos.ids_acesso].find(Array.isArray),
    permissoesAcoes: campos.permissoesAcoes ?? campos.permissoes_acoes ?? undefined, persistirPerfil: true,
  }
}

// Grava os campos de um usuário em tab_usuarios (cadastro, senha, acessos...).
// Tenta, nesta ordem: RPC admin (e-mail e senha do admin) → API → RPC com JWT →
// update direto; o primeiro que devolver o usuário encerra a busca. adminCreds
// = { email, password } do operador logado, o que permite gravar a senha sem
// JWT do Auth.
async function persistirUsuarioCampos(usuarioId, camposApp = {}, adminCreds = null) {
  if (usuarioId === null || usuarioId === undefined) throw new Error('ID do usuário inválido.')
  const payload = payloadPerfilUsuario(usuarioId, camposApp)
  const camposRpc = montarCamposRpcUsuario(payload)

  const admin = credenciaisAdmin(adminCreds)
  const comoAdmin = admin ? await salvarUsuarioPorRpcAdmin(admin, usuarioId, camposRpc) : undefined
  if (comoAdmin) return comoAdmin
  const pelaApi = await salvarUsuarioPelaApi(payload)
  if (pelaApi) return pelaApi
  const comJwt = await salvarUsuarioPorRpcJwt(usuarioId, camposRpc)
  if (comJwt) return comJwt
  return salvarUsuarioPorUpdate(usuarioId, camposRpc)
}

// Como cada coluna do usuário novo é lida, aceitando o formato do app ou o do banco.
const CAMPOS_USUARIO_NOVO = {
  nome: (nu) => nu.name || nu.nome || '',
  email: (nu) => emailNormalizado(nu.email),
  senha: (nu) => nu.password || nu.senha || '',
  perfil: (nu) => nu.role || nu.perfil || 'Operador',
  ativo: (nu) => nu.active !== false,
  ids_acesso: (nu) => (Array.isArray(nu.accessIds) ? nu.accessIds : (nu.ids_acesso || [])),
  loja_id: (nu) => nu.lojaId ?? nu.loja_id ?? null,
  cargo_id: (nu) => nu.cargoId ?? nu.cargo_id ?? null,
  permissoes_acoes: (nu) => nu.permissoesAcoes || nu.permissoes_acoes || {},
}
// Chave do formato do app → coluna correspondente em CAMPOS_USUARIO_NOVO.
const USUARIO_APP_PELA_COLUNA = {
  name: 'nome', email: 'email', password: 'senha', role: 'perfil', active: 'ativo',
  accessIds: 'ids_acesso', lojaId: 'loja_id', cargoId: 'cargo_id', permissoesAcoes: 'permissoes_acoes',
}
/** Dados do usuário novo no formato das colunas do banco. */
function dadosDoUsuarioNovo(nu) {
  return Object.fromEntries(Object.entries(CAMPOS_USUARIO_NOVO).map(([coluna, ler]) => [coluna, ler(nu)]))
}

/** 1) RPC admin com as credenciais do admin (migration 090). */
async function criarPorRpcAdmin(admin, dados) {
  try { // RPC ausente: segue para o próximo caminho
    const resposta = await supabase.rpc('app_admin_criar_usuario', {
      p_admin_email: admin.email, p_admin_senha: admin.senha, p_dados: dados,
    })
    return usuarioDaRpc(resposta, 'Falha ao criar usuário.')
  } catch (e) {
    if (e?.code && !RPC_AUSENTE.test(String(e.code) + String(e.message || ''))) throw e
    return undefined
  }
}

/** 2) RPC com o JWT do operador. */
async function criarPorRpcJwt(dados) {
  try { // sem a RPC ou sem JWT, cai no INSERT direto
    const resposta = await supabase.rpc('app_criar_usuario', { p_dados: dados })
    return usuarioDaRpc(resposta, 'Falha ao criar usuário.')
  } catch (e) {
    if (e?.code && !/PGRST202|function|does not exist|AUTH_REQUIRED/i.test(String(e.code) + String(e.message || ''))) throw e
    return undefined
  }
}

/** Cria o usuário em tab_usuarios com senha. adminCreds autoriza a RPC 090; sem RPC, cai no INSERT direto. */
async function criarUsuarioNoBanco(nu, adminCreds = null) {
  const dados = dadosDoUsuarioNovo(nu)
  const senhaCurta = !dados.senha || String(dados.senha).length < SENHA_MIN_AUTH
  if (senhaCurta) throw Object.assign(new Error(`Senha deve ter no mínimo ${SENHA_MIN_AUTH} caracteres.`), { code: 'INVALID_INPUT' })

  const admin = credenciaisAdmin(adminCreds)
  const comoAdmin = admin ? await criarPorRpcAdmin(admin, dados) : undefined
  if (comoAdmin) return comoAdmin
  const comJwt = await criarPorRpcJwt(dados)
  if (comJwt) return comJwt

  // 3) INSERT direto, devolvendo os campos já no formato do app.
  const usuarioDoApp = {}
  for (const [chave, coluna] of Object.entries(USUARIO_APP_PELA_COLUNA)) usuarioDoApp[chave] = dados[coluna]
  return inserirUsuario(usuarioDoApp)
}

/** Busca um usuário do app pelo e-mail (para restaurar a sessão depois do login). */
async function fetchUsuarioPorEmail(email) {
  const alvo = emailNormalizado(email)
  if (alvo === '') return null
  try { // preferência pela RPC (migration 095)
    const { data: retorno, error: erroDaRpc } = await supabase.rpc('app_usuario_sessao', { p_email: alvo })
    const encontrado = erroDaRpc ? null : (Array.isArray(retorno) ? retorno[0] : retorno)
    if (encontrado) return dbParaUsuario(encontrado)
  } catch { /* sem a RPC neste banco: usa o SELECT abaixo */ }
  const { data: linha, error: erroDaTabela } = await supabase.from('tab_usuarios').select(USUARIO_COLS_SEM_SENHA).ilike('email', alvo).maybeSingle()
  if (erroDaTabela) throw erroDaTabela
  return linha ? dbParaUsuario(linha) : null
}

// Replica criar, alterar e excluir usuário no Supabase Auth (auth.users) e,
// por padrão, em tab_usuarios (service role, no servidor). Obrigatório com
// AUTH_MODE=supabase, em que a senha é conferida pelo Auth. Usa a rota da
// Vercel e, se ela estiver fora do ar, a Edge Function.
const FALHA_FUNCAO_AUSENTE = /Failed to send|not found|404|FunctionsFetchError|FunctionsHttpError|FunctionsRelayError/i
const pausar = (ms) => new Promise((ok) => setTimeout(ok, ms))

/**
 * 1) Rota do servidor (/api na Vercel; no localhost, servida pelo vite.config.js).
 *    Resposta JSON = resposta oficial (sucesso ou recusa) → devolve/lança na hora.
 *    Sem resposta JSON (rede caiu, servidor reiniciando, HTML de 404/proteção de
 *    preview) → tenta de novo uma vez e só então devolve o motivo (plano B).
 */
async function chamarApiUsuarioAuth(payload, token) {
  let motivo = ''
  for (let tentativa = 1; tentativa <= 2; tentativa += 1) {
    let r
    try {
      r = await fetch('/api/gerenciar-usuario-auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      })
    } catch {
      motivo = 'sem conexão com o servidor'
      if (tentativa === 1) { await pausar(1200); continue }
      break
    }
    let data = null
    if ((r.headers.get('content-type') || '').includes('application/json')) {
      try { data = await r.json() } catch { data = null }
    }
    if (data) {
      if (r.ok && !data.error) return { resposta: data }
      const msg = data.error || data.erro || `Erro ${r.status} ao salvar o login do usuário.`
      throw Object.assign(new Error(msg), { code: data.code, status: r.status })
    }
    // Não-JSON: 404 = rota não existe neste endereço (não adianta repetir).
    motivo = `servidor respondeu HTTP ${r.status} sem dados`
    if (r.status === 404 || r.status === 401) break
    if (tentativa === 1) await pausar(1200)
  }
  return { motivo }
}

/** Corpo enviado à API (e à Edge Function) que sincroniza o usuário com o Auth. */
function payloadAuthUsuario(d) {
  const login = d.usuario != null ? String(d.usuario).trim() : ''
  return {
    acao: d.acao,
    email: emailNormalizado(d.email),
    ...(login ? { usuario: login } : {}),
    senha: d.senha != null ? String(d.senha) : '',
    nome: d.nome || '',
    lojaId: d.lojaId ?? null,
    emailAnterior: d.emailAnterior ? String(d.emailAnterior).trim().toLowerCase() : '',
    perfil: d.perfil || '',
    cargoId: d.cargoId ?? null,
    usuarioId: d.usuarioId ?? null,
    ...(typeof d.ativo === 'boolean' ? { ativo: d.ativo } : {}),
    idsAcesso: Array.isArray(d.idsAcesso) ? d.idsAcesso : undefined,
    permissoesAcoes: d.permissoesAcoes ?? undefined,
    persistirPerfil: d.persistirPerfil !== false,
  }
}

/** Plano B: Edge Function do Supabase (só funciona se estiver publicada). `motivo` vem da tentativa pela API. */
async function chamarFuncaoUsuarioAuth(payload, motivo) {
  const resposta = await supabase.functions.invoke('gerenciar-usuario-auth', { body: payload })
  if (resposta.error) {
    const erroDaFuncao = resposta.error
    const detalhe = (typeof erroDaFuncao.message === 'string' && erroDaFuncao.message) || ''
    if (detalhe && !FALHA_FUNCAO_AUSENTE.test(detalhe)) throw new Error(detalhe)
    const noLocalhost = typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location?.hostname || '')
    const mensagem = noLocalhost
      ? 'Não foi possível sincronizar o login: no localhost, a função de usuários precisa de SUPABASE_SERVICE_ROLE_KEY (ou VITE_DEV_API_PROXY) no .env.local. Reinicie o npm run dev depois de configurar.'
      : `Não foi possível sincronizar o login (${motivo || 'servidor indisponível'}). Aguarde alguns segundos e tente de novo; se continuar, avise o suporte.`
    throw Object.assign(new Error(mensagem), { code: 'API_USUARIOS_INDISPONIVEL' })
  }
  if (resposta.data?.error) throw new Error(resposta.data.error)
  return resposta.data
}

export async function gerenciarUsuarioAuth(dados) {
  const token = await exigirTokenDaSessao()

  const payload = payloadAuthUsuario(dados)
  // Primeiro a rota do servidor; só sem resposta dela vale a Edge Function.
  const { resposta, motivo } = await chamarApiUsuarioAuth(payload, token)
  if (resposta) return resposta
  return chamarFuncaoUsuarioAuth(payload, motivo)
}

/** Plano B local (só para "criar", quando a API com service role está fora do ar):
 * cadastra o login no Auth por signUp e devolve a sessão do admin. Só funciona
 * com a confirmação de e-mail DESLIGADA no projeto Supabase; do contrário o
 * login novo não entra até confirmar. */
/** O signUp pode trocar o JWT: devolve a sessão do admin (ou, sem ela, limpa a local). */
async function restaurarSessaoAdmin(prev) {
  const restaurar = async () => {
    try { await supabase.auth.setSession({ access_token: prev.access_token, refresh_token: prev.refresh_token }) } catch { /* best-effort */ }
  }
  if (prev?.access_token && prev?.refresh_token) return restaurar()
  try { await supabase.auth.signOut({ scope: 'local' }) } catch { /* */ }
  if (prev) await restaurar()
  return undefined
}

/** signUp que não deixa o JWT do admin trocar: restaura a sessão dele logo após o cadastro. */
async function signUpPreservandoSessao(credenciais, dadosDoUsuario) {
  const { data: antes } = await supabase.auth.getSession()
  const sessaoDoAdmin = antes?.session
  const resultado = await supabase.auth.signUp({ ...credenciais, options: { data: dadosDoUsuario } })
  await restaurarSessaoAdmin(sessaoDoAdmin)
  return resultado
}

async function criarAuthUsuarioViaSignUp({ email, senha, nome, lojaId }) {
  const emailNorm = emailNormalizado(email)
  const faltaCredencial = !emailNorm || !senha
  if (faltaCredencial) throw new Error('E-mail e senha são obrigatórios para o login.')
  if (String(senha).length < SENHA_MIN_AUTH) throw new Error(`Senha deve ter no mínimo ${SENHA_MIN_AUTH} caracteres (exigência do login).`)
  const { data, error: erroDoCadastro } = await signUpPreservandoSessao(
    { email: emailNorm, password: String(senha) },
    { nome: nome || '', loja_id: lojaId ?? null },
  )
  if (erroDoCadastro) {
    // E-mail já registrado conta como sucesso (pode ser um recadastro parcial).
    if (/already|registered|exists|já/i.test(erroDoCadastro.message || '')) return { ok: true, jaExistia: true }
    throw new Error(erroDoCadastro.message || 'Falha ao criar login no Auth.')
  }
  const usuarioAuth = data?.user
  return { ok: true, id: usuarioAuth?.id ?? null, identities: usuarioAuth?.identities }
}

/** Falhas que indicam API de usuários indisponível: aí o login é criado só no Auth, por signUp. */
const API_USUARIOS_INDISPONIVEL = /SERVICE_ROLE|não configurada|não foi possível sincronizar|Failed to send|404|Failed to fetch/i
/** Cria no Auth (e em tab_usuarios, pela API com service role); com a API indisponível, tenta signUp (só Auth). */
export async function sincronizarAuthAoCriarUsuario({ email, senha, nome, lojaId, perfil, cargoId, ativo, idsAcesso }) {
  const novoUsuario = { acao: 'criar', email, senha, nome, lojaId, perfil, cargoId, ativo, idsAcesso, persistirPerfil: true }
  try { // o caminho normal é a API com service role
    return await gerenciarUsuarioAuth(novoUsuario)
  } catch (falha) {
    if (!API_USUARIOS_INDISPONIVEL.test(falha?.message || '')) throw falha
    // Plano B frágil: grava só no Auth; quem chamou ainda precisa inserir em tab_usuarios.
    const criadoNoAuth = await criarAuthUsuarioViaSignUp({ email, senha, nome, lojaId })
    return { ...criadoNoAuth, perfilPersistido: false }
  }
}

// A senha NUNCA vai para o estado do app (fase 7.2): RPCs e API não a devolvem
// e as leituras diretas também não a expõem.
const CAMPOS_USUARIO_APP = [
  ['id', 'id', conv.cru],
  ['name', 'nome', conv.cru],
  ['email', 'email', conv.cru],
  ['usuario', 'usuario', conv.ouNulo],
  ['role', 'perfil', conv.cru],
  ['active', 'ativo', conv.cru],
  // Cadastros antigos gravaram ids_acesso=[]: nesse caso vale o padrão do perfil.
  // Uma lista explícita nunca é substituída.
  ['accessIds', 'ids_acesso', (v, r) => (Array.isArray(v) && v.length ? v : acessosIniciaisDoPerfil(r.perfil))],
  ['lojaId', 'loja_id', conv.ouNulo],
  ['cargoId', 'cargo_id', conv.ouNulo],
  ['superAdmin', 'super_admin', conv.ou(false)],
  ['permissoesAcoes', 'permissoes_acoes', conv.ouNovo(() => ({}))],
]

/** Converte a linha de tab_usuarios (vinda da API ou da RPC) para o formato do app; espelha dbParaUsuario. */
export function mapUsuarioDb(linha) {
  return linha ? doBanco(linha, CAMPOS_USUARIO_APP) : null
}
// Por padrão encerra só a sessão deste navegador. O signOut() da biblioteca é
// global e desconectaria a conta em todos os aparelhos (caixa, cozinha, tablet);
// isso fica restrito a quem pedir, como no usuário inativado.
export async function logoutSupabaseAuth({ todosOsAparelhos = false } = {}) {
  try { await supabase.auth.signOut({ scope: todosOsAparelhos ? 'global' : 'local' }) } catch { /* falha aqui não impede o restante */ }
}
// Espera a sessão (JWT) anexar antes de carregar os dados: na partida a frio o
// getSession() às vezes ainda vem vazio, então consulta em intervalos curtos.
async function aguardarSessao(timeoutMs = 2500) {
  const limite = Date.now() + Number(timeoutMs)
  const lerSessao = async () => (await supabase.auth.getSession()).data?.session ?? null
  return tentarOuPadrao(async () => {
    let sessao = await lerSessao()
    while (!sessao && Date.now() < limite) {
      await pausar(150)
      sessao = await lerSessao()
    }
    return sessao
  }, null)
}
// "presente" | "ausente" | "indefinida" (falha de rede): ver lib/sessaoAuth.js.
export async function verificarSessaoAuth() {
  return estadoSessaoAuth(supabase.auth)
}
// E-mail do usuário da sessão atual (para restaurar o login após reload).
export async function getSessionEmail() {
  try { const { data } = await supabase.auth.getSession(); return data?.session?.user?.email ?? null } catch { return null }
}

// ════════════════════════════════════════════════════════════
//  Auditoria (migration 045) — trilha de ações (tolerante)
// ════════════════════════════════════════════════════════════
function dbParaAuditoria(r) {
  return {
    id: r.id, lojaId: r.loja_id, usuarioId: r.usuario_id, usuarioNome: r.usuario_nome ?? "",
    acao: r.acao, entidade: r.entidade ?? "", entidadeId: r.entidade_id ?? null,
    dados: r.dados ?? null, userAgent: r.user_agent ?? "", criadoEmISO: r.criado_em,
    // Campos da Auditoria Gerencial (migration 053) — tolerantes (null se ausentes)
    codigoEvento: r.codigo_evento ?? null, nivelRisco: r.nivel_risco ?? null,
    usuarioEmail: r.usuario_email ?? null, usuarioPerfil: r.usuario_perfil ?? null,
    dadosAnteriores: r.dados_anteriores ?? null, dadosNovos: r.dados_novos ?? null,
    resumoDados: r.resumo_dados ?? null, origem: r.origem ?? null,
    ipOrigem: r.ip_origem ?? null, dispositivo: r.dispositivo ?? null, navegador: r.navegador ?? null,
    analisado: r.analisado ?? false, statusAnalise: r.status_analise ?? null,
  }
}
// Marca um evento como analisado (tolerante: se a migration 053 ainda não foi
// aplicada, retorna false sem quebrar — a UI atualiza o estado local mesmo assim).
export async function marcarAuditoriaAnalisada(id) {
  try {
    const { error } = await supabase.from('tab_auditoria')
      .update({ analisado: true, status_analise: 'Analisado' }).eq('id', id)
    return !error
  } catch { return false }
}
export async function fetchAuditoria(lojaId, limite = LIMITE_AUDITORIA) {
  let q = supabase.from('tab_auditoria').select('*').order('criado_em', { ascending: false }).limit(limite)
  if (lojaId != null) q = q.eq('loja_id', lojaId)
  const { data, error } = await q
  // Só a leitura geral serve de ponto de partida para buscar depois apenas o que é novo.
  if (lojaId == null) {
    ultimoIdDaAuditoria = error || !data?.length ? null : maiorId(data)
    sessaoDaAuditoria = sessaoDaAba()
  }
  if (error || !data) return []
  return data.map(dbParaAuditoria)
}
const LIMITE_AUDITORIA = 500
// Folga para um registro de id menor que foi confirmado depois de um maior.
const FOLGA_ID_AUDITORIA = 20
let ultimoIdDaAuditoria = null
// Outra pessoa entrou na mesma aba: a lista é relida inteira, sem aproveitar a de quem saiu.
let sessaoDaAuditoria = null
const sessaoDaAba = () => { try { return sessionStorage.getItem(ACCESS_SESSION_KEY) } catch { return null } }
const maiorId = (linhas) => linhas.reduce((maior, l) => Math.max(maior, Number(l.id) || 0), 0)
/** Junta os registros novos aos que já estão na tela, do mais recente para o mais antigo. */
export function juntarAuditoria(novos, atuais, limite = LIMITE_AUDITORIA) {
  const ids = new Set(novos.map((n) => n.id))
  return [...novos, ...(atuais || []).filter((a) => !ids.has(a.id))]
    .sort((a, b) => new Date(b.criadoEmISO) - new Date(a.criadoEmISO)).slice(0, limite)
}
async function fetchAuditoriaNova() {
  const { data, error } = await supabase.from('tab_auditoria').select('*').gt('id', ultimoIdDaAuditoria - FOLGA_ID_AUDITORIA)
    .order('id', { ascending: false }).limit(LIMITE_AUDITORIA)
  if (error) throw error
  ultimoIdDaAuditoria = Math.max(ultimoIdDaAuditoria ?? 0, maiorId(data || []))
  return (data || []).map(dbParaAuditoria)
}
export async function registrarAuditoria(a) {
  try {
    // `entidade_id` é bigint no banco — várias telas (transferir mesa, criar pedido no
    // caixa, etc.) passam o id do PEDIDO como entidadeId, mas esse id é texto (ex.:
    // "PED-672691470"), não numérico. Causava "invalid input syntax for type bigint"
    // (achado testando transferir mesa em homologação, só visível depois de corrigir o
    // log mudo acima). Guarda a referência original em `dados` quando não for inteiro,
    // em vez de inventar um id numérico ou perder a rastreabilidade.
    const idNumerico = /^-?\d+$/.test(String(a.entidadeId ?? '')) ? a.entidadeId : null
    const dados = idNumerico == null && a.entidadeId != null ? { ...(a.dados || {}), entidadeRef: a.entidadeId } : (a.dados ?? null)
    const payload = { loja_id: a.lojaId ?? null, usuario_id: a.usuarioId ?? null, usuario_nome: a.usuarioNome || null, acao: a.acao, entidade: a.entidade || null, entidade_id: idNumerico, dados, user_agent: a.userAgent || null }
    const { data, error } = await supabase.from('tab_auditoria').insert([payload]).select().single()
    // Investigando falha de RLS intermitente (42501) ao gravar auditoria em homologação:
    // loga também o payload enviado (sem user_agent, que só polui) pra comparar loja_id
    // de verdade enviado contra o esperado, da próxima vez que acontecer.
    if (error) { console.error('Falha ao gravar auditoria:', error, { loja_id: payload.loja_id, usuario_id: payload.usuario_id, acao: payload.acao }); return null }
    return dbParaAuditoria(data)
  } catch (err) { console.error('Falha ao gravar auditoria:', err); return null }
}
export function escutarAuditoria(onMudanca) {
  // A cada registro novo baixa só o que falta, não as 500 linhas outra vez (economia de tráfego).
  const reload = async () => {
    try {
      if (ultimoIdDaAuditoria == null || sessaoDaAuditoria !== sessaoDaAba()) { onMudanca(await fetchAuditoria(null)); return }
      const novos = await fetchAuditoriaNova()
      onMudanca((atuais) => juntarAuditoria(novos, atuais))
    } catch { /* ignora: o próximo evento recarrega */ }
  }
  return assinarTabela('ch_auditoria_', 'tab_auditoria', reload, { eventos: ['INSERT'] })
}

// Cria/atualiza a assinatura de uma loja (super admin). Upsert por loja_id.
export async function salvarAssinatura(lojaId, campos) {
  const payload = { loja_id: lojaId, atualizado_em: new Date().toISOString() }
  if (campos.planoId !== undefined)     payload.plano_id = campos.planoId
  if (campos.status !== undefined)      payload.status = campos.status
  if (campos.dataInicio !== undefined)  payload.data_inicio = campos.dataInicio || null
  if (campos.dataFim !== undefined)     payload.data_fim = campos.dataFim || null
  if (campos.dataTrialFim !== undefined) payload.data_trial_fim = campos.dataTrialFim || null
  if (campos.precoMensal !== undefined) payload.preco_mensal = campos.precoMensal
  if (campos.observacoes !== undefined) payload.observacoes = campos.observacoes
  const { data, error } = await supabase.from('tab_assinaturas').upsert(payload, { onConflict: 'loja_id' }).select().single()
  if (error) throw error
  return dbParaAssinatura(data)
}

// ════════════════════════════════════════════════════════════
//  Módulos e telas por empresa (migration 326) — tolerante: sem a
//  migration no banco, a lista vem vazia e nada muda no acesso.
// ════════════════════════════════════════════════════════════
export async function fetchLiberacoes() {
  const { data, error } = await supabase.from('tab_loja_liberacoes').select('*')
  if (error || !data) return []
  return data.map((r) => ({ lojaId: r.loja_id, alvoTipo: r.alvo_tipo, alvo: r.alvo, modo: r.modo, demoFim: r.demo_fim, valorMensal: r.valor_mensal != null ? Number(r.valor_mensal) : null, observacoes: r.observacoes ?? '', atualizadoEm: r.atualizado_em }))
}
export function escutarLiberacoes(onMudanca) {
  const reload = recarregarSempre(() => fetchLiberacoes(), onMudanca)
  return assinarTabela('ch_liberacoes_', 'tab_loja_liberacoes', reload)
}
// Só o administrador geral (o banco confere). acao: incluir | remover | demo | contratar | restaurar.
export async function salvarLiberacao({ lojaId, alvoTipo, alvo, acao, valorMensal = null, observacoes = '' }) {
  const { error } = await supabase.rpc('app_loja_liberacao_salvar', { p_loja_id: lojaId, p_alvo_tipo: alvoTipo, p_alvo: alvo, p_acao: acao, p_valor_mensal: valorMensal, p_observacoes: observacoes || null })
  if (error) throw error
}
export async function fetchHistoricoLiberacoes(lojaId) {
  const { data, error } = await supabase.from('tab_loja_liberacoes_historico').select('*').eq('loja_id', lojaId).order('em', { ascending: false }).limit(200)
  if (error) throw error
  return (data || []).map((r) => ({ id: r.id, alvoTipo: r.alvo_tipo, alvo: r.alvo, acao: r.acao, demoFim: r.demo_fim, valorMensal: r.valor_mensal != null ? Number(r.valor_mensal) : null, observacoes: r.observacoes ?? '', usuario: r.usuario ?? '', em: r.em }))
}

// ─── tab_formas_pagamento: CRUD e Realtime ───
async function fetchFormasPagamento() {
  const linhas = await lerRpcOuSelect(
    'app_listar_formas_pagamento',
    selecaoLista('tab_formas_pagamento', '*', { coluna: 'id', crescente: true }),
  )
  return linhas.map((linha) => dbParaForma(linha))
}
async function inserirFormaPagamento(f) {
  const gravada = await inserirUm('tab_formas_pagamento', formaParaDb(f))
  return dbParaForma(gravada)
}
async function atualizarFormaPagamento(id, campos) {
  await atualizarLinha('tab_formas_pagamento', id, campos)
}
function escutarFormasPagamento(onMudanca) {
  const reload = recarregarSemZerar(fetchFormasPagamento, onMudanca)
  return assinarTabela('ch_formas_', 'tab_formas_pagamento', reload)
}

// Guarda um pagamento no histórico; a falha só gera aviso, nunca interrompe a venda.
async function registrarPagamento(p) {
  const resposta = await supabase.from('tab_pagamentos').insert([{
    mesa: p.mesa, comandas: p.comandas,
    total: p.total, troco: p.troco, detalhes: p.detalhes,
  }])
  if (resposta.error) console.warn('Falha ao registrar pagamento:', resposta.error.message)
}

function dbParaForma(linha) {
  return { id: linha.id, nome: linha.nome, tipo: linha.tipo, permiteTroco: linha.permite_troco, active: linha.ativo, lojaId: linha.loja_id ?? null }
}

// Trilha de auditoria das licenças (migration 031)
export async function registrarLicencaHistorico({ lojaId, acao, motivo = null, usuarioEmail = null }) {
  const { error } = await supabase.from('tab_licenca_historico')
    .insert([{ loja_id: lojaId, acao, motivo, usuario_email: usuarioEmail }])
  if (error) throw error
}
// Lê a trilha de auditoria de uma empresa (tela Licenças de Uso, admin geral)
export async function fetchLicencaHistorico(lojaId, limite = 20) {
  const { data, error } = await supabase.from('tab_licenca_historico')
    .select('id, acao, motivo, usuario_email, criado_em')
    .eq('loja_id', lojaId)
    .order('criado_em', { ascending: false })
    .limit(limite)
  if (error) throw error
  return (data || []).map((r) => ({ id: r.id, acao: r.acao, motivo: r.motivo, usuarioEmail: r.usuario_email, criadoEm: r.criado_em }))
}

// ─── tab_lojas: CRUD e Realtime (multiempresa) ───
function dbParaLoja(linha) {
  return {
    id: linha.id, nome: linha.nome, prefixo: linha.prefixo, active: linha.ativo,
    plano: linha.plano ?? 'free', emailResponsavel: linha.email_responsavel ?? null,
    licencaBloqueada: linha.licenca_bloqueada === true, logoUrl: linha.logo_url ?? null,
    documento: linha.documento ?? null, modoUso: linha.modo_uso ?? 'interno',
    licencaValidade: linha.licenca_validade ?? null, configExterno: linha.config_externo ?? {},
    configCrm: linha.config_crm ?? {}, funcionamento: linha.funcionamento ?? null,
  }
}
async function fetchLojas() {
  // RPC security definer app_listar_lojas (HML endurecido): a identidade vem só
  // do JWT / app_caller_email(); o super_admin vê todas as lojas e o usuário
  // comum, só a própria. Ela é authenticated-only (sem EXECUTE para anon), por
  // isso o SELECT legado continua necessário para o CardapioPublico (anon)
  // funcionar.
  return listarRpcComFallback(
    'app_listar_lojas',
    () => supabase.from('tab_lojas').select('*').order('id', { ascending: true }),
    dbParaLoja,
  )
}
// Migration 124: tab_lojas fechada a authenticated/anon. O CREATE passa por
// app_criar_loja (security definer, SUPER-ONLY). A função não tem chamador hoje
// no App.jsx (código morto), mas foi migrada mesmo assim para não deixar um
// acesso direto órfão sobrando na tabela protegida.
async function inserirLoja(loja) {
  const criada = await chamarRpc('app_criar_loja', {
    p_nome: loja.nome,
    p_prefixo: loja.prefixo,
    p_plano: loja.plano || 'free',
    p_email_responsavel: loja.emailResponsavel || null,
    p_documento: loja.documento || null,
  })
  return { id: criada.id, nome: criada.nome, prefixo: criada.prefixo, active: criada.ativo, plano: criada.plano ?? 'free' }
}

// ─── Onboarding SaaS: cria loja + admin + dados iniciais ───
// Migration 124: os passos 2 (prefixo único) e 3 (criação da loja) são
// resolvidos de forma ATÔMICA dentro de app_criar_loja (SUPER-ONLY, coerente
// com a regra de que só o administrador geral cadastra empresas; canAccess e
// isSuperAdmin já protegem a tela que chama criarEmpresa() no App.jsx). O erro
// loja_prefixo_duplicado substitui a checagem manual de antes, que tinha uma
// janela (TOCTOU) entre dois round-trips do cliente. O passo 1 (e-mail único) e
// o seed de tab_formas_pagamento continuam como estavam: tab_usuarios e
// tab_formas_pagamento ficam fora do escopo desta migration (domínio de
// Auth/Usuários, e esta tarefa não regride o acesso a elas).
export async function cadastrarEmpresa({ nomeLoja, prefixo, nomeResponsavel = '', email = '', senha = '', documento = null, modoUso = 'interno', logoUrl = '', cargoId = null, cargoNome = 'Gestor' }) {
  // O gestor é opcional: com e-mail e senha cria o login; sem eles cria só a
  // empresa (os usuários entram depois, na tela "Usuários").
  const criarGestor = !!(email && senha)
  // 1. E-mail único (só quando há gestor)
  if (criarGestor) {
    const { data: jaExiste } = await supabase.from('tab_usuarios').select('id').eq('email', email).maybeSingle()
    if (jaExiste) throw new Error('Já existe um usuário com este e-mail.')
  }
  // 2/3. Cria a loja (a RPC confere o prefixo único de forma atômica)
  const { data: loja, error: erroDaLoja } = await supabase.rpc('app_criar_loja', {
    p_nome: nomeLoja, p_prefixo: prefixo, p_plano: 'free', p_email_responsavel: email || null,
    p_documento: documento || null, p_modo_uso: modoUso || 'interno', p_logo_url: logoUrl || null,
  })
  if (erroDaLoja) {
    if (/loja_prefixo_duplicado/.test(erroDaLoja.message || '')) throw new Error('Já existe uma loja com este prefixo. Escolha outras iniciais.')
    throw erroDaLoja
  }
  const lojaId = loja.id
  // 4. Cria o gestor (acesso total) pela API, que grava só o HASH (fase 7.2.1),
  //    nunca a senha em texto claro, e sincroniza o Supabase Auth para o login/JWT.
  if (criarGestor) {
    await gerenciarUsuarioAuth({
      acao: 'criar',
      email,
      senha,
      nome: nomeResponsavel,
      lojaId,
      perfil: cargoNome || 'Gestor',
      cargoId: cargoId || null,
      ativo: true,
      idsAcesso: ['tablet', 'kitchen', 'panel', 'cashier', 'admin'],
      persistirPerfil: true,
    })
  }
  // 5. Seed de categorias e de formas de pagamento padrão da nova loja.
  // Com tab_categorias fechada (migration 124), o seed passa por
  // app_criar_categoria (quem chama é super_admin nesta etapa, então pode criar
  // na loja recém-criada). p_ordem mantém a sequência 1..5 do insert direto de
  // antes (`ordem: i + 1`); sem ele as 5 categorias cairiam no default da
  // coluna (0) e ficariam empatadas e fora de ordem.
  try { // categorias padrão
    const categoriasIniciais = ['Entradas', 'Pratos principais', 'Lanches', 'Bebidas', 'Sobremesas']
    for (const [posicao, nomeCategoria] of categoriasIniciais.entries()) {
      await supabase.rpc('app_criar_categoria', { p_loja_id: lojaId, p_nome: nomeCategoria, p_ordem: posicao + 1 })
    }
  } catch { /* falha aqui não impede o restante */ }
  try { // formas de pagamento padrão
    const formasIniciais = [
      ['Dinheiro', 'dinheiro', true],
      ['Cartão de Crédito', 'cartao_credito', false],
      ['Cartão de Débito', 'cartao_debito', false],
      ['PIX', 'pix', false],
    ]
    await supabase.from('tab_formas_pagamento').insert(
      formasIniciais.map(([nome, tipo, permite_troco]) => ({ nome, tipo, permite_troco, loja_id: lojaId })),
    )
  } catch { /* falha aqui não impede o restante */ }
  return { loja: { id: loja.id, nome: loja.nome, prefixo: loja.prefixo, active: loja.ativo, plano: loja.plano }, email }
}
// Migration 124: tab_lojas fechada a authenticated/anon. O UPDATE passa por
// app_atualizar_loja, com payload jsonb e allowlist explícita no servidor (nome,
// prefixo, documento, modo_uso, logo_url, ativo, config_externo, config_crm,
// licenca_validade, licenca_bloqueada, licenca_motivo). `campos` já chega no
// formato de coluna do banco em todos os 7 pontos de uso atuais do App.jsx
// (toggleLoja, salvarLogoEmpresa, salvarConfigExterno, salvarConfigCrm,
// setValidadeLicenca, setLicencaEmpresa, editarLoja e salvarIdentidadeLoja):
// é repassado como patch, sem transformação.
async function atualizarLoja(id, campos) {
  await chamarRpc('app_atualizar_loja', { p_loja_id: id, p_patch: campos || {} })
}
// Horário de funcionamento (migration 110), por app_salvar_funcionamento_loja.
export async function salvarFuncionamentoLoja(id, funcionamento) {
  await chamarRpc('app_salvar_funcionamento_loja', { p_loja_id: id, p_funcionamento: funcionamento })
  return true
}
// app_excluir_loja (124) nunca exclui fisicamente, a mesma decisão de
// app_excluir_mesa (122): sem FK/CASCADE apontando para tab_lojas no schema, um
// DELETE físico deixaria dados órfãos em silêncio. Sempre lança
// 'loja_exclusao_nao_permitida'; use atualizarLoja(id, { ativo: false }).
export async function excluirLoja(id) {
  await chamarRpc('app_excluir_loja', { p_loja_id: id })
}
// O Realtime direto em tab_lojas para a EQUIPE (authenticated) deixou de
// funcionar na migration 124: a RLS deny-all bloqueia o SELECT e o
// postgres_changes nunca entrega o evento. Resta a carga inicial por
// app_listar_lojas, sem assinatura (mesmo padrão de escutarCupons/121 e
// escutarMesas/122); as ações de CRUD já atualizam o estado local de quem
// chama (App.jsx). Não confundir com escutarLojaPublica (anon, cardápio
// público), que já virou polling por pub_loja_por_prefixo na migration 123 e
// não é tocada aqui.
function escutarLojas(onMudanca) {
  const entregarSeHouver = (lista) => { if (Array.isArray(lista) && lista.length > 0) onMudanca(lista) }
  return cargaInicialSemAssinatura(() => fetchLojas(), entregarSeHouver)
}

// ════════════════════════════════════════════════════════════
//  loja_fiscal_emitente (migration 107) — cadastro PRIVADO do emitente
//  NFC-e. Extensão 1:1 de tab_lojas, protegida por RLS (só super/loja).
//  fetchLojas() NÃO retorna esses dados; use as funções abaixo.
// ════════════════════════════════════════════════════════════
// RPC ausente (migration ainda não aplicada) → usa o caminho antigo (tabela).
const rpcEmitenteAusente = (e) =>
  /^(42883|PGRST202)$/.test(String(e?.code || '')) || /could not find the function|function .* does not exist/i.test(String(e?.message || ''))

export async function fetchLojaFiscalEmitente(lojaId) {
  if (lojaId == null) return null
  // 1º pela RPC (175): funciona com a ACL endurecida do HML, onde o usuário
  // logado não lê a tabela direto.
  const rpc = await supabase.rpc('app_fiscal_emitente_da_loja', { p_loja_id: lojaId })
  if (!rpc.error && rpc.data?.ok) return dbParaEmitente(rpc.data.emitente)
  if (rpc.error && !rpcEmitenteAusente(rpc.error)) console.warn('fetchLojaFiscalEmitente:', rpc.error.message)
  if (!rpc.error && rpc.data?.ok === false) return null
  const { data: linha, error: erroDeLeitura } = await supabase
    .from('loja_fiscal_emitente').select('*').eq('loja_id', lojaId).maybeSingle()
  if (erroDeLeitura) {
    // A RLS de leitura FILTRA linhas (não gera erro): o registro de outra loja
    // simplesmente não aparece. Aqui só chega erro de INFRA. "Tabela ausente"
    // (42P01) = migration 107 pendente, tratada como "sem cadastro" em
    // silêncio; qualquer outro erro é logado (não fica escondido), mas a UI
    // segue sem quebrar.
    if (erroDeLeitura.code !== '42P01') console.warn('fetchLojaFiscalEmitente:', erroDeLeitura.message)
    return null
  }
  return dbParaEmitente(linha)
}
// UPSERT por loja_id: cria ou atualiza o registro da própria loja. O loja_id é
// definido AQUI (nunca vem do formulário), impedindo burlar o RLS de outra loja.
// Só grava os campos enviados (normalizados) — não apaga dados fora do payload
// além do que o próprio formulário controla.
export async function salvarLojaFiscalEmitente(lojaId, dados) {
  if (lojaId == null) throw new Error('loja_id obrigatório para salvar o emitente.')
  // 1º pela RPC (189): a tela não precisa de escrita direta na tabela
  // (no HML a ACL endurecida não dá). Sem a 189, segue o caminho antigo.
  const rpc = await supabase.rpc('app_fiscal_emitente_salvar', { p_loja_id: lojaId, p_dados: emitenteParaDb(dados) })
  if (!rpc.error) {
    if (rpc.data?.ok) return dbParaEmitente(rpc.data.emitente)
    throw new Error(rpc.data?.code === 'FORBIDDEN'
      ? 'Você não tem permissão para alterar o cadastro fiscal desta empresa.'
      : `Não foi possível salvar o cadastro fiscal (${rpc.data?.code || 'erro'}).`)
  }
  if (!rpcEmitenteAusente(rpc.error)) throw rpc.error
  const payload = { ...emitenteParaDb(dados), loja_id: lojaId, atualizado_em: new Date().toISOString() }
  const gravar = (linha) => supabase.from('loja_fiscal_emitente').upsert([linha], { onConflict: 'loja_id' }).select().single()
  let { data, error } = await gravar(payload)
  // Contingência: migration 109 (segmento e flags) ainda não aplicada → reenvia
  // sem essas colunas para não bloquear o cadastro (compatibilidade transitória).
  if (error && (error.code === '42703' || error.code === 'PGRST204')) {
    const semColunas109 = { ...payload }
    for (const coluna of CAMPOS_EMITENTE_109) delete semColunas109[coluna]
    ;({ data, error } = await gravar(semColunas109))
  }
  if (error) throw error
  return dbParaEmitente(data)
}
export function escutarLojaFiscalEmitente(onMudanca, lojaId = null) {
  const reload = recarregarSempre(() => fetchLojaFiscalEmitente(lojaId), onMudanca)
  const aoSubscrever = (estado) => { if (estado === 'SUBSCRIBED' && lojaId != null) reload() }
  return assinarTabela('ch_loja_fiscal_emitente_', 'loja_fiscal_emitente', reload, { aoSubscrever })
}

// ─── loja_fiscal_nfce (migration 117): NFC-e SIMULADAS (sem valor fiscal) ───
//  Numeração ATÔMICA por RPC (lock do emitente); registro por RPC. Tolerante se
//  a 117 não estiver aplicada (a UI segue funcionando na pré-validação).
export function dbParaNfce(linha) {
  if (!linha) return null
  const nota = {
    id: linha.id, lojaId: linha.loja_id ?? null,
    ambiente: linha.ambiente ?? 'simulacao', serie: linha.serie ?? 1, numero: linha.numero ?? null,
    chave: linha.chave ?? '', protocolo: linha.protocolo ?? null, status: linha.status ?? 'autorizada',
    valorTotal: linha.valor_total != null ? Number(linha.valor_total) : 0, qtdItens: linha.qtd_itens ?? 0,
    qrUrl: linha.qr_url ?? '', documento: linha.documento ?? {}, emitidaEm: linha.emitida_em ?? null,
  }
  return nota
}

// Aloca o próximo número da NFC-e (atômico no banco). Lança com .code em erro
// controlado (SEM_EMITENTE, FORBIDDEN) para a UI orientar o usuário.
export async function reservarNumeroNfce(lojaId) {
  if (lojaId == null) throw Object.assign(new Error('Selecione a empresa.'), { code: 'INVALID_INPUT' })
  const { data, error } = await supabase.rpc('app_reservar_numero_nfce', { p_loja_id: lojaId })
  if (error) {
    if (error.code === '42883' || error.code === '42P01') {
      throw Object.assign(new Error('Recurso de emissão ainda não instalado no banco (migration 117 pendente).'), { code: 'MIGRACAO_PENDENTE' })
    }
    throw error
  }
  if (!data?.ok) throw Object.assign(new Error(data?.code || 'Falha ao reservar número.'), { code: data?.code || 'ERRO' })
  return { numero: data.numero, serie: data.serie, ambiente: data.ambiente }
}

// Registra a nota simulada já montada (documento/chave/protocolo/QR).
export async function registrarNfceSimulada(lojaId, nota) {
  if (lojaId == null) throw Object.assign(new Error('Selecione a empresa.'), { code: 'INVALID_INPUT' })
  const { data, error } = await supabase.rpc('app_registrar_nfce_simulada', {
    p_loja_id: lojaId,
    p_ambiente: nota.ambiente || 'simulacao',
    p_serie: nota.serie ?? 1,
    p_numero: nota.numero,
    p_chave: nota.chave,
    p_protocolo: nota.protocolo ?? null,
    p_status: nota.status || 'autorizada',
    p_valor: nota.valorTotal ?? 0,
    p_qtd: nota.qtdItens ?? 0,
    p_qr_url: nota.qrUrl || '',
    p_documento: nota.documento || {},
  })
  if (error) throw error
  if (!data?.ok) throw Object.assign(new Error(data?.code || 'Falha ao registrar a nota.'), { code: data?.code || 'ERRO' })
  return data.id
}

export async function fetchNfceEmitidas(lojaId) {
  if (lojaId == null) return []
  const { data: linhas, error } = await supabase
    .from('loja_fiscal_nfce').select('*')
    .eq('loja_id', lojaId).order('emitida_em', { ascending: false }).limit(100)
  if (error) {
    if (error.code !== '42P01') console.warn('fetchNfceEmitidas:', error.message)
    return []
  }
  return (linhas || []).map(dbParaNfce)
}

export function escutarNfceEmitidas(onMudanca, lojaId = null) {
  const reload = recarregarSempre(() => fetchNfceEmitidas(lojaId), onMudanca)
  const aoSubscrever = (estado) => { if (estado === 'SUBSCRIBED' && lojaId != null) reload() }
  return assinarTabela('ch_loja_fiscal_nfce_', 'loja_fiscal_nfce', reload, { aoSubscrever })
}

// ─── tab_comandas: registro das comandas geradas (validação) ───
const CAMPOS_COMANDA = [
  ['codigo', 'codigo', conv.cru],
  ['lojaId', 'loja_id', conv.cru],
  ['ativo', 'ativo', conv.naoFalso],
]
async function fetchComandas() {
  const linhas = await lerRpcOuSelect('app_listar_comandas', selecaoLista('tab_comandas', 'codigo, loja_id, ativo'))
  return linhas.map((linha) => doBanco(linha, CAMPOS_COMANDA))
}
export async function toggleComandaAtivo(codigo, ativo) {
  await resolverConsulta(supabase.from('tab_comandas').update({ ativo }).eq('codigo', codigo))
}
async function inserirComandas(codigos, lojaId) {
  const linhas = codigos.map((codigo) => ({ codigo, loja_id: lojaId }))
  await resolverConsulta(supabase.from('tab_comandas').upsert(linhas, { onConflict: 'codigo', ignoreDuplicates: true }))
}
export async function excluirComanda(codigo) {
  await resolverConsulta(supabase.from('tab_comandas').delete().eq('codigo', codigo))
}
export async function renomearComanda(codigoAntigo, codigoNovo, lojaId) {
  // A chave primária não aceita UPDATE simples: insere a nova e remove a antiga.
  await inserirComandas([codigoNovo], lojaId)
  await excluirComanda(codigoAntigo)
}
function escutarComandas(onMudanca) {
  const reload = recarregarSemZerar(fetchComandas, onMudanca)
  return assinarTabela('ch_comandas_', 'tab_comandas', reload)
}

// ════════════════════════════════════════════════════════════
//  tab_dispositivos — controle de versão por aparelho
// ════════════════════════════════════════════════════════════
function mapDispositivo(r) {
  return {
    deviceId: r.device_id, nome: r.nome || '', versao: r.versao || '',
    userEmail: r.user_email || '', lojaId: r.loja_id ?? null,
    plataforma: r.plataforma || '', standalone: !!r.standalone,
    ultimaAtividade: r.ultima_atividade, criadoEm: r.criado_em,
    mesa: r.mesa ?? null,
  }
}
async function registrarDispositivo({ deviceId, versao, lojaId = null, plataforma = null, standalone = false, mesa = null }) {
  if (!deviceId) return
  // Ownership (migration 125): a RPC exige a prova de que este aparelho tem uma
  // sessão ativa (tab_user_sessions), o mesmo session_token usado por
  // app_sessao_* e app_page_stay_* (ACCESS_SESSION_KEY no sessionStorage). Sem
  // token a RPC falha fechada (device_session_mismatch); nunca se cria um token
  // paralelo.
  let tokenDaSessao = null
  try { tokenDaSessao = sessionStorage.getItem(ACCESS_SESSION_KEY) } catch { /* sessionStorage indisponível */ }
  await chamarRpc('app_dispositivo_registrar', {
    p_device_id: deviceId, p_versao: versao, p_plataforma: plataforma, p_standalone: !!standalone,
    p_mesa: mesa != null ? String(mesa) : null, p_loja_id: lojaId, p_session_token: tokenDaSessao,
  })
}
export async function fetchDispositivos() {
  const lista = await chamarRpc('app_dispositivos_listar')
  return (lista || []).map(mapDispositivo)
}
export async function renomearDispositivo(deviceId, nome, lojaId = undefined) {
  await chamarRpc('app_dispositivo_renomear', { p_device_id: deviceId, p_nome: nome, p_loja_id: lojaId ?? null })
}
export async function removerDispositivo(deviceId) {
  await chamarRpc('app_dispositivo_remover', { p_device_id: deviceId })
}
// tab_dispositivos ficou fechada aos clientes (migration 125): o Realtime por
// postgres_changes exige SELECT direto sob RLS, o que não combina com a tabela
// fechada. No lugar entram a carga por RPC e um polling controlado.
export function escutarDispositivos(onMudanca) {
  let ativo = true
  const reload = async () => {
    const lista = await fetchDispositivos()
    if (ativo) onMudanca(lista)
  }
  const parar = repetirLeitura(reload, () => 60000, { imediato: true, pausaOculto: true })
  return () => { ativo = false; parar() }
}

// ─── tab_categorias: CRUD e Realtime ───
const CAMPOS_CATEGORIA = [
  ['id', 'id', conv.cru],
  ['nome', 'nome', conv.cru],
  ['active', 'ativo', conv.cru],
  ['ordem', 'ordem', conv.cru],
  ['lojaId', 'loja_id', conv.ouNulo],
  ['setorId', 'setor_id', conv.ouNulo],
  ['impressoraId', 'impressora_id', conv.ouNulo],
]
const dbParaCategoria = (r) => doBanco(r, CAMPOS_CATEGORIA)
// Migration 124: tab_categorias fechada a authenticated/anon (mesmo motivo de
// tab_cupons/121 e tab_mesas/122: a policy pública using(true) virou uma "bomba
// latente"). Listar, criar, atualizar e excluir passam por app_listar_categorias,
// app_criar_categoria, app_atualizar_categoria e app_excluir_categoria
// (security definer, tenant resolvido no servidor).
async function fetchCategorias(lojaId = null) {
  const categorias = await chamarRpc('app_listar_categorias', { p_loja_id: lojaId ?? null })
  return (categorias || []).map(dbParaCategoria)
}
// Setor ou impressora da categoria: vazio ou ausente significa sem vínculo.
const vinculoOuNulo = (v) => (v != null && v !== '' ? v : null)
async function inserirCategoria(nome, lojaId = null, extras = {}) {
  const criada = await chamarRpc('app_criar_categoria', {
    p_loja_id: lojaId ?? null, p_nome: nome,
    p_setor_id: vinculoOuNulo(extras.setorId),
    p_impressora_id: vinculoOuNulo(extras.impressoraId),
    // Só cadastrarEmpresa() informa (ordem sequencial do seed padrão). No
    // formulário normal fica null e a RPC usa o default da coluna (0).
    p_ordem: extras.ordem ?? null,
  })
  return dbParaCategoria(criada)
}
async function atualizarCategoria(id, campos) {
  const informou = (chave) => Object.prototype.hasOwnProperty.call(campos, chave)
  const patch = {} // só os campos que o chamador informou
  if (informou('nome')) patch.nome = campos.nome
  if (informou('setorId')) patch.setor_id = campos.setorId || null
  if (informou('impressoraId')) patch.impressora_id = campos.impressoraId || null
  if (informou('active')) patch.ativo = campos.active !== false
  if (informou('ativo')) patch.ativo = campos.ativo !== false
  await chamarRpc('app_atualizar_categoria', { p_categoria_id: id, p_patch: patch })
}
async function excluirCategoria(id) {
  const { error: falha } = await supabase.rpc('app_excluir_categoria', { p_categoria_id: id })
  if (!falha) return
  // Migration 068: categoria_id tem FK "on delete restrict" e a RPC traduz a
  // violação (23503) em 'categoria_possui_produtos'. A tela já bloqueia isso
  // antes de chamar aqui (ver gestao/Categorias.jsx), mas a mensagem cobre a corrida
  // rara de outro aparelho vincular um produto entre a abertura da confirmação
  // e o clique em excluir.
  if (/categoria_possui_produtos/.test(falha.message || '')) {
    throw new Error(
      'Esta categoria tem produtos vinculados. Remova ou mude a categoria desses produtos antes de excluir — ou apenas inative a categoria.',
    )
  }
  throw falha
}
// O Realtime direto em tab_categorias deixou de funcionar na migration 124
// (mesmo motivo de tab_cupons/121 e tab_mesas/122): a RLS deny-all bloqueia o
// SELECT e o postgres_changes nunca entrega o evento. Resta a carga inicial por
// app_listar_categorias, sem assinatura: as ações de CRUD (inserirCategoria,
// atualizarCategoria, excluirCategoria) já atualizam o estado local de quem
// chama (App.jsx).
function escutarCategorias(onMudanca) {
  return cargaInicialSemAssinatura(() => fetchCategorias(), onMudanca)
}

// ─── Fila de impressão da cozinha (migration 077) ───
const CAMPOS_IMPRESSAO = [
  ['id', 'id', conv.cru],
  ['lojaId', 'loja_id', conv.ouNulo],
  ['pedidoId', 'pedido_id', conv.cru],
  ['setorId', 'setor_id', conv.ouNulo],
  ['setorNome', 'setor_nome', conv.cru],
  ['impressoraId', 'impressora_id', conv.ouNulo],
  ['impressoraNome', 'impressora_nome', conv.ou('')],
  ['impressoraDestino', 'impressora_destino', conv.ou('')],
  ['impressaoAuto', 'impressao_auto', conv.naoFalso],
  ['mesa', 'mesa', conv.ou('')],
  ['comanda', 'comanda', conv.ou('')],
  ['atendimento', 'atendimento', conv.ou('')],
  ['garcom', 'garcom', conv.ou('')],
  ['itens', 'itens', conv.lista],
  ['status', 'status', conv.seVazio('pendente')],
  ['origem', 'origem', conv.seVazio('sistema')],
  ['erroMsg', 'erro_msg', conv.seVazio('')],
  ['tentativas', 'tentativas', conv.numeroOuZero],
  ['precisaIntervencao', 'precisa_intervencao', conv.bool],
  ['criadoEmISO', 'criado_em', conv.cru],
  ['impressoEmISO', 'impresso_em', conv.cru],
  ['atualizadoEmISO', 'atualizado_em', conv.cru],
]
const dbParaImpressao = (r) => doBanco(r, CAMPOS_IMPRESSAO)
const CAMPOS_IMPRESSAO_DB = [
  ['lojaId', 'loja_id', conv.ouNulo],
  ['pedidoId', 'pedido_id', (v) => String(v || '')],
  ['setorId', 'setor_id', conv.ouNulo],
  ['setorNome', 'setor_nome', conv.cru],
  ['impressoraId', 'impressora_id', conv.ouNulo],
  ['impressoraNome', 'impressora_nome', conv.seVazio(null)],
  ['impressoraDestino', 'impressora_destino', conv.seVazio(null)],
  ['impressaoAuto', 'impressao_auto', conv.naoFalso],
  ['mesa', 'mesa', conv.seVazio(null)],
  ['comanda', 'comanda', conv.seVazio(null)],
  ['atendimento', 'atendimento', conv.seVazio(null)],
  ['garcom', 'garcom', conv.seVazio(null)],
  ['itens', 'itens', (v) => v || []],
  ['status', 'status', conv.seVazio('pendente')],
  ['origem', 'origem', conv.seVazio('sistema')],
  ['erroMsg', 'erro_msg', conv.seVazio(null)],
  ['tentativas', 'tentativas', conv.ou(0)],
  ['precisaIntervencao', 'precisa_intervencao', conv.bool],
]
const impressaoParaDb = (fila) => paraBanco(fila, CAMPOS_IMPRESSAO_DB)
async function fetchImpressoesCozinha(lojaId = null, { status = null, limite = 80 } = {}) {
  let busca = supabase.from('tab_impressoes_cozinha').select('*').order('criado_em', { ascending: false }).limit(limite)
  if (lojaId != null) busca = busca.eq('loja_id', lojaId)
  if (status) busca = busca.eq('status', status)
  const { data, error } = await busca
  // Sem a migration 077 a tela segue sem a fila, sem derrubar o app.
  if (error && !ehTabelaAusente(error)) throw error
  return error ? [] : (data || []).map(dbParaImpressao)
}
// Colunas da migration 078: se ela não foi aplicada, a gravação é refeita sem elas.
const ERRO_SEM_COLUNAS_078 = /impressora_id|impressao_auto|column/i
async function inserirImpressoesCozinha(filas = []) {
  if (!filas.length) { return [] }
  const linhas = filas.map((fila) => impressaoParaDb(fila))
  const gravar = (lote) => supabase.from('tab_impressoes_cozinha').insert(lote).select()
  let { data, error: falha } = await gravar(linhas)
  if (falha && ERRO_SEM_COLUNAS_078.test(falha.message || '')) {
    const semColunasNovas = linhas.map(({ impressora_id: _a, impressao_auto: _b, ...resto }) => resto)
    ;({ data, error: falha } = await gravar(semColunasNovas))
  }
  if (falha) throw falha
  return (data || []).map((linha) => dbParaImpressao(linha))
}
const REGRAS_IMPRESSAO = [
  ['status', 'status', (v) => v],
  ['erroMsg', 'erro_msg', (v) => v || null],
  ['tentativas', 'tentativas', (v) => v],
  ['precisaIntervencao', 'precisa_intervencao', (v) => !!v],
  ['impressoEmISO', 'impresso_em', (v) => v],
]
async function atualizarImpressaoCozinha(id, patch = {}) {
  const campos = patchParcial(patch, REGRAS_IMPRESSAO, { atualizado_em: new Date().toISOString() })
  // Impressa ou reimpressa: registra o momento e limpa pendência e erro.
  if (patch.status === 'impresso' || patch.status === 'reimpresso') {
    Object.assign(campos, {
      impresso_em: patch.impressoEmISO || new Date().toISOString(),
      precisa_intervencao: false,
      erro_msg: null,
    })
  }
  await atualizarLinha('tab_impressoes_cozinha', id, campos)
}
export function escutarImpressoesCozinha(aoMudar, lojaId = null) {
  const reload = recarregarSempre(() => fetchImpressoesCozinha(lojaId), aoMudar)
  const aoSubscrever = (estado) => { if (estado === 'SUBSCRIBED') reload() }
  return assinarTabela('ch_impressoes_', 'tab_impressoes_cozinha', reload, { emLoteMs: 150, aoSubscrever })
}
const formaParaDb = (f) => ({
  nome: f.nome, tipo: f.tipo, permite_troco: f.permiteTroco ?? false, ativo: f.active ?? true,
  ...(f.lojaId ? { loja_id: f.lojaId } : {}),
})

// ─── tab_cargos: CRUD e Realtime (perfis/cargos reutilizáveis) ───
function dbParaCargo(linha) {
  return { id: linha.id, nome: linha.nome, descricao: linha.descricao ?? '', active: linha.ativo }
}
async function fetchCargos() {
  // RPC security definer (migration 095); uma lista vazia não encerra a busca.
  return listarRpcComFallback(
    'app_listar_cargos',
    () => supabase.from('tab_cargos').select('*').order('nome', { ascending: true }),
    dbParaCargo,
  )
}
async function inserirCargo({ nome, descricao = '' }) {
  return dbParaCargo(await inserirUm('tab_cargos', { nome, descricao }))
}
async function atualizarCargo(id, campos) {
  await atualizarLinha('tab_cargos', id, campos)
}
async function excluirCargo(id) {
  await excluirLinha('tab_cargos', id)
}
function escutarCargos(onMudanca) {
  // Não apaga os cargos da tela quando RLS ou JWT ainda não resolveram (lista vazia).
  const reload = recarregarSemZerar(fetchCargos, onMudanca)
  return assinarTabela('ch_cargos_', 'tab_cargos', reload)
}

// ─── tab_mesas: RPCs seguras (migration 122) ───
//  tab_mesas ficou fechada aos clientes (anon/authenticated): a listagem e o
//  CRUD passam por app_listar_mesas, app_criar_mesa, app_atualizar_mesa e
//  app_excluir_mesa (mesmo padrão de app_listar_cupons e app_criar_cupom, da
//  migration 121). Nunca fazer SELECT/INSERT/UPDATE/DELETE direto em tab_mesas:
//  a tabela não concede mais esses privilégios.
function mapMesa(linha) {
  return { id: linha.id, numero: linha.numero, nome: linha.nome || '', capacidade: linha.capacidade ?? null, lojaId: linha.loja_id ?? null, active: linha.ativo,
    localizacao: linha.localizacao || '', observacao: linha.observacao || '', permiteTablet: linha.permite_tablet !== false, permiteQr: linha.permite_qr !== false }
}
// Mesas da loja autorizada (RPC app_listar_mesas, migration 122). O lojaId é a
// "empresa em foco": o super admin precisa informá-lo (sem ele a RPC nega e
// devolve zero linhas); a RPC o ignora para os demais, que usam sempre a loja
// do próprio JWT. Erro de permissão ou RPC ausente sobe (throw), nunca vira []
// em silêncio; [] só quando a RPC deu certo e não há mesas.
async function fetchMesas(lojaId = null) {
  const mesas = await chamarRpc('app_listar_mesas', { p_loja_id: lojaId ?? null })
  return Array.isArray(mesas) ? mesas.map(mapMesa) : []
}
/** Cria a mesa por app_criar_mesa; a RPC só usa lojaId quando quem chama é super admin. */
async function inserirMesa({ numero, nome, capacidade, lojaId, localizacao, observacao, permiteTablet, permiteQr }) {
  const resposta = await supabase.rpc('app_criar_mesa', {
    p_loja_id: lojaId ?? null, p_numero: numero, p_nome: nome || null, p_capacidade: capacidade || null,
    p_localizacao: localizacao || null, p_observacao: observacao || null,
    p_permite_tablet: permiteTablet !== false, p_permite_qr: permiteQr !== false,
  })
  if (resposta.error) throw resposta.error
  return mapMesa(resposta.data)
}
/** Atualiza a mesa por app_atualizar_mesa. Envia o registro COMPLETO (id e lojaId são imutáveis e não vão). */
async function atualizarMesa(id, m) {
  const atualizada = await chamarRpc('app_atualizar_mesa', {
    p_mesa_id: id, p_numero: m.numero, p_nome: m.nome || null, p_capacidade: m.capacidade || null,
    p_localizacao: m.localizacao || null, p_observacao: m.observacao || null, p_ativo: m.active !== false,
    p_permite_tablet: m.permiteTablet !== false, p_permite_qr: m.permiteQr !== false,
  })
  return mapMesa(atualizada)
}
async function excluirMesa(id) {
  return chamarRpc('app_excluir_mesa', { p_mesa_id: id })
}
// O Realtime direto em tab_mesas deixou de funcionar (migration 122): a tabela
// ficou fechada a anon/authenticated e a policy permissiva que deixava o
// postgres_changes repassar linhas virou "deny all". Mesmo tratamento dado a
// tab_cupons (migration 121, escutarCupons): resta a carga inicial por
// app_listar_mesas, sem assinatura. Quem chama (App.jsx) refaz a carga quando a
// loja em foco muda e após cada escrita (refresh controlado).
function escutarMesas(onMudanca, lojaId = null) {
  return cargaInicialSemAssinatura(() => fetchMesas(lojaId), onMudanca)
}

// ─── tab_usuarios: CRUD e Realtime ───
async function fetchUsuarios() {
  // RPC security definer (migration 095): super/admin vê a lista completa mesmo
  // sem claim no JWT. Uma lista vazia NÃO encerra a busca, porque o Realtime
  // chama esta função e um [] apagava a lista na tela.
  return listarRpcComFallback(
    'app_listar_usuarios',
    () => supabase.from('tab_usuarios').select(USUARIO_COLS_SEM_SENHA).order('id', { ascending: true }),
    dbParaUsuario,
  )
}

async function inserirUsuario(u) {
  const gravado = await inserirUm('tab_usuarios', usuarioParaDb(u))
  return dbParaUsuario(gravado)
}

async function atualizarUsuario(id, campos) {
  let { error: falha } = await supabase.from('tab_usuarios').update(campos).eq('id', id)
  // Contingência: banco sem a migration 032 (coluna permissoes_acoes) → tenta de novo sem ela.
  if (falha && 'permissoes_acoes' in campos && ehColunaAusente(falha, 'permissoes_acoes')) {
    const { permissoes_acoes, ...semPermissoes } = campos;
    ({ error: falha } = await supabase.from('tab_usuarios').update(semPermissoes).eq('id', id))
  }
  if (falha) throw falha
}

// Atualiza em massa todos os usuários de uma loja (por exemplo, ativar ou inativar junto com a empresa).
async function atualizarUsuariosPorLoja(lojaId, campos) {
  await resolverConsulta(supabase.from('tab_usuarios').update(campos).eq('loja_id', lojaId))
}

function escutarUsuarios(onMudanca) {
  // Não apaga a lista da tela quando a consulta volta vazia por RLS ou JWT.
  const reload = recarregarSemZerar(fetchUsuarios, onMudanca)
  return assinarTabela('ch_usuarios_', 'tab_usuarios', reload, { eventos: EVENTOS_CRUD })
}

// ─── tab_acessos: CRUD e Realtime ───
async function fetchAcessos() {
  const acessos = await resolverConsulta(supabase.from('tab_acessos').select('*').order('id', { ascending: true }))
  return acessos.map(dbParaAcesso)
}

async function inserirAcesso(a) {
  const gravado = await inserirUm('tab_acessos', acessoParaDb(a))
  return dbParaAcesso(gravado)
}

async function atualizarAcesso(id, campos) {
  await atualizarLinha('tab_acessos', id, campos)
}

function escutarAcessos(onMudanca) {
  const recarregar = async () => {
    const resposta = await supabase.from('tab_acessos').select('*').order('id', { ascending: true })
    if (!resposta.error && resposta.data) onMudanca(resposta.data.map(dbParaAcesso))
  }
  return assinarTabela('ch_acessos_', 'tab_acessos', recarregar, { eventos: EVENTOS_CRUD })
}

// ─── tab_pedidos: CRUD e Realtime ───
const leitorPedidos = criarLeitorPedidos({
  lerTudo: () => lerRpcOuSelect('app_listar_pedidos', selecaoLista('tab_pedidos', '*', { coluna: 'criado_em', crescente: false })),
  lerAlterados: async (desde) => {
    const consulta = () => supabase.rpc('app_listar_pedidos').gte('atualizado_em', desde)
    const { data, error } = await consulta()
    if (error || !Array.isArray(data)) throw error || new Error('LEITURA_PARCIAL_INVALIDA')
    return completarPaginas(data, (de, ate) => consulta().range(de, ate))
  },
  identidade: async () => (await supabase.auth?.getSession?.())?.data?.session?.user?.id ?? null,
})

async function fetchPedidos() {
  const linhas = await leitorPedidos.ler()
  return linhas.map(dbParaPedido)
}

// Migration 132: tab_pedidos fechada (sem GRANT de INSERT para anon e
// authenticated). A criação passa pela RPC app_criar_pedido (security
// definer). O tenant é sempre resolvido no servidor a partir do usuário
// autenticado (nunca se confia em p.lojaId do browser, exceto quando quem
// chama é super admin). O id e o status/status_pagamento iniciais também são
// decididos no servidor e por isso não são enviados.
export async function inserirPedido(pedido) {
  const resposta = await supabase.rpc('app_criar_pedido', {
    p_mesa: pedido.table, p_comanda: pedido.command, p_itens: pedido.items ?? [],
    p_cliente: pedido.customer ?? null, p_cliente_telefone: pedido.clienteTelefone ?? null,
    p_pagamento_forma: pedido.pagamentoForma ?? null, p_pagamento_momento: pedido.pagamentoMomento ?? null,
    p_pagamento_troco_para: pedido.pagamentoTrocoPara ?? null, p_loja_id: pedido.lojaId ?? null,
  })
  if (resposta.error) throw resposta.error
  return dbParaPedido(resposta.data)
}

// Migration 132: tab_pedidos fechada também para UPDATE (sem GRANT para anon e
// authenticated). Toda atualização passa por RPCs semânticas e restritas
// (security definer), uma por ação, no lugar de um atualizarPedido(id, campos)
// genérico que aceitava qualquer coluna vinda do browser. O pedido é sempre
// localizado pelo id; o tenant de quem não é super vem de tab_usuarios.loja_id
// no servidor (nenhuma destas funções recebe loja_id como parâmetro).
export async function atualizarStatusPedido(pedidoId, status, motivoCancelamento = null) {
  const gravar = async () => {
    const resposta = await supabase.rpc('app_pedido_atualizar_status', {
      p_pedido_id: pedidoId, p_status: status, p_motivo_cancelamento: motivoCancelamento ?? null,
    })
    if (resposta.error) throw resposta.error
    return dbParaPedido(resposta.data)
  }
  return pedidosRealtimeGuard.executarMutacao(gravar)
}

/**
 * Migration 304: o caixa cancela a conta inteira com o PIN do supervisor ou do
 * fiscal de caixa, conferido NO SERVIDOR (tudo ou nada). Os erros do banco
 * chegam como na RPC (ex.: 'pin_supervisor_invalido'). Num banco sem a 304 a
 * função lança erro com code 'RPC_AUSENTE' (quem chama volta ao caminho antigo).
 * @returns {Promise<{ ok: true, cancelados: number, autorizador: { id, nome } }>}
 */
export async function cancelarContaCaixaComPin(pedidoIds, motivo, pin) {
  const cancelar = async () => {
    const resposta = await supabase.rpc('app_caixa_cancelar_conta', {
      p_pedido_ids: pedidoIds, p_motivo: motivo, p_pin: String(pin ?? ''),
    })
    if (!resposta.error) return resposta.data
    const falha = resposta.error
    const rpcAusente = /could not find the function|does not exist/i.test(String(falha.message)) || ['42883', 'PGRST202'].includes(String(falha.code))
    if (rpcAusente) throw Object.assign(new Error('app_caixa_cancelar_conta ausente'), { code: 'RPC_AUSENTE' })
    throw falha
  }
  return pedidosRealtimeGuard.executarMutacao(cancelar)
}

// Migration 132 (revisão R0H-C5C5): não se envia mais o objeto setor_status
// inteiro, só o setor concluído e a lista de setores presentes no pedido. O
// merge e o cálculo de "todosProntos" e do novo status ficam no SERVIDOR.
export async function marcarSetorProntoPedido(pedidoId, setor, setoresPresentes = []) {
  const marcar = async () => {
    const setoresDoPedido = Array.isArray(setoresPresentes) && setoresPresentes.length ? setoresPresentes : null
    const resposta = await supabase.rpc('app_pedido_marcar_setor_pronto', {
      p_pedido_id: pedidoId, p_setor: setor, p_setores_presentes: setoresDoPedido,
    })
    if (resposta.error) throw resposta.error
    return dbParaPedido(resposta.data)
  }
  return pedidosRealtimeGuard.executarMutacao(marcar)
}

export async function atualizarItensPedido(pedidoId, itens) {
  const resposta = await supabase.rpc('app_pedido_atualizar_itens', { p_pedido_id: pedidoId, p_itens: itens ?? [] })
  if (resposta.error) throw resposta.error
  return dbParaPedido(resposta.data)
}

export async function atualizarClientePedido(pedidoId, cliente, clienteTelefone = null) {
  const resposta = await supabase.rpc('app_pedido_atualizar_cliente', {
    p_pedido_id: pedidoId, p_cliente: cliente, p_cliente_telefone: clienteTelefone ?? null,
  })
  if (resposta.error) throw resposta.error
  return dbParaPedido(resposta.data)
}

export async function transferirMesaPedido(pedidoId, mesa) {
  const resposta = await supabase.rpc('app_pedido_transferir_mesa', { p_pedido_id: pedidoId, p_mesa: mesa })
  if (resposta.error) throw resposta.error
  return dbParaPedido(resposta.data)
}

// Migration 132 (revisão R0H-C5C5): app_pedido_atualizar_pagamento foi dividida
// em duas autoridades separadas, solicitar a conta (fixa
// status_pagamento = 'solicitado' no servidor) e marcar como pago (fixa
// status_pagamento = 'pago' no servidor). Nenhuma das duas aceita um
// status_pagamento arbitrário vindo do browser.
//
// Migration 132 (revisão R0H-C5C6): solicitar a conta é atômico por MESA.
// requestBill exige que TODOS os pedidos elegíveis da mesa estejam entregues
// antes de QUALQUER um virar 'solicitado' (currentTableOrders.every(...)). Uma
// RPC por pedido em Promise.all não preservava essa invariante (uma falha
// parcial podia deixar a mesa com parte 'solicitado' e parte 'aberto'). Esta
// RPC trava e valida TODOS os pedidos da mesa antes de atualizar qualquer um.
export async function solicitarContaMesa(numeroDaMesa, lojaId = null) {
  const resposta = await supabase.rpc('app_pedido_solicitar_conta_mesa', { p_mesa: numeroDaMesa, p_loja_id: lojaId ?? null })
  if (resposta.error) throw resposta.error
  return (resposta.data || []).map(dbParaPedido)
}

export async function marcarPagoPedido(pedidoId, pagamentoForma = null, status = null) {
  const resposta = await supabase.rpc('app_pedido_marcar_pago', {
    p_pedido_id: pedidoId, p_pagamento_forma: pagamentoForma ?? null, p_status: status ?? null,
  })
  if (resposta.error) throw resposta.error
  return dbParaPedido(resposta.data)
}

export function escutarPedidos(aoMudar, aoStatus) {
  // Há duas corridas a evitar ao reler a lista de pedidos:
  //
  // 1) leituras simultâneas do Realtime que terminam fora de ordem;
  // 2) uma leitura iniciada antes (ou durante) uma alteração de pedido que
  //    termina depois e devolve à tela, por um instante, o status antigo.
  //
  // `numeroDaUltimaLeitura` resolve a primeira (só a leitura mais nova vale);
  // `pedidosRealtimeGuard` resolve a segunda.
  let numeroDaUltimaLeitura = 0
  let precisaReler = false
  let leituraAgendada = false

  // Reúne os pedidos de releitura feitos no mesmo ciclo numa só leitura nova.
  const agendarLeituraNova = () => {
    if (leituraAgendada) return
    leituraAgendada = true
    queueMicrotask(() => { leituraAgendada = false; void reler() })
  }

  // Marca a releitura como pendente. Se a alteração já terminou, o guard não
  // avisará mais, então a leitura nova é agendada agora, com a versão atual.
  const descartarLeitura = () => {
    precisaReler = true
    if (pedidosRealtimeGuard.emMutacao()) return
    precisaReler = false
    agendarLeituraNova()
  }

  const reler = async () => {
    // Com uma alteração em andamento nunca se aplica uma leitura parcial: ao
    // terminar, o guard avisa e se faz uma leitura nova.
    if (pedidosRealtimeGuard.emMutacao()) { precisaReler = true; return }

    const foto = pedidosRealtimeGuard.snapshotLeitura()
    const minhaLeitura = ++numeroDaUltimaLeitura

    try {
      const pedidos = await fetchPedidos()
      if (minhaLeitura !== numeroDaUltimaLeitura) return // já existe uma leitura mais nova

      // Se uma alteração começou ou terminou durante a consulta, o resultado
      // pode ser do estado anterior: descarta e lê de novo.
      if (!pedidosRealtimeGuard.podeAplicarLeitura(foto)) { descartarLeitura(); return }

      precisaReler = false
      aoMudar(pedidos)
    } catch { /* uma falha do Realtime não derruba a tela */ }
  }

  const pararDeAvisar = pedidosRealtimeGuard.registrarFlush(() => {
    if (!precisaReler) return
    precisaReler = false
    agendarLeituraNova()
  })

  const aoAlterar = emLote(reler, 150)
  const aoExcluir = emLote(() => { leitorPedidos.invalidar(); return reler() }, 150)
  const canal = supabase.channel('ch_pedidos_' + Math.random().toString(36).slice(2))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tab_pedidos' }, aoAlterar)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tab_pedidos' }, aoAlterar)
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'tab_pedidos' }, aoExcluir)
    .subscribe((situacao) => {
      aoStatus && aoStatus(situacao)
      if (situacao === 'SUBSCRIBED') reler()
    })

  const encerrar = () => { pararDeAvisar(); return supabase.removeChannel(canal) }
  return encerrar
}

// ─── Mapeadores: banco → app ───
const dbParaProduto = (linha) => ({
  id: linha.id,
  name: linha.nome,
  category: linha.categoria,
  // Migration 068: vínculo real por FK (categoria_id). O texto `category` segue
  // vindo junto para as telas ainda não migradas; `categoriaId` é a fonte da
  // verdade nas novas (agrupamento do cardápio, admin). Num banco sem a 068 a
  // coluna não existe, categoria_id vem undefined e categoriaId fica null: tudo
  // cai na busca por nome.
  categoriaId: linha.categoria_id ?? null,
  ordemExibicao: linha.ordem_exibicao ?? null, // migration 034: existia sem uso; agora ordena o cardápio dentro da categoria
  price: Number(linha.preco),
  cost: linha.custo != null ? Number(linha.custo) : null,
  active: linha.ativo,
  time: linha.tempo_preparo, description: linha.descricao, badge: linha.destaque, imageUrl: linha.url_imagem,
  ingredients: linha.ingredientes ?? [],
  adicionais: Array.isArray(linha.adicionais) ? linha.adicionais : [],
  estoque: linha.estoque ?? 0,
  lojaId: linha.loja_id ?? null,
  // Migration 034: estoque avançado, promoção e visibilidade por canal
  controlaEstoque: linha.controla_estoque === true,
  estoqueMinimo: linha.estoque_minimo ?? 0,
  precoPromocional: linha.preco_promocional != null ? Number(linha.preco_promocional) : null,
  visivelTablet: linha.visivel_tablet !== false,
  visivelQr: linha.visivel_qr !== false,
  visivelExterno: linha.visivel_externo !== false,
  // Migration 038: destaque e disponibilidade
  isFeatured: linha.is_featured === true,
  featuredLabel: linha.featured_label ?? null,
  featuredOrder: linha.featured_order ?? 0,
  showOnHome: linha.show_on_home !== false,
  disponivel: linha.disponivel !== false,
  // Migration 255: disponibilidade por dia da semana. `disponivel` acima segue
  // cru (alternância manual, usada pela edição); `disponivelHoje` é o valor
  // efetivo (manual E dia da semana permitido), já calculado no servidor e
  // usado pelos filtros de venda (Tablet e PDV).
  disponivelHoje: linha.disponivel_hoje !== false,
  diasDisponibilidade: Array.isArray(linha.dias_disponibilidade) ? linha.dias_disponibilidade : [],
  setorId: linha.setor_id ?? null,
  impressoraId: ouNulo(linha.impressora_id),
  // Migration 081: vínculo com o cadastro de NCM (Produto → NCM → ICMS).
  ncmId: linha.ncm_id ?? null,
  // Migration 082: vínculos fiscais por FK (CFOP, PIS, COFINS, IPI, CEST).
  cfopId: linha.cfop_id ?? null, pisId: linha.pis_id ?? null, cofinsId: linha.cofins_id ?? null,
  ipiId: linha.ipi_id ?? null, cestId: linha.cest_id ?? null,
  // Migration 105: vínculo com a configuração fiscal da loja (Fase 5).
  lojaFiscalRegraId: linha.loja_fiscal_regra_id ?? null,
  // Migration 079: dados fiscais (NF-e/NFC-e) e configuração operacional nova,
  // guardados como JSONB flexível. Num banco sem a 079 as colunas não existem,
  // vêm undefined e caem no objeto vazio (tolerante).
  fiscal: (linha.fiscal && typeof linha.fiscal === 'object') ? linha.fiscal : {},
  operacao: (linha.operacao && typeof linha.operacao === 'object') ? linha.operacao : {},
})

function dbParaUsuario(linha) {
  const usuario = {
    id: linha.id,
    name: linha.nome,
    email: linha.email,
    usuario: linha.usuario ?? null,
    // Fase 7.2: a senha NÃO é mapeada para o estado do app.
    role: linha.perfil,
    active: linha.ativo,
    accessIds: linha.ids_acesso ?? [],
    lojaId: linha.loja_id ?? null,
    cargoId: linha.cargo_id ?? null,
    superAdmin: linha.super_admin ?? false,
    // Migration 032: ações permitidas por módulo (mapa retrocompatível)
    permissoesAcoes: linha.permissoes_acoes ?? {},
  }
  return usuario
}

function dbParaAcesso(linha) {
  const acesso = { id: linha.id, label: linha.rotulo, desc: linha.descricao, type: linha.tipo, active: linha.ativo }
  return acesso
}

function dbParaPedido(linha) {
  const pedido = {
    id: linha.id,
    numero: linha.numero ?? null, // número curto do dia (migration 247)
    numeroDia: linha.numero_dia ?? null,
    pdvId: linha.pdv_id ?? null, // PDV da venda, gravado pelo banco (migration 361)
    origem: linha.origem ?? null, // ex.: 'whatsapp' (migration 247)
    table: linha.mesa,
    command: linha.comanda,
    grupoCliente: linha.grupo_cliente ?? null, // chave técnica do pedido externo (migration 317); não é comanda
    customer: linha.cliente,
    status: STATUS_DB_PARA_APP[linha.status] ?? linha.status,
    paymentStatus: PAGT_DB_PARA_APP[linha.status_pagamento] ?? linha.status_pagamento,
    createdAt: new Date(linha.criado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    createdAtISO: linha.criado_em, // timestamp completo (filtros e relatórios)
    updatedAtISO: linha.atualizado_em, // usado como o momento do pagamento (permanência)
    preparoEmISO: linha.preparo_em ?? null, // entrou em preparo
    prontoEmISO: linha.pronto_em ?? null, // ficou pronto
    items: linha.itens ?? [],
    cancelReason: linha.motivo_cancelamento ?? null,
    lojaId: linha.loja_id ?? null,
    clienteTelefone: linha.cliente_telefone ?? null,
    setorStatus: linha.setor_status ?? {}, // status por setor (migration 055, tolerante)
    pagamentoForma: linha.pagamento_forma ?? null, // forma escolhida no checkout (migration 061)
    pagamentoMomento: linha.pagamento_momento ?? null, // quando pagar (na entrega, na retirada ou no local)
    pagamentoTrocoPara: linha.pagamento_troco_para ?? null, // valor para o troco em dinheiro (migration 071)
    // Despacho da entrega (migration 289): entregador, hora em que saiu e código de 4 dígitos.
    entregadorId: linha.entregador_id ?? null,
    entregadorNome: linha.entregador_nome ?? null,
    saiuEntregaEmISO: linha.saiu_entrega_em ?? null,
    entregueClienteEmISO: linha.entregue_cliente_em ?? null, // o entregador confirmou com o código (migration 292)
    codigoEntrega: linha.codigo_entrega ?? null,
    taxaEntrega: Number(linha.taxa_entrega) || 0, // taxa de entrega guardada no pedido (migration 291; sem a coluna = 0)
  }
  return pedido
}

// ─── Exclusões ───
// Migration 124: tab_produtos fechada. O DELETE passa por app_excluir_produto
// (security definer, com a posse conferida no servidor antes de excluir).
async function excluirProduto(id) {
  await chamarRpc('app_excluir_produto', { p_produto_id: id })
}
async function excluirFormaPagamento(id) {
  await excluirLinha('tab_formas_pagamento', id)
}
async function excluirUsuario(id) {
  await excluirLinha('tab_usuarios', id)
}

// ── Financeiro — lançamentos (migration 063). Front TOLERANTE. ──
function dbParaLancamento(r) {
  return {
    id: r.id, lojaId: r.loja_id, data: r.data, vencimento: r.vencimento ?? null,
    descricao: r.descricao ?? "", tipo: r.tipo ?? "despesa", categoria: r.categoria ?? "",
    valor: Number(r.valor) || 0, status: r.status ?? "pendente",
    formaPagamento: r.forma_pagamento ?? "", observacao: r.observacao ?? "", criadoEmISO: r.criado_em,
    // Lançamento gerado por nota fiscal autorizada (migration 197): somente leitura, a nota é definitiva.
    documentoFiscalId: r.documento_fiscal_id ?? null,
    // Título de convênio (migration 258): gerado por app_fechar_conta, somente leitura.
    clienteId: r.cliente_id ?? null, empresaConvenioId: r.empresa_convenio_id ?? null,
    pagamentoId: r.pagamento_id ?? null, numeroCupomFiscal: r.numero_cupom_fiscal ?? null,
    fechamentoConvenioId: r.fechamento_convenio_id ?? null,
    // Nota fiscal INDIVIDUAL dessa venda de convênio (NFC-e/NF-e emitida na hora ou
    // depois pela Venda Balcão) — coluna própria (261), nunca documento_fiscal_id
    // (essa é só do lançamento que o sistema gera automaticamente para a nota em si).
    notaIndividualId: r.nota_individual_id ?? null,
    motivoCancelamento: r.motivo_cancelamento ?? "", // migration 390
    dataPagamento: r.data_pagamento ?? null, // dia da baixa (migrations 267 e 391)
    serieId: r.serie_id ?? null, parcela: r.parcela ?? null, parcelas: r.parcelas ?? null, // parcelada ou recorrente (migration 399)
    fornecedorId: r.fornecedor_id ?? null, // migration 407
  }
}
function lancamentoParaDb(l) {
  return {
    loja_id: l.lojaId ?? null, data: l.data || null, vencimento: l.vencimento || null,
    descricao: l.descricao, tipo: l.tipo || "despesa", categoria: l.categoria || null,
    valor: Number(l.valor) || 0, status: l.status || "pendente",
    forma_pagamento: l.formaPagamento || null, observacao: l.observacao || null,
    data_pagamento: l.status === "pago" ? l.dataPagamento || null : null,
    ...(l.motivoAlteracao ? { motivo_alteracao: l.motivoAlteracao.trim() } : {}), // só para mudar conta já paga (migration 390)
    ...(l.enviaFornecedor ? { fornecedor_id: l.fornecedorId ?? null } : {}), // só quando a pessoa mexeu: banco sem a 407 não tem a coluna
  }
}
/** Todos os lançamentos da loja, em páginas. A falha sobe, para a tela avisar. */
export async function fetchLancamentosCompletos(lojaId) {
  const consulta = () => supabase.from('tab_lancamentos').select('*').eq('loja_id', lojaId).order('data', { ascending: false }).order('id', { ascending: false })
  const { data, error } = await lerAte(consulta, 100000)
  if (error) throw error
  const lancamentos = (data || []).map(dbParaLancamento)
  if (!lancamentos.some((l) => l.status === 'pendente' && l.fechamentoConvenioId)) return lancamentos
  // Sem os lotes (falha de leitura), cada venda fica com o próprio vencimento.
  const lotes = await supabase.from('tab_fechamento_convenio').select('id, vencimento').eq('loja_id', lojaId).eq('status', 'faturado')
  return comVencimentoDoLote(lancamentos, new Map((lotes.data || []).map((f) => [f.id, f.vencimento])))
}
/** Vendas em convênio ainda sem fechamento: é o que consome o limite da empresa e de cada cliente. */
export async function fetchTitulosAbertosDoConvenio(empresaId) {
  const consulta = () => supabase.from('tab_lancamentos').select('cliente_id, valor').eq('empresa_convenio_id', empresaId)
    .eq('status', 'pendente').is('fechamento_convenio_id', null).order('id')
  const { data, error } = await lerAte(consulta, 100000)
  if (error) throw error
  return (data || []).map((r) => ({ clienteId: r.cliente_id, valor: Number(r.valor) || 0 }))
}
export async function inserirLancamento(l) {
  const { data, error } = await supabase.from('tab_lancamentos').insert([lancamentoParaDb(l)]).select().single()
  if (error) throw error
  return dbParaLancamento(data)
}
export async function atualizarLancamento(id, l) {
  const { data, error } = await supabase.from('tab_lancamentos').update({ ...lancamentoParaDb(l), atualizado_em: new Date().toISOString() }).eq('id', id).select().single()
  if (error) throw error
  return dbParaLancamento(data)
}
/** Baixa: muda só a situação e o dia, para a Auditoria não mostrar troca que ninguém pediu. */
export async function darBaixaNoLancamento(id, dataPagamento) {
  const { data, error } = await supabase.from('tab_lancamentos').update({ status: 'pago', data_pagamento: dataPagamento }).eq('id', id).select().single()
  if (error) throw error
  return dbParaLancamento(data)
}
/** Lançamento não é apagado: fica cancelado, com o motivo. Quem cancelou e quando, o banco grava (migration 390). */
export async function cancelarLancamento(id, motivo) {
  const { data, error } = await supabase.from('tab_lancamentos').update({ status: 'cancelado', motivo_cancelamento: motivo }).eq('id', id).select().single()
  if (error) throw error
  return dbParaLancamento(data)
}

// ── Contas parceladas e recorrentes (migration 399) ──
/** Cria as próximas contas das recorrentes. Devolve "ok", "ausente" (banco sem a 399) ou "falhou", que não impede de ler a lista. */
export async function completarSeries(lojaId) {
  try {
    const { error } = await supabase.rpc('app_lancamento_series_completar', { p_loja_id: lojaId })
    return !error ? 'ok' : funcaoAusente(error) ? 'ausente' : 'falhou'
  } catch { return 'falhou' }
}
/** `chave`: a mesma nas novas tentativas do mesmo formulário, para o banco não criar duas vezes. */
export async function criarSerie(lojaId, chave, f) {
  const { data, error } = await supabase.rpc('app_lancamento_serie_criar', { p_loja_id: lojaId, p_chave: chave, p_dados: {
    modo: f.repeticao, intervalo: f.intervalo, tipo: f.tipo, ...dadosDaSerie(f),
    ...(f.repeticao === 'parcelada' ? { parcelas: Number(f.parcelas), valorDe: f.valorDe } : {}),
    ...(f.dataCompra ? { dataCompra: f.dataCompra } : {}),
  } })
  if (error) throw error
  return data
}
const dadosDaSerie = (f) => ({ descricao: f.descricao, categoria: f.categoria, valor: f.valor, vencimento: f.vencimento, formaPagamento: f.formaPagamento,
  ...(f.enviaFornecedor ? { fornecedorId: f.fornecedorId ?? null } : {}) }) // sem a chave, o banco mantém o fornecedor de cada conta
/** Muda a conta e as próximas pendentes da mesma repetição; devolve quantas mudaram. */
export async function alterarSerie(lancamentoId, f) {
  const { data, error } = await supabase.rpc('app_lancamento_serie_alterar', { p_lancamento_id: lancamentoId, p_dados: dadosDaSerie(f) })
  if (error) throw error
  return data
}
/** Cancela a conta e as próximas pendentes, e encerra a repetição. */
export async function cancelarSerie(lancamentoId, motivo) {
  const { data, error } = await supabase.rpc('app_lancamento_serie_cancelar', { p_lancamento_id: lancamentoId, p_motivo: motivo })
  if (error) throw error
  return data
}
export async function fetchLancamentosDaSerie(serieId) {
  const { data, error } = await supabase.from('tab_lancamentos').select('*').eq('serie_id', serieId).order('parcela', { ascending: false })
  if (error) throw error
  return (data || []).map(dbParaLancamento)
}

// ─── Mapeadores: app → banco ───
const produtoParaDb = (p) => {
  const colunas = {
    nome: p.name, categoria: p.category, preco: p.price, custo: p.cost ?? 0, ativo: p.active ?? true,
    tempo_preparo: p.time, descricao: p.description, destaque: p.badge, url_imagem: p.imageUrl,
    ingredientes: p.ingredients ?? [], adicionais: Array.isArray(p.adicionais) ? p.adicionais : [],
    estoque: p.estoque ?? 100, // sem informação, assume 100 unidades
    ...colunaSeVerdadeira('loja_id', p.lojaId),
    // Migration 068: grava a FK real junto com o texto (categoria) acima, sempre
    // que o formulário já informou um categoriaId. Se o banco ainda não tem a
    // coluna, inserirProduto() tolera e tenta de novo sem ela.
    ...colunaSeHouver('categoria_id', p.categoriaId),
    ...colunaSeHouver('setor_id', p.setorId),
    ...colunaSeHouver('impressora_id', p.impressoraId),
    // Campos opcionais (migrations 034/038) — gravados também no CADASTRO para
    // que o modal de 5 abas persista tudo (não só na edição). inserirProduto()
    // tolera colunas ausentes (COLS_PRODUTO_OPCIONAIS).
    ...(p.precoPromocional != null ? { preco_promocional: p.precoPromocional > 0 ? p.precoPromocional : null } : {}),
    ...(p.controlaEstoque != null ? { controla_estoque: !!p.controlaEstoque } : {}),
    ...(p.estoqueMinimo != null ? { estoque_minimo: Number(p.estoqueMinimo) || 0 } : {}),
    ...(p.visivelTablet != null ? { visivel_tablet: !!p.visivelTablet } : {}),
    ...(p.visivelQr != null ? { visivel_qr: !!p.visivelQr } : {}),
    ...(p.visivelExterno != null ? { visivel_externo: !!p.visivelExterno } : {}),
    ...(p.isFeatured != null ? { is_featured: !!p.isFeatured } : {}),
    ...(p.featuredLabel !== undefined ? { featured_label: p.featuredLabel || null } : {}),
    ...(p.showOnHome != null ? { show_on_home: !!p.showOnHome } : {}),
    ...(p.disponivel != null ? { disponivel: !!p.disponivel } : {}),
    // Migration 255 — dias_disponibilidade NÃO vai aqui: é gravado por uma
    // RPC dedicada (atualizarDisponibilidadeDiasProduto), de propósito fora
    // de app_criar_produto/app_atualizar_produto (write fence do PDB
    // congelado — ver comentário na Migration 255). `disponivelHoje` nunca
    // é enviado: é sempre calculado no servidor.
    // Migration 079 — fiscal (NF-e/NFC-e) e config operacional nova (JSONB).
    ...(p.fiscal && typeof p.fiscal === 'object' ? { fiscal: p.fiscal } : {}),
    ...(p.operacao && typeof p.operacao === 'object' ? { operacao: p.operacao } : {}),
    // Migration 081 — vínculo com o NCM (null desvincula).
    ...(p.ncmId !== undefined ? { ncm_id: p.ncmId != null ? p.ncmId : null } : {}),
    // Migration 082 — vínculos fiscais por FK (null desvincula).
    ...(p.cfopId !== undefined ? { cfop_id: p.cfopId != null ? p.cfopId : null } : {}),
    ...(p.pisId !== undefined ? { pis_id: p.pisId != null ? p.pisId : null } : {}),
    ...(p.cofinsId !== undefined ? { cofins_id: p.cofinsId != null ? p.cofinsId : null } : {}),
    ...(p.ipiId !== undefined ? { ipi_id: p.ipiId != null ? p.ipiId : null } : {}),
    ...(p.cestId !== undefined ? { cest_id: p.cestId != null ? p.cestId : null } : {}),
    // Migration 105 — vínculo com a configuração fiscal da loja (null desvincula).
    ...(p.lojaFiscalRegraId !== undefined ? { loja_fiscal_regra_id: p.lojaFiscalRegraId != null ? p.lojaFiscalRegraId : null } : {}),
  }
  return colunas
}

// Fase 7.2.1: NUNCA grava a senha em texto claro. A credencial vai só para
// senha_hash, pelas RPCs e pela API que fazem o bcrypt no servidor.
const usuarioParaDb = (u) => ({
  nome: u.name, email: u.email, perfil: u.role, ativo: u.active ?? true, ids_acesso: u.accessIds ?? [],
  ...colunaSeVerdadeira('loja_id', u.lojaId),
  ...colunaSeVerdadeira('cargo_id', u.cargoId),
  ...colunaSeHouver('super_admin', u.superAdmin),
  ...colunaSeHouver('permissoes_acoes', u.permissoesAcoes),
})

const acessoParaDb = (a) => ({ id: a.id, rotulo: a.label, descricao: a.desc, tipo: a.type, ativo: a.active ?? true })

// ════════════════════════════════════════════════════════════
//  tab_clientes — cadastro de clientes (pedidos externos / CRM)
// ════════════════════════════════════════════════════════════
function mapCliente(linha) {
  return {
    id: linha.id, nome: linha.nome, telefone: linha.telefone, lojaId: linha.loja_id ?? null, criadoEm: linha.criado_em,
    // Convênio (migration 258): cliente vinculado a uma empresa conveniada (venda a prazo).
    empresaConvenioId: linha.empresa_convenio_id ?? null, documento: linha.documento ?? null,
    // Migration 265: endereço completo (mesmo formato jsonb do endereço da empresa e da NF-e).
    endereco: linha.endereco ?? null,
    // Migration 283: vínculo de convênio mais completo (tela "Clientes vinculados").
    // O pin_convenio_hash NUNCA é lido aqui; a coluna nem é selecionada fora do banco.
    matriculaConvenio: linha.matricula_convenio ?? "",
    limiteCicloConvenio: linha.limite_ciclo_convenio != null ? Number(linha.limite_ciclo_convenio) : null,
    validadeVinculoConvenio: linha.validade_vinculo_convenio ?? null, setorConvenio: linha.setor_convenio ?? "",
    autorizouDescontoFolha: linha.autorizou_desconto_folha === true, podeComprarDependentes: linha.pode_comprar_dependentes === true,
    bloqueadoConvenio: linha.bloqueado_convenio === true, motivoBloqueioConvenio: linha.motivo_bloqueio_convenio ?? "",
  }
}
// Vincula ou desvincula um cliente já cadastrado a uma empresa conveniada (nome,
// CPF e endereço opcionais: a migration 265 ampliou o cadastro além do telefone).
async function vincularClienteConvenio(clienteId, { empresaConvenioId = null, documento = undefined, nome = undefined, endereco = undefined } = {}) {
  const patch = { empresa_convenio_id: empresaConvenioId }
  if (documento !== undefined) patch.documento = documento ? String(documento).trim() : null
  if (nome !== undefined) patch.nome = nome ? String(nome).trim() : null
  if (endereco !== undefined) patch.endereco = endereco || null
  const { data, error } = await supabase.from('tab_clientes').update(patch).eq('id', clienteId).select().single()
  if (error) throw error
  return mapCliente(data)
}
// Grava os campos do vínculo (migration 283) — tudo exceto o PIN, que tem sua própria
// RPC (definirPinClienteConvenio) porque precisa de hash no servidor.
export async function salvarVinculoConvenio(clienteId, dados = {}) {
  const patch = {
    matricula_convenio: dados.matriculaConvenio || null,
    limite_ciclo_convenio: dados.limiteCicloConvenio != null && dados.limiteCicloConvenio !== '' ? Number(dados.limiteCicloConvenio) : null,
    validade_vinculo_convenio: dados.validadeVinculoConvenio || null,
    setor_convenio: dados.setorConvenio || null,
    autorizou_desconto_folha: dados.autorizouDescontoFolha === true,
    pode_comprar_dependentes: dados.podeComprarDependentes === true,
  };
  const { data, error } = await supabase.from('tab_clientes').update(patch).eq('id', clienteId).select().single();
  if (error) throw error;
  return mapCliente(data);
}
// Bloqueia/desbloqueia o cliente individualmente no convênio (motivo livre, ex.:
// "desligado") — diferente do bloqueio da empresa inteira (259/282, boleto vencido).
export async function bloquearClienteConvenio(clienteId, bloquear, motivo = null) {
  const { data, error } = await supabase.from('tab_clientes')
    .update({ bloqueado_convenio: !!bloquear, motivo_bloqueio_convenio: bloquear ? (motivo || null) : null })
    .eq('id', clienteId).select().single();
  if (error) throw error;
  return mapCliente(data);
}
// Define/troca o PIN de compra no PDV (hash bcrypt, server-side — RPC migration 283).
// pin vazio/nulo não altera o PIN atual.
export async function definirPinClienteConvenio(clienteId, pin) {
  if (!pin) return;
  const { error } = await supabase.rpc('app_convenio_cliente_definir_pin', { p_cliente_id: clienteId, p_pin: String(pin) });
  if (error) throw error;
}
// Cria um cliente novo (pelo modal de convênio, quando o telefone ainda não
// existe) já vinculado à empresa conveniada: mesma tabela tab_clientes do
// cadastro automático do cardápio (upsertCliente), só que com nome, CPF e
// endereço preenchidos na hora.
async function criarClienteConvenio({ nome, telefone, lojaId = null, empresaConvenioId, documento = null, endereco = null }) {
  const digitos = String(telefone || '').replace(/\D/g, '')
  if (!digitos || !nome?.trim()) throw new Error('Nome e telefone são obrigatórios.')
  const cliente = await inserirUm('tab_clientes', {
    nome: nome.trim(), telefone: digitos, loja_id: lojaId, empresa_convenio_id: empresaConvenioId,
    documento: documento ? String(documento).trim() : null,
    endereco: endereco || null,
  })
  return mapCliente(cliente)
}

// ─── tab_clientes_vinculos: vínculos familiares entre clientes da mesma
//  empresa conveniada (pai, mãe, filho, cônjuge, outro; migration 265) ───
function mapVinculoCliente(linha) {
  return { id: linha.id, clienteId: linha.cliente_id, parenteId: linha.parente_id, tipoVinculo: linha.tipo_vinculo, criadoEm: linha.criado_em }
}
async function fetchVinculosDoCliente(clienteId) {
  const { data, error } = await supabase.from('tab_clientes_vinculos').select('*').or(`cliente_id.eq.${clienteId},parente_id.eq.${clienteId}`)
  if (error) throw error
  return (data || []).map(mapVinculoCliente)
}
async function criarVinculoCliente({ lojaId = null, clienteId, parenteId, tipoVinculo }) {
  const gravado = await inserirUm('tab_clientes_vinculos', { loja_id: lojaId, cliente_id: clienteId, parente_id: parenteId, tipo_vinculo: tipoVinculo })
  return mapVinculoCliente(gravado)
}
async function removerVinculoCliente(id) {
  await excluirLinha('tab_clientes_vinculos', id)
}

// ════════════════════════════════════════════════════════════
//  tab_empresas_convenio — empresas conveniadas (venda a prazo, migration 258)
// ════════════════════════════════════════════════════════════
function mapEmpresaConvenio(linha) {
  return {
    id: linha.id, lojaId: linha.loja_id, razaoSocial: linha.razao_social, nomeFantasia: linha.nome_fantasia ?? "",
    // Migration 265: o convênio pode ser pessoa física (CPF), que é ao mesmo tempo a "empresa" e o cliente.
    documentoTipo: linha.documento_tipo ?? "cnpj", cnpj: linha.cnpj ?? "", cpf: linha.cpf ?? "",
    ie: linha.ie ?? "", endereco: linha.endereco ?? null,
    contatoNome: linha.contato_nome ?? "", contatoTelefone: linha.contato_telefone ?? "",
    condicaoVencimento: linha.condicao_vencimento ?? "dia_fixo", diaFechamento: linha.dia_fechamento ?? null,
    prazoDias: linha.prazo_dias ?? null, limiteCredito: linha.limite_credito != null ? Number(linha.limite_credito) : null,
    ativo: linha.ativo !== false, criadoEm: linha.criado_em,
    // Migration 282: regras avançadas da tela "Financeiro › Convênios › Empresas".
    emailNfe: linha.email_nfe ?? "", naturezaCfopPadrao: linha.natureza_cfop_padrao ?? "",
    limiteClientePadrao: linha.limite_cliente_padrao != null ? Number(linha.limite_cliente_padrao) : null,
    formaCobranca: linha.forma_cobranca ?? "boleto", descontoPercentual: Number(linha.desconto_percentual) || 0,
    bloquearAposDiasVencido: Number(linha.bloquear_apos_dias_vencido) || 0,
    identificacaoPdv: linha.identificacao_pdv ?? "telefone",
    imprimirComprovante: linha.imprimir_comprovante !== false,
    enviarExtratoMensal: linha.enviar_extrato_mensal === true,
    aceitarTaxaServico: linha.aceitar_taxa_servico === true,
  }
}
function empresaConvenioParaDb(e) {
  const pessoaFisica = e.documentoTipo === 'cpf'
  const soDigitos = (valor) => String(valor || '').replace(/\D/g, '')
  const porPrazo = e.condicaoVencimento === 'prazo_dias'
  return {
    loja_id: e.lojaId ?? null, razao_social: e.razaoSocial, nome_fantasia: e.nomeFantasia || null,
    documento_tipo: pessoaFisica ? 'cpf' : 'cnpj', cnpj: pessoaFisica ? null : normalizarDocumentoFiscal(e.cnpj),
    cpf: pessoaFisica ? soDigitos(e.cpf) : null, ie: e.ie || null,
    endereco: e.endereco || null,
    contato_nome: e.contatoNome || null, contato_telefone: e.contatoTelefone || null,
    condicao_vencimento: e.condicaoVencimento || 'dia_fixo',
    dia_fechamento: porPrazo ? null : (e.diaFechamento || 10),
    prazo_dias: porPrazo ? (e.prazoDias || 30) : null,
    limite_credito: e.limiteCredito != null && e.limiteCredito !== '' ? Number(e.limiteCredito) : null,
    ativo: e.ativo !== false,
    // Migration 282
    email_nfe: e.emailNfe || null, natureza_cfop_padrao: e.naturezaCfopPadrao || null,
    limite_cliente_padrao: e.limiteClientePadrao != null && e.limiteClientePadrao !== '' ? Number(e.limiteClientePadrao) : null,
    forma_cobranca: e.formaCobranca || 'boleto', desconto_percentual: Number(e.descontoPercentual) || 0,
    bloquear_apos_dias_vencido: Number(e.bloquearAposDiasVencido) || 0,
    identificacao_pdv: e.identificacaoPdv || 'telefone',
    imprimir_comprovante: e.imprimirComprovante !== false,
    enviar_extrato_mensal: e.enviarExtratoMensal === true,
    aceitar_taxa_servico: e.aceitarTaxaServico === true,
  }
}
export async function fetchEmpresasConvenio(lojaId = null) {
  let q = supabase.from('tab_empresas_convenio').select('*').order('razao_social', { ascending: true });
  if (lojaId != null) q = q.eq('loja_id', lojaId);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(mapEmpresaConvenio);
}
export async function inserirEmpresaConvenio(e) {
  const { data, error } = await supabase.from('tab_empresas_convenio').insert([empresaConvenioParaDb(e)]).select().single();
  if (error) throw error;
  return mapEmpresaConvenio(data);
}
export async function atualizarEmpresaConvenio(id, e) {
  const { data, error } = await supabase.from('tab_empresas_convenio').update(empresaConvenioParaDb(e)).eq('id', id).select().single();
  if (error) throw error;
  return mapEmpresaConvenio(data);
}
export async function excluirEmpresaConvenio(id) {
  const { error } = await supabase.from('tab_empresas_convenio').delete().eq('id', id);
  if (error) throw error;
}
export function escutarEmpresasConvenio(onMudanca) {
  const reload = recarregarSempre(() => fetchEmpresasConvenio(), onMudanca)
  return assinarTabela('ch_empresas_convenio_', 'tab_empresas_convenio', reload)
}

// ─── tab_fechamento_convenio: fechamento do período (1 NF-e por empresa, migration 258) ───
function mapFechamentoConvenio(r) {
  return {
    id: r.id, lojaId: r.loja_id, empresaConvenioId: r.empresa_convenio_id,
    periodoInicio: r.periodo_inicio, periodoFim: r.periodo_fim, valorTotal: Number(r.valor_total) || 0,
    documentoFiscalId: r.documento_fiscal_id ?? null, status: r.status ?? "faturado",
    criadoEm: r.criado_em, pagoEm: r.pago_em ?? null,
    // Boleto do fechamento (migration 259)
    vencimento: r.vencimento ?? null, boletoStatus: r.boleto_status ?? "nao_emitido",
    boletoId: r.boleto_id ?? null, boletoUrl: r.boleto_url ?? null,
    boletoLinhaDigitavel: r.boleto_linha_digitavel ?? null, boletoCodigoBarras: r.boleto_codigo_barras ?? null,
  };
}
export async function fetchFechamentosConvenio(empresaConvenioId = null) {
  let q = supabase.from('tab_fechamento_convenio').select('*').order('criado_em', { ascending: false });
  if (empresaConvenioId != null) q = q.eq('empresa_convenio_id', empresaConvenioId);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(mapFechamentoConvenio);
}
// Consolida títulos abertos (mesma empresa) num fechamento — RPC server-side (app_convenio_gerar_fechamento, migration 258).
export async function gerarFechamentoConvenio(empresaConvenioId, tituloIds) {
  const { data, error } = await supabase.rpc('app_convenio_gerar_fechamento', {
    p_empresa_id: empresaConvenioId, p_titulo_ids: tituloIds,
  });
  if (error) throw error;
  return mapFechamentoConvenio(data);
}
// Marca o fechamento (e todos os títulos vinculados) como pago, na data que o
// caixa informou, por RPC no servidor (app_convenio_dar_baixa, migrations 258
// e 267). dataBaixa: "AAAA-MM-DD" (texto); sem ela o servidor usa a data de hoje.
async function darBaixaFechamentoConvenio(fechamentoId, dataBaixa = null) {
  await chamarRpc('app_convenio_dar_baixa', { p_fechamento_id: fechamentoId, p_data_baixa: dataBaixa || null })
}
// Mescla 2+ fechamentos já gerados (ainda "faturado", sem NF-e nem boleto) num fechamento
// só — soma os valores e reaponta os títulos — RPC server-side (app_convenio_fechamentos_mesclar,
// migration 263). Permite emitir uma única NF-e cobrindo vendas que foram fechadas separadamente.
export async function mesclarFechamentosConvenio(empresaConvenioId, fechamentoIds) {
  const { data, error } = await supabase.rpc('app_convenio_fechamentos_mesclar', {
    p_empresa_id: empresaConvenioId, p_fechamento_ids: fechamentoIds,
  });
  if (error) throw error;
  return mapFechamentoConvenio(data);
}
export async function vincularDocumentoFiscalFechamento(fechamentoId, documentoFiscalId) {
  const { error } = await supabase.from('tab_fechamento_convenio').update({ documento_fiscal_id: documentoFiscalId }).eq('id', fechamentoId);
  if (error) throw error;
}
// Vincula a nota fiscal individual (NFC-e/NF-e emitida na hora ou depois, via Venda Balcão)
// ao título de convênio (migration 260) — a NF-e consolidada do fechamento usa isso pra
// excluir essa venda (já tributada) e só referenciá-la, evitando bitributação.
export async function vincularNotaAoTituloConvenio(tituloId, documentoFiscalId) {
  if (!tituloId || !documentoFiscalId) return null;
  const { data, error } = await supabase.rpc('app_convenio_titulo_vincular_nota', { p_titulo_id: tituloId, p_documento_fiscal_id: documentoFiscalId });
  if (error) throw error;
  return dbParaLancamento(data);
}
// Empresa com boleto vencido sem pagamento — bloqueia só novas vendas em Convênio (migration 259).
export async function empresaConvenioBloqueada(empresaConvenioId) {
  const { data, error } = await supabase.rpc('app_convenio_empresa_bloqueada', { p_empresa_id: empresaConvenioId });
  if (error) throw error;
  return !!data;
}
// Se o provedor de boleto (Cora) está configurado neste ambiente (acao "boleto_status"
// de /api/fiscal-emitir). Sem configuração, a tela nem tenta emitir boleto — só a NF-e.
export async function boletoConvenioConfigurado() {
  const { data: sessao } = await supabase.auth.getSession();
  const token = sessao?.session?.access_token;
  if (!token) return false;
  try {
    const r = await fetch('/api/fiscal-emitir', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ acao: 'boleto_status' }),
    });
    const d = await r.json().catch(() => null);
    return !!d?.configurado;
  } catch { return false; }
}
// Emite o boleto do fechamento (acao "boleto_convenio" de /api/fiscal-emitir, servidor com
// o certificado do Cora — reaproveita esse endpoint em vez de um arquivo próprio por causa
// do limite de 12 Serverless Functions do plano Hobby da Vercel) e grava o retorno
// (app_convenio_registrar_boleto, migration 259). Lança CORA_NAO_CONFIGURADO se as
// credenciais ainda não foram cadastradas no ambiente.
export async function emitirBoletoFechamento(fechamento, empresa) {
  const { data: sessao } = await supabase.auth.getSession();
  const token = sessao?.session?.access_token;
  if (!token) throw new Error('Sessão expirada — faça login de novo.');
  const r = await fetch('/api/fiscal-emitir', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({
      acao: 'boleto_convenio',
      fechamentoId: fechamento.id, empresaDocumento: empresa.documentoTipo === "cpf" ? empresa.cpf : empresa.cnpj, empresaNome: empresa.razaoSocial,
      empresaEndereco: empresa.endereco || null, valor: fechamento.valorTotal, vencimento: fechamento.vencimento,
    }),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.erro || `Falha ao emitir boleto (HTTP ${r.status}).`);
  return d;
}
// Resolve os PEDIDOS reais (com itens) por trás de um conjunto de pagamentos —
// usado para montar a NF-e consolidada do convênio reaproveitando o mesmo
// motor de emissão (emitirNotaDaVenda) que já sabe tributar pedidos de verdade.
/** Total cobrado e composição de cada venda: é o que a NF-e consolidada do convênio precisa somar. */
export async function fetchComposicoesDePagamentos(pagamentoIds = []) {
  const ids = [...new Set((pagamentoIds || []).filter((x) => x != null))];
  if (!ids.length) return [];
  const { data, error } = await supabase.from('tab_pagamentos').select('id, total, composicao').in('id', ids);
  if (error) throw error;
  return data || [];
}
export async function fetchPedidosDePagamentos(pagamentoIds = []) {
  const ids = [...new Set((pagamentoIds || []).filter((x) => x != null))];
  if (!ids.length) return [];
  const { data: pagamentos, error: e1 } = await supabase.from('tab_pagamentos').select('id, composicao').in('id', ids);
  if (e1) throw e1;
  const pedidoIds = [...new Set((pagamentos || []).flatMap((p) => p.composicao?.pedidos || []))];
  if (!pedidoIds.length) return [];
  const { data: pedidos, error: e2 } = await supabase.from('tab_pedidos').select('*').in('id', pedidoIds);
  if (e2) throw e2;
  return (pedidos || []).map(dbParaPedido);
}
export async function buscarClientePorTelefone(lojaId, telefone) {
  const tel = String(telefone || '').replace(/\D/g, '');
  if (!tel) return null;
  let q = supabase.from('tab_clientes').select('*').eq('telefone', tel).limit(1);
  if (lojaId != null) q = q.eq('loja_id', lojaId);
  const { data, error } = await q;
  if (error) return null;
  return (data && data[0]) ? mapCliente(data[0]) : null;
}
export async function upsertCliente({ nome, telefone, lojaId = null }) {
  const tel = String(telefone || '').replace(/\D/g, '');
  if (!tel || !nome) return null;
  const { data, error } = await supabase.from('tab_clientes')
    .upsert([{ nome: nome.trim(), telefone: tel, loja_id: lojaId }], { onConflict: 'telefone,loja_id' })
    .select().single();
  if (error) { try { const ex = await buscarClientePorTelefone(lojaId, tel); return ex; } catch { return null; } }
  return mapCliente(data);
}
export async function fetchClientes() {
  const rows = await lerRpcOuSelect('app_listar_clientes', selecaoLista('tab_clientes', '*', { coluna: 'criado_em', crescente: false }))
  return rows.map((linha) => mapCliente(linha))
}
export function escutarClientes(onMudanca) {
  const reload = recarregarSemZerar(fetchClientes, onMudanca)
  return assinarTabela('ch_clientes_', 'tab_clientes', reload)
}

// ─── Conversores de status ───
export const STATUS_APP_PARA_DB = {
  received: 'recebido', preparing: 'preparando', ready: 'finalizado', delivered: 'entregue', cancelled: 'cancelado',
}
export const STATUS_DB_PARA_APP = {
  recebido: 'received', preparando: 'preparing', finalizado: 'ready', entregue: 'delivered', cancelado: 'cancelled',
}
export const PAGT_APP_PARA_DB = {
  open: 'aberto',
  requested: 'solicitado',
  paid: 'pago',
}
export const PAGT_DB_PARA_APP = Object.fromEntries(Object.entries(PAGT_APP_PARA_DB).map(([app, db]) => [db, app]))

// ─── Notificações push operacionais (migration 064) ───
//  tab_notificacoes, tab_push_subscriptions e tab_notificacao_prefs. A RLS deixa o usuário
//  comum ver só as próprias linhas, mas o SUPER (administrador geral) enxerga as de todos
//  (policy notificacoes_select_dono). Por isso o sino filtra explicitamente pelo usuário
//  logado: sem isso o super via as 12 cópias de cada pedido e o "Marcar todas como lidas"
//  apagava o aviso dos outros usuários.
function mapNotificacao(linha) {
  const notificacao = {
    id: linha.id, tipo: linha.tipo, pedidoId: linha.pedido_id ?? null,
    titulo: linha.titulo, corpo: linha.corpo, rota: linha.rota ?? null,
    lida: !!linha.lido_em, lidoEmISO: linha.lido_em ?? null, criadoEmISO: linha.criado_em,
  }
  return notificacao
}
// Id (tab_usuarios) de quem está logado, pela função app_usuario_id(). Guardado por sessão para
// não repetir a chamada a cada recarga do sino (realtime).
let cacheUsuarioNotificacoes = { chave: null, id: null }
async function meuUsuarioIdNotificacoes() {
  let chave = null
  try {
    const { data } = await supabase.auth.getSession()
    chave = data?.session?.user?.id ?? null
  } catch { /* sem sessão: busca sem cache */ }
  if (chave && cacheUsuarioNotificacoes.chave === chave) return cacheUsuarioNotificacoes.id
  const { data, error } = await supabase.rpc('app_usuario_id')
  if (error) throw error
  const id = data == null ? null : Number(data)
  cacheUsuarioNotificacoes = { chave, id }
  return id
}
async function fetchNotificacoes(limite = 30) {
  const usuarioId = await meuUsuarioIdNotificacoes()
  if (usuarioId == null) return []
  const consulta = supabase.from('tab_notificacoes').select('*').eq('usuario_id', usuarioId).order('criado_em', { ascending: false }).limit(limite)
  const data = await resolverConsulta(consulta)
  return (data || []).map(mapNotificacao)
}
function escutarNotificacoes(onMudanca) {
  const reload = recarregarSempre(() => fetchNotificacoes(), onMudanca)
  return assinarTabela('ch_notificacoes_', 'tab_notificacoes', reload)
}
async function marcarNotificacaoLida(id) {
  const usuarioId = await meuUsuarioIdNotificacoes()
  if (usuarioId == null) return
  await resolverConsulta(supabase.from('tab_notificacoes').update({ lido_em: new Date().toISOString() }).eq('id', id).eq('usuario_id', usuarioId).is('lido_em', null))
}
async function marcarTodasNotificacoesLidas() {
  const usuarioId = await meuUsuarioIdNotificacoes()
  if (usuarioId == null) return
  await resolverConsulta(supabase.from('tab_notificacoes').update({ lido_em: new Date().toISOString() }).eq('usuario_id', usuarioId).is('lido_em', null))
}

export async function upsertPushSubscription({ endpoint, p256dh, authChave, plataforma, deviceId, lojaId = null }) {
  const linha = {
    endpoint, p256dh, auth_chave: authChave, plataforma, device_id: deviceId,
    ativo: true, last_seen_at: new Date().toISOString(),
  }
  // Loja em foco deste aparelho (o administrador geral não tem loja fixa no
  // cadastro). Sem lojaId, o default ou trigger do banco usa a loja do cadastro
  // do usuário.
  if (lojaId != null) linha.loja_id = lojaId
  const { error } = await supabase.from('tab_push_subscriptions').upsert([linha], { onConflict: 'endpoint' })
  if (error) throw error
}
// Atualiza a loja em foco do aparelho já registrado (troca de empresa do admin geral).
export async function atualizarLojaPushSubscription(endpoint, lojaId) {
  const { error } = await supabase.from('tab_push_subscriptions').update({ loja_id: lojaId }).eq('endpoint', endpoint)
  if (error) throw error
}
async function desativarPushSubscription(endpoint) {
  await resolverConsulta(supabase.from('tab_push_subscriptions').update({ ativo: false }).eq('endpoint', endpoint))
}
async function removerPushSubscription(endpoint) {
  await resolverConsulta(supabase.from('tab_push_subscriptions').delete().eq('endpoint', endpoint))
}
async function fetchPushSubscriptionAtual(endpoint) {
  const assinatura = await resolverConsulta(supabase.from('tab_push_subscriptions').select('*').eq('endpoint', endpoint).maybeSingle())
  return assinatura || null
}

function mapPrefs(linha) {
  const prefs = {
    pushAtivo: linha?.push_ativo !== false, alertaNovoPedido: linha?.alerta_novo_pedido !== false,
    alertaCaixa: linha?.alerta_caixa !== false, som: linha?.som !== false,
    alertasVisuais: linha?.alertas_visuais !== false,
  }
  return prefs
}
async function fetchPreferenciasNotificacao() {
  const preferencias = await resolverConsulta(supabase.from('tab_notificacao_prefs').select('*').maybeSingle())
  return mapPrefs(preferencias)
}
async function salvarPreferenciasNotificacao(prefs) {
  const preferencias = {
    push_ativo: prefs.pushAtivo, alerta_novo_pedido: prefs.alertaNovoPedido, alerta_caixa: prefs.alertaCaixa,
    som: prefs.som, alertas_visuais: prefs.alertasVisuais,
  }
  // O upsert não informa usuario_id nem loja_id: os defaults da tabela
  // (app_usuario_id() e app_loja_id(), migration 064) resolvem sozinhos.
  const { error } = await supabase.from('tab_notificacao_prefs').upsert([preferencias], { onConflict: 'usuario_id' })
  if (error) throw error
}

// Dispara a Edge Function em modo de teste (envia o push só para o próprio
// usuário logado); o navegador nunca chama o serviço de push diretamente.
async function enviarNotificacaoTeste() {
  const { data, error } = await supabase.functions.invoke('notificacoes-push', { body: { teste: true } })
  if (error) throw error
  return data
}

// ─── Superfície pública do módulo ───
// Lista das funções declaradas sem `export` na própria linha. Todo o resto
// (o cliente `supabase`, as tabelas de status, os CRUDs fiscais gerados e as
// funções que mantêm o `export` inline) é exportado onde é definido.
export {
  fetchProdutos, inserirProduto, atualizarProduto, atualizarProdutosFiscalLote, escutarProdutos,
  baixarEstoque, fetchPromocoes, fetchCupons, inserirCupom, atualizarCupom,
  excluirCupom, escutarCupons, validarCupom, rpcSetoresPublico, fetchImpressoras,
  inserirImpressora, atualizarImpressora, excluirImpressora, escutarImpressoras, fetchOperadoresCaixa,
  inserirOperadorCaixa, atualizarOperadorCaixa, excluirOperadorCaixa, escutarOperadoresCaixa, abrirCaixa,
  rpcCriarPedidoPublico, fetchLojaPublica, escutarLojaPublica, fetchCategoriasPublicas,
  fetchProdutosPublicos, fetchGruposOpcoesPublicos, fetchOpcoesPublicas, fetchPromocoesPublicas,
  persistirUsuarioCampos, criarUsuarioNoBanco, fetchUsuarioPorEmail, criarAuthUsuarioViaSignUp, aguardarSessao,
  fetchFormasPagamento, inserirFormaPagamento, atualizarFormaPagamento, escutarFormasPagamento, registrarPagamento,
  fetchLojas, inserirLoja, atualizarLoja, escutarLojas, fetchComandas,
  inserirComandas, escutarComandas, registrarDispositivo, fetchCategorias, inserirCategoria,
  atualizarCategoria, excluirCategoria, escutarCategorias, fetchImpressoesCozinha, inserirImpressoesCozinha,
  atualizarImpressaoCozinha, fetchCargos, inserirCargo, atualizarCargo, excluirCargo,
  escutarCargos, fetchMesas, inserirMesa, atualizarMesa, excluirMesa,
  escutarMesas, fetchUsuarios, inserirUsuario, atualizarUsuario, atualizarUsuariosPorLoja,
  escutarUsuarios, fetchAcessos, inserirAcesso, atualizarAcesso, escutarAcessos,
  fetchPedidos, excluirProduto, excluirFormaPagamento, excluirUsuario, vincularClienteConvenio,
  criarClienteConvenio, fetchVinculosDoCliente, criarVinculoCliente, removerVinculoCliente, darBaixaFechamentoConvenio,
  fetchNotificacoes, escutarNotificacoes, marcarNotificacaoLida, marcarTodasNotificacoesLidas, desativarPushSubscription,
  removerPushSubscription, fetchPushSubscriptionAtual, fetchPreferenciasNotificacao, salvarPreferenciasNotificacao, enviarNotificacaoTeste,
}

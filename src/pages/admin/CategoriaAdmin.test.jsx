/** @vitest-environment jsdom */
// Compara a tela Categorias nova com a versão antiga (cópia textual do HEAD no fim deste arquivo).
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import CategoriaNova from './CategoriaAdmin.jsx'
import { achar, clicar, digitar, limpar, montarPar, telaParaAPessoa, tecla } from '../../lib/testing/compararAntigoNovo.jsx'
// Imports usados pela cópia do código antigo (no fim do arquivo).
import { useState } from 'react'
import { PageHeader } from '../../components/Prime'
import { IconBusca, IconCategorias } from '../../components/PrimeIcons'
import ConfirmModal from '../../components/ConfirmModal.jsx'
import { formatCurrency } from '../../lib/formatCurrency.js'
import { PP_INP, PP_LBL } from '../../lib/classesCampoAdmin.js'

afterEach(limpar)

const categoriasDb = [
  { id: 1, nome: 'Bebidas', active: true, setorId: 2, impressoraId: 3 },
  { id: 2, nome: 'Entradas', active: false, setorId: null, impressoraId: null },
  { id: 3, nome: 'Vazia', active: true, setorId: 9, impressoraId: 7 },
]
const produtos = [
  { id: 10, name: 'Coca', price: 6, category: 'Bebidas', categoriaId: 1, active: true, imageUrl: 'x.png' },
  { id: 11, name: 'Bruschetta', price: 30, category: 'Entradas', categoriaId: null, active: false, imageUrl: 'y.png' },
]
const setores = [{ id: 2, nome: 'Bar', ativo: true }, { id: 4, nome: 'Chapa', ativo: true }, { id: 3, nome: 'Antigo', ativo: false }]
const impressoras = [{ id: 3, nome: 'Térmica', destino: 'Balcão', ativo: true }, { id: 5, nome: 'Cozinha', ativo: true }, { id: 6, nome: 'Off', ativo: false }]

function fabrica({ ok = true, semImpressoras = false, lista = categoriasDb } = {}) {
  return () => {
    const chamadas = []
    const reg = (nome, retorno) => (...a) => { chamadas.push([nome, ...a]); return retorno }
    return {
      log: () => chamadas,
      props: {
        categoriasDb: lista, produtos, setores, impressoras: semImpressoras ? [] : impressoras,
        addCategoria: async (...a) => { chamadas.push(['add', ...a]); return ok },
        editarCategoriaCampos: async (...a) => { chamadas.push(['editar', ...a]); return ok },
        toggleCategoria: reg('toggle'), removerCategoria: reg('remover'),
      },
    }
  }
}
const botao = (el, t) => achar(el, 'button', t)
// Antes a linha inteira abria a edição; agora é o botão Editar.
const abrirEdicao = (el, nome) => clicar(el.querySelector(`[aria-label="Editar categoria ${nome}"]`) || achar(el, '.cursor-pointer', nome))
// A lista foi redesenhada (etapa 2 das telas clean): a comparação fica nas janelas e nas chamadas.
const soAsJanelas = (html) => {
  const d = document.createElement("div");
  d.innerHTML = html;
  return [...d.querySelectorAll(".fixed")].filter((j) => !j.parentElement.closest(".fixed")).map((j) => telaParaAPessoa(j.outerHTML));
};

describe('CategoriaAdmin: novo × antigo', () => {
  it('lista: mostra setor, impressora e quantidade; filtra por situação e por busca', async () => {
    const { b } = await montarPar(CategoriaAntiga, CategoriaNova, fabrica(), soAsJanelas)
    const linhas = () => [...b.el.querySelectorAll('li')].map((l) => l.textContent)
    expect(linhas()).toHaveLength(3)
    expect(linhas()[0]).toContain('Bebidas1 produto(s) · Setor: Bar · Impressora: TérmicaAtiva')
    expect(linhas()[1]).toContain('Entradas1 produto(s) · Sem setor · Sem impressoraInativa')
    await act(async () => botao(b.el, 'Inativas').click())
    expect(linhas()).toHaveLength(1)
    await act(async () => botao(b.el, 'Todas').click())
    for (const [termo, quantas] of [['beb', 1], ['inativa', 1], ['térm', 1], ['bar', 1], ['', 3]]) {
      await act(async () => digitar(achar(b.el, 'input'), termo))
      expect(linhas(), termo).toHaveLength(quantas)
    }
    await act(async () => digitar(achar(b.el, 'input'), 'zzz'))
    expect(b.el.textContent).toContain('Nenhuma categoria encontrada.')
    await act(async () => botao(b.el, 'Limpar').click())
    expect(linhas()).toHaveLength(3)
  })

  it('sem categorias, convida a cadastrar', () => {
    const p = fabrica({ lista: [] })().props
    expect(renderToStaticMarkup(<CategoriaNova {...p} />)).toContain('Nenhuma categoria cadastrada.')
  })

  it('ativar/inativar pela lista e excluir (bloqueado e confirmado)', async () => {
    const par = await montarPar(CategoriaAntiga, CategoriaNova, fabrica(), soAsJanelas)
    await par.passo('toggle', (el) => clicar(el.querySelector('[aria-label="Inativar categoria Bebidas"]')))
    await par.passo('toggle inativa', (el) => clicar(el.querySelector('[aria-label="Ativar categoria Entradas"]')))
    await par.passo('excluir com produto', (el) => clicar(el.querySelector('[aria-label="Excluir categoria Bebidas"]')))
    expect(par.b.el.textContent).toContain('Não é possível excluir')
    await par.passo('entendi', (el) => clicar(botao(el, 'Entendi')))
    await par.passo('excluir (fundo)', (el) => clicar(el.querySelector('[aria-label="Excluir categoria Bebidas"]')))
    await par.passo('fecha pelo fundo', (el) => clicar(el.querySelector('.fixed')))
    await par.passo('excluir livre', (el) => clicar(el.querySelector('[aria-label="Excluir categoria Vazia"]')))
    expect(par.b.el.textContent).toContain('Excluir categoria?')
    await par.passo('cancelar', (el) => clicar(botao(el, 'Cancelar')))
    await par.passo('excluir livre 2', (el) => clicar(el.querySelector('[aria-label="Excluir categoria Vazia"]')))
    await par.passo('confirmar', (el) => clicar(botao(el, 'Sim, excluir')))
    expect(par.b.ctx.log()).toContainEqual(['remover', 3])
  })

  it('cadastro: validação, Enter, salvar com sucesso e com falha', async () => {
    for (const ok of [true, false]) {
      const par = await montarPar(CategoriaAntiga, CategoriaNova, fabrica({ ok }), soAsJanelas)
      await par.passo('abrir', (el) => clicar(botao(el, 'Cadastrar categoria')))
      expect(par.b.el.textContent).toContain('Nova categoria')
      expect(achar(par.b.el, '.fixed button', 'Cadastrar categoria').disabled).toBe(true)
      await par.passo('nome', (el) => digitar(el.querySelector('input[autofocus], .fixed input'), 'Massas'))
      await par.passo('Enter sem impressora', (el) => tecla(el.querySelector('.fixed input'), 'Enter'))
      const [, selImp, selSetor] = [0, ...par.b.el.querySelectorAll('.fixed select')]
      expect(selImp).toBeTruthy()
      await par.passo('impressora', (el) => digitar(el.querySelectorAll('.fixed select')[0], '3'))
      await par.passo('setor', (el) => digitar(el.querySelectorAll('.fixed select')[1], '4'))
      await par.passo('setor limpo', (el) => digitar(el.querySelectorAll('.fixed select')[1], ''))
      await par.passo('setor 2', (el) => digitar(el.querySelectorAll('.fixed select')[1], '2'))
      expect(selSetor).toBeTruthy()
      await par.passo('Enter salva', (el) => tecla(el.querySelector('.fixed input'), 'Enter'))
      await par.passo('salvar botão', (el) => { const b = achar(el, '.fixed button', 'Cadastrar categoria'); if (b) clicar(b); })
      expect(par.b.ctx.log().filter((c) => c[0] === 'add').length).toBeGreaterThan(0)
      expect(par.b.ctx.log()[0]).toEqual(['add', 'Massas', { setorId: 2, impressoraId: 3 }])
      limpar()
    }
  })

  it('cadastro sem impressoras ativas e fechar', async () => {
    const par = await montarPar(CategoriaAntiga, CategoriaNova, fabrica({ semImpressoras: true }), soAsJanelas)
    await par.passo('abrir', (el) => clicar(botao(el, 'Cadastrar categoria')))
    expect(par.b.el.textContent).toContain('Nenhuma impressora ativa')
    await par.passo('fechar X', (el) => clicar(el.querySelector('[aria-label^="Fechar"]')))
    await par.passo('abrir', (el) => clicar(botao(el, 'Cadastrar categoria')))
    await par.passo('fechar cancelar', (el) => clicar(botao(el, 'Cancelar')))
  })

  it('edição: abre, edita, salva, alterna status, fecha; sem impressoras', async () => {
    for (const semImpressoras of [false, true]) {
      for (const ok of [true, false]) {
        const par = await montarPar(CategoriaAntiga, CategoriaNova, fabrica({ ok, semImpressoras }), soAsJanelas)
        for (const nome of ['Bebidas', 'Entradas', 'Vazia']) {
          await par.passo(`abrir ${nome}`, (el) => abrirEdicao(el, nome))
          expect(par.b.el.textContent).toContain('Editar categoria')
          expect(achar(par.b.el, 'button', 'Salvar alterações').disabled).toBe(true)
          await par.passo('nome', (el) => digitar(el.querySelector('.fixed input'), `${nome} 2`))
          await par.passo('nome vazio', (el) => digitar(el.querySelector('.fixed input'), '  '))
          await par.passo('nome', (el) => digitar(el.querySelector('.fixed input'), `${nome} 2`))
          if (!semImpressoras) {
            await par.passo('imp', (el) => digitar(el.querySelectorAll('.fixed select')[0], '5'))
            await par.passo('imp limpa', (el) => digitar(el.querySelectorAll('.fixed select')[0], ''))
            await par.passo('imp', (el) => digitar(el.querySelectorAll('.fixed select')[0], '3'))
          }
          await par.passo('setor', (el) => digitar(el.querySelectorAll('.fixed select')[semImpressoras ? 0 : 1], '4'))
          await par.passo('alternar status', (el) => clicar([...el.querySelectorAll('.fixed button')].find((b) => ['Ativa', 'Inativa'].includes(b.textContent))))
          await par.passo('salvar', (el) => { const b = achar(el, 'button', 'Salvar alterações'); if (b) clicar(b); })
          await par.passo('fechar', (el) => { const x = el.querySelector('[aria-label^="Fechar"]'); if (x) clicar(x); })
        }
        limpar()
      }
    }
  }, 30000) // percorre 12 combinações: passa de 5 s em máquina lenta

  it('edição: Enter salva (com mudança) e fecha só se salvou', async () => {
    for (const ok of [true, false]) {
      const par = await montarPar(CategoriaAntiga, CategoriaNova, fabrica({ ok }), soAsJanelas)
      await par.passo('abrir', (el) => abrirEdicao(el, 'Bebidas'))
      await par.passo('Enter sem mudança (salva mesmo assim)', (el) => tecla(el.querySelector('.fixed input'), 'Enter'))
      await par.passo('abrir', (el) => abrirEdicao(el, 'Vazia'))
      await par.passo('nome', (el) => digitar(el.querySelector('.fixed input'), 'Outra'))
      await par.passo('Enter', (el) => tecla(el.querySelector('.fixed input'), 'Enter'))
      expect(par.b.ctx.log().filter((c) => c[0] === 'editar').length).toBeGreaterThan(0)
      limpar()
    }
  })

  it('edição sem mudança desabilita salvar; fechar X e fundo', async () => {
    const par = await montarPar(CategoriaAntiga, CategoriaNova, fabrica(), soAsJanelas)
    await par.passo('abrir', (el) => abrirEdicao(el, 'Bebidas'))
    await par.passo('fechar X', (el) => clicar(el.querySelector('[aria-label^="Fechar"]')))
    await par.passo('abrir', (el) => abrirEdicao(el, 'Entradas'))
    await par.passo('clique na caixa não fecha', (el) => clicar(el.querySelector('.fixed > div')))
    await par.passo('fundo fecha', (el) => clicar(el.querySelector('.fixed')))
    await par.rerender('novos dados', (p) => ({ ...p, categoriasDb: [...p.categoriasDb].reverse() }))
  })
})


// ════════════════════════════════════════════════════════════
// CÓPIA TEXTUAL do código antigo (git HEAD 023d6193, src/App.jsx), só para comparação. Não editar.
// ════════════════════════════════════════════════════════════
/* eslint-disable */
const CAT_BTN = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#012E46] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45'
const CAT_BTN_LEVE = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[var(--pp-text-body)] transition hover:border-[#012E46] disabled:cursor-not-allowed disabled:opacity-45'
function CategoriaAdmin({ categoriasDb, produtos, setores = [], impressoras = [], addCategoria, toggleCategoria, removerCategoria, renomearCategoria, editarCategoriaCampos = async () => undefined }) {
  const [excluir, setExcluir] = useState(null)
  const [criando, setCriando] = useState(false)
  const [editando, setEditando] = useState(null) // categoria sendo editada
  const [busca, setBusca] = useState('')

  // Migration 068: a contagem e a lista de produtos usam o vínculo real por categoriaId.
  // Produto ainda sem categoriaId (banco sem a 068 aplicada) volta a casar pelo nome da
  // categoria, como sempre foi. Os ids (bigint) chegam como número OU texto, por isso
  // a comparação passa sempre por String().
  function produtosDaCat(cat) {
    return produtos.filter((produto) => {
      if (produto.categoriaId != null) {
        return String(produto.categoriaId) === String(cat.id)
      }
      return produto.category === cat.nome
    })
  }
  function contagem(cat) {
    return produtosDaCat(cat).length
  }
  function nomeSetor(idDoSetor) {
    const achado = setores.find((setor) => String(setor.id) === String(idDoSetor))
    return achado?.nome || ''
  }
  function nomeImp(idDaImpressora) {
    const achada = impressoras.find((imp) => String(imp.id) === String(idDaImpressora))
    return achada?.nome || ''
  }

  const termo = busca.trim().toLowerCase()
  function combinaComBusca(categoria) {
    const situacao = categoria.active === false ? 'inativa' : 'ativa'
    const textoPesquisavel = [
      categoria.nome,
      nomeImp(categoria.impressoraId),
      nomeSetor(categoria.setorId),
      situacao,
    ].join(' ').toLowerCase()
    return textoPesquisavel.includes(termo)
  }
  const visiveis = termo ? categoriasDb.filter(combinaComBusca) : categoriasDb
  const filtradas = [...visiveis].sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'))

  const salvarNova = async ({ nome, setorId, impressoraId }) => {
    const salvou = await addCategoria(nome, { setorId, impressoraId })
    if (salvou) {
      setCriando(false)
    }
  }
  const salvarEdicao = async ({ nome, setorId, impressoraId }) => {
    if (!editando) {
      return
    }
    const salvou = await editarCategoriaCampos(editando.id, { nome, setorId, impressoraId })
    if (salvou) {
      setEditando(null)
    }
  }

  return (
    <main
      className='space-y-5'
    >
      {/* ── Cabeçalho padronizado (PageHeader) ─────────────── */}
      <PageHeader
        icone={<IconCategorias />}
        titulo='Categorias'
        descricao='Organize o cardápio em categorias exibidas no tablet, QR Code e cardápio externo.'
        indicadores={[
          { valor: categoriasDb.length, rotulo: categoriasDb.length === 1 ? 'categoria' : 'categorias' },
          { valor: categoriasDb.filter((c) => c.active !== false).length, rotulo: 'ativas', tom: 'ok' },
          { valor: categoriasDb.filter((c) => c.active === false).length, rotulo: 'inativas' },
          { valor: produtos.length, rotulo: 'produtos vinculados', tom: 'gold' },
        ]}
        acao={<button onClick={() => setCriando(true)} className={CAT_BTN}><span className='text-lg leading-none'>+</span> Cadastrar categoria</button>}
      />

      {/* Campo de busca e lista de categorias */}
      <section className='rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5' aria-label='Lista de categorias'>
        <div
          className='relative mb-4'
        >
          <span className='pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]'><IconBusca /></span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder='Buscar categoria...'
            aria-label='Buscar por categoria, impressora, setor ou status'
            className='w-full rounded-2xl border border-[var(--pp-border)] bg-white py-3 pl-11 pr-4 text-[13px] text-[var(--pp-text)] outline-none transition placeholder:text-[var(--pp-text-muted)] focus:border-[#012E46]' />
          {busca && <button type='button' onClick={() => setBusca('')} className='absolute right-3 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-[12px] font-semibold text-[var(--pp-text-muted)] hover:bg-[rgba(1,46,70,0.05)]'>Limpar</button>}
        </div>
        <div className='mb-3 flex flex-wrap items-center justify-between gap-2 px-1'>
          <p className='text-[12px] font-semibold text-[var(--pp-text-muted)]'>{filtradas.length} {filtradas.length === 1 ? 'categoria encontrada' : 'categorias encontradas'}</p>
          <p className='text-[12px] text-[var(--pp-text-muted)]'><span className='font-semibold text-[#012E46]'>Fluxo:</span> categoria → setor → impressora</p>
        </div>
        <div className='space-y-2'>
          {categoriasDb.length === 0 && (
            <div className='py-10 text-center'>
              <p className='text-[13px] text-[var(--pp-text-muted)]'>Nenhuma categoria cadastrada.</p>
              <button onClick={() => setCriando(true)} className={`mt-3 ${CAT_BTN}`}>+ Cadastrar categoria</button>
            </div>
          )}
          {categoriasDb.length > 0 && filtradas.length === 0 && <p className='py-6 text-center text-[13px] text-[var(--pp-text-muted)]'>Nenhuma categoria encontrada.</p>}
          {filtradas.map((c) => {
            const usos = contagem(c)
            return (
              <div key={c.id}
                onClick={() => setEditando(c)}
                className='group flex cursor-pointer flex-wrap items-center gap-3 rounded-2xl border border-[var(--pp-border)] bg-white p-3 transition hover:border-[#012E46]/40 hover:bg-[rgba(1,46,70,0.03)] sm:flex-nowrap'>
                <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[rgba(1,46,70,0.08)] text-[#012E46] transition group-hover:bg-[rgba(1,46,70,0.14)]'><IconCategorias /></span>
                <div className='min-w-0 flex-[1_1_11rem]'>
                  <p className='pp-cabe text-[14px] font-semibold text-[var(--pp-text)]'>{c.nome}</p>
                  <div className='mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-[var(--pp-text-muted)]'>
                    <span><b className='text-[var(--pp-text)]'>{usos}</b> produto(s)</span>
                    <span>{c.setorId ? `Setor: ${nomeSetor(c.setorId) || c.setorId}` : 'Sem setor definido'}</span>
                    <span className={!c.impressoraId ? 'font-semibold text-[var(--pp-laranja)]' : ''}>{c.impressoraId ? `Impressora: ${nomeImp(c.impressoraId) || c.impressoraId}` : 'Sem impressora'}</span>
                  </div>
                </div>
                <span className='shrink-0 text-[12px] font-semibold text-[#012E46]/70 transition group-hover:text-[#012E46]'>Editar</span>
                <button onClick={(e) => { e.stopPropagation(); toggleCategoria(c.id) }}
                  aria-label={`${c.active !== false ? 'Inativar' : 'Ativar'} categoria ${c.nome}`}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${c.active !== false ? 'bg-[#1F7A3D] text-white hover:brightness-110' : 'bg-[var(--pp-bg)] text-[var(--pp-text-muted)] hover:bg-[rgba(1,46,70,0.06)]'}`}>
                  {c.active !== false ? 'Ativa' : 'Inativa'}
                </button>
                <button onClick={(e) => { e.stopPropagation(); setExcluir(c) }}
                  title='Excluir' aria-label={`Excluir categoria ${c.nome}`} className='shrink-0 rounded-xl border border-[rgba(200,30,74,0.24)] bg-[rgba(200,30,74,0.06)] px-3 py-1.5 text-[12px] font-semibold text-[#C81E4A] transition hover:bg-[rgba(200,30,74,0.12)]'>
                  🗑️
                </button>
              </div>
            )
          })}
        </div>
      </section>

      {criando && <CategoriaCadastroModal setores={setores} impressoras={impressoras} onSalvar={salvarNova} onFechar={() => setCriando(false)} />}
      {editando && (
        <CategoriaEditModal
          categoria={editando}
          produtos={produtosDaCat(editando)}
          setores={setores}
          impressoras={impressoras}
          onSalvar={salvarEdicao}
          onToggle={() => { toggleCategoria(editando.id); setEditando((c) => c ? { ...c, active: c.active === false ? true : false } : c) }}
          onFechar={() => setEditando(null)}
        />
      )}
      {/* Exclusão bloqueada quando existe produto vinculado (migration 068).
          O banco recusa de qualquer jeito, pela FK "on delete restrict";
          aqui só vem o aviso amigável. Sem produtos, pede a confirmação normal. */}
      {excluir && (contagem(excluir) > 0) && (
        <div className='fixed inset-0 z-[180] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4' onClick={() => setExcluir(null)}>
          <div onClick={(e) => e.stopPropagation()} className='w-full max-w-sm rounded-2xl border border-[var(--pp-border)] bg-white p-6 text-center shadow-2xl'>
            <span className='flex h-12 w-12 items-center justify-center mx-auto rounded-2xl bg-[rgba(200,30,74,0.1)] text-2xl text-[#C81E4A]'>🚫</span>
            <h2 className='mt-3 text-[16px] font-semibold text-[var(--pp-text)]'>Não é possível excluir</h2>
            <p className='mt-2 text-[13px] text-[var(--pp-text-body)]'>
              A categoria <b className='text-[var(--pp-text)]'>"{excluir.nome}"</b> tem <b className='text-[var(--pp-laranja)]'>{contagem(excluir)} produto(s)</b> vinculado(s).
              Mude a categoria desses produtos ou apenas <b className='text-[var(--pp-text)]'>inative</b> a categoria em vez de excluir.
            </p>
            <button onClick={() => setExcluir(null)} className={`mt-6 w-full justify-center ${CAT_BTN}`}>Entendi</button>
          </div>
        </div>
      )}
      {excluir && contagem(excluir) === 0 && (
        <ConfirmModal tema='claro' titulo='Excluir categoria?'
          mensagem={`Excluir a categoria "${excluir.nome}"? Esta ação não pode ser desfeita.`}
          confirmar='Sim, excluir'
          onConfirmar={() => { removerCategoria(excluir.id); setExcluir(null) }}
          onCancelar={() => setExcluir(null)} />
      )}
    </main>
  )
}

// Modal de edição de categoria + lista de produtos vinculados
function CategoriaEditModal({ categoria, produtos, impressoras = [], setores = [], onSalvar, onFechar, onToggle }) {
  const [nome, setNome] = useState(categoria.nome)
  const [setorId, setSetorId] = useState(categoria.setorId ?? '')
  const [impressoraId, setImpressoraId] = useState(categoria.impressoraId ?? '')
  const valido = nome.trim().length > 0 && impressoraId !== '' && impressoraId != null
  const ativa = categoria.active !== false
  const setoresAtivos = setores.filter((s) => s.ativo !== false)
  const impressorasAtivas = impressoras.filter((i) => i.ativo !== false)
  const semMudanca = nome.trim() === categoria.nome
    && String(setorId || '') === String(categoria.setorId || '')
    && String(impressoraId || '') === String(categoria.impressoraId || '')

  return (
    <div className='fixed inset-0 z-[180] flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm sm:p-4' onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className='flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white shadow-2xl sm:max-h-[90dvh]'>

        <div className='flex items-center justify-between border-b border-[var(--pp-border)] px-5 py-4 sm:px-6'>
          <div className='flex items-center gap-3'>
            <span className='flex h-10 w-10 items-center justify-center rounded-2xl bg-[rgba(1,46,70,0.1)] text-lg text-[#012E46]'><IconCategorias /></span>
            <div><h2 className='text-[16px] font-semibold text-[var(--pp-text)]'>Editar categoria</h2><p className='text-[12px] text-[var(--pp-text-muted)]'>Defina o destino operacional dos produtos</p></div>
          </div>
          <button onClick={onFechar} aria-label='Fechar edição' className='flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-lg text-[var(--pp-text-muted)] transition hover:bg-[rgba(1,46,70,0.04)]'>✕</button>
        </div>

        <div className='flex-1 overflow-y-auto px-6 py-5 space-y-5'>
          <div>
            <label className={PP_LBL}>Nome da categoria *</label>
            <input
              autoFocus
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && valido) onSalvar({ nome, setorId, impressoraId }); }}
              placeholder='Ex.: Entradas, Bebidas...' className={PP_INP} />
          </div>

          <div>
            <label className={PP_LBL}>Impressora *</label>
            {impressorasAtivas.length === 0 ? (
              <p className='rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-3 py-2 text-[12px] font-semibold text-[#8A5200]'>
                Cadastre impressoras em <b className='text-[#012E46]'>Operação → Setor Impressoras</b> antes de vincular.
              </p>
            ) : (
              <select value={impressoraId} onChange={(e) => setImpressoraId(e.target.value ? Number(e.target.value) : '')} className={PP_INP}>
                <option value=''>Selecione a impressora...</option>
                {impressorasAtivas.map((i) => (
                  <option key={i.id} value={i.id}>{i.nome}{i.destino ? ` · ${i.destino}` : ''}</option>
                ))}
              </select>
            )}
            <p className='mt-1 text-[11px] text-[var(--pp-text-muted)]'>Obrigatória. Os produtos usam esta impressora como destino padrão, salvo configuração específica no produto.</p>
          </div>

          <div>
            <label className={PP_LBL}>Setor de produção (cozinha)</label>
            <select value={setorId} onChange={(e) => setSetorId(e.target.value ? Number(e.target.value) : '')} className={PP_INP}>
              <option value=''>Sem setor (usa o do produto)</option>
              {setoresAtivos.map((setor) => (
                <option
                  key={setor.id}
                  value={setor.id}
                >{setor.nome}</option>
              ))}
            </select>
            <p className='mt-1 text-[11px] text-[var(--pp-text-muted)]'>Separa a comanda no painel da cozinha. Produto tem prioridade sobre a categoria.</p>
          </div>

          <div className='flex items-center justify-between gap-3 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-4 py-3'>
            <div>
              <p className='text-[13px] font-semibold text-[var(--pp-text)]'>Status da categoria</p>
              <p className='text-[12px] text-[var(--pp-text-muted)]'>{ativa ? 'Visível no cardápio e no cadastro de produtos' : 'Oculta do cardápio e do cadastro de produtos'}</p>
            </div>
            <button onClick={onToggle}
              className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold transition ${ativa ? 'bg-[#1F7A3D] text-white hover:brightness-110' : 'bg-white text-[var(--pp-text-muted)] border border-[var(--pp-border)] hover:bg-[rgba(1,46,70,0.04)]'}`}>
              {ativa ? 'Ativa' : 'Inativa'}
            </button>
          </div>

          <div>
            <p className={PP_LBL}>Produtos vinculados ({produtos.length})</p>
            {produtos.length === 0 ? (
              <div className='rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-4 py-6 text-center'>
                <p className='text-[13px] text-[var(--pp-text-muted)]'>Nenhum produto nesta categoria.</p>
              </div>
            ) : (
              <div className='space-y-1.5 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-2'>
                {produtos.map((p) => (
                  <div key={p.id} className='flex items-center gap-3 rounded-xl bg-white px-3 py-2'>
                    <img src={p.imageUrl} alt={p.name}
                      className='h-9 w-9 shrink-0 rounded-xl object-cover'
                      onError={(e) => { e.target.style.display='none' }} />
                    <div className='min-w-0 flex-1'>
                      <p className='pp-cabe text-[13px] font-semibold text-[var(--pp-text)]'>{p.name}</p>
                      <p className='text-[12px] text-[var(--pp-text-muted)]'>{p.active ? 'Ativo' : 'Inativo'} · {formatCurrency(p.price)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className='flex shrink-0 gap-3 border-t border-[var(--pp-border)] bg-white px-5 py-4 sm:px-6'>
          <button onClick={onFechar} className={`flex-1 justify-center ${CAT_BTN_LEVE}`}>Cancelar</button>
          <button
            onClick={() => onSalvar({ nome, setorId, impressoraId })}
            disabled={!valido || semMudanca}
            className={`flex-[2] justify-center ${CAT_BTN}`}
          >
            Salvar alterações
          </button>
        </div>
      </div>
    </div>
  )
}

// Modal para cadastrar categoria nova, no mesmo padrão do cadastro de produto
function CategoriaCadastroModal({ impressoras = [], setores = [], onSalvar, onFechar }) {
  const [nome, setNome] = useState('')
  const [setorId, setSetorId] = useState('')
  const [impressoraId, setImpressoraId] = useState('')
  const valido = nome.trim().length > 0 && impressoraId !== '' && impressoraId != null
  const setoresAtivos = setores.filter((s) => s.ativo !== false)
  const impressorasAtivas = impressoras.filter((i) => i.ativo !== false)
  return (
    <div className='fixed inset-0 z-[180] flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm sm:p-4' onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className='flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white shadow-2xl'>
        <div className='flex items-center justify-between border-b border-[var(--pp-border)] px-5 py-4 sm:px-6'>
          <div className='flex items-center gap-3'>
            <span className='flex h-10 w-10 items-center justify-center rounded-2xl bg-[rgba(1,46,70,0.1)] text-lg text-[#012E46]'><IconCategorias /></span>
            <div><h2 className='text-[16px] font-semibold text-[var(--pp-text)]'>Nova categoria</h2><p className='text-[12px] text-[var(--pp-text-muted)]'>Organize produtos e produção</p></div>
          </div>
          <button onClick={onFechar} aria-label='Fechar cadastro' className='flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-lg text-[var(--pp-text-muted)] transition hover:bg-[rgba(1,46,70,0.04)]'>✕</button>
        </div>
        <div className='flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6'>
          <div>
            <label className={PP_LBL}>Nome da categoria *</label>
            <input
              autoFocus
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && valido) onSalvar({ nome, setorId, impressoraId }); }}
              placeholder='Ex.: Massas, Porções, Vinhos...' className={PP_INP} />
          </div>
          <div>
            <label className={PP_LBL}>Impressora *</label>
            {impressorasAtivas.length === 0 ? (
              <p className='rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-3 py-2 text-[12px] font-semibold text-[#8A5200]'>
                Nenhuma impressora ativa. Cadastre em <b className='text-[#012E46]'>Operação → Setor Impressoras</b>.
              </p>
            ) : (
              <select value={impressoraId} onChange={(e) => setImpressoraId(e.target.value ? Number(e.target.value) : '')} className={PP_INP}>
                <option value=''>Selecione a impressora...</option>
                {impressorasAtivas.map((i) => (
                  <option key={i.id} value={i.id}>{i.nome}{i.destino ? ` · ${i.destino}` : ''}</option>
                ))}
              </select>
            )}
          </div>
          <div>
            <label className={PP_LBL}>Setor de produção</label>
            <select value={setorId} onChange={(e) => setSetorId(e.target.value ? Number(e.target.value) : '')} className={PP_INP}>
              <option value=''>Sem setor (definir depois)</option>
              {setoresAtivos.map((s) => (
                <option key={s.id} value={s.id}>{s.nome}</option>
              ))}
            </select>
          </div>
          <div className='rounded-2xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] p-3 text-[12px] leading-5 text-[var(--pp-text-body)]'><b className='text-[#012E46]'>Como funciona:</b> a impressora direciona a comanda para o ponto certo; o setor organiza a fila no painel da cozinha.</div>
        </div>
        <div className='flex shrink-0 gap-3 border-t border-[var(--pp-border)] bg-white px-5 py-4 sm:px-6'>
          <button onClick={onFechar} className={`flex-1 justify-center ${CAT_BTN_LEVE}`}>Cancelar</button>
          <button onClick={() => onSalvar({ nome, setorId, impressoraId })} disabled={!valido}
            className={`flex-[2] justify-center ${CAT_BTN}`}>
            + Cadastrar categoria
          </button>
        </div>
      </div>
    </div>
  )
}
const CategoriaAntiga = CategoriaAdmin
/* eslint-enable */

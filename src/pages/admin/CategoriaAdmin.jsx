import { useState } from "react";
import { PageHeader } from "../../components/Prime";
import { IconBusca, IconCategorias } from "../../components/PrimeIcons";
import ConfirmModal from "../../components/ConfirmModal.jsx";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { PP_INP, PP_LBL } from "../../lib/classesCampoAdmin.js";

// Botões da tela Categorias (e dos modais de cadastro/edição) — padrão branco/petróleo.
const CAT_BTN = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#012E46] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45";
// Caixa que envolve o campo de busca da lista.
const CAIXA_BUSCA = "relative mb-4";
const CAT_BTN_LEVE = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[var(--pp-text-body)] transition hover:border-[#012E46] disabled:cursor-not-allowed disabled:opacity-45";

const CLASSE_FECHAR = "flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-lg text-[var(--pp-text-muted)] transition hover:bg-[rgba(1,46,70,0.04)]";
const CLASSE_AVISO_SEM_IMPRESSORA = "rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-3 py-2 text-[12px] font-semibold text-[#8A5200]";
const CLASSE_DICA = "mt-1 text-[11px] text-[var(--pp-text-muted)]";

// O select devolve texto; o id guardado é número (ou "" sem escolha).
const idDoSelect = (e) => (e.target.value ? Number(e.target.value) : "");
const ativos = (lista) => lista.filter((x) => x.ativo !== false);
// Id obrigatório: nem vazio nem nulo.
const semId = (id) => id === "" || id == null;

// Casca comum dos dois modais: fundo, cabeçalho com fechar, corpo rolável e rodapé.
function CascaModal({ classeCaixa, titulo, subtitulo, rotuloFechar, classeCorpo, onFechar, rodape, children }) {
  return (
    <div className="fixed inset-0 z-[180] flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm sm:p-4" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className={classeCaixa}>
        <div className="flex items-center justify-between border-b border-[var(--pp-border)] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[rgba(1,46,70,0.1)] text-lg text-[#012E46]"><IconCategorias /></span>
            <div><h2 className="text-[16px] font-semibold text-[var(--pp-text)]">{titulo}</h2><p className="text-[12px] text-[var(--pp-text-muted)]">{subtitulo}</p></div>
          </div>
          <button onClick={onFechar} aria-label={rotuloFechar} className={CLASSE_FECHAR}>✕</button>
        </div>
        <div className={classeCorpo}>{children}</div>
        <div className="flex shrink-0 gap-3 border-t border-[var(--pp-border)] bg-white px-5 py-4 sm:px-6">
          <button onClick={onFechar} className={`flex-1 justify-center ${CAT_BTN_LEVE}`}>Cancelar</button>
          {rodape}
        </div>
      </div>
    </div>
  );
}

function CampoNome({ valor, onChange, onEnter, placeholder }) {
  return (
    <div>
      <label htmlFor="categoria-nome-da-categoria" className={PP_LBL}>Nome da categoria *</label>
      <input id="categoria-nome-da-categoria" autoFocus value={valor} onChange={(e) => onChange(e.target.value)} onKeyDown={onEnter} placeholder={placeholder} className={PP_INP} />
    </div>
  );
}

function CampoImpressora({ impressoras, valor, onChange, avisoVazio, dica = null }) {
  return (
    <div>
      <label htmlFor="categoria-impressora" className={PP_LBL}>Impressora *</label>
      {impressoras.length === 0 ? (
        <p className={CLASSE_AVISO_SEM_IMPRESSORA}>{avisoVazio}</p>
      ) : (
        <select id="categoria-impressora" value={valor} onChange={(e) => onChange(idDoSelect(e))} className={PP_INP}>
          <option value="">Selecione a impressora...</option>
          {impressoras.map((i) => (
            <option key={i.id} value={i.id}>{i.nome}{i.destino ? ` · ${i.destino}` : ""}</option>
          ))}
        </select>
      )}
      {dica && <p className={CLASSE_DICA}>{dica}</p>}
    </div>
  );
}

function CampoSetor({ setores, valor, onChange, rotulo, semSetor, dica = null }) {
  return (
    <div>
      <label className={PP_LBL}>{rotulo}</label>
      <select aria-label={rotulo} value={valor} onChange={(e) => onChange(idDoSelect(e))} className={PP_INP}>
        <option value="">{semSetor}</option>
        {setores.map((s) => (
          <option key={s.id} value={s.id}>{s.nome}</option>
        ))}
      </select>
      {dica && <p className={CLASSE_DICA}>{dica}</p>}
    </div>
  );
}

const LINK_SETOR_IMPRESSORAS = <b className="text-[#012E46]">Operação → Setor Impressoras</b>;

// Modal de edição de categoria + lista de produtos vinculados
function CategoriaEditModal({ categoria, produtos, setores = [], impressoras = [], onSalvar, onToggle, onFechar }) {
  const [nome, setNome] = useState(categoria.nome);
  const [setorId, setSetorId] = useState(categoria.setorId ?? "");
  const [impressoraId, setImpressoraId] = useState(categoria.impressoraId ?? "");
  const valido = nome.trim().length > 0 && !semId(impressoraId);
  const ativa = categoria.active !== false;
  const mudouNome = nome.trim() !== categoria.nome;
  const mudouSetor = String(setorId || "") !== String(categoria.setorId || "");
  const mudouImpressora = String(impressoraId || "") !== String(categoria.impressoraId || "");
  const semMudanca = !(mudouNome || mudouSetor || mudouImpressora);
  const salvar = () => onSalvar({ nome, setorId, impressoraId });

  return (
    <CascaModal
      classeCaixa="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white shadow-2xl sm:max-h-[90dvh]"
      titulo="Editar categoria" subtitulo="Defina o destino operacional dos produtos" rotuloFechar="Fechar edição"
      classeCorpo="flex-1 overflow-y-auto px-6 py-5 space-y-5"
      onFechar={onFechar}
      rodape={(
        <button onClick={salvar} disabled={!valido || semMudanca} className={`flex-[2] justify-center ${CAT_BTN}`}>
          Salvar alterações
        </button>
      )}
    >
      <CampoNome valor={nome} onChange={setNome} placeholder="Ex.: Entradas, Bebidas..."
        onEnter={(e) => { if (e.key === "Enter" && valido) salvar(); }} />

      <CampoImpressora impressoras={ativos(impressoras)} valor={impressoraId} onChange={setImpressoraId}
        avisoVazio={<>Cadastre impressoras em {LINK_SETOR_IMPRESSORAS} antes de vincular.</>}
        dica="Obrigatória. Os produtos usam esta impressora como destino padrão, salvo configuração específica no produto." />

      <CampoSetor setores={ativos(setores)} valor={setorId} onChange={setSetorId}
        rotulo="Setor de produção (cozinha)" semSetor="Sem setor (usa o do produto)"
        dica="Separa a comanda no painel da cozinha. Produto tem prioridade sobre a categoria." />

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-4 py-3">
        <div>
          <p className="text-[13px] font-semibold text-[var(--pp-text)]">Status da categoria</p>
          <p className="text-[12px] text-[var(--pp-text-muted)]">{ativa ? "Visível no cardápio e no cadastro de produtos" : "Oculta do cardápio e do cadastro de produtos"}</p>
        </div>
        <button onClick={onToggle}
          className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold transition ${ativa ? "bg-[#1F7A3D] text-white hover:brightness-110" : "bg-white text-[var(--pp-text-muted)] border border-[var(--pp-border)] hover:bg-[rgba(1,46,70,0.04)]"}`}>
          {ativa ? "Ativa" : "Inativa"}
        </button>
      </div>

      <ProdutosVinculados produtos={produtos} />
    </CascaModal>
  );
}

function ProdutosVinculados({ produtos }) {
  return (
    <div>
      <p className={PP_LBL}>Produtos vinculados ({produtos.length})</p>
      {produtos.length === 0 ? (
        <div className="rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-4 py-6 text-center">
          <p className="text-[13px] text-[var(--pp-text-muted)]">Nenhum produto nesta categoria.</p>
        </div>
      ) : (
        <div className="space-y-1.5 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-2">
          {produtos.map((p) => (
            <div key={p.id} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2">
              <img src={p.imageUrl} alt={p.name}
                className="h-9 w-9 shrink-0 rounded-xl object-cover"
                onError={(e) => { e.target.style.display = "none"; }} />
              <div className="min-w-0 flex-1">
                <p className="pp-cabe text-[13px] font-semibold text-[var(--pp-text)]">{p.name}</p>
                <p className="text-[12px] text-[var(--pp-text-muted)]">{p.active ? "Ativo" : "Inativo"} · {formatCurrency(p.price)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Modal de cadastro de nova categoria (mesmo padrão do produto)
function CategoriaCadastroModal({ setores = [], impressoras = [], onSalvar, onFechar }) {
  const [nome, setNome] = useState("");
  const [setorId, setSetorId] = useState("");
  const [impressoraId, setImpressoraId] = useState("");
  const valido = nome.trim().length > 0 && !semId(impressoraId);
  const salvar = () => onSalvar({ nome, setorId, impressoraId });

  return (
    <CascaModal
      classeCaixa="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white shadow-2xl"
      titulo="Nova categoria" subtitulo="Organize produtos e produção" rotuloFechar="Fechar cadastro"
      classeCorpo="flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6"
      onFechar={onFechar}
      rodape={(
        <button onClick={salvar} disabled={!valido} className={`flex-[2] justify-center ${CAT_BTN}`}>
          + Cadastrar categoria
        </button>
      )}
    >
      <CampoNome valor={nome} onChange={setNome} placeholder="Ex.: Massas, Porções, Vinhos..."
        onEnter={(e) => { if (e.key === "Enter" && valido) salvar(); }} />
      <CampoImpressora impressoras={ativos(impressoras)} valor={impressoraId} onChange={setImpressoraId}
        avisoVazio={<>Nenhuma impressora ativa. Cadastre em {LINK_SETOR_IMPRESSORAS}.</>} />
      <CampoSetor setores={ativos(setores)} valor={setorId} onChange={setSetorId}
        rotulo="Setor de produção" semSetor="Sem setor (definir depois)" />
      <div className="rounded-2xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] p-3 text-[12px] leading-5 text-[var(--pp-text-body)]"><b className="text-[#012E46]">Como funciona:</b> a impressora direciona a comanda para o ponto certo; o setor organiza a fila no painel da cozinha.</div>
    </CascaModal>
  );
}

// Aviso de exclusão bloqueada: categoria com produto vinculado (a FK do banco também recusa).
function ExclusaoBloqueada({ categoria, usos, onFechar }) {
  return (
    <div className="fixed inset-0 z-[180] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl border border-[var(--pp-border)] bg-white p-6 text-center shadow-2xl">
        <span className="flex h-12 w-12 items-center justify-center mx-auto rounded-2xl bg-[rgba(200,30,74,0.1)] text-2xl text-[#C81E4A]">🚫</span>
        <h2 className="mt-3 text-[16px] font-semibold text-[var(--pp-text)]">Não é possível excluir</h2>
        <p className="mt-2 text-[13px] text-[var(--pp-text-body)]">
          A categoria <b className="text-[var(--pp-text)]">"{categoria.nome}"</b> tem <b className="text-[var(--pp-laranja)]">{usos} produto(s)</b> vinculado(s).
          Mude a categoria desses produtos ou apenas <b className="text-[var(--pp-text)]">inative</b> a categoria em vez de excluir.
        </p>
        <button onClick={onFechar} className={`mt-6 w-full justify-center ${CAT_BTN}`}>Entendi</button>
      </div>
    </div>
  );
}

function LinhaCategoria({ categoria: c, usos, nomeSetor, nomeImpressora, onEditar, onToggle, onExcluir }) {
  const ativa = c.active !== false;
  return (
    <div onClick={onEditar}
      className="group flex cursor-pointer flex-wrap items-center gap-3 rounded-2xl border border-[var(--pp-border)] bg-white p-3 transition hover:border-[#012E46]/40 hover:bg-[rgba(1,46,70,0.03)] sm:flex-nowrap">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[rgba(1,46,70,0.08)] text-[#012E46] transition group-hover:bg-[rgba(1,46,70,0.14)]"><IconCategorias /></span>
      <div className="min-w-0 flex-[1_1_11rem]">
        <p className="pp-cabe text-[14px] font-semibold text-[var(--pp-text)]">{c.nome}</p>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-[var(--pp-text-muted)]">
          <span><b className="text-[var(--pp-text)]">{usos}</b> produto(s)</span>
          <span>{c.setorId ? `Setor: ${nomeSetor(c.setorId) || c.setorId}` : "Sem setor definido"}</span>
          <span className={!c.impressoraId ? "font-semibold text-[var(--pp-laranja)]" : ""}>{c.impressoraId ? `Impressora: ${nomeImpressora(c.impressoraId) || c.impressoraId}` : "Sem impressora"}</span>
        </div>
      </div>
      <span className="shrink-0 text-[12px] font-semibold text-[#012E46]/70 transition group-hover:text-[#012E46]">Editar</span>
      <button onClick={(e) => { e.stopPropagation(); onToggle(); }}
        aria-label={`${ativa ? "Inativar" : "Ativar"} categoria ${c.nome}`}
        className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${ativa ? "bg-[#1F7A3D] text-white hover:brightness-110" : "bg-[var(--pp-bg)] text-[var(--pp-text-muted)] hover:bg-[rgba(1,46,70,0.06)]"}`}>
        {ativa ? "Ativa" : "Inativa"}
      </button>
      <button onClick={(e) => { e.stopPropagation(); onExcluir(); }}
        title="Excluir" aria-label={`Excluir categoria ${c.nome}`} className="shrink-0 rounded-xl border border-[rgba(200,30,74,0.24)] bg-[rgba(200,30,74,0.06)] px-3 py-1.5 text-[12px] font-semibold text-[#C81E4A] transition hover:bg-[rgba(200,30,74,0.12)]">
        🗑️
      </button>
    </div>
  );
}

// Tela Categorias do admin: cadastro, edição, ativar/inativar e exclusão (setor → impressora).
export default function CategoriaAdmin({ categoriasDb, produtos, setores = [], impressoras = [], addCategoria, toggleCategoria, removerCategoria, editarCategoriaCampos = async () => {} }) {
  const [excluir, setExcluir] = useState(null);
  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState(null); // categoria sendo editada
  const [busca, setBusca] = useState("");

  // Migration 068: vínculo real por categoriaId; produto ainda sem ele cai no nome da categoria.
  // String(): bigint pode vir como number OU string — nunca comparar por === direto.
  const produtosDaCat = (cat) => produtos.filter((p) => (p.categoriaId != null ? String(p.categoriaId) === String(cat.id) : p.category === cat.nome));
  const contagem = (cat) => produtosDaCat(cat).length;
  const nomeDe = (lista) => (id) => lista.find((x) => String(x.id) === String(id))?.nome || "";
  const nomeSetor = nomeDe(setores);
  const nomeImp = nomeDe(impressoras);

  const termo = busca.trim().toLowerCase();
  const casaComBusca = (c) => [c.nome, nomeImp(c.impressoraId), nomeSetor(c.setorId), c.active === false ? "inativa" : "ativa"].join(" ").toLowerCase().includes(termo);
  const filtradas = (termo ? categoriasDb.filter(casaComBusca) : [...categoriasDb])
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  async function salvarNova(dados) {
    if (await addCategoria(dados.nome, { setorId: dados.setorId, impressoraId: dados.impressoraId })) setCriando(false);
  }
  async function salvarEdicao({ nome, setorId, impressoraId }) {
    if (!editando) return;
    if (await editarCategoriaCampos(editando.id, { nome, setorId, impressoraId })) setEditando(null);
  }
  function alternarEmEdicao() {
    toggleCategoria(editando.id);
    setEditando((c) => (c ? { ...c, active: c.active === false } : c));
  }

  const totalAtivas = categoriasDb.filter((c) => c.active !== false).length;
  const abrirCadastro = () => setCriando(true);

  return (
    <main className="space-y-5">
      {/* ── Cabeçalho padronizado (PageHeader) ─────────────── */}
      <PageHeader
        icone={<IconCategorias />}
        titulo="Categorias"
        descricao="Organize o cardápio em categorias exibidas no tablet, QR Code e cardápio externo."
        indicadores={[
          { valor: categoriasDb.length, rotulo: categoriasDb.length === 1 ? "categoria" : "categorias" },
          { valor: totalAtivas, rotulo: "ativas", tom: "ok" },
          { valor: categoriasDb.length - totalAtivas, rotulo: "inativas" },
          { valor: produtos.length, rotulo: "produtos vinculados", tom: "gold" },
        ]}
        acao={<button onClick={abrirCadastro} className={CAT_BTN}><span className="text-lg leading-none">+</span> Cadastrar categoria</button>}
      />

      {/* Busca + lista */}
      <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5" aria-label="Lista de categorias">
        <div className={CAIXA_BUSCA}>
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar categoria..."
            aria-label="Buscar por categoria, impressora, setor ou status"
            className="w-full rounded-2xl border border-[var(--pp-border)] bg-white py-3 pl-11 pr-4 text-[13px] text-[var(--pp-text)] outline-none transition placeholder:text-[var(--pp-text-muted)] focus:border-[#012E46]" />
          {busca && <button type="button" onClick={() => setBusca("")} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-[12px] font-semibold text-[var(--pp-text-muted)] hover:bg-[rgba(1,46,70,0.05)]">Limpar</button>}
        </div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
          <p className="text-[12px] font-semibold text-[var(--pp-text-muted)]">{filtradas.length} {filtradas.length === 1 ? "categoria encontrada" : "categorias encontradas"}</p>
          <p className="text-[12px] text-[var(--pp-text-muted)]"><span className="font-semibold text-[#012E46]">Fluxo:</span> categoria → setor → impressora</p>
        </div>
        <div className="space-y-2">
          {categoriasDb.length === 0 && (
            <div className="py-10 text-center">
              <p className="text-[13px] text-[var(--pp-text-muted)]">Nenhuma categoria cadastrada.</p>
              <button onClick={abrirCadastro} className={`mt-3 ${CAT_BTN}`}>+ Cadastrar categoria</button>
            </div>
          )}
          {categoriasDb.length > 0 && filtradas.length === 0 && <p className="py-6 text-center text-[13px] text-[var(--pp-text-muted)]">Nenhuma categoria encontrada.</p>}
          {filtradas.map((c) => (
            <LinhaCategoria key={c.id} categoria={c} usos={contagem(c)} nomeSetor={nomeSetor} nomeImpressora={nomeImp}
              onEditar={() => setEditando(c)} onToggle={() => toggleCategoria(c.id)} onExcluir={() => setExcluir(c)} />
          ))}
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
          onToggle={alternarEmEdicao}
          onFechar={() => setEditando(null)}
        />
      )}
      {/* Migration 068: exclusão bloqueada quando há produto vinculado (o banco também recusa
          via FK "on delete restrict"); sem produtos, confirmação normal. */}
      {excluir && contagem(excluir) > 0 && (
        <ExclusaoBloqueada categoria={excluir} usos={contagem(excluir)} onFechar={() => setExcluir(null)} />
      )}
      {excluir && contagem(excluir) === 0 && (
        <ConfirmModal tema="claro" titulo="Excluir categoria?"
          mensagem={`Excluir a categoria "${excluir.nome}"? Esta ação não pode ser desfeita.`}
          confirmar="Sim, excluir"
          onConfirmar={() => { removerCategoria(excluir.id); setExcluir(null); }}
          onCancelar={() => setExcluir(null)} />
      )}
    </main>
  );
}

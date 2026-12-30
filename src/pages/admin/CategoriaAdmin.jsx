import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { PageHeader, PrimeButton, PrimeModal, EmptyState } from "../../components/Prime";
import { AcaoDaLinha, AcoesDaLinha, BarraDaLista, CampoBusca, CLASSE_LINHA, CLASSE_LISTA, FiltroContado, SemResultado, Situacao } from "../../components/Lista.jsx";
import ConfirmModal from "../../components/ConfirmModal.jsx";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { PP_INP, PP_LBL } from "../../lib/classesCampoAdmin.js";

const CLASSE_AVISO_SEM_IMPRESSORA = "rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-3 py-2 text-xs font-semibold text-[#8A5200]";
const CLASSE_DICA = "mt-1 text-xs text-[var(--pp-text-muted)]";

// O select devolve texto; o id guardado é número (ou "" sem escolha).
const idDoSelect = (e) => (e.target.value ? Number(e.target.value) : "");
const ativos = (lista) => lista.filter((x) => x.ativo !== false);
// Id obrigatório: nem vazio nem nulo.
const semId = (id) => id === "" || id == null;

// Casca comum dos dois modais: janela oficial com Cancelar + ação principal no rodapé.
function CascaModal({ titulo, subtitulo, onFechar, rodape, children }) {
  return (
    <PrimeModal titulo={titulo} subtitulo={subtitulo} onFechar={onFechar} maxWidth="max-w-md"
      footer={<><PrimeButton variante="ghost" onClick={onFechar}>Cancelar</PrimeButton>{rodape}</>}>
      <div className="space-y-5">{children}</div>
    </PrimeModal>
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
      titulo="Editar categoria" subtitulo="Defina o destino operacional dos produtos"
      onFechar={onFechar}
      rodape={(
        <PrimeButton onClick={salvar} disabled={!valido || semMudanca}>
          Salvar alterações
        </PrimeButton>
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

      <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-4 py-3">
        <div>
          <p className="text-[13px] font-semibold text-[var(--pp-text)]">Status da categoria</p>
          <p className="text-xs text-[var(--pp-text-muted)]">{ativa ? "Visível no cardápio e no cadastro de produtos" : "Oculta do cardápio e do cadastro de produtos"}</p>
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
        <div className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-4 py-6 text-center">
          <p className="text-[13px] text-[var(--pp-text-muted)]">Nenhum produto nesta categoria.</p>
        </div>
      ) : (
        <div className="space-y-1.5 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-2">
          {produtos.map((p) => (
            <div key={p.id} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2">
              <img src={p.imageUrl} alt={p.name}
                className="h-9 w-9 shrink-0 rounded-xl object-cover"
                onError={(e) => { e.target.style.display = "none"; }} />
              <div className="min-w-0 flex-1">
                <p className="pp-cabe text-[13px] font-semibold text-[var(--pp-text)]">{p.name}</p>
                <p className="text-xs text-[var(--pp-text-muted)]">{p.active ? "Ativo" : "Inativo"} · {formatCurrency(p.price)}</p>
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
      titulo="Nova categoria" subtitulo="Organize produtos e produção"
      onFechar={onFechar}
      rodape={(
        <PrimeButton onClick={salvar} disabled={!valido}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Cadastrar categoria
        </PrimeButton>
      )}
    >
      <CampoNome valor={nome} onChange={setNome} placeholder="Ex.: Massas, Porções, Vinhos..."
        onEnter={(e) => { if (e.key === "Enter" && valido) salvar(); }} />
      <CampoImpressora impressoras={ativos(impressoras)} valor={impressoraId} onChange={setImpressoraId}
        avisoVazio={<>Nenhuma impressora ativa. Cadastre em {LINK_SETOR_IMPRESSORAS}.</>} />
      <CampoSetor setores={ativos(setores)} valor={setorId} onChange={setSetorId}
        rotulo="Setor de produção" semSetor="Sem setor (definir depois)" />
      <div className="rounded-xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] p-3 text-xs leading-5 text-[var(--pp-text-body)]"><b className="text-[#012E46]">Como funciona:</b> a impressora direciona a comanda para o ponto certo; o setor organiza a fila no painel da cozinha.</div>
    </CascaModal>
  );
}

// Aviso de exclusão bloqueada: categoria com produto vinculado (a FK do banco também recusa).
function ExclusaoBloqueada({ categoria, usos, onFechar }) {
  return (
    <PrimeModal titulo="Não é possível excluir" onFechar={onFechar} maxWidth="max-w-sm"
      footer={<PrimeButton onClick={onFechar}>Entendi</PrimeButton>}>
      <p className="text-[13px] text-[var(--pp-text-body)]">
      A categoria <b className="text-[var(--pp-text)]">"{categoria.nome}"</b> tem <b className="text-[#012E46]">{usos} produto(s)</b> vinculado(s).
      Mude a categoria desses produtos ou apenas <b className="text-[var(--pp-text)]">inative</b> a categoria em vez de excluir.
    </p>
    </PrimeModal>
  );
}

function LinhaCategoria({ categoria: c, usos, nomeSetor, nomeImpressora, onEditar, onToggle, onExcluir }) {
  const ativa = c.active !== false;
  const detalhes = [
    `${usos} produto(s)`,
    c.setorId ? `Setor: ${nomeSetor(c.setorId) || c.setorId}` : "Sem setor",
    c.impressoraId ? `Impressora: ${nomeImpressora(c.impressoraId) || c.impressoraId}` : null,
  ].filter(Boolean).join(" · ");
  return (
    <li className={CLASSE_LINHA}>
      <div className="min-w-0 flex-[1_1_12rem]">
        <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{c.nome}</p>
        <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{detalhes}{!c.impressoraId && <> · <span className="font-semibold text-[#8A5200]">Sem impressora</span></>}</p>
      </div>
      <span className="w-20 shrink-0"><Situacao tom={ativa ? "ok" : "neutro"}>{ativa ? "Ativa" : "Inativa"}</Situacao></span>
      <AcoesDaLinha>
        <AcaoDaLinha onClick={onEditar} aria-label={`Editar categoria ${c.nome}`}>Editar</AcaoDaLinha>
        <AcaoDaLinha onClick={onToggle} aria-label={`${ativa ? "Inativar" : "Ativar"} categoria ${c.nome}`} className="sm:w-16">{ativa ? "Inativar" : "Ativar"}</AcaoDaLinha>
        <AcaoDaLinha perigo onClick={onExcluir} title="Excluir" aria-label={`Excluir categoria ${c.nome}`}><Trash2 className="h-4 w-4" aria-hidden="true" /></AcaoDaLinha>
      </AcoesDaLinha>
    </li>
  );
}

// Tela Categorias do admin: cadastro, edição, ativar/inativar e exclusão (setor → impressora).
export default function CategoriaAdmin({ categoriasDb, produtos, setores = [], impressoras = [], addCategoria, toggleCategoria, removerCategoria, editarCategoriaCampos = async () => {} }) {
  const [excluir, setExcluir] = useState(null);
  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState(null); // categoria sendo editada
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todas");

  // Migration 068: vínculo real por categoriaId; produto ainda sem ele cai no nome da categoria.
  // String(): bigint pode vir como number OU string — nunca comparar por === direto.
  const produtosDaCat = (cat) => produtos.filter((p) => (p.categoriaId != null ? String(p.categoriaId) === String(cat.id) : p.category === cat.nome));
  const contagem = (cat) => produtosDaCat(cat).length;
  const nomeDe = (lista) => (id) => lista.find((x) => String(x.id) === String(id))?.nome || "";
  const nomeSetor = nomeDe(setores);
  const nomeImp = nomeDe(impressoras);

  const termo = busca.trim().toLowerCase();
  const casaComBusca = (c) => [c.nome, nomeImp(c.impressoraId), nomeSetor(c.setorId), c.active === false ? "inativa" : "ativa"].join(" ").toLowerCase().includes(termo);
  const passaNoFiltro = (c) => filtro === "todas" || (filtro === "ativas") === (c.active !== false);
  const filtradas = categoriasDb.filter((c) => passaNoFiltro(c) && (!termo || casaComBusca(c)))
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
      <PageHeader
        titulo="Categorias"
        descricao="Organize o cardápio do tablet, do QR Code e do cardápio externo. A categoria define o setor e a impressora dos produtos."
        acao={<PrimeButton onClick={abrirCadastro}><Plus className="h-4 w-4" aria-hidden="true" /> Cadastrar categoria</PrimeButton>}
      />

      {categoriasDb.length === 0 ? (
        <EmptyState titulo="Nenhuma categoria cadastrada." dica={null} acao={<PrimeButton onClick={abrirCadastro}><Plus className="h-4 w-4" aria-hidden="true" /> Cadastrar categoria</PrimeButton>} />
      ) : (
        <>
          <BarraDaLista>
            <CampoBusca rotulo="Buscar por categoria, impressora, setor ou status" placeholder="Buscar categoria" valor={busca} onMudar={setBusca} />
            <FiltroContado valor={filtro} onMudar={setFiltro} opcoes={[
              ["todas", "Todas", categoriasDb.length],
              ["ativas", "Ativas", totalAtivas],
              ["inativas", "Inativas", categoriasDb.length - totalAtivas],
            ]} />
          </BarraDaLista>
          <ul className={CLASSE_LISTA} aria-label="Lista de categorias">
            {filtradas.length === 0 && <li><SemResultado>Nenhuma categoria encontrada.</SemResultado></li>}
            {filtradas.map((c) => (
              <LinhaCategoria key={c.id} categoria={c} usos={contagem(c)} nomeSetor={nomeSetor} nomeImpressora={nomeImp}
                onEditar={() => setEditando(c)} onToggle={() => toggleCategoria(c.id)} onExcluir={() => setExcluir(c)} />
            ))}
          </ul>
        </>
      )}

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

import { useMemo, useRef, useState } from "react";
import { PrimeButton, CAMPO_INPUT_CLS } from "../../components/Prime";
import { IconBusca } from "../../components/PrimeIcons";
import { useScrollLock } from "../../lib/scrollLock";

// Setores de Cozinha (tab_setores_cozinha + produtos.setor_id): cadastro, gestão e vínculo de produtos.

// ── Ícones do módulo ────────────────────────────────────────────────────────────────────
const propsSvg = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
const criarIcone = (...caminhos) => (p) => (<svg {...propsSvg} {...p}>{caminhos.map((d) => <path key={d} d={d} />)}</svg>);
const IcoChef = criarIcone("M7 21h10M6 11a4 4 0 0 1 1-7.5 4 4 0 0 1 10 0A4 4 0 0 1 18 11", "M6 11h12v6a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-6Z");
const IcoLayers = criarIcone("m12 3 9 5-9 5-9-5 9-5Z", "m3 12 9 5 9-5M3 16l9 5 9-5");
const IcoBox = criarIcone("M21 8 12 3 3 8v8l9 5 9-5V8Z", "m3 8 9 5 9-5M12 13v8");
const IcoFogo = criarIcone("M12 3c1 3.5-2 4.5-2 7a2 2 0 0 0 4 0c0-.7-.2-1.2-.4-1.7C16 10 17 12.5 17 15a5 5 0 0 1-10 0c0-3.5 3-6 5-12Z");
const IcoBulb = criarIcone("M9 18h6M10 21h4", "M12 3a6 6 0 0 0-3.5 10.9c.5.4.5.9.5 1.6h6c0-.7 0-1.2.5-1.6A6 6 0 0 0 12 3Z");
const IcoEditSet = criarIcone("M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z");
const IcoLinkSet = criarIcone("M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1", "M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1");
const IcoFiltro = criarIcone("M3 5h18l-7 8v6l-4-2v-4L3 5Z");
const IcoPower = criarIcone("M12 4v8", "M6.3 7.3a8 8 0 1 0 11.4 0");
const IcoFechaSet = criarIcone("m6 6 12 12M18 6 6 18");

const brl = (v) => `R$ ${(Number(v) || 0).toFixed(2).replace(".", ",")}`;

// ── Classes repetidas ───────────────────────────────────────────────────────────────────
const CLASSE_ROTULO = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
const CLASSE_FECHAR = "flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)] transition hover:bg-[rgba(1,46,70,0.04)] [&>svg]:h-4 [&>svg]:w-4";
const CLASSE_CANCELAR = "rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)]";
const CLASSE_ACAO_CARD = "inline-flex items-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--pp-text-body)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)] [&>svg]:h-3.5 [&>svg]:w-3.5";
const CLASSE_CARTAO_BRANCO = "rounded-[2rem] border border-[var(--pp-border)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)]";

const mesmoTexto = (a, b) => (a || "").trim().toLowerCase() === b.trim().toLowerCase();

// Janela centralizada: o fundo clicável fecha.
function JanelaSetor({ corFundo, onFechar, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button aria-label="Fechar" onClick={onFechar} className={`absolute inset-0 ${corFundo} backdrop-blur-sm`} />
      <div className="relative w-full max-w-md rounded-3xl border border-[var(--pp-border)] bg-white p-6 shadow-2xl">
        {children}
      </div>
    </div>
  );
}

function CampoStatus({ ativo, onAlternar }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 shadow-[0_1px_2px_rgba(1,46,70,0.04)]">
      <span className="text-sm font-semibold text-[var(--pp-text-body)]">Status</span>
      <button type="button" onClick={onAlternar} className={`relative h-6 w-11 rounded-full transition ${ativo ? "bg-[#2F9E52]" : "bg-[var(--pp-border)]"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${ativo ? "left-[22px]" : "left-0.5"}`} />
      </button>
      <span className={`w-14 text-right text-xs font-semibold ${ativo ? "text-[#2F9E52]" : "text-[var(--pp-text-muted)]"}`}>{ativo ? "Ativo" : "Inativo"}</span>
    </div>
  );
}

function CartaoResumo({ rotulo, valor, sub, icone, cor }) {
  return (
    <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-3.5 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">{rotulo}</p>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full [&>svg]:h-[18px] [&>svg]:w-[18px]" style={{ background: `${cor}14`, color: cor }}>{icone}</span>
      </div>
      <p className="mt-1.5 text-xl font-semibold tabular-nums" style={{ color: cor }}>{valor}</p>
      <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">{sub}</p>
    </div>
  );
}

function CartaoSetor({ setor: s, produtosVinculados, emPreparo, onEditar, onVincular, onFiltrarCozinha, onInativar, onAtivar }) {
  const ativo = s.ativo !== false;
  return (
    <div className={`rounded-2xl border p-4 transition ${ativo ? "border-[var(--pp-border)] bg-white shadow-[0_1px_2px_rgba(1,46,70,0.04)] hover:border-[rgba(1,46,70,0.24)]" : "border-[var(--pp-border)] bg-white opacity-70"}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[rgba(243,133,37,0.25)] bg-[rgba(243,133,37,0.1)] text-[#F38525] [&>svg]:h-5 [&>svg]:w-5"><IcoChef /></span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="page-title pp-cabe text-sm font-semibold text-[var(--pp-text)]">{s.nome}</p>
              <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${ativo ? "border-[rgba(47,158,82,0.3)] bg-[rgba(47,158,82,0.1)] text-[#2F9E52]" : "border-[var(--pp-border)] bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]"}`}>{ativo ? "Ativo" : "Inativo"}</span>
            </div>
            <p className="mt-0.5 line-clamp-2 text-xs text-[var(--pp-text-muted)]">{s.descricao || "Sem descrição."}</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--pp-text-muted)]">
              <span><b className="font-semibold text-[#012E46]">{produtosVinculados}</b> produto(s) vinculado(s)</span>
              <span><b className="font-semibold text-[#F38525]">{emPreparo}</b> pedido(s) em preparo</span>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-1.5">
          <button onClick={onEditar} className={CLASSE_ACAO_CARD}><IcoEditSet /> Editar</button>
          <button onClick={onVincular} className={CLASSE_ACAO_CARD}><IcoLinkSet /> Vincular produtos</button>
          <button onClick={onFiltrarCozinha} className={CLASSE_ACAO_CARD}><IcoFiltro /> Filtrar cozinha</button>
          {ativo
            ? <button onClick={onInativar} className="inline-flex items-center gap-1.5 rounded-xl border border-[rgba(200,30,74,0.24)] bg-white px-3 py-1.5 text-xs font-semibold text-[#C81E4A] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(200,30,74,0.08)] [&>svg]:h-3.5 [&>svg]:w-3.5"><IcoPower /> Inativar</button>
            : <button onClick={onAtivar} className="inline-flex items-center gap-1.5 rounded-xl border border-[rgba(47,158,82,0.3)] bg-white px-3 py-1.5 text-xs font-semibold text-[#2F9E52] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(47,158,82,0.08)] [&>svg]:h-3.5 [&>svg]:w-3.5"><IcoPower /> Ativar</button>}
        </div>
      </div>
    </div>
  );
}

function ListaVazia({ onCriar }) {
  return (
    <div className="mt-4 rounded-2xl border border-dashed border-[var(--pp-border)] py-12 text-center">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.1)] text-[#F38525] [&>svg]:h-7 [&>svg]:w-7"><IcoChef /></span>
      <p className="mt-3 font-semibold text-[var(--pp-text)]">Nenhum setor cadastrado ainda.</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-[var(--pp-text-muted)]">Crie setores para organizar o preparo dos pedidos e facilitar o controle da cozinha.</p>
      <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Exemplos: Bar, Pizzaria, Chapa, Cozinha, Sobremesas e Bebidas.</p>
      <button onClick={onCriar} className="btn-laranja mt-4 rounded-xl px-5 py-2.5 text-sm font-semibold text-[#012E46]">Criar primeiro setor</button>
    </div>
  );
}

function ModalNovoSetor({ nomeRef, nome, setNome, descricao, setDescricao, ativo, setAtivo, salvando, onCriar, onLimpar, onFechar }) {
  return (
    <JanelaSetor corFundo="bg-black/50" onFechar={onFechar}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[rgba(243,133,37,0.12)] text-[#F38525] [&>svg]:h-[18px] [&>svg]:w-[18px]"><IcoChef /></span>
          <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Novo setor</h4>
        </div>
        <button onClick={onFechar} className={CLASSE_FECHAR}><IcoFechaSet /></button>
      </div>
      <div className="mt-4 space-y-3">
        <div>
          <label htmlFor="setores-cozinha-nome-do-setor" className={CLASSE_ROTULO}>Nome do setor</label>
          <input id="setores-cozinha-nome-do-setor" ref={nomeRef} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Pizzaria, Chapa, Bar..." className={CAMPO_INPUT_CLS} autoFocus onKeyDown={(e) => { if (e.key === "Enter") onCriar(); }} />
        </div>
        <div>
          <label htmlFor="setores-cozinha-descricao-do-setor" className={CLASSE_ROTULO}>Descrição do setor</label>
          <textarea id="setores-cozinha-descricao-do-setor" value={descricao} maxLength={120} onChange={(e) => setDescricao(e.target.value)} rows={2} placeholder="Descreva a função ou os tipos de preparo deste setor..." className={`${CAMPO_INPUT_CLS} resize-none`} />
        </div>
        <CampoStatus ativo={ativo} onAlternar={() => setAtivo((v) => !v)} />
      </div>
      <div className="mt-5 flex gap-2">
        <button onClick={onLimpar} className={CLASSE_CANCELAR}>Limpar</button>
        <PrimeButton onClick={onCriar} disabled={salvando} className="flex-1"><span className="text-lg leading-none">+</span> {salvando ? "Criando…" : "Cadastrar setor"}</PrimeButton>
      </div>
    </JanelaSetor>
  );
}

function ModalEditarSetor({ setor, onMudar, onSalvar, onFechar }) {
  const ativo = setor.ativo !== false;
  return (
    <JanelaSetor corFundo="bg-black/60" onFechar={onFechar}>
      <div className="flex items-center justify-between">
        <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Editar setor</h4>
        <button onClick={onFechar} className={CLASSE_FECHAR}><IcoFechaSet /></button>
      </div>
      <div className="mt-4 space-y-3">
        <div>
          <label htmlFor="setores-cozinha-nome-do-setor-2" className={CLASSE_ROTULO}>Nome do setor</label>
          <input id="setores-cozinha-nome-do-setor-2" value={setor.nome} onChange={(e) => onMudar({ ...setor, nome: e.target.value })} className={CAMPO_INPUT_CLS} autoFocus />
        </div>
        <div>
          <label htmlFor="setores-cozinha-descricao" className={CLASSE_ROTULO}>Descrição</label>
          <textarea id="setores-cozinha-descricao" value={setor.descricao || ""} maxLength={120} rows={2} onChange={(e) => onMudar({ ...setor, descricao: e.target.value })} className={`${CAMPO_INPUT_CLS} resize-none`} />
        </div>
        <CampoStatus ativo={ativo} onAlternar={() => onMudar({ ...setor, ativo: setor.ativo === false })} />
      </div>
      <div className="mt-5 flex gap-2">
        <button onClick={onSalvar} className="btn-laranja flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold text-[#012E46]">Salvar alterações</button>
        <button onClick={onFechar} className={CLASSE_CANCELAR}>Cancelar</button>
      </div>
    </JanelaSetor>
  );
}

function ModalInativarSetor({ setor, onConfirmar, onFechar }) {
  return (
    <JanelaSetor corFundo="bg-black/60" onFechar={onFechar}>
      <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Deseja realmente inativar este setor?</h4>
      <p className="mt-2 text-sm leading-6 text-[var(--pp-text-muted)]">Setores inativos não aparecerão como opção principal no painel da cozinha, mas permanecerão no histórico do sistema.</p>
      <p className="mt-3 rounded-xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] px-3 py-2 text-sm font-semibold text-[var(--pp-text)]">{setor.nome}</p>
      <div className="mt-5 flex gap-2">
        <button onClick={onConfirmar} className="flex-1 rounded-xl bg-[#C81E4A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#B01A40]">Confirmar inativação</button>
        <button onClick={onFechar} className={CLASSE_CANCELAR}>Cancelar</button>
      </div>
    </JanelaSetor>
  );
}

// Modal de vínculo produto → setor de cozinha. Regra: 1 produto = 1 setor.
function VincularProdutosModal({ setor, produtos = [], setores = [], onFechar, onSalvar }) {
  useScrollLock(); // trava a rolagem do fundo enquanto o modal está aberto
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState(() => new Set(produtos.filter((p) => p.setorId === setor.id).map((p) => p.id)));
  const [salvando, setSalvando] = useState(false);
  const termo = busca.trim().toLowerCase();
  const nomeSetor = (sid) => setores.find((s) => s.id === sid)?.nome || "Outro setor";
  // Só entram produtos sem setor ou já deste setor; os de outro setor ficam fora da lista.
  const disponiveis = produtos.filter((p) => !p.setorId || p.setorId === setor.id);
  const lista = termo ? disponiveis.filter((p) => `${p.name} ${p.category || ""}`.toLowerCase().includes(termo)) : disponiveis;
  const alternar = (id) => setSel((atual) => {
    const novo = new Set(atual);
    if (novo.has(id)) novo.delete(id); else novo.add(id);
    return novo;
  });
  async function salvar() {
    // Só os produtos cujo vínculo com ESTE setor mudou: [produtoId, setor.id] vincula, [produtoId, null] solta.
    const alteracoes = [];
    produtos.forEach((p) => {
      const marcado = sel.has(p.id);
      const doSetor = p.setorId === setor.id;
      if (marcado && p.setorId && !doSetor) return; // nunca revincular produto já preso a OUTRO setor
      if (marcado && !doSetor) alteracoes.push([p.id, setor.id]);
      else if (!marcado && doSetor) alteracoes.push([p.id, null]);
    });
    setSalvando(true);
    await onSalvar(alteracoes);
    setSalvando(false);
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button aria-label="Fechar" onClick={onFechar} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
      <div className="relative flex max-h-[85dvh] w-full max-w-lg flex-col rounded-3xl border border-[var(--pp-border)] bg-white shadow-2xl">
        <div className="border-b border-[var(--pp-border)] px-6 py-4">
          <div className="flex items-center justify-between">
            <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Vincular produtos ao setor</h4>
            <button onClick={onFechar} className={CLASSE_FECHAR}><IcoFechaSet /></button>
          </div>
          <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Selecione os produtos que devem ser preparados em <b className="font-semibold text-[#F38525]">{setor.nome}</b>.</p>
          <div className="relative mt-3">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
            <input aria-label="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto..." className={`${CAMPO_INPUT_CLS} pl-11`} />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-3">
          {lista.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--pp-text-muted)]">{termo ? "Nenhum produto encontrado." : "Nenhum produto disponível — os demais já estão vinculados a outros setores."}</p>
          ) : lista.map((p) => {
            const marcado = sel.has(p.id);
            const vinculado = p.setorId === setor.id;
            const ativo = p.active !== false;
            return (
              <button key={p.id} onClick={() => alternar(p.id)} className="flex w-full items-center gap-3 border-b border-[var(--pp-border)] py-2.5 text-left transition hover:bg-[rgba(1,46,70,0.03)]">
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${marcado ? "border-[#F38525] bg-[#F38525] text-[#012E46]" : "border-[var(--pp-border)]"}`}>{marcado && <span className="text-[11px] font-semibold">✓</span>}</span>
                <span className="min-w-0 flex-1">
                  <span className="block pp-cabe text-sm font-semibold text-[var(--pp-text)]">{p.name}</span>
                  <span className="block pp-cabe text-[11px] text-[var(--pp-text-muted)]">{p.category || "Sem categoria"} · {brl(p.price)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {vinculado && <span className="rounded-full bg-[rgba(243,133,37,0.12)] px-2 py-0.5 text-[10px] font-semibold text-[#F38525]">{nomeSetor(p.setorId)}</span>}
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${ativo ? "bg-[rgba(47,158,82,0.1)] text-[#2F9E52]" : "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]"}`}>{ativo ? "Ativo" : "Inativo"}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-[var(--pp-border)] px-6 py-4">
          <span className="text-xs text-[var(--pp-text-muted)]"><b className="font-semibold text-[var(--pp-text)]">{sel.size}</b> selecionado(s)</span>
          <div className="flex gap-2">
            <button onClick={onFechar} className={CLASSE_CANCELAR}>Cancelar</button>
            <button onClick={salvar} disabled={salvando} className="btn-laranja rounded-xl px-5 py-2.5 text-sm font-semibold text-[#012E46] disabled:opacity-50">{salvando ? "Salvando…" : "Salvar vínculos"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SetoresCozinhaAdmin({ setores = [], produtos = [], orders = [], api, vincularProduto = async () => {}, irParaCozinha = () => {} }) {
  // Formulário de novo setor
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [ativoNovo, setAtivoNovo] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState(null); // { tipo, texto }
  const nomeRef = useRef(null);
  // Busca + modais
  const [busca, setBusca] = useState("");
  const [criando, setCriando] = useState(false);     // modal de novo setor (padrão Mesas)
  const [editando, setEditando] = useState(null);    // setor em edição (modal)
  const [confirmar, setConfirmar] = useState(null);  // setor a inativar (modal)
  const [vinculando, setVinculando] = useState(null);// setor p/ vincular produtos (modal)

  const aviso = (tipo, texto) => { setMsg({ tipo, texto }); setTimeout(() => setMsg(null), 2000); };

  // Itens de pedido referenciam o produto pelo nome: mapa nome → setorId.
  const setorPorNome = useMemo(() => { const m = {}; produtos.forEach((p) => { if (p.setorId) m[p.name] = p.setorId; }); return m; }, [produtos]);
  const contarProdutos = (sid) => produtos.filter((p) => p.setorId === sid).length;
  const pedidosEmPreparo = (sid) => orders.filter((o) => o.status === "preparing" && (o.items || []).some((it) => setorPorNome[it.name] === sid)).length;

  // Indicadores gerenciais
  const totalSetores = setores.length;
  const setoresAtivos = setores.filter((s) => s.ativo !== false).length;
  const pctAtivos = totalSetores ? Math.round((setoresAtivos / totalSetores) * 100) : 0;
  const produtosVinculados = produtos.filter((p) => p.setorId).length;
  const pedidosPreparoTotal = orders.filter((o) => o.status === "preparing").length;

  // Duplicidade (sem diferenciar caixa), só entre os setores do estabelecimento já filtrados em `setores`.
  const nomeDuplicado = (n, exceto = null) => setores.some((s) => s.id !== exceto && mesmoTexto(s.nome, n));

  const lista = [...setores].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const termo = busca.trim().toLowerCase();
  const filtrados = termo ? lista.filter((s) => `${s.nome} ${s.descricao || ""}`.toLowerCase().includes(termo)) : lista;

  async function criar() {
    const n = nome.trim();
    if (!n) { aviso("erro", "Informe o nome do setor."); nomeRef.current?.focus(); return; }
    if (nomeDuplicado(n)) { aviso("erro", "Já existe um setor com esse nome."); return; }
    setSalvando(true);
    try {
      await api?.add({ nome: n, descricao: descricao.trim(), ativo: ativoNovo, ordem: setores.length });
      setNome(""); setDescricao(""); setAtivoNovo(true); setCriando(false);
      aviso("ok", "Setor criado com sucesso.");
    } catch { aviso("erro", "Não foi possível criar o setor."); }
    finally { setSalvando(false); }
  }
  function limpar() { setNome(""); setDescricao(""); setAtivoNovo(true); setMsg(null); }

  async function salvarEdicao() {
    const n = (editando.nome || "").trim();
    if (!n) { aviso("erro", "O nome do setor não pode ficar vazio."); return; }
    if (nomeDuplicado(n, editando.id)) { aviso("erro", "Já existe um setor com esse nome."); return; }
    try {
      await api?.editar(editando.id, {
        nome: n,
        descricao: (editando.descricao || "").trim(),
        ativo: editando.ativo !== false,
        ordem: editando.ordem ?? 0,
      });
      setEditando(null); aviso("ok", "Setor atualizado.");
    } catch { aviso("erro", "Não foi possível salvar o setor."); }
  }
  async function alternarAtivo(s, ativo) {
    try { await api?.editar(s.id, { nome: s.nome, descricao: s.descricao || "", ativo, ordem: s.ordem ?? 0 }); aviso("ok", ativo ? "Setor reativado." : "Setor inativado."); }
    catch { aviso("erro", "Não foi possível alterar o status."); }
    setConfirmar(null);
  }
  async function salvarVinculos(alteracoes) {
    try { for (const [pid, sid] of alteracoes) await vincularProduto(pid, sid); aviso("ok", "Vínculos atualizados."); }
    catch { aviso("erro", "Não foi possível salvar os vínculos."); }
    setVinculando(null);
  }

  const resumo = [
    { rotulo: "Total de setores", valor: totalSetores, sub: "Setores cadastrados", icone: <IcoLayers />, cor: "#012E46" },
    { rotulo: "Setores ativos", valor: setoresAtivos, sub: `${pctAtivos}% dos setores ativos`, icone: <IcoChef />, cor: "#2F9E52" },
    { rotulo: "Produtos vinculados", valor: produtosVinculados, sub: "Em todos os setores", icone: <IcoBox />, cor: "#012E46" },
    { rotulo: "Pedidos em preparo", valor: pedidosPreparoTotal, sub: "Agora na cozinha", icone: <IcoFogo />, cor: "#F38525" },
  ];
  const abrirCadastro = () => setCriando(true);

  return (
    <main className="space-y-5">
      {/* Toast de feedback */}
      {msg && (
        <div className={`fixed right-5 top-5 z-[60] rounded-2xl border px-4 py-3 text-sm font-semibold shadow-xl ${msg.tipo === "ok" ? "border-[rgba(47,158,82,0.3)] bg-[rgba(47,158,82,0.12)] text-[#2F9E52]" : "border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.1)] text-[#C81E4A]"}`}>{msg.texto}</div>
      )}

      {/* ── Cabeçalho — botão de cadastro no topo direito (padrão Mesas) ── */}
      <div className="relative overflow-hidden rounded-[2rem] border border-[var(--pp-border)] bg-white p-6 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
        <span className="pointer-events-none absolute -right-6 -top-6 text-[rgba(243,133,37,0.06)] [&>svg]:h-44 [&>svg]:w-44"><IcoChef /></span>
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.1)] text-[#F38525] [&>svg]:h-6 [&>svg]:w-6"><IcoChef /></span>
            <div className="min-w-0">
              <h3 className="page-title text-lg font-semibold tracking-tight text-[var(--pp-text)] sm:text-xl">Setores de Produtos</h3>
              <p className="mt-1 max-w-2xl text-[13px] leading-6 text-[var(--pp-text-muted)]">
                Organize a cozinha por setores e vincule produtos. A impressora é configurada em Operação → Setor Impressoras e ligada na categoria/produto.
              </p>
            </div>
          </div>
          <div className="shrink-0"><PrimeButton onClick={abrirCadastro}><span className="text-lg leading-none">+</span> Cadastrar setor</PrimeButton></div>
        </div>
      </div>

      {/* ── Cards de resumo ───────────────────────────────── */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {resumo.map((c) => <CartaoResumo key={c.rotulo} {...c} />)}
      </div>

      {/* ── Listagem (largura total) — cadastro agora abre em modal ── */}
      <div className={CLASSE_CARTAO_BRANCO}>
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Setores cadastrados</h4>
            <p className="text-xs text-[var(--pp-text-muted)]">Gerencie os setores da sua cozinha.</p>
          </div>
          <span className="text-xs font-semibold text-[var(--pp-text-muted)]">{filtrados.length} de {totalSetores} setor(es)</span>
        </div>

        <div className="relative mt-4">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
          <input aria-label="Buscar setor" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar setor..." className={`${CAMPO_INPUT_CLS} pl-11`} />
        </div>

        {lista.length === 0 ? (
          <ListaVazia onCriar={abrirCadastro} />
        ) : filtrados.length === 0 ? (
          <p className="mt-6 py-8 text-center text-sm text-[var(--pp-text-muted)]">Nenhum setor encontrado para "{busca}".</p>
        ) : (
          <div className="mt-4 space-y-3">
            {filtrados.map((s) => (
              <CartaoSetor key={s.id} setor={s} produtosVinculados={contarProdutos(s.id)} emPreparo={pedidosEmPreparo(s.id)}
                onEditar={() => setEditando({ ...s })} onVincular={() => setVinculando(s)} onFiltrarCozinha={() => irParaCozinha(s.id)}
                onInativar={() => setConfirmar(s)} onAtivar={() => alternarAtivo(s, true)} />
            ))}
          </div>
        )}
      </div>

      {/* ── Como funciona (largura total, informativo) ────── */}
      <div className="rounded-[2rem] border border-[rgba(243,133,37,0.25)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
        <div className="flex items-center gap-2 text-[#F38525]">
          <span className="[&>svg]:h-5 [&>svg]:w-5"><IcoBulb /></span>
          <h4 className="page-title text-sm font-semibold">Como funciona</h4>
        </div>
        <p className="mt-2 text-xs leading-5 text-[var(--pp-text-body)]">O setor organiza o painel da cozinha (produto → categoria). A impressora é cadastrada em <b className="font-semibold">Setor Impressoras</b> e vinculada na categoria (obrigatório) ou no produto (opcional). Monitore impresso/pendente/reimpressão em Operação → Impressões Setores.</p>
      </div>

      {criando && (
        <ModalNovoSetor nomeRef={nomeRef} nome={nome} setNome={setNome} descricao={descricao} setDescricao={setDescricao}
          ativo={ativoNovo} setAtivo={setAtivoNovo} salvando={salvando} onCriar={criar} onLimpar={limpar} onFechar={() => setCriando(false)} />
      )}
      {editando && <ModalEditarSetor setor={editando} onMudar={setEditando} onSalvar={salvarEdicao} onFechar={() => setEditando(null)} />}
      {confirmar && <ModalInativarSetor setor={confirmar} onConfirmar={() => alternarAtivo(confirmar, false)} onFechar={() => setConfirmar(null)} />}
      {vinculando && (
        <VincularProdutosModal setor={vinculando} produtos={produtos} setores={setores} onFechar={() => setVinculando(null)} onSalvar={salvarVinculos} />
      )}
    </main>
  );
}

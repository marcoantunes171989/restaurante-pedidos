import { Check, ChefHat, Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { PrimeButton, CAMPO_INPUT_CLS, PageHeader, PrimeModal } from "../../components/Prime";
import { IconBusca } from "../../components/PrimeIcons";
import { AcaoDaLinha, AcoesDaLinha, BarraDaLista, CampoBusca, CLASSE_LINHA, CLASSE_LISTA, FiltroContado, SemResultado, Situacao } from "../../components/Lista.jsx";

// Setores de Cozinha (tab_setores_cozinha + produtos.setor_id): cadastro, gestão e vínculo de produtos.

const brl = (v) => `R$ ${(Number(v) || 0).toFixed(2).replace(".", ",")}`;

// ── Classes repetidas ───────────────────────────────────────────────────────────────────
const CLASSE_ROTULO = "mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";

const mesmoTexto = (a, b) => (a || "").trim().toLowerCase() === b.trim().toLowerCase();

function CampoStatus({ ativo, onAlternar }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5">
      <span className="text-sm font-semibold text-[var(--pp-text-body)]">Status</span>
      <button type="button" role="switch" aria-checked={ativo} aria-label="Setor ativo" onClick={onAlternar} className={`relative h-6 w-11 rounded-full transition ${ativo ? "bg-[#1F7A3D]" : "bg-[var(--pp-border)]"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${ativo ? "left-[22px]" : "left-0.5"}`} />
      </button>
      <span className={`w-14 text-right text-xs font-semibold ${ativo ? "text-[#1F7A3D]" : "text-[var(--pp-text-muted)]"}`}>{ativo ? "Ativo" : "Inativo"}</span>
    </div>
  );
}

function LinhaDoSetor({ setor: s, produtosVinculados, emPreparo, onEditar, onVincular, onFiltrarCozinha, onInativar, onAtivar }) {
  const ativo = s.ativo !== false;
  const detalhes = [s.descricao, `${produtosVinculados} produto(s)`, emPreparo > 0 ? `${emPreparo} pedido(s) em preparo` : null].filter(Boolean).join(" · ");
  return (
    <li className={CLASSE_LINHA} data-setor={s.nome}>
      <div className="min-w-0 flex-[1_1_12rem]">
        <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{s.nome}</p>
        <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{detalhes}</p>
      </div>
      <span className="w-20 shrink-0"><Situacao tom={ativo ? "ok" : "neutro"}>{ativo ? "Ativo" : "Inativo"}</Situacao></span>
      <AcoesDaLinha>
        <AcaoDaLinha onClick={onEditar}>Editar</AcaoDaLinha>
        <AcaoDaLinha onClick={onVincular}>Vincular produtos</AcaoDaLinha>
        <AcaoDaLinha onClick={onFiltrarCozinha}>Ver na cozinha</AcaoDaLinha>
        {ativo
          ? <AcaoDaLinha onClick={onInativar} className="sm:w-16">Inativar</AcaoDaLinha>
          : <AcaoDaLinha onClick={onAtivar} className="sm:w-16">Ativar</AcaoDaLinha>}
      </AcoesDaLinha>
    </li>
  );
}

function ListaVazia({ onCriar }) {
  return (
    <div className="mt-4 rounded-xl border border-dashed border-[var(--pp-border)] py-12 text-center">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.1)] text-[#012E46] [&>svg]:h-7 [&>svg]:w-7"><ChefHat aria-hidden="true" /></span>
      <p className="mt-3 font-semibold text-[var(--pp-text)]">Nenhum setor cadastrado ainda.</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-[var(--pp-text-muted)]">Crie setores para organizar o preparo dos pedidos e facilitar o controle da cozinha.</p>
      <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Exemplos: Bar, Pizzaria, Chapa, Cozinha, Sobremesas e Bebidas.</p>
      <PrimeButton onClick={onCriar} className="mt-4">Criar primeiro setor</PrimeButton>
    </div>
  );
}

function ModalNovoSetor({ nomeRef, nome, setNome, descricao, setDescricao, ativo, setAtivo, salvando, onCriar, onLimpar, onFechar }) {
  return (
    <PrimeModal titulo="Novo setor" onFechar={onFechar} maxWidth="max-w-md"
      footer={(
        <>
          <PrimeButton onClick={onLimpar} variante="ghost">Limpar</PrimeButton>
          <PrimeButton onClick={onCriar} carregando={salvando}>{salvando ? "Criando…" : "Cadastrar setor"}</PrimeButton>
        </>
      )}>
      <div className="space-y-3">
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
    </PrimeModal>
  );
}

function ModalEditarSetor({ setor, onMudar, onSalvar, onFechar }) {
  const ativo = setor.ativo !== false;
  return (
    <PrimeModal titulo="Editar setor" onFechar={onFechar} maxWidth="max-w-md"
      footer={(
        <>
          <PrimeButton onClick={onFechar} variante="ghost">Cancelar</PrimeButton>
          <PrimeButton onClick={onSalvar}>Salvar alterações</PrimeButton>
        </>
      )}>
      <div className="space-y-3">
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
    </PrimeModal>
  );
}

function ModalInativarSetor({ setor, onConfirmar, onFechar }) {
  return (
    <PrimeModal titulo="Deseja realmente inativar este setor?" onFechar={onFechar} maxWidth="max-w-md"
      footer={(
        <>
          <PrimeButton onClick={onFechar} variante="ghost">Cancelar</PrimeButton>
          <PrimeButton onClick={onConfirmar} variante="danger">Confirmar inativação</PrimeButton>
        </>
      )}>
      <p className="text-sm leading-6 text-[var(--pp-text-muted)]">Setores inativos não aparecerão como opção principal no painel da cozinha, mas permanecerão no histórico do sistema.</p>
      <p className="mt-3 rounded-xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] px-3 py-2 text-sm font-semibold text-[var(--pp-text)]">{setor.nome}</p>
    </PrimeModal>
  );
}

// Modal de vínculo produto → setor de cozinha. Regra: 1 produto = 1 setor.
function VincularProdutosModal({ setor, produtos = [], setores = [], onFechar, onSalvar }) {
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
    <PrimeModal titulo="Vincular produtos ao setor" onFechar={onFechar} maxWidth="max-w-lg"
      subtitulo={<>Selecione os produtos que devem ser preparados em <b className="font-semibold text-[#012E46]">{setor.nome}</b>.</>}
      footer={(
        <>
          <span className="mr-auto self-center text-xs text-[var(--pp-text-muted)]"><b className="font-semibold text-[var(--pp-text)]">{sel.size}</b> selecionado(s)</span>
          <PrimeButton onClick={onFechar} variante="ghost">Cancelar</PrimeButton>
          <PrimeButton onClick={salvar} carregando={salvando}>{salvando ? "Salvando…" : "Salvar vínculos"}</PrimeButton>
        </>
      )}>
      <div>
          <div className="sticky -top-4 z-10 -mt-4 bg-white pb-2 pt-4 sm:-top-5 sm:-mt-5 sm:pt-5">
            <div className="relative"><span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
            <input aria-label="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto..." className={`${CAMPO_INPUT_CLS} pl-11`} /></div>
          </div>
          {lista.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--pp-text-muted)]">{termo ? "Nenhum produto encontrado." : "Nenhum produto disponível — os demais já estão vinculados a outros setores."}</p>
          ) : lista.map((p) => {
            const marcado = sel.has(p.id);
            const vinculado = p.setorId === setor.id;
            const ativo = p.active !== false;
            return (
              <button key={p.id} type="button" role="checkbox" aria-checked={marcado} onClick={() => alternar(p.id)} className="flex w-full items-center gap-3 border-b border-[var(--pp-border)] py-2.5 text-left transition hover:bg-[rgba(1,46,70,0.03)]">
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${marcado ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)]"}`}>{marcado && <Check className="h-3.5 w-3.5" aria-hidden="true" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block pp-cabe text-sm font-semibold text-[var(--pp-text)]">{p.name}</span>
                  <span className="block pp-cabe text-xs text-[var(--pp-text-muted)]">{p.category || "Sem categoria"} · {brl(p.price)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {vinculado && <span className="rounded-full bg-[rgba(243,133,37,0.12)] px-2 py-0.5 text-xs font-semibold text-[#012E46]">{nomeSetor(p.setorId)}</span>}
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ativo ? "bg-[rgba(47,158,82,0.1)] text-[#1F7A3D]" : "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]"}`}>{ativo ? "Ativo" : "Inativo"}</span>
                </span>
              </button>
            );
          })}
      </div>
    </PrimeModal>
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
  const [filtro, setFiltro] = useState("todos");
  const [criando, setCriando] = useState(false);     // modal de novo setor (padrão Mesas)
  const [editando, setEditando] = useState(null);    // setor em edição (modal)
  const [confirmar, setConfirmar] = useState(null);  // setor a inativar (modal)
  const [vinculando, setVinculando] = useState(null);// setor p/ vincular produtos (modal)

  const aviso = (tipo, texto) => { setMsg({ tipo, texto }); setTimeout(() => setMsg(null), 2000); };

  // Itens de pedido referenciam o produto pelo nome: mapa nome → setorId.
  const setorPorNome = useMemo(() => { const m = {}; produtos.forEach((p) => { if (p.setorId) m[p.name] = p.setorId; }); return m; }, [produtos]);
  const contarProdutos = (sid) => produtos.filter((p) => p.setorId === sid).length;
  const pedidosEmPreparo = (sid) => orders.filter((o) => o.status === "preparing" && (o.items || []).some((it) => setorPorNome[it.name] === sid)).length;

  const totalSetores = setores.length;
  const setoresAtivos = setores.filter((s) => s.ativo !== false).length;

  // Duplicidade (sem diferenciar caixa), só entre os setores do estabelecimento já filtrados em `setores`.
  const nomeDuplicado = (n, exceto = null) => setores.some((s) => s.id !== exceto && mesmoTexto(s.nome, n));

  const lista = [...setores].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const termo = busca.trim().toLowerCase();
  const filtrados = lista
    .filter((s) => filtro === "todos" || (filtro === "ativos") === (s.ativo !== false))
    .filter((s) => !termo || `${s.nome} ${s.descricao || ""}`.toLowerCase().includes(termo));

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

  const abrirCadastro = () => setCriando(true);

  return (
    <main className="space-y-5">
      {/* Toast de feedback */}
      {msg && (
        <div role={msg.tipo === "ok" ? "status" : "alert"} className={`fixed right-5 top-5 z-[210] rounded-xl border px-4 py-3 text-sm font-semibold ${msg.tipo === "ok" ? "border-[rgba(47,158,82,0.4)] bg-white text-[#1F7A3D]" : "border-[rgba(200,30,74,0.4)] bg-white text-[#C81E4A]"}`}>{msg.texto}</div>
      )}

      <PageHeader titulo="Setores de Produtos"
        descricao="O setor organiza a fila no painel da cozinha. A impressora é cadastrada em Operação → Setor Impressoras e ligada na categoria (obrigatório) ou no produto (opcional)."
        acao={<PrimeButton onClick={abrirCadastro}><Plus className="h-4 w-4" aria-hidden="true" /> Cadastrar setor</PrimeButton>} />

      {lista.length === 0 ? (
        <ListaVazia onCriar={abrirCadastro} />
      ) : (
        <>
          <BarraDaLista>
            <CampoBusca rotulo="Buscar setor" placeholder="Buscar setor" valor={busca} onMudar={setBusca} />
            <FiltroContado valor={filtro} onMudar={setFiltro} opcoes={[
              ["todos", "Todos", totalSetores],
              ["ativos", "Ativos", setoresAtivos],
              ["inativos", "Inativos", totalSetores - setoresAtivos],
            ]} />
          </BarraDaLista>
          <ul className={CLASSE_LISTA} aria-label="Setores">
            {filtrados.length === 0 && <li><SemResultado>Nenhum setor encontrado.</SemResultado></li>}
            {filtrados.map((s) => (
              <LinhaDoSetor key={s.id} setor={s} produtosVinculados={contarProdutos(s.id)} emPreparo={pedidosEmPreparo(s.id)}
                onEditar={() => setEditando({ ...s })} onVincular={() => setVinculando(s)} onFiltrarCozinha={() => irParaCozinha(s.id)}
                onInativar={() => setConfirmar(s)} onAtivar={() => alternarAtivo(s, true)} />
            ))}
          </ul>
        </>
      )}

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

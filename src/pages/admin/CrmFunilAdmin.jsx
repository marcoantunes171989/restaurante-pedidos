import { useCallback, useEffect, useRef, useState } from "react";
import { AlarmClock, ArrowDown, ArrowUp, KanbanSquare, Plus, SatelliteDish, Settings2, Trash2 } from "lucide-react";
import { EmptyState, FilterChip, PrimeButton } from "../../components/Prime";
import ModalCentral from "../../components/ModalCentral";
import SincronizarCaptacao from "../../components/admin/SincronizarCaptacao";
import { AvisoCrm, CRM_CAMPO as campo, CRM_ROTULO as rotuloSecao, CRM_TEXTAREA, Indicador } from "../../components/admin/CrmUi";
import { FormularioCaptacao, RelatorioFunil } from "../../components/admin/CrmGestao";
import { AutomacoesDasEtapas, HistoricoCrm, ListaTarefas, TarefasDaOportunidade } from "../../components/admin/CrmRotina";
import {
  CORES_ETAPA, MODELOS_FUNIL, ORIGENS_FUNIL, crmFunilApi, diasNaEtapa, estaParada, etapasDoModelo, filtrarOportunidades, lerValor, montarColunas, resumoQuadro, situacaoTarefa, tarefasPendentes,
} from "../../lib/crmFunil";

let serie = 0; // chave estável das etapas no editor (a etapa nova ainda não tem id)
const comChave = (lista) => lista.map((e) => ({ ...e, chave: (serie += 1) }));

// ════════════════════════════════════════════════════════════
//  CRM → Funil de vendas: quadro com etapas editáveis. O cartão é arrastado entre
//  as etapas (no celular, pelo campo "Etapa" do cartão). Migration 331.
// ════════════════════════════════════════════════════════════

const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const rotulo = "block text-xs font-semibold text-[var(--pp-text-body)]";

/** Cria, edita e fecha uma oportunidade. */
function JanelaOportunidade({ op, etapas, motivos, rotina, agora, lojaId, api, onFechar, onMudou, onRotinaMudou }) {
  const nova = !op.id;
  const [f, setF] = useState({
    titulo: op.titulo || "", contato_nome: op.contato_nome || "", telefone: op.telefone || "",
    valor: op.valor ? String(op.valor).replace(".", ",") : "", etapa_id: op.etapa_id || etapas[0]?.id,
    origem: op.origem || "", responsavel: op.responsavel || "", previsao_em: op.previsao_em || "", observacao: op.observacao || "",
  });
  const [motivo, setMotivo] = useState("");
  const [detalhe, setDetalhe] = useState("");
  const [perdendo, setPerdendo] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);
  const muda = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const fechada = !nova && op.status !== "aberta";
  const ativos = motivos.filter((m) => m.ativo);

  async function executar(acao) {
    setOcupado(true); setAviso(null);
    try { await acao(); await onMudou(); onFechar(); }
    catch (e) { setAviso({ tipo: "erro", texto: e.message }); setOcupado(false); }
  }
  const dados = () => ({ ...f, id: op.id || null, valor: lerValor(f.valor) });
  const salvar = () => executar(() => api.salvar(lojaId, dados()));

  return (
    <ModalCentral ariaLabel="Oportunidade" tamanho="md" onFechar={onFechar} titulo={nova ? "Nova oportunidade" : op.titulo}
      subtitulo={fechada ? (op.status === "ganha" ? "Negócio ganho" : `Negócio perdido · ${motivos.find((m) => m.id === op.motivo_perda_id)?.nome || "sem motivo"}`) : undefined}
      rodape={(
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!nova && !excluindo && <PrimeButton variante="danger" className="mr-auto" disabled={ocupado} onClick={() => setExcluindo(true)}><Trash2 className="h-4 w-4" aria-hidden="true" />Excluir</PrimeButton>}
          {excluindo && <PrimeButton variante="danger" className="mr-auto" disabled={ocupado} onClick={() => executar(() => api.excluir(lojaId, op.id))}>Confirmar exclusão</PrimeButton>}
          {fechada && <PrimeButton variante="ghost" disabled={ocupado} onClick={() => executar(() => api.fechar(lojaId, op.id, "aberta"))}>Reabrir</PrimeButton>}
          {!nova && !fechada && <PrimeButton variante="ghost" disabled={ocupado} onClick={() => setPerdendo((v) => !v)} aria-expanded={perdendo}>Perdi</PrimeButton>}
          {!nova && !fechada && <PrimeButton variante="ghost" disabled={ocupado} onClick={() => executar(async () => { await api.salvar(lojaId, dados()); await api.fechar(lojaId, op.id, "ganha"); })}>Ganhei</PrimeButton>}
          <PrimeButton disabled={ocupado || !f.titulo.trim() || !f.etapa_id} onClick={salvar}>{ocupado ? "Salvando…" : "Salvar"}</PrimeButton>
        </div>
      )}>
      {perdendo && (
        <div className="space-y-2 rounded-2xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.05)] p-3">
          <label className={rotulo}>Por que perdeu?
            <select value={motivo} onChange={(e) => setMotivo(e.target.value)} className={`${campo} mt-1`}>
              <option value="">Escolha o motivo</option>
              {ativos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
          </label>
          <input value={detalhe} onChange={(e) => setDetalhe(e.target.value.slice(0, 500))} placeholder="Detalhe (opcional)" aria-label="Detalhe da perda" className={campo} />
          <PrimeButton variante="danger" disabled={!motivo || ocupado} onClick={() => executar(() => api.fechar(lojaId, op.id, "perdida", Number(motivo), detalhe))}>Confirmar perda</PrimeButton>
        </div>
      )}
      <label className={rotulo}>Título
        <input value={f.titulo} onChange={muda("titulo")} maxLength={120} placeholder="Ex.: Festa de 50 pessoas" className={`${campo} mt-1`} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={rotulo}>Etapa
          <select value={f.etapa_id} onChange={(e) => setF((v) => ({ ...v, etapa_id: Number(e.target.value) }))} disabled={fechada} className={`${campo} mt-1`}>
            {etapas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
        </label>
        <label className={rotulo}>Valor (R$)
          <input value={f.valor} onChange={muda("valor")} inputMode="decimal" placeholder="0,00" className={`${campo} mt-1`} />
        </label>
        <label className={rotulo}>Nome do contato
          <input value={f.contato_nome} onChange={muda("contato_nome")} maxLength={120} className={`${campo} mt-1`} />
        </label>
        <label className={rotulo}>WhatsApp
          <input value={f.telefone} onChange={muda("telefone")} inputMode="tel" placeholder="DDD + número" className={`${campo} mt-1`} />
        </label>
        <label className={rotulo}>Como chegou
          <select value={f.origem} onChange={muda("origem")} className={`${campo} mt-1`}>
            <option value="">Não informado</option>
            {ORIGENS_FUNIL.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
          </select>
        </label>
        <label className={rotulo}>Previsão de fechar
          <input type="date" value={f.previsao_em} onChange={muda("previsao_em")} className={`${campo} mt-1`} />
        </label>
      </div>
      <label className={rotulo}>Responsável
        <input value={f.responsavel} onChange={muda("responsavel")} maxLength={80} className={`${campo} mt-1`} />
      </label>
      <label className={rotulo}>Observações
        <textarea value={f.observacao} onChange={muda("observacao")} rows={3} maxLength={2000} className={`${CRM_TEXTAREA} mt-1`} />
      </label>
      <AvisoCrm aviso={aviso} />
      {!nova && rotina && (
        <>
          <TarefasDaOportunidade op={op} atividades={rotina.atividades} agora={agora} lojaId={lojaId} api={api} onMudou={onRotinaMudou} />
          <HistoricoCrm lojaId={lojaId} api={api} oportunidadeId={op.id} recarga={rotina} permitirNota />
        </>
      )}
    </ModalCentral>
  );
}

/** Editor do funil (nome, etapas) e dos motivos de perda. */
function JanelaFunil({ funil, motivos, rotina, lojaId, api, podeCaptacao, podeExcluir, onFechar, onMudou, onRotinaMudou }) {
  const novo = !funil;
  const [modelo, setModelo] = useState("branco");
  const [nome, setNome] = useState(funil?.nome || "");
  const [etapas, setEtapas] = useState(() => comChave(funil ? funil.etapas : etapasDoModelo("branco")));
  const [novoMotivo, setNovoMotivo] = useState("");
  const [excluindo, setExcluindo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);

  const escolherModelo = (id) => {
    setModelo(id);
    setEtapas(comChave(etapasDoModelo(id)));
    setNome(MODELOS_FUNIL.find((m) => m.id === id)?.nome || "");
  };
  const mudar = (i, dado) => setEtapas((l) => l.map((e, j) => (j === i ? { ...e, ...dado } : e)));
  const trocar = (i, j) => setEtapas((l) => { const c = [...l]; [c[i], c[j]] = [c[j], c[i]]; return c; });

  async function executar(acao, fechar = true) {
    setOcupado(true); setAviso(null);
    try { const r = await acao(); await onMudou(r); if (fechar) onFechar(); else setOcupado(false); }
    catch (e) { setAviso({ tipo: "erro", texto: e.message }); setOcupado(false); }
  }
  const salvar = () => executar(() => api.salvarFunil(lojaId, {
    id: funil?.id || null, nome,
    etapas: etapas.map((e) => ({ id: e.id || null, nome: e.nome, cor: e.cor, probabilidade: Number(e.probabilidade) || 0, dias_alerta: Number(e.dias_alerta) || 0 })),
  }));

  return (
    <ModalCentral ariaLabel="Funil" tamanho="lg" onFechar={onFechar} titulo={novo ? "Novo funil" : "Editar funil"}
      rodape={(
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!novo && podeExcluir && !excluindo && <PrimeButton variante="danger" className="mr-auto" disabled={ocupado} onClick={() => setExcluindo(true)}>Excluir funil</PrimeButton>}
          {excluindo && <PrimeButton variante="danger" className="mr-auto" disabled={ocupado} onClick={() => executar(async () => { await api.excluirFunil(lojaId, funil.id); return null; })}>Confirmar exclusão</PrimeButton>}
          <PrimeButton disabled={ocupado || !nome.trim() || etapas.some((e) => !e.nome.trim())} onClick={salvar}>{ocupado ? "Salvando…" : "Salvar funil"}</PrimeButton>
        </div>
      )}>
      {novo && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Modelo">
          {MODELOS_FUNIL.filter((m) => !m.so || podeCaptacao).map((m) => <FilterChip key={m.id} size="sm" selected={modelo === m.id} label={m.rotulo} onClick={() => escolherModelo(m.id)} />)}
        </div>
      )}
      <label className={rotulo}>Nome do funil
        <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} className={`${campo} mt-1`} />
      </label>
      <section className="space-y-2" aria-label="Etapas">
        <p className={rotuloSecao}>Etapas, na ordem do quadro</p>
        {etapas.map((e, i) => (
          <div key={e.chave} className="space-y-2 rounded-2xl border border-[var(--pp-border)] p-3">
            <div className="flex items-center gap-2">
              <input value={e.nome} onChange={(ev) => mudar(i, { nome: ev.target.value })} maxLength={60} aria-label={`Nome da etapa ${i + 1}`} className={`${campo} min-w-0 flex-1`} />
              <PrimeButton variante="ghost" aria-label={`Subir etapa ${i + 1}`} disabled={i === 0} onClick={() => trocar(i, i - 1)}><ArrowUp className="h-4 w-4" aria-hidden="true" /></PrimeButton>
              <PrimeButton variante="ghost" aria-label={`Descer etapa ${i + 1}`} disabled={i === etapas.length - 1} onClick={() => trocar(i, i + 1)}><ArrowDown className="h-4 w-4" aria-hidden="true" /></PrimeButton>
              <PrimeButton variante="danger" aria-label={`Remover etapa ${i + 1}`} disabled={etapas.length === 1} onClick={() => setEtapas((l) => l.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" aria-hidden="true" /></PrimeButton>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className={rotulo}>Chance de ganho (%)
                <input type="number" min="0" max="100" value={e.probabilidade} onChange={(ev) => mudar(i, { probabilidade: ev.target.value })} className={`${campo} mt-1 sm:w-32`} />
              </label>
              <label className={rotulo}>Avisar se parado (dias)
                <input type="number" min="0" max="365" value={e.dias_alerta} onChange={(ev) => mudar(i, { dias_alerta: ev.target.value })} className={`${campo} mt-1 sm:w-32`} />
              </label>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Cor da etapa ${i + 1}`}>
                {CORES_ETAPA.map((cor) => (
                  <button key={cor} type="button" role="radio" aria-checked={e.cor === cor} aria-label={`Cor ${cor}`} onClick={() => mudar(i, { cor })}
                    className={`h-9 w-9 rounded-full border-2 ${e.cor === cor ? "border-[#012E46] ring-2 ring-[#012E46]/40" : "border-white"}`} style={{ background: cor }} />
                ))}
              </div>
            </div>
          </div>
        ))}
        <PrimeButton variante="ghost" disabled={etapas.length >= 12} onClick={() => setEtapas((l) => [...l, ...comChave([{ nome: "", probabilidade: 0, dias_alerta: 0, cor: CORES_ETAPA[l.length % CORES_ETAPA.length] }])])}>
          <Plus className="h-4 w-4" aria-hidden="true" />Adicionar etapa
        </PrimeButton>
      </section>
      {!novo && rotina && <AutomacoesDasEtapas etapas={funil.etapas} automacoes={rotina.automacoes} lojaId={lojaId} api={api} onMudou={onRotinaMudou} />}
      {!novo && (
        <section className="space-y-2" aria-label="Motivos de perda">
          <p className={rotuloSecao}>Motivos de perda (toque para ligar ou desligar)</p>
          <div className="flex flex-wrap gap-2">
            {motivos.map((m) => <FilterChip key={m.id} size="sm" selected={m.ativo} label={m.nome} onClick={() => executar(() => api.salvarMotivo(lojaId, { id: m.id, nome: m.nome, ativo: !m.ativo }), false)} />)}
          </div>
          <div className="flex gap-2">
            <input value={novoMotivo} onChange={(e) => setNovoMotivo(e.target.value)} maxLength={80} placeholder="Novo motivo" aria-label="Novo motivo de perda" className={campo} />
            <PrimeButton variante="ghost" disabled={!novoMotivo.trim() || ocupado} onClick={() => executar(async () => { await api.salvarMotivo(lojaId, { nome: novoMotivo }); setNovoMotivo(""); }, false)}>Adicionar</PrimeButton>
          </div>
        </section>
      )}
      <AvisoCrm aviso={aviso} />
    </ModalCentral>
  );
}

export default function CrmFunilAdmin({ lojaId, api = crmFunilApi, agora, podeCaptacao = false, agenteApi, rascunho = null, onRascunhoUsado, onPendencias }) {
  const [sincronizando, setSincronizando] = useState(false);
  const [quadro, setQuadro] = useState(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [ver, setVer] = useState("abertas"); // abertas | ganha | perdida | tarefas
  const [secao, setSecao] = useState("quadro"); // quadro | relatorio | formulario
  const [aberta, setAberta] = useState(null); // oportunidade em edição
  const [editor, setEditor] = useState(null); // "novo" | "editar"
  const [arrastando, setArrastando] = useState(null);
  const [sobre, setSobre] = useState(null);
  const funilRef = useRef(null);
  const [rotina, setRotina] = useState(null); // tarefas e automações (332); null = ainda não veio
  const [rotinaErro, setRotinaErro] = useState("");
  const avisarRef = useRef(onPendencias);
  useEffect(() => { avisarRef.current = onPendencias; });

  // A rotina é um complemento: se falhar, o quadro continua funcionando.
  const carregarRotina = useCallback(async () => {
    if (!api.rotina || !funilRef.current) return;
    try { setRotina(await api.rotina(lojaId, funilRef.current)); setRotinaErro(""); avisarRef.current?.(); }
    catch (e) { setRotina(null); setRotinaErro(e.message); }
  }, [api, lojaId]);

  const carregar = useCallback(async (funilId) => {
    if (funilId !== undefined) funilRef.current = funilId;
    try {
      let q = await api.quadro(lojaId, funilRef.current);
      if (!q?.funis?.length) { await api.iniciar(lojaId); q = await api.quadro(lojaId, null); }
      funilRef.current = q.funil_id;
      setQuadro(q); setErro("");
      await carregarRotina();
    } catch (e) { setErro(e.message || "Não foi possível carregar o funil."); }
  }, [api, lojaId, carregarRotina]);

  useEffect(() => { funilRef.current = null; carregar(); }, [carregar]);

  // Veio da ficha de um contato ("Criar oportunidade"): abre o formulário preenchido.
  useEffect(() => {
    if (!quadro || !rascunho) return;
    setAberta({ ...rascunho }); // eslint-disable-line react-hooks/set-state-in-effect -- reage ao pedido vindo de outra aba
    onRascunhoUsado?.();
  }, [quadro, rascunho, onRascunhoUsado]);

  if (!quadro) {
    return erro
      ? <EmptyState icone={<SatelliteDish />} titulo="Não foi possível abrir o funil" dica={<span role="alert">{erro}</span>} acao={<PrimeButton onClick={() => { setErro(""); carregar(); }}>Tentar de novo</PrimeButton>} />
      : <div className="h-[40vh] animate-pulse rounded-2xl bg-slate-100" aria-busy="true"><span className="sr-only">Carregando funil…</span></div>;
  }

  const hoje = agora || new Date();
  const funil = quadro.funis.find((f) => f.id === quadro.funil_id) || quadro.funis[0];
  const ops = filtrarOportunidades(quadro.oportunidades, busca);
  const resumo = resumoQuadro(funil.etapas, quadro.oportunidades, hoje);
  const colunas = montarColunas(funil.etapas, ops);
  const fechadas = ops.filter((o) => o.status === ver);
  const pendentes = tarefasPendentes(rotina?.atividades, ops);
  const urgentes = pendentes.filter((a) => situacaoTarefa(a, hoje) !== "futura").length;
  const porOportunidade = new Map();
  for (const a of pendentes) if (!porOportunidade.has(a.oportunidade_id)) porOportunidade.set(a.oportunidade_id, a); // a mais próxima

  async function mover(id, etapaId) {
    const antes = quadro.oportunidades.find((o) => o.id === id);
    if (!antes || antes.etapa_id === etapaId) return;
    const troca = (dado) => setQuadro((q) => ({ ...q, oportunidades: q.oportunidades.map((o) => (o.id === id ? { ...o, ...dado } : o)) }));
    troca({ etapa_id: etapaId, etapa_desde: hoje.toISOString() }); // o cartão muda na hora; se o banco recusar, volta
    try { await api.mover(lojaId, id, etapaId); setErro(""); await carregarRotina(); } // a etapa pode ter tarefa automática
    catch (e) { troca(antes); setErro(e.message); }
  }

  return (
    <main className="flex flex-col gap-3" data-testid="crm-funil">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Funis">
          {quadro.funis.map((f) => <FilterChip key={f.id} size="sm" selected={f.id === funil.id} label={f.nome} onClick={() => carregar(f.id)} />)}
          <FilterChip size="sm" label="+ Novo funil" onClick={() => setEditor("novo")} />
        </div>
        <div className="flex flex-wrap gap-2">
          {podeCaptacao && <PrimeButton variante="ghost" onClick={() => setSincronizando(true)}><SatelliteDish className="h-4 w-4" aria-hidden="true" />Sincronizar captação</PrimeButton>}
          <PrimeButton variante="ghost" onClick={() => setEditor("editar")}><Settings2 className="h-4 w-4" aria-hidden="true" />Editar funil</PrimeButton>
          <PrimeButton onClick={() => setAberta({})}><Plus className="h-4 w-4" aria-hidden="true" />Nova oportunidade</PrimeButton>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Visão do funil">
        {[["quadro", "Quadro"], ["relatorio", "Relatório e metas"], ["formulario", "Formulário de captação"]].map(([id, nome]) => <FilterChip key={id} size="sm" selected={secao === id} label={nome} onClick={() => { setSecao(id); if (id === "quadro") carregar(); }} />)}
      </div>

      {secao === "relatorio" && api.relatorio && <RelatorioFunil key={funil.id} lojaId={lojaId} funilId={funil.id} api={api} agora={hoje} />}
      {secao === "formulario" && api.formularioLer && <FormularioCaptacao lojaId={lojaId} funis={quadro.funis} api={api} />}

      {secao === "quadro" && (<>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 2xl:grid-cols-6" aria-label="Resumo do funil">
        <Indicador rotulo="Em aberto" valor={resumo.abertas} detalhe={brl(resumo.valorAberto)} ativo={ver === "abertas"} onClick={() => setVer("abertas")} />
        <Indicador rotulo="Previsão de venda" valor={brl(resumo.previsao)} />
        <Indicador rotulo="Ganhas (90 dias)" valor={resumo.ganhas} detalhe={brl(resumo.valorGanho)} tom="verde" ativo={ver === "ganha"} onClick={() => setVer("ganha")} />
        <Indicador rotulo="Perdidas (90 dias)" valor={resumo.perdidas} detalhe={`${Math.round(resumo.conversao * 100)}% de ganho`} ativo={ver === "perdida"} onClick={() => setVer("perdida")} />
        <Indicador rotulo="Paradas" valor={resumo.paradas} tom={resumo.paradas ? "alerta" : "neutro"} />
        {rotina && <Indicador rotulo="Tarefas para hoje" valor={urgentes} detalhe={`${pendentes.length} pendente(s)`} tom={urgentes ? "alerta" : "neutro"} ativo={ver === "tarefas"} onClick={() => setVer("tarefas")} />}
      </div>

      <input value={busca} onChange={(e) => setBusca(e.target.value)} type="search" placeholder="Buscar título, contato ou telefone" aria-label="Buscar oportunidade" className={`${campo} sm:max-w-xs`} />
      {erro && <AvisoCrm aviso={{ tipo: "erro", texto: erro }} />}
      {rotinaErro && <AvisoCrm aviso={{ tipo: "erro", texto: `Tarefas indisponíveis: ${rotinaErro}` }} />}

      {ver === "tarefas" && <ListaTarefas tarefas={pendentes} ops={quadro.oportunidades} agora={hoje} lojaId={lojaId} api={api} onAbrir={setAberta} onMudou={carregarRotina} />}

      {ver === "tarefas" ? null : ver === "abertas" ? (
        <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2" aria-label="Quadro do funil">
          {colunas.map(({ etapa, cartoes, total }) => (
            <section key={etapa.id} aria-label={etapa.nome} data-etapa={etapa.id}
              onDragOver={(e) => { e.preventDefault(); setSobre(etapa.id); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setSobre(null); }}
              onDrop={(e) => { e.preventDefault(); setSobre(null); if (arrastando) mover(arrastando, etapa.id); setArrastando(null); }}
              className={`flex min-h-[320px] w-[260px] shrink-0 snap-start flex-col rounded-2xl border bg-white ${sobre === etapa.id ? "border-[#012E46] ring-2 ring-[#012E46]/40" : "border-[var(--pp-border)]"}`}>
              <header className="rounded-t-2xl border-b border-[var(--pp-border)] border-t-4 px-3 py-2" style={{ borderTopColor: etapa.cor }}>
                <p className="flex items-center justify-between gap-2">
                  <span className="pp-cabe text-[13px] font-semibold text-[var(--pp-text)]">{etapa.nome}</span>
                  <span className="text-[13px] font-semibold tabular-nums text-[var(--pp-text-muted)]">{cartoes.length}</span>
                </p>
                <p className="text-[11px] text-[var(--pp-text-muted)]">{brl(total)} · {etapa.probabilidade}% de chance</p>
              </header>
              <ul className="flex max-h-[60vh] flex-1 flex-col gap-2 overflow-y-auto p-2">
                {cartoes.map((o) => {
                  const parada = estaParada(o, etapa, hoje);
                  const tarefa = porOportunidade.get(o.id);
                  const quando = tarefa ? situacaoTarefa(tarefa, hoje) : null;
                  return (
                    <li key={o.id}>
                      <button type="button" draggable onClick={() => setAberta(o)}
                        onDragStart={(e) => { e.dataTransfer?.setData("text/plain", String(o.id)); setArrastando(o.id); }}
                        onDragEnd={() => { setArrastando(null); setSobre(null); }}
                        className={`w-full cursor-grab rounded-xl border p-3 text-left shadow-[0_1px_2px_rgba(1,46,70,0.06)] transition hover:shadow-[0_2px_10px_-4px_rgba(1,46,70,0.3)] active:cursor-grabbing ${parada ? "border-[rgba(200,30,74,0.45)] bg-[rgba(200,30,74,0.04)]" : "border-[var(--pp-border)] bg-white"} ${arrastando === o.id ? "opacity-50" : ""}`}>
                        <span className="block text-[13px] font-semibold leading-snug text-[var(--pp-text)]">{o.titulo}</span>
                        {o.contato_nome && <span className="block pp-cabe text-xs text-[var(--pp-text-muted)]">{o.contato_nome}</span>}
                        {tarefa && <span className={`mt-1 block pp-cabe text-[11px] font-semibold ${quando === "atrasada" ? "text-[#C81E4A]" : quando === "hoje" ? "text-[#8A4A10]" : "text-[var(--pp-text-muted)]"}`}>{quando === "atrasada" ? "Atrasada: " : quando === "hoje" ? "Hoje: " : "Próxima: "}{tarefa.titulo}</span>}
                        <span className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--pp-text-muted)]">
                          <span className="text-xs font-semibold text-[var(--pp-text)]">{brl(o.valor)}</span>
                          <span className={parada ? "font-semibold text-[#C81E4A]" : ""}>
                            {parada && <AlarmClock className="mr-1 inline h-3 w-3" aria-hidden="true" />}{diasNaEtapa(o, hoje)} d na etapa
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
                {cartoes.length === 0 && <li className="rounded-xl border border-dashed border-[var(--pp-border)] px-3 py-4 text-center text-[11px] text-[var(--pp-text-muted)]">Sem oportunidades</li>}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <ul className="divide-y divide-[var(--pp-border)] overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white" aria-label={ver === "ganha" ? "Negócios ganhos" : "Negócios perdidos"}>
          {fechadas.length === 0 && <li className="p-3"><EmptyState icone={<KanbanSquare />} titulo={ver === "ganha" ? "Nenhum negócio ganho" : "Nenhum negócio perdido"} dica="Aparecem aqui os fechados nos últimos 90 dias." /></li>}
          {fechadas.map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => setAberta(o)} className="flex min-h-[44px] w-full flex-wrap items-center justify-between gap-2 px-3 py-3 text-left hover:bg-[rgba(1,46,70,0.03)]">
                <span className="min-w-0 max-w-full">
                  <span className="block pp-cabe text-sm font-semibold text-[var(--pp-text)]">{o.titulo}</span>
                  <span className="block text-xs text-[var(--pp-text-muted)]">{o.contato_nome || "Sem contato"}{ver === "perdida" ? ` · ${quadro.motivos.find((m) => m.id === o.motivo_perda_id)?.nome || "sem motivo"}` : ""}</span>
                </span>
                <span className="text-sm font-semibold text-[var(--pp-text)]">{brl(o.valor)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      </>)}

      {aberta && <JanelaOportunidade key={aberta.id || "nova"} op={aberta} etapas={funil.etapas} motivos={quadro.motivos} rotina={rotina} agora={hoje} lojaId={lojaId} api={api} onFechar={() => setAberta(null)} onMudou={() => carregar()} onRotinaMudou={carregarRotina} />}
      {sincronizando && (
        <SincronizarCaptacao lojaId={lojaId} api={agenteApi} onFechar={() => setSincronizando(false)}
          onFeito={async () => {
            // Mostra o funil onde os contatos entraram (criado pelo banco no 1º uso).
            const q = await api.quadro(lojaId, funilRef.current).catch(() => null);
            await carregar(q?.funis?.find((f) => f.nome === "Agente de vendas")?.id);
          }} />
      )}
      {editor && (
        <JanelaFunil funil={editor === "novo" ? null : funil} motivos={quadro.motivos} rotina={rotina} onRotinaMudou={carregarRotina} lojaId={lojaId} api={api} podeCaptacao={podeCaptacao} podeExcluir={quadro.funis.length > 1}
          onFechar={() => setEditor(null)} onMudou={(id) => carregar(typeof id === "number" && editor === "novo" ? id : id === null ? null : undefined)} />
      )}
    </main>
  );
}

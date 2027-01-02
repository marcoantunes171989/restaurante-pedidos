import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { BotaoIcone, FilterChip, PrimeButton } from "../../../components/Prime";
import EntradaReais from "../../../components/EntradaReais.jsx";
import ModalCentral from "../../../components/ModalCentral";
import { AvisoCrm, CRM_CAMPO as campo, CRM_ROTULO as rotuloSecao, CRM_TEXTAREA } from "../../../components/admin/CrmUi";
import { AutomacoesDasEtapas, HistoricoCrm, TarefasDaOportunidade } from "../../../components/admin/CrmRotina";
import { CORES_ETAPA, MODELOS_FUNIL, ORIGENS_FUNIL, etapasDoModelo } from "../../../lib/crmFunil";

let serie = 0; // chave estável das etapas no editor (a etapa nova ainda não tem id)
const comChave = (lista) => lista.map((e) => ({ ...e, chave: (serie += 1) }));
const rotulo = "block text-xs font-semibold text-[var(--pp-text-body)]";

/** Cria, edita e fecha uma oportunidade. */
export function JanelaOportunidade({ op, etapas, motivos, rotina, agora, lojaId, api, onFechar, onMudou, onRotinaMudou }) {
  const nova = !op.id;
  const [f, setF] = useState({
    titulo: op.titulo || "", contato_nome: op.contato_nome || "", telefone: op.telefone || "",
    valor: Number(op.valor) || null, etapa_id: op.etapa_id || etapas[0]?.id,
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
  const dados = () => ({ ...f, id: op.id || null, valor: f.valor || 0 });
  const salvar = () => executar(() => api.salvar(lojaId, dados()));

  return (
    <ModalCentral ariaLabel="Oportunidade" tamanho="md" onFechar={onFechar} titulo={nova ? "Nova oportunidade" : op.titulo}
      subtitulo={fechada ? (op.status === "ganha" ? "Negócio fechado" : `Negócio perdido: ${(motivos.find((m) => m.id === op.motivo_perda_id)?.nome || "sem motivo").toLowerCase()}`) : undefined}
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
        <div className="space-y-2 rounded-xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.05)] p-3">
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
          <EntradaReais valor={f.valor} aoMudar={(valor) => setF((v) => ({ ...v, valor }))} className={`${campo} mt-1`} />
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
export function JanelaFunil({ funil, motivos, rotina, lojaId, api, podeExcluir, onFechar, onMudou, onRotinaMudou }) {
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
          {MODELOS_FUNIL.map((m) => <FilterChip key={m.id} size="sm" selected={modelo === m.id} label={m.rotulo} onClick={() => escolherModelo(m.id)} />)}
        </div>
      )}
      <label className={rotulo}>Nome do funil
        <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} className={`${campo} mt-1`} />
      </label>
      <section className="space-y-2" aria-label="Etapas">
        <p className={rotuloSecao}>Etapas, na ordem do quadro</p>
        {etapas.map((e, i) => (
          <div key={e.chave} className="space-y-2 rounded-xl border border-[var(--pp-border)] p-3">
            <div className="flex items-center gap-2">
              <input value={e.nome} onChange={(ev) => mudar(i, { nome: ev.target.value })} maxLength={60} aria-label={`Nome da etapa ${i + 1}`} className={`${campo} min-w-0 flex-1`} />
              <BotaoIcone  aria-label={`Subir etapa ${i + 1}`} disabled={i === 0} onClick={() => trocar(i, i - 1)}><ArrowUp className="h-4 w-4" aria-hidden="true" /></BotaoIcone>
              <BotaoIcone  aria-label={`Descer etapa ${i + 1}`} disabled={i === etapas.length - 1} onClick={() => trocar(i, i + 1)}><ArrowDown className="h-4 w-4" aria-hidden="true" /></BotaoIcone>
              <BotaoIcone perigo aria-label={`Remover etapa ${i + 1}`} disabled={etapas.length === 1} onClick={() => setEtapas((l) => l.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" aria-hidden="true" /></BotaoIcone>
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
        <PrimeButton variante="ghost" disabled={etapas.length>= 12} onClick={() => setEtapas((l) => [...l, ...comChave([{ nome: "", probabilidade: 0, dias_alerta: 0, cor: CORES_ETAPA[l.length % CORES_ETAPA.length] }])])}>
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

import { useCallback, useEffect, useState } from "react";
import { Check, History, Trash2 } from "lucide-react";
import { PrimeButton } from "../Prime";
import { AvisoCrm, CRM_CAMPO as campo, CRM_ROTULO as rotuloSecao } from "./CrmUi";
import { TIPOS_TAREFA, dataBr, hojeLocal, situacaoTarefa } from "../../lib/crmFunil";

// Rotina do funil (migration 332): tarefas de retorno, histórico e tarefas automáticas por etapa.

const nomeTipo = (id) => TIPOS_TAREFA.find((t) => t.id === id)?.rotulo || "Tarefa";
const SELO = {
  atrasada: ["Atrasada", "bg-[rgba(200,30,74,0.1)] text-[#C81E4A]"],
  hoje: ["Hoje", "bg-[rgba(243,133,37,0.15)] text-[#8A4A10]"],
  futura: ["Agendada", "bg-[rgba(1,46,70,0.08)] text-[#012E46]"],
  feita: ["Feita", "bg-[rgba(94,140,49,0.15)] text-[#3F6420]"],
};

function Selo({ quando }) {
  const [texto, cor] = SELO[quando];
  return <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${cor}`}>{texto}</span>;
}

/** Executa uma ação, recarrega e mostra o erro, se houver. */
function useAcao(onMudou) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const executar = async (acao) => {
    setOcupado(true); setErro("");
    try { await acao(); await onMudou?.(); }
    catch (e) { setErro(e.message || "Não foi possível concluir."); }
    finally { setOcupado(false); }
  };
  return { ocupado, erro, executar };
}

export function TarefasDaOportunidade({ op, atividades, agora, lojaId, api, onMudou }) {
  const minhas = (atividades || []).filter((a) => a.oportunidade_id === op.id);
  const [titulo, setTitulo] = useState("");
  const [tipo, setTipo] = useState("lembrete");
  const [para, setPara] = useState(() => hojeLocal(agora));
  const { ocupado, erro, executar } = useAcao(onMudou);
  return (
    <section className="space-y-2" aria-label="Tarefas">
      <p className={rotuloSecao}>Tarefas</p>
      {minhas.length === 0 && <p className="text-xs text-[var(--pp-text-muted)]">Nenhuma tarefa. Marque o próximo retorno abaixo.</p>}
      <ul className="space-y-1.5">
        {minhas.map((a) => (
          <li key={a.id} className="flex items-center gap-2 rounded-xl border border-[var(--pp-border)] px-3 py-2">
            <input type="checkbox" checked={Boolean(a.feita_em)} disabled={ocupado} aria-label={`Feita: ${a.titulo}`} className="h-5 w-5 shrink-0"
              onChange={(e) => executar(() => api.concluirAtividade(lojaId, a.id, e.target.checked))} />
            <span className="min-w-0 flex-1">
              <span className={`block text-[13px] font-semibold text-[var(--pp-text)] ${a.feita_em ? "line-through" : ""}`}>{a.titulo}</span>
              <span className="block text-[11px] text-[var(--pp-text-muted)]">{nomeTipo(a.tipo)} · {dataBr(a.para)}{a.automatica ? " · automática" : ""}</span>
            </span>
            <Selo quando={situacaoTarefa(a, agora)} />
            <button type="button" disabled={ocupado} aria-label={`Excluir tarefa ${a.titulo}`} onClick={() => executar(() => api.excluirAtividade(lojaId, a.id))}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#C81E4A] hover:bg-[rgba(200,30,74,0.08)]"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} placeholder="O que fazer" aria-label="O que fazer" className={campo} />
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo de tarefa" className={campo}>
          {TIPOS_TAREFA.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
        </select>
        <input type="date" value={para} onChange={(e) => setPara(e.target.value)} aria-label="Data da tarefa" className={campo} />
        <PrimeButton variante="ghost" disabled={ocupado || !titulo.trim() || !para}
          onClick={() => executar(async () => { await api.salvarAtividade(lojaId, { oportunidade_id: op.id, titulo, tipo, para }); setTitulo(""); })}>Agendar</PrimeButton>
      </div>
      {erro && <AvisoCrm aviso={{ tipo: "erro", texto: erro }} />}
    </section>
  );
}

/** Histórico de uma oportunidade (com anotação) ou, pelo telefone, de um contato. */
export function HistoricoCrm({ lojaId, api, oportunidadeId = null, telefone = null, recarga, permitirNota = false, sobDemanda = false }) {
  const [itens, setItens] = useState(null);
  const [aberto, setAberto] = useState(!sobDemanda);
  const [nota, setNota] = useState("");
  const [falha, setFalha] = useState("");
  const carregar = useCallback(() => (
    api.historico(lojaId, { oportunidadeId, telefone })
      .then((l) => { setItens(Array.isArray(l) ? l : []); setFalha(""); })
      .catch((e) => setFalha(e.message || "Não foi possível carregar o histórico."))
  ), [api, lojaId, oportunidadeId, telefone]);
  useEffect(() => { if (aberto && api.historico) carregar(); }, [aberto, api, carregar, recarga]);
  const { ocupado, erro, executar } = useAcao(carregar);

  if (!api.historico) return null;
  if (!aberto) return <PrimeButton variante="ghost" className="w-full" onClick={() => setAberto(true)}><History className="h-4 w-4" aria-hidden="true" />Ver histórico no funil</PrimeButton>;
  return (
    <section className="space-y-2" aria-label="Histórico">
      <p className={rotuloSecao}>Histórico</p>
      {permitirNota && (
        <div className="flex gap-2">
          <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={1000} placeholder="Anotar o que foi conversado" aria-label="Nova anotação" className={campo} />
          <PrimeButton variante="ghost" disabled={ocupado || !nota.trim()} onClick={() => executar(async () => { await api.salvarNota(lojaId, oportunidadeId, nota); setNota(""); })}>Anotar</PrimeButton>
        </div>
      )}
      {(falha || erro) && <AvisoCrm aviso={{ tipo: "erro", texto: falha || erro }} />}
      {itens?.length === 0 && <p className="text-xs text-[var(--pp-text-muted)]">Nada registrado ainda.</p>}
      <ol className="space-y-1.5">
        {(itens || []).map((h) => (
          <li key={h.id} className="rounded-xl bg-[rgba(1,46,70,0.04)] px-3 py-2">
            <p className="whitespace-pre-wrap text-[13px] text-[var(--pp-text)]">{h.texto}</p>
            <p className="text-[11px] text-[var(--pp-text-muted)]">
              {new Date(h.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
              {telefone && h.oportunidade ? ` · ${h.oportunidade}` : ""}{h.autor ? ` · ${String(h.autor).split("@")[0]}` : ""}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Pendências do funil, para resolver sem abrir cartão por cartão. */
export function ListaTarefas({ tarefas, ops, agora, lojaId, api, onAbrir, onMudou }) {
  const { ocupado, erro, executar } = useAcao(onMudou);
  return (
    <>
      {erro && <AvisoCrm aviso={{ tipo: "erro", texto: erro }} />}
      <ul className="divide-y divide-[var(--pp-border)] overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white" aria-label="Tarefas pendentes">
        {tarefas.length === 0 && <li className="px-3 py-6 text-center text-xs text-[var(--pp-text-muted)]">Nenhuma tarefa pendente neste funil.</li>}
        {tarefas.map((a) => {
          const op = ops.find((o) => o.id === a.oportunidade_id);
          return (
            <li key={a.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <button type="button" onClick={() => onAbrir(op)} className="min-h-[44px] min-w-0 flex-[1_1_10rem] text-left">
                <span className="block pp-cabe text-sm font-semibold text-[var(--pp-text)]">{a.titulo}</span>
                <span className="block pp-cabe text-xs text-[var(--pp-text-muted)]">{nomeTipo(a.tipo)} · {dataBr(a.para)} · {op?.titulo}</span>
              </button>
              <Selo quando={situacaoTarefa(a, agora)} />
              <PrimeButton variante="ghost" disabled={ocupado} aria-label={`Concluir ${a.titulo}`} onClick={() => executar(() => api.concluirAtividade(lojaId, a.id, true))}>
                <Check className="h-4 w-4" aria-hidden="true" />Feita
              </PrimeButton>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function LinhaAutomacao({ etapa, atual, lojaId, api, onMudou }) {
  const [titulo, setTitulo] = useState(atual?.titulo || "");
  const [tipo, setTipo] = useState(atual?.tipo || "lembrete");
  const [dias, setDias] = useState(atual?.dias ?? 1);
  const { ocupado, erro, executar } = useAcao(onMudou);
  const mudou = titulo !== (atual?.titulo || "") || (titulo && (tipo !== atual?.tipo || Number(dias) !== atual?.dias));
  return (
    <div className="space-y-1.5 rounded-2xl border border-[var(--pp-border)] p-3">
      <p className="text-[13px] font-semibold text-[var(--pp-text)]">{etapa.nome}{atual ? <span className="ml-2 text-[11px] text-[#3F6420]">ligada</span> : null}</p>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_6rem_auto]">
        <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} placeholder="Vazio = sem tarefa automática" aria-label={`Tarefa automática de ${etapa.nome}`} className={campo} />
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label={`Tipo da tarefa de ${etapa.nome}`} className={campo}>
          {TIPOS_TAREFA.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
        </select>
        <input type="number" min="0" max="365" value={dias} onChange={(e) => setDias(e.target.value)} aria-label={`Prazo em dias de ${etapa.nome}`} title="Prazo em dias" className={campo} />
        <PrimeButton variante="ghost" disabled={ocupado || !mudou} onClick={() => executar(() => api.salvarAutomacao(lojaId, etapa.id, { tipo, titulo, dias: Number(dias) || 0 }))}>Gravar</PrimeButton>
      </div>
      {erro && <AvisoCrm aviso={{ tipo: "erro", texto: erro }} />}
    </div>
  );
}

export function AutomacoesDasEtapas({ etapas, automacoes, lojaId, api, onMudou }) {
  return (
    <section className="space-y-2" aria-label="Tarefas automáticas">
      <p className={rotuloSecao}>Tarefas automáticas</p>
      <p className="text-xs text-[var(--pp-text-muted)]">Quando o cartão entrar na etapa, a tarefa é criada para a equipe, com o prazo em dias. Nada é enviado ao cliente.</p>
      {etapas.filter((e) => e.id).map((e) => (
        <LinhaAutomacao key={e.id} etapa={e} atual={(automacoes || []).find((a) => a.etapa_id === e.id)} lojaId={lojaId} api={api} onMudou={onMudou} />
      ))}
    </section>
  );
}

import { useCallback, useEffect, useState } from "react";
import { Bot, CalendarCheck, Send } from "lucide-react";
import { EmptyState, FilterChip, PageHeader, PrimeButton } from "../../components/Prime";
import { AvisoCrm, CRM_CAMPO as campo, CRM_ROTULO, CRM_TEXTAREA, Indicador } from "../../components/admin/CrmUi";
import { agenteVendasApi } from "../../lib/agenteVendasApi";
import SincronizarCaptacao from "../../components/admin/SincronizarCaptacao";
import {
  ESTADOS, ESTADO_POR_ID, sanearConfig, decidir, proximaAcao, rotuloHorario, textoPrimeiroContato, textoPrimeiroContatoFrio,
} from "../../../supabase/functions/whatsapp-evolution/agenteVendas.js";

// Agente de vendas do Pedido Prime (menu WhatsApp → Agente de vendas, só super admin):
// liga o agente, acompanha os possíveis clientes e a agenda de apresentações, e testa a conversa.

const cartao = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]";
const botaoLinha = "min-h-[44px] rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] disabled:opacity-50";
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const ABAS = [["agenda", "Agenda"], ["leads", "Possíveis clientes"], ["testar", "Testar conversa"], ["config", "Configuração"]];
const fmtTel = (t) => (t?.length >= 10 ? `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}` : t || "");
const nomeDe = (l) => l.estabelecimento || l.nome || fmtTel(l.telefone);

function Agenda({ itens, ocupado, onStatus }) {
  if (!itens.length) return <EmptyState icone={<CalendarCheck />} titulo="Nenhuma apresentação marcada" dica="Quando um possível cliente escolher um horário, ele aparece aqui e no funil." />;
  return (
    <ul className="flex flex-col gap-2">
      {itens.map((a) => {
        const aberto = a.status === "marcado" || a.status === "confirmado";
        return (
          <li key={a.id} className={`${cartao} flex flex-wrap items-center justify-between gap-3`}>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--pp-text)]">{rotuloHorario(a.inicio)} · {nomeDe(a)}</p>
              <p className="text-xs text-[var(--pp-text-muted)]">{[a.nome, a.cidade, fmtTel(a.telefone)].filter(Boolean).join(" · ")} · {({ marcado: "Marcada", confirmado: "Confirmada pelo cliente", realizado: "Realizada", faltou: "Não compareceu" })[a.status]}</p>
            </div>
            {aberto && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={botaoLinha} disabled={ocupado} onClick={() => onStatus(a.id, "realizado")}>Realizada</button>
                <button type="button" className={botaoLinha} disabled={ocupado} onClick={() => onStatus(a.id, "faltou")}>Não veio</button>
                <button type="button" className={botaoLinha} disabled={ocupado} onClick={() => onStatus(a.id, "cancelado")}>Cancelar</button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Leads({ leads, ocupado, onAdicionar, onAcao, onSincronizar }) {
  const vazio = { nome: "", estabelecimento: "", telefone: "", consentimento_como: "", aceite: false };
  const [f, setF] = useState(vazio);
  const [filtro, setFiltro] = useState("");
  const muda = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const pronto = f.aceite && f.telefone.replace(/\D/g, "").length >= 10 && f.consentimento_como.trim().length >= 3;
  const enviar = async (e) => {
    e.preventDefault();
    const dados = { ...f };
    delete dados.aceite;
    if (await onAdicionar(dados)) setF(vazio);
  };
  const lista = filtro ? leads.filter((l) => l.estado === filtro) : leads;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end"><PrimeButton variante="ghost" onClick={onSincronizar}>Sincronizar captação</PrimeButton></div>
      <form onSubmit={enviar} className={cartao} aria-label="Adicionar possível cliente">
        <p className="text-sm font-semibold text-[var(--pp-text)]">Adicionar quem autorizou o contato</p>
        <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">O agente manda a apresentação no próximo horário de envio (segunda a sábado, 9h às 19h). Entra sozinho quem escreve para o número, envia o formulário público ou marca o aceite no formulário do site.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <input className={campo} aria-label="Nome" placeholder="Nome" value={f.nome} onChange={muda("nome")} maxLength={60} />
          <input className={campo} aria-label="Restaurante" placeholder="Restaurante" value={f.estabelecimento} onChange={muda("estabelecimento")} maxLength={120} />
          <input className={campo} aria-label="WhatsApp com DDD" placeholder="WhatsApp com DDD" inputMode="tel" value={f.telefone} onChange={muda("telefone")} maxLength={20} />
          <input className={campo} aria-label="Como autorizou o contato" placeholder="Como autorizou? (ex.: pediu na feira)" value={f.consentimento_como} onChange={muda("consentimento_como")} maxLength={200} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className="flex min-h-[44px] items-center gap-2 text-[13px] text-[var(--pp-text-body)]"><input type="checkbox" className="h-5 w-5" checked={f.aceite} onChange={muda("aceite")} />Confirmo que esta pessoa autorizou receber mensagem no WhatsApp.</label>
          <PrimeButton type="submit" disabled={!pronto || ocupado}>Adicionar</PrimeButton>
        </div>
      </form>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Situação">
        <FilterChip size="sm" selected={!filtro} label="Todos" onClick={() => setFiltro("")} />
        {ESTADOS.filter((e) => leads.some((l) => l.estado === e.id)).map((e) => <FilterChip key={e.id} size="sm" selected={filtro === e.id} label={e.rotulo} onClick={() => setFiltro(e.id)} />)}
      </div>

      {!lista.length ? <EmptyState icone={<Bot />} titulo="Nenhum possível cliente ainda" dica="Divulgue o link do WhatsApp ou o formulário público do funil." /> : (
        <ul className="flex flex-col gap-2">
          {lista.map((l) => (
            <li key={l.id} className={`${cartao} flex flex-wrap items-center justify-between gap-3`}>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--pp-text)]">{nomeDe(l)} <span className="ml-1 rounded-full bg-[rgba(1,46,70,0.08)] px-2 py-0.5 text-[11px] font-semibold">{ESTADO_POR_ID[l.estado]?.rotulo || l.estado}</span></p>
                <p className="text-xs text-[var(--pp-text-muted)]">{[l.nome, l.cidade, l.segmento, l.mesas != null && `${l.mesas} mesas`, l.canais && `link: ${l.canais}`, l.sistema_atual && `hoje: ${l.sistema_atual}`, fmtTel(l.telefone), l.origem === "captacao" && "captação"].filter(Boolean).join(" · ")}</p>
                {l.motivo_equipe && <p className="mt-0.5 text-xs font-semibold text-[#8A4B12]">⚠ {l.motivo_equipe}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {l.estado === "humano"
                  ? <button type="button" className={botaoLinha} disabled={ocupado} onClick={() => onAcao(l.id, "devolver")}>Devolver ao agente</button>
                  : l.estado !== "encerrado" && <button type="button" className={botaoLinha} disabled={ocupado} onClick={() => onAcao(l.id, "assumir")}>Assumir</button>}
                {l.estado !== "encerrado" && <button type="button" className={botaoLinha} disabled={ocupado} onClick={() => onAcao(l.id, "encerrar")}>Encerrar</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Conversa de ensaio: as mesmas regras que rodam no WhatsApp, sem enviar nem gravar nada.
function Simulador({ config }) {
  const inicial = { estado: "a_contatar", nome: null, followups: 0, opcoes: [] };
  const [lead, setLead] = useState(inicial);
  const [chat, setChat] = useState([]);
  const [texto, setTexto] = useState("");
  const captacao = () => {
    setLead({ ...inicial, estado: "apresentado", origem: "captacao", estabelecimento: "Pizzaria do Zé", cidade: "Presidente Prudente", segmento: "pizzaria" });
    setChat([{ de: "agente", texto: textoPrimeiroContatoFrio("Pizzaria do Zé", config.apresentacao_frio) }]);
  };
  const enviar = (e) => {
    e.preventDefault();
    const msg = texto.trim();
    if (!msg) return;
    const r = decidir({ lead, texto: msg, config });
    const extra = r.equipe ? [{ de: "sistema", texto: `⚠ Chama a equipe: ${r.equipe}` }] : r.agendar ? [{ de: "sistema", texto: `📅 Entra na agenda: ${rotuloHorario(r.agendar)}` }] : [];
    setLead({ ...lead, ...r.campos });
    if (r.ignorar) extra.push({ de: "sistema", texto: "Resposta automática: o agente espera uma pessoa." });
    setChat((c) => [...c, { de: "cliente", texto: msg }, ...r.respostas.map((x) => ({ de: "agente", texto: x })), ...extra]);
    setTexto("");
  };
  const retomar = () => {
    const quando = new Date(lead.proxima_acao_em);
    quando.setUTCDate(quando.getUTCDate() + (quando.getUTCDay() === 0 ? 1 : 0));
    quando.setUTCHours(14, 0, 0, 0); // 11h de Brasília: dentro do horário de envio
    if (quando < new Date(lead.proxima_acao_em)) quando.setUTCDate(quando.getUTCDate() + 1);
    if (quando.getUTCDay() === 0) quando.setUTCDate(quando.getUTCDate() + 1);
    const a = proximaAcao({ lead, config, agora: quando });
    if (!a) return;
    setLead({ ...lead, ...a.campos });
    setChat((c) => [...c, a.texto ? { de: "agente", texto: a.texto } : { de: "sistema", texto: "O agente para de insistir aqui." }]);
  };
  return (
    <section className={cartao} aria-label="Testar conversa">
      <p className="text-xs text-[var(--pp-text-muted)]">Escreva como se fosse o possível cliente. Nada é enviado nem gravado. Perguntas respondidas pela IA só funcionam no WhatsApp; aqui elas chamam a equipe.</p>
      <p className="mt-2 text-xs font-semibold text-[var(--pp-text-body)]">Situação: {ESTADO_POR_ID[lead.estado]?.rotulo}</p>
      <ol className="mt-2 flex max-h-[26rem] flex-col gap-2 overflow-y-auto" aria-live="polite">
        {chat.map((m, i) => (
          <li key={i} className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-[13px] leading-5 ${m.de === "cliente" ? "self-end bg-[rgba(94,140,49,0.14)]" : m.de === "agente" ? "self-start bg-[rgba(1,46,70,0.06)]" : "self-center bg-[rgba(243,133,37,0.12)] font-semibold"}`}>{m.texto}</li>
        ))}
      </ol>
      <form onSubmit={enviar} className="mt-3 flex gap-2">
        <input className={campo} aria-label="Mensagem do cliente" placeholder="Ex.: Oi, quero conhecer" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <PrimeButton type="submit"><Send className="h-4 w-4" aria-hidden="true" />Enviar</PrimeButton>
      </form>
      <div className="mt-2 flex flex-wrap gap-2">
        {chat.length === 0 && <button type="button" className={botaoLinha} onClick={captacao}>Simular contato da captação</button>}
        {lead.proxima_acao_em && <button type="button" className={botaoLinha} onClick={retomar}>Simular que o cliente sumiu</button>}
        {chat.length > 0 && <button type="button" className={botaoLinha} onClick={() => { setLead(inicial); setChat([]); }}>Recomeçar</button>}
      </div>
    </section>
  );
}

function Configuracao({ inicial, ocupado, onSalvar }) {
  const [c, setC] = useState(inicial);
  const [horarios, setHorarios] = useState(inicial.horarios.join(", "));
  const set = (k) => (e) => setC((v) => ({ ...v, [k]: e.target.value }));
  const dia = (d) => setC((v) => ({ ...v, dias: v.dias.includes(d) ? v.dias.filter((x) => x !== d) : [...v.dias, d] }));
  const salvar = (e) => { e.preventDefault(); onSalvar(sanearConfig({ ...c, horarios: horarios.split(/[,;\s]+/) })); };
  const numero = (k, rotulo, min, max) => (
    <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>{rotulo}</span><input type="number" min={min} max={max} className={campo} value={c[k]} onChange={set(k)} /></label>
  );
  return (
    <form onSubmit={salvar} className={`${cartao} flex flex-col gap-3`} aria-label="Configuração do agente">
      <div>
        <span className={CRM_ROTULO}>Dias de apresentação</span>
        <div className="mt-1 flex flex-wrap gap-2">{DIAS.map((r, d) => <FilterChip key={r} size="sm" selected={c.dias.includes(d)} label={r} onClick={() => dia(d)} />)}</div>
      </div>
      <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Horários (separados por vírgula)</span><input className={campo} value={horarios} onChange={(e) => setHorarios(e.target.value)} /></label>
      <div className="grid gap-2 sm:grid-cols-3">
        {numero("duracao_min", "Duração (minutos)", 10, 240)}
        {numero("antecedencia_h", "Antecedência mínima (horas)", 0, 168)}
        {numero("dias_a_frente", "Oferecer até (dias à frente)", 1, 60)}
        {numero("followup_horas", "Retomar quem sumiu após (horas)", 2, 168)}
        {numero("max_followups", "Retomadas no máximo", 0, 3)}
        {numero("limite_contato_dia", "1º contato por dia (máximo)", 0, 50)}
      </div>
      <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Onde será a apresentação (cole aqui o link da sala, se for fixo)</span><input className={campo} value={c.local} onChange={set("local")} maxLength={300} /></label>
      <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Mensagem de apresentação — o cliente recebe este texto (vazio = texto padrão; use {"{nome}"})</span><textarea className={CRM_TEXTAREA} rows={5} value={c.apresentacao} onChange={set("apresentacao")} maxLength={1500} /></label>
      <div>
        <span className={CRM_ROTULO}>Como o cliente vai receber</span>
        <p data-testid="previa-apresentacao" className="mt-1 whitespace-pre-wrap rounded-2xl bg-[rgba(1,46,70,0.06)] px-3 py-2 text-[13px] leading-5 text-[var(--pp-text-body)]">{textoPrimeiroContato("Ana", c.apresentacao)}</p>
      </div>
      <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Sobre o produto — o cliente não recebe; a IA só responde dúvidas com o que estiver aqui</span><textarea className={CRM_TEXTAREA} rows={8} value={c.sobre_produto} onChange={set("sobre_produto")} maxLength={6000} placeholder="Planos e preços, funções, como funciona a implantação… Vazio: toda dúvida vai para a equipe." /></label>
      <fieldset className="flex flex-col gap-3 rounded-2xl border border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.05)] p-3">
        <legend className={CRM_ROTULO}>1º contato para a captação (lista fria)</legend>
        <p className="text-[13px] text-[var(--pp-text-body)]">São pessoas que <strong>não pediram contato</strong>. Como o WhatsApp usado não é a API oficial, denúncias podem <strong>bloquear o número</strong>. Sai de segunda a sexta, 9h às 17h, uma por vez, sem insistir em quem não responde, e pausa sozinho se houver muita recusa ou falha.</p>
        {c.frio_pausa_motivo && !c.frio_ativo && <p role="status" className="text-[13px] font-semibold text-[#C81E4A]">⚠ Pausado: {c.frio_pausa_motivo}</p>}
        <label className="flex min-h-[44px] items-center gap-2 text-[13px] font-semibold"><input type="checkbox" className="h-5 w-5" checked={c.frio_ativo} onChange={(e) => setC((v) => ({ ...v, frio_ativo: e.target.checked }))} />Enviar o 1º contato para quem veio da captação (entendo o risco)</label>
        <div className="grid gap-2 sm:grid-cols-2">
          {numero("frio_limite_dia", "Por dia (máximo 20)", 0, 20)}
          {numero("frio_intervalo_min", "Intervalo entre envios (minutos)", 2, 60)}
        </div>
        <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Texto do 1º contato (vazio = texto padrão; use {"{estabelecimento}"})</span><textarea className={CRM_TEXTAREA} rows={5} value={c.apresentacao_frio} onChange={set("apresentacao_frio")} maxLength={900} /></label>
        <p data-testid="previa-frio" className="whitespace-pre-wrap rounded-2xl bg-white px-3 py-2 text-[13px] leading-5 text-[var(--pp-text-body)]">{textoPrimeiroContatoFrio("Pizzaria do Zé", c.apresentacao_frio)}</p>
      </fieldset>
      <div className="flex justify-end"><PrimeButton type="submit" disabled={ocupado}>Salvar configuração</PrimeButton></div>
    </form>
  );
}

export default function AgenteVendasAdmin({ lojaId, api = agenteVendasApi }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(null);
  const [aba, setAba] = useState("agenda");
  const [ocupado, setOcupado] = useState(false);
  const [versao, setVersao] = useState(0);
  const [sincronizando, setSincronizando] = useState(false);
  const recarregar = useCallback(() => setVersao((n) => n + 1), []);

  useEffect(() => {
    let vivo = true;
    api.painel(lojaId)
      .then((d) => { if (vivo) { setDados(d); setErro(""); } })
      .catch((e) => { if (vivo) setErro(e?.message || "Não foi possível abrir o agente."); });
    return () => { vivo = false; };
  }, [api, lojaId, versao]);

  const executar = async (fn, ok) => {
    setOcupado(true); setAviso(null);
    try { await fn(); setAviso({ tipo: "ok", texto: ok }); recarregar(); return true; }
    catch (e) { setAviso({ tipo: "erro", texto: e?.message || "Não foi possível concluir." }); return false; }
    finally { setOcupado(false); }
  };

  if (!dados) {
    return (
      <main data-testid="agente-vendas" aria-busy={!erro}>
        {erro
          ? <EmptyState icone={<Bot />} titulo="Não foi possível abrir o agente de vendas" dica={<span role="alert">{erro}</span>} acao={<PrimeButton onClick={recarregar}>Tentar de novo</PrimeButton>} />
          : <div className="h-40 animate-pulse rounded-2xl bg-slate-100"><span className="sr-only">Carregando…</span></div>}
      </main>
    );
  }

  const config = sanearConfig(dados.config);
  const leads = dados.leads || [];
  const agenda = dados.agenda || [];
  const conta = (...estados) => leads.filter((l) => estados.includes(l.estado)).length;
  const zap = dados.whatsapp;
  const pendencia = !zap || zap.status !== "conectado" ? "O WhatsApp desta empresa não está conectado (WhatsApp → Configurações)."
    : !zap.robo_ativo ? "Ligue o robô em WhatsApp → Configurações: sem ele o agente não responde." : "";
  const salvar = (c, ok) => executar(() => api.configSalvar(lojaId, c), ok);

  return (
    <main className="flex flex-col gap-3" data-testid="agente-vendas">
      <PageHeader icone={<Bot />} titulo="Agente de vendas" descricao="Atende quem se interessa pelo Pedido Prime, faz as perguntas, marca a apresentação, lembra e move o cartão no funil." />

      <section className={`${cartao} flex flex-wrap items-center justify-between gap-3`}>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--pp-text)]">{config.ativo ? "Agente ligado" : "Agente desligado"}</p>
          <p className="text-xs text-[var(--pp-text-muted)]">{config.ativo ? "Este número está dedicado às vendas: o robô de cardápio não responde nele." : "Ao ligar, o número desta empresa passa a atender só possíveis clientes do Pedido Prime. Use uma empresa e um chip próprios para vendas."}</p>
          {pendencia && <p role="status" className="mt-1 text-xs font-semibold text-[#8A4B12]">⚠ {pendencia}</p>}
        </div>
        <PrimeButton disabled={ocupado} onClick={() => salvar({ ...config, ativo: !config.ativo }, config.ativo ? "Agente desligado." : "Agente ligado.")}>{config.ativo ? "Desligar agente" : "Ligar agente"}</PrimeButton>
      </section>

      <AvisoCrm aviso={aviso} />

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" aria-label="Indicadores">
        <Indicador naGrade rotulo="Possíveis clientes" valor={leads.length} />
        <Indicador naGrade rotulo="Em conversa" valor={conta("apresentado", "nome", "cidade", "segmento", "mesas", "canais", "sistema", "horario")} />
        <Indicador naGrade rotulo="Apresentações marcadas" valor={conta("agendado")} />
        <Indicador naGrade rotulo="Feitas" valor={conta("realizado")} />
        <Indicador naGrade rotulo="Com a equipe" valor={conta("humano")} tom={conta("humano") ? "alerta" : "neutro"} />
        <Indicador naGrade rotulo="Sem interesse" valor={conta("encerrado")} />
      </section>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Seções do agente">
        {ABAS.map(([id, rotulo]) => <FilterChip key={id} role="tab" selected={aba === id} label={rotulo} onClick={() => setAba(id)} />)}
      </div>

      {aba === "agenda" && <Agenda itens={agenda} ocupado={ocupado} onStatus={(id, s) => executar(() => api.agendamentoStatus(lojaId, id, s), "Agenda atualizada.")} />}
      {aba === "leads" && <Leads leads={leads} ocupado={ocupado} onAdicionar={(d) => executar(() => api.leadAdicionar(lojaId, d), "Adicionado. O agente fará o primeiro contato.")} onAcao={(id, a) => executar(() => api.leadAcao(lojaId, id, a), "Atualizado.")} onSincronizar={() => setSincronizando(true)} />}
      {aba === "testar" && <Simulador config={config} />}
      {aba === "config" && <Configuracao key={versao} inicial={config} ocupado={ocupado} onSalvar={(c) => salvar(c, "Configuração salva.")} />}
      {sincronizando && <SincronizarCaptacao lojaId={lojaId} api={api} onFechar={() => setSincronizando(false)} onFeito={recarregar} />}
    </main>
  );
}

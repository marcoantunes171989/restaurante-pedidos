import { useCallback, useEffect, useState } from "react";
import { Bot, CalendarCheck, Send, TriangleAlert, Check } from "lucide-react";
import { EmptyState, FilterChip, PageHeader, PrimeButton } from "../../components/Prime";
import { AvisoCrm, CRM_CAMPO as campo, CRM_ROTULO, CRM_TEXTAREA, Indicador } from "../../components/admin/CrmUi";
import { agenteVendasApi } from "../../lib/agenteVendasApi";
import SincronizarCaptacao from "../../components/admin/SincronizarCaptacao";
import {
  ESTADOS, ESTADO_POR_ID, sanearConfig, decidir, proximaAcao, rotuloHorario, textoPrimeiroContato, textoPrimeiroContatoFrio,
} from "../../../supabase/functions/whatsapp-evolution/agenteVendas.js";

// Agente de vendas do Pedido Prime (menu WhatsApp → Agente de vendas, só super admin):
// liga o agente, acompanha os possíveis clientes e a agenda de apresentações, e testa a conversa.

const cartao = "rounded-xl border border-[var(--pp-border)] bg-white p-4";
const botaoLinha = "min-h-[44px] rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] disabled:opacity-50";
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const ABAS = [["agenda", "Início"], ["leads", "Clientes"], ["testar", "Testar"], ["config", "Ajustes"]];
const HORAS = Array.from({ length: 13 }, (_, i) => `${String(i + 8).padStart(2, "0")}:00`);
const COMO_AUTORIZOU = ["Autorizou por telefone", "Autorizou na visita", "Pediu no Instagram", "Já é meu cliente e autorizou"];
const LOCAL_PADRAO = sanearConfig({}).local;
const fmtTel = (t) => (t?.length >= 10 ? `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}` : t || "");
const nomeDe = (l) => l.estabelecimento || l.nome || fmtTel(l.telefone);

/** O que falta para o agente funcionar, na ordem. `ir` = aba (ou "whatsapp") onde se resolve. */
function passosDoAgente(config, zap) {
  return [
    { id: "whatsapp", titulo: "Conectar o WhatsApp de vendas", dica: "Leia o QR Code com o celular do número que será só de vendas.", feito: zap?.status === "conectado", ir: "whatsapp", botao: "Conectar" },
    { id: "robo", titulo: "Ligar o robô do WhatsApp", dica: "Sem o robô, o agente não envia nem responde.", feito: zap?.robo_ativo === true, ir: "whatsapp", botao: "Ligar robô" },
    { id: "local", titulo: "Informar o link da apresentação", dica: "O cliente recebe este link quando marca o horário.", feito: config.local !== LOCAL_PADRAO, ir: "config", botao: "Informar" },
    { id: "produto", titulo: "Explicar o Pedido Prime para o agente", dica: "É com este texto que ele responde às dúvidas. O que não estiver nele vai para você.", feito: config.sobre_produto.length >= 40, ir: "config", botao: "Escrever" },
    { id: "ligar", titulo: "Ligar o agente", dica: "Antes, faça uma conversa de teste na aba Testar.", feito: config.ativo, ir: "ligar", botao: "Ligar" },
  ];
}

function Passos({ passos, onIr, ocupado }) {
  const atual = passos.findIndex((p) => !p.feito);
  return (
    <section className={cartao} aria-label="Primeiros passos">
      <p className="text-sm font-semibold text-[var(--pp-text)]">Para começar: {passos.filter((p) => p.feito).length} de {passos.length} passos prontos</p>
      <ol className="mt-2 flex flex-col divide-y divide-[var(--pp-border)]">
        {passos.map((p, i) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <div className="flex min-w-0 flex-[1_1_14rem] items-start gap-3">
              <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${p.feito ? "bg-[#3F6420] text-white" : i === atual ? "bg-[#012E46] text-white" : "bg-[rgba(1,46,70,0.08)] text-[var(--pp-text-muted)]"}`}>{p.feito ? <Check size={14} /> : i + 1}</span>
              <div className="min-w-0">
                <p className={`text-[13px] font-semibold ${p.feito ? "text-[var(--pp-text-muted)]" : "text-[var(--pp-text)]"}`}>{p.titulo}{p.feito && <span className="sr-only"> (pronto)</span>}</p>
                {i === atual && <p className="text-xs text-[var(--pp-text-muted)]">{p.dica}</p>}
              </div>
            </div>
            {i === atual && (p.ir !== "whatsapp" || onIr.whatsapp) && <PrimeButton disabled={ocupado} onClick={() => onIr[p.ir]()}>{p.botao}</PrimeButton>}
            {i === atual && p.ir === "whatsapp" && !onIr.whatsapp && <span className="text-xs font-semibold text-[#8A5200]">Menu WhatsApp → Configurações</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Conversas em que o agente parou e espera uma pessoa. */
function PrecisaDeVoce({ leads, ocupado, onAcao }) {
  if (!leads.length) return null;
  return (
    <section className="rounded-xl border border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.07)] p-4" aria-label="Precisa de você">
      <p className="text-sm font-semibold text-[var(--pp-text)]">Precisa de você ({leads.length})</p>
      <p className="text-xs text-[var(--pp-text-muted)]">O agente parou nestas conversas. Responda pelo WhatsApp e, se quiser, devolva para ele continuar.</p>
      <ul className="mt-2 flex flex-col gap-2">
        {leads.map((l) => (
          <li key={l.id} className={`${cartao} flex flex-wrap items-center justify-between gap-3`}>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--pp-text)]">{nomeDe(l)}</p>
              <p className="text-xs text-[#8A5200]">{l.motivo_equipe || "Você assumiu esta conversa"}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a className={`${botaoLinha} inline-flex items-center`} href={`https://wa.me/55${l.telefone}`} target="_blank" rel="noreferrer">Abrir conversa</a>
              <PrimeButton variante="ghost" disabled={ocupado} onClick={() => onAcao(l.id, "devolver")}>Devolver ao agente</PrimeButton>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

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
                <PrimeButton variante="ghost" disabled={ocupado} onClick={() => onStatus(a.id, "realizado")}>Realizada</PrimeButton>
                <PrimeButton variante="ghost" disabled={ocupado} onClick={() => onStatus(a.id, "faltou")}>Não veio</PrimeButton>
                <PrimeButton variante="ghost" disabled={ocupado} onClick={() => onStatus(a.id, "cancelado")}>Cancelar</PrimeButton>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Leads({ leads, ocupado, onAdicionar, onAcao }) {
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
      <form onSubmit={enviar} className={cartao} aria-label="Adicionar possível cliente">
        <p className="text-sm font-semibold text-[var(--pp-text)]">Novo cliente</p>
        <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">O agente envia a primeira mensagem sozinho, em dias úteis, das 9h às 19h. Quem escreve para o número entra aqui automaticamente.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <input className={campo} aria-label="Nome" placeholder="Nome (opcional)" value={f.nome} onChange={muda("nome")} maxLength={60} />
          <input className={campo} aria-label="Restaurante" placeholder="Restaurante (opcional)" value={f.estabelecimento} onChange={muda("estabelecimento")} maxLength={120} />
          <input className={campo} aria-label="WhatsApp com DDD" placeholder="WhatsApp com DDD" inputMode="tel" value={f.telefone} onChange={muda("telefone")} maxLength={20} />
        </div>
        <div className="mt-3 flex flex-col gap-2">
          <span className={CRM_ROTULO}>Como a pessoa autorizou?</span>
          <div className="flex flex-wrap gap-2">{COMO_AUTORIZOU.map((c) => <FilterChip key={c} size="sm" selected={f.consentimento_como === c} label={c} onClick={() => setF((v) => ({ ...v, consentimento_como: c }))} />)}</div>
          <input className={campo} aria-label="Como autorizou o contato" placeholder="Ou escreva aqui (ex.: pediu na feira)" value={f.consentimento_como} onChange={muda("consentimento_como")} maxLength={200} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className="flex min-h-[44px] items-center gap-2 text-[13px] text-[var(--pp-text-body)]"><input type="checkbox" className="h-5 w-5" checked={f.aceite} onChange={muda("aceite")} />Confirmo que esta pessoa autorizou receber mensagem no WhatsApp.</label>
          <PrimeButton type="submit" disabled={!pronto || ocupado}>Adicionar cliente</PrimeButton>
        </div>
      </form>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Situação">
        <FilterChip size="sm" selected={!filtro} label="Todos" onClick={() => setFiltro("")} />
        {ESTADOS.filter((e) => leads.some((l) => l.estado === e.id)).map((e) => <FilterChip key={e.id} size="sm" selected={filtro === e.id} label={e.rotulo} onClick={() => setFiltro(e.id)} />)}
      </div>

      {!lista.length ? <EmptyState icone={<Bot />} titulo="Nenhum cliente ainda" dica="Adicione acima quem autorizou o contato, ou divulgue o número de vendas." /> : (
        <ul className="flex flex-col gap-2">
          {lista.map((l) => (
            <li key={l.id} className={`${cartao} flex flex-wrap items-center justify-between gap-3`}>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--pp-text)]">{nomeDe(l)} <span className="ml-1 rounded-full bg-[rgba(1,46,70,0.08)] px-2 py-0.5 text-xs font-semibold">{ESTADO_POR_ID[l.estado]?.rotulo || l.estado}</span></p>
                <p className="text-xs text-[var(--pp-text-muted)]">{[l.nome, l.cidade, l.segmento, l.mesas != null && `${l.mesas} mesas`, l.canais && `link: ${l.canais}`, l.sistema_atual && `hoje: ${l.sistema_atual}`, fmtTel(l.telefone), l.origem === "captacao" && "captação"].filter(Boolean).join(" · ")}</p>
                {l.motivo_equipe && <p className="mt-0.5 text-xs font-semibold text-[#8A5200]"><TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />{l.motivo_equipe}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {l.estado === "humano"
                  ? <PrimeButton variante="ghost" disabled={ocupado} onClick={() => onAcao(l.id, "devolver")}>Devolver ao agente</PrimeButton>
                  : l.estado !== "encerrado" && <PrimeButton variante="ghost" disabled={ocupado} onClick={() => onAcao(l.id, "assumir")}>Assumir</PrimeButton>}
                {l.estado !== "encerrado" && <PrimeButton variante="ghost" disabled={ocupado} onClick={() => onAcao(l.id, "encerrar")}>Encerrar</PrimeButton>}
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
    const extra = r.equipe ? [{ de: "sistema", texto: `Chama a equipe: ${r.equipe}` }] : r.agendar ? [{ de: "sistema", texto: `Entra na agenda: ${rotuloHorario(r.agendar)}` }] : [];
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
          <li key={i} className={`max-w-[85%] whitespace-pre-wrap rounded-xl px-3 py-2 text-[13px] leading-5 ${m.de === "cliente" ? "self-end bg-[rgba(94,140,49,0.14)]" : m.de === "agente" ? "self-start bg-[rgba(1,46,70,0.06)]" : "self-center bg-[rgba(243,133,37,0.12)] font-semibold"}`}>{m.texto}</li>
        ))}
      </ol>
      <form onSubmit={enviar} className="mt-3 flex gap-2">
        <input className={campo} aria-label="Mensagem do cliente" placeholder="Ex.: Oi, quero conhecer" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <PrimeButton type="submit"><Send className="h-4 w-4" aria-hidden="true" />Enviar</PrimeButton>
      </form>
      <div className="mt-2 flex flex-wrap gap-2">
        {chat.length === 0 && <PrimeButton variante="ghost" onClick={captacao}>Simular contato da captação</PrimeButton>}
        {lead.proxima_acao_em && <PrimeButton variante="ghost" onClick={retomar}>Simular que o cliente sumiu</PrimeButton>}
        {chat.length > 0 && <PrimeButton variante="ghost" onClick={() => { setLead(inicial); setChat([]); }}>Recomeçar</PrimeButton>}
      </div>
    </section>
  );
}

function Configuracao({ inicial, ocupado, onSalvar, onSincronizar }) {
  const [c, setC] = useState(inicial);
  const horas = [...new Set([...HORAS, ...inicial.horarios])].sort();
  const hora = (h) => setC((v) => ({ ...v, horarios: v.horarios.includes(h) ? v.horarios.filter((x) => x !== h) : [...v.horarios, h] }));
  const set = (k) => (e) => setC((v) => ({ ...v, [k]: e.target.value }));
  const dia = (d) => setC((v) => ({ ...v, dias: v.dias.includes(d) ? v.dias.filter((x) => x !== d) : [...v.dias, d] }));
  const salvar = (e) => { e.preventDefault(); onSalvar(sanearConfig(c)); };
  const numero = (k, rotulo, min, max) => (
    <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>{rotulo}</span><input type="number" min={min} max={max} className={campo} value={c[k]} onChange={set(k)} /></label>
  );
  return (
    <form onSubmit={salvar} className={`${cartao} flex flex-col gap-3`} aria-label="Configuração do agente">
      <div>
        <span className={CRM_ROTULO}>Dias de apresentação</span>
        <div className="mt-1 flex flex-wrap gap-2">{DIAS.map((r, d) => <FilterChip key={r} size="sm" selected={c.dias.includes(d)} label={r} onClick={() => dia(d)} />)}</div>
      </div>
      <div>
        <span className={CRM_ROTULO}>Horários de início</span>
        <div className="mt-1 flex flex-wrap gap-2">{horas.map((h) => <FilterChip key={h} size="sm" selected={c.horarios.includes(h)} label={h} onClick={() => hora(h)} />)}</div>
        <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Feriados nacionais não são oferecidos.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">{numero("duracao_min", "Duração (minutos)", 10, 240)}</div>
      <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Link ou local da apresentação</span><input className={campo} value={c.local} onChange={set("local")} maxLength={300} /></label>
      <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>O que o agente sabe do Pedido Prime</span><textarea className={CRM_TEXTAREA} rows={8} value={c.sobre_produto} onChange={set("sobre_produto")} maxLength={6000} placeholder="Funções, como funciona a implantação, o que está por vir… Não escreva preços se quiser falar deles pessoalmente." /></label>
      <details className="rounded-xl border border-[var(--pp-border)] p-3" open={c.frio_ativo || undefined}>
        <summary className="min-h-[44px] cursor-pointer py-2.5 text-[13px] font-semibold text-[var(--pp-text)]">Opções avançadas</summary>
        <div className="mt-2 flex flex-col gap-3">
          <div className="grid gap-2 sm:grid-cols-3">
            {numero("antecedencia_h", "Antecedência mínima (horas)", 0, 168)}
            {numero("dias_a_frente", "Oferecer até (dias à frente)", 1, 60)}
            {numero("followup_horas", "Retomar quem sumiu após (horas)", 2, 168)}
            {numero("max_followups", "Retomadas no máximo", 0, 3)}
            {numero("limite_contato_dia", "1º contato por dia (máximo)", 0, 50)}
          </div>
      <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Mensagem de apresentação — o cliente recebe este texto (vazio = texto padrão; use {"{nome}"})</span><textarea className={CRM_TEXTAREA} rows={5} value={c.apresentacao} onChange={set("apresentacao")} maxLength={1500} /></label>
      <div>
        <span className={CRM_ROTULO}>Como o cliente vai receber</span>
        <p data-testid="previa-apresentacao" className="mt-1 whitespace-pre-wrap rounded-xl bg-[rgba(1,46,70,0.06)] px-3 py-2 text-[13px] leading-5 text-[var(--pp-text-body)]">{textoPrimeiroContato("Ana", c.apresentacao)}</p>
      </div>
      <fieldset className="flex flex-col gap-3 rounded-xl border border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.05)] p-3">
        <legend className={CRM_ROTULO}>Lista de CNPJ (quem não pediu contato)</legend>
        <p className="text-[13px] text-[var(--pp-text-body)]">São pessoas que <strong>não pediram contato</strong>. Como o WhatsApp usado não é a API oficial, denúncias podem <strong>bloquear o número</strong>. Sai de segunda a sexta, 9h às 17h, uma por vez, sem insistir em quem não responde, e pausa sozinho se houver muita recusa ou falha.</p>
        {c.frio_pausa_motivo && !c.frio_ativo && <p role="status" className="text-[13px] font-semibold text-[#C81E4A]"><TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />Pausado: {c.frio_pausa_motivo}</p>}
        <label className="flex min-h-[44px] items-center gap-2 text-[13px] font-semibold"><input type="checkbox" className="h-5 w-5" checked={c.frio_ativo} onChange={(e) => setC((v) => ({ ...v, frio_ativo: e.target.checked }))} />Enviar o 1º contato para quem veio da captação (entendo o risco)</label>
        <div className="grid gap-2 sm:grid-cols-2">
          {numero("frio_limite_dia", "Por dia (máximo 20)", 0, 20)}
          {numero("frio_intervalo_min", "Intervalo entre envios (minutos)", 2, 60)}
        </div>
        <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Texto do 1º contato (vazio = texto padrão; use {"{estabelecimento}"})</span><textarea className={CRM_TEXTAREA} rows={5} value={c.apresentacao_frio} onChange={set("apresentacao_frio")} maxLength={900} /></label>
        <p data-testid="previa-frio" className="whitespace-pre-wrap rounded-xl bg-white px-3 py-2 text-[13px] leading-5 text-[var(--pp-text-body)]">{textoPrimeiroContatoFrio("Pizzaria do Zé", c.apresentacao_frio)}</p>
        <div><PrimeButton variante="ghost" onClick={onSincronizar}>Sincronizar captação</PrimeButton></div>
      </fieldset>
        </div>
      </details>
      <div className="flex justify-end"><PrimeButton type="submit" disabled={ocupado}>Salvar ajustes</PrimeButton></div>
    </form>
  );
}

export default function AgenteVendasAdmin({ lojaId, lojaNome = "", onConfigurarWhatsApp = null, api = agenteVendasApi }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(null);
  const [aba, setAba] = useState("agenda");
  const [ocupado, setOcupado] = useState(false);
  const [versao, setVersao] = useState(0);
  const [sincronizando, setSincronizando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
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
          : <div className="h-40 animate-pulse rounded-xl bg-[#EEF1F4]"><span className="sr-only">Carregando…</span></div>}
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
  const passos = passosDoAgente(config, zap);
  const ligar = async () => { setConfirmando(false); await salvar({ ...config, ativo: true }, "Agente ligado."); };
  const acaoLead = (id, a) => executar(() => api.leadAcao(lojaId, id, a), "Atualizado.");

  return (
    <main className="flex flex-col gap-3" data-testid="agente-vendas">
      <PageHeader icone={<Bot />} titulo="Agente de vendas" descricao="Atende quem se interessa pelo Pedido Prime, faz as perguntas, marca a apresentação, lembra e move o cartão no funil." />

      <section className={`${cartao} flex flex-wrap items-center justify-between gap-3`}>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--pp-text)]">{!config.ativo ? "Agente desligado" : pendencia ? "Agente ligado, mas sem funcionar" : "Agente ligado e atendendo"}</p>
          <p className="text-xs text-[var(--pp-text-muted)]">{[lojaNome, zap?.numero && `WhatsApp ${zap.numero}`].filter(Boolean).join(" · ") || "Nenhum número conectado nesta empresa."}</p>
          {pendencia && <p role="status" className="mt-1 text-xs font-semibold text-[#8A5200]"><TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />{pendencia}</p>}
        </div>
        {config.ativo
          ? <PrimeButton disabled={ocupado} onClick={() => salvar({ ...config, ativo: false }, "Agente desligado.")}>Desligar agente</PrimeButton>
          : <PrimeButton disabled={ocupado || confirmando} onClick={() => setConfirmando(true)}>Ligar agente</PrimeButton>}
        {confirmando && (
          <div role="alertdialog" aria-label="Confirmar número de vendas" className="w-full rounded-xl border border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.07)] p-3">
            <p className="text-[13px] font-semibold text-[var(--pp-text)]">Este número é só de vendas?</p>
            <p className="mt-0.5 text-xs text-[var(--pp-text-body)]">Com o agente ligado, {lojaNome ? <strong>{lojaNome}</strong> : "esta empresa"} <strong>para de receber pedidos</strong> pelo robô do WhatsApp. Não ligue no número de uma loja que atende clientes.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <PrimeButton disabled={ocupado} onClick={ligar}>Sim, é só de vendas</PrimeButton>
              <PrimeButton variante="ghost" onClick={() => setConfirmando(false)}>Voltar</PrimeButton>
            </div>
          </div>
        )}
      </section>

      <AvisoCrm aviso={aviso} />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Seções do agente">
        {ABAS.map(([id, rotulo]) => <FilterChip key={id} role="tab" selected={aba === id} label={rotulo} onClick={() => setAba(id)} />)}
      </div>

      {aba === "agenda" && (
        <>
          {passos.some((p) => !p.feito) && <Passos passos={passos} ocupado={ocupado} onIr={{ whatsapp: onConfigurarWhatsApp, config: () => setAba("config"), ligar: () => setConfirmando(true) }} />}
          <PrecisaDeVoce leads={leads.filter((l) => l.estado === "humano")} ocupado={ocupado} onAcao={acaoLead} />
          <section className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Indicadores">
            <Indicador naGrade rotulo="Clientes" valor={leads.length} />
            <Indicador naGrade rotulo="Em conversa" valor={conta("apresentado", "nome", "cidade", "segmento", "mesas", "canais", "sistema", "horario")} />
            <Indicador naGrade rotulo="Apresentações marcadas" valor={conta("agendado")} />
            <Indicador naGrade rotulo="Feitas" valor={conta("realizado")} />
          </section>
          <h2 className="text-sm font-semibold text-[var(--pp-text)]">Apresentações</h2>
          <Agenda itens={agenda} ocupado={ocupado} onStatus={(id, s) => executar(() => api.agendamentoStatus(lojaId, id, s), "Agenda atualizada.")} />
        </>
      )}
      {aba === "leads" && <Leads leads={leads} ocupado={ocupado} onAdicionar={(d) => executar(() => api.leadAdicionar(lojaId, d), "Adicionado. O agente fará o primeiro contato.")} onAcao={acaoLead} />}
      {aba === "testar" && <Simulador config={config} />}
      {aba === "config" && <Configuracao key={JSON.stringify(config)} inicial={config} ocupado={ocupado} onSalvar={(c) => salvar(c, "Ajustes salvos.")} onSincronizar={() => setSincronizando(true)} />}
      {sincronizando && <SincronizarCaptacao lojaId={lojaId} api={api} onFechar={() => setSincronizando(false)} onFeito={recarregar} />}
    </main>
  );
}

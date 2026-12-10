import { useEffect, useMemo, useRef, useState } from "react";
import { whatsappAutomaticoApi, formatarNumeroWhats } from "../../lib/whatsappAutomatico";
import {
  ETAPAS, ETAPA_POR_ID, ORIGENS, TAGS_SUGERIDAS, classificarTodos, filaAbordagem, resumoFunil, filtrarContatos,
  mensagemSugerida, nomeDoContato, telefoneWhats, haQuanto, ehLead,
} from "../../lib/crmWhatsapp";

// ════════════════════════════════════════════════════════════
//  CRM do WhatsApp (menu lateral → WhatsApp → CRM)
//  Classifica quem fala com a loja (lead → cliente → VIP/inativo), mostra o
//  funil de novos clientes e a fila de quem abordar hoje.
//  Nada é enviado em massa: a mensagem é sugerida, revisada e enviada uma a uma.
//  Leitura: RPC app_crm_whatsapp_contatos (migration 310). Escrita: Edge Function.
// ════════════════════════════════════════════════════════════

const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (n) => `${Math.round((n || 0) * 100)}%`;
const btnPetroleo = "inline-flex min-h-[44px] lg:min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#012E46] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[#023a58] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const btnClaro = "inline-flex min-h-[44px] lg:min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[12.5px] font-semibold text-[var(--pp-text-body)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const campo = "min-h-[44px] w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm outline-none focus:border-[#012E46] lg:min-h-[40px]";

function Indicador({ rotulo, valor, detalhe, tom = "neutro", ativo = false, onClick }) {
  const cores = { neutro: "border-[var(--pp-border)] bg-white", alerta: "border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.07)]", verde: "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.06)]" }[tom];
  const Tag = onClick ? "button" : "div";
  return (
    <Tag {...(onClick ? { type: "button", onClick, "aria-pressed": ativo } : {})}
      className={`min-h-[44px] min-w-[9.5rem] shrink-0 rounded-2xl border px-3.5 py-2.5 text-left shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition sm:min-w-0 ${cores} ${ativo ? "ring-2 ring-[#012E46]/70" : ""}`}>
      <span className="block text-[11px] font-semibold text-[var(--pp-text-muted)]">{rotulo}</span>
      <span className="mt-0.5 flex items-baseline gap-1.5">
        <span className="text-[20px] font-semibold leading-none tabular-nums text-[var(--pp-text)]">{valor}</span>
        {detalhe && <span className="truncate text-[11px] font-medium text-[var(--pp-text-muted)]">{detalhe}</span>}
      </span>
    </Tag>
  );
}

function SeloEtapa({ etapa }) {
  const e = ETAPA_POR_ID[etapa];
  return <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${e?.cor || ""}`}>{e?.rotulo || etapa}</span>;
}

function PainelContato({ c, loja, linkCardapio, api, lojaId, onSalvo, onFechar, onAbrirAtendimento }) {
  const [etapaManual, setEtapaManual] = useState(c.etapa_manual || "");
  const [tags, setTags] = useState(c.tags || []);
  const [novaTag, setNovaTag] = useState("");
  const [obs, setObs] = useState(c.observacao || "");
  const [proximo, setProximo] = useState(c.proximo_contato_em ? c.proximo_contato_em.slice(0, 10) : "");
  const [naoContatar, setNaoContatar] = useState(Boolean(c.nao_contatar));
  const [origem, setOrigem] = useState(c.origem_aquisicao || "");
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState(null);

  function addTag(t) {
    const tag = String(t || "").trim().slice(0, 30);
    if (!tag || tags.some((x) => x.toLowerCase() === tag.toLowerCase()) || tags.length >= 12) return;
    setTags([...tags, tag]); setNovaTag("");
  }

  async function salvar() {
    setOcupado("salvar"); setAviso(null);
    try {
      const dados = {
        telefone: c.telefone, etapa_manual: etapaManual || null, tags, observacao: obs, nao_contatar: naoContatar, origem_aquisicao: origem || null,
        proximo_contato_em: proximo ? new Date(`${proximo}T09:00:00`).toISOString() : null,
      };
      await api.crmSalvar(lojaId, dados);
      setAviso({ tipo: "ok", texto: "Anotações salvas." });
      onSalvo({ ...c, etapa_manual: dados.etapa_manual, tags, observacao: obs.trim() || null, nao_contatar: naoContatar, origem_aquisicao: dados.origem_aquisicao, proximo_contato_em: dados.proximo_contato_em });
    } catch (e) { setAviso({ tipo: "erro", texto: e.message || "Não foi possível salvar." }); }
    finally { setOcupado(""); }
  }

  async function enviar() {
    const texto = msg.trim();
    if (!texto) return;
    setOcupado("enviar"); setAviso(null);
    try {
      await api.enviar(lojaId, { conversaId: c.conversa_id ?? null, numero: telefoneWhats(c.telefone), nome: nomeDoContato(c), texto });
      setMsg(""); setAviso({ tipo: "ok", texto: "Mensagem enviada pelo WhatsApp da loja." });
      onSalvo({ ...c, ultima_direcao: "saida", ultima_msg_em: new Date().toISOString() });
    } catch (e) { setAviso({ tipo: "erro", texto: e.message || "Não foi possível enviar." }); }
    finally { setOcupado(""); }
  }

  return (
    <div className="space-y-4 p-4" data-testid="crm-painel">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{nomeDoContato(c) || formatarNumeroWhats(telefoneWhats(c.telefone))}</p>
          <p className="text-xs text-[var(--pp-text-muted)]">{formatarNumeroWhats(telefoneWhats(c.telefone))}</p>
        </div>
        <button type="button" className={`${btnClaro} xl:hidden`} onClick={onFechar} aria-label="Fechar">✕</button>
      </div>

      <div className="rounded-2xl border border-[var(--pp-border)] p-3">
        <div className="flex items-center gap-2"><SeloEtapa etapa={c.etapa} /><span className="text-[11px] text-[var(--pp-text-muted)]">{c.etapaAuto ? "automática" : "definida pela equipe"}</span></div>
        <p className="mt-1.5 text-xs leading-5 text-[var(--pp-text-body)]">{c.etapaMotivo}</p>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-[var(--pp-text-muted)]">
          <div><dt>Pedidos</dt><dd className="text-sm font-semibold text-[var(--pp-text)]">{c.pedidos_qtd}</dd></div>
          <div><dt>Total gasto</dt><dd className="text-sm font-semibold text-[var(--pp-text)]">{brl(c.pedidos_total)}</dd></div>
          <div><dt>Último pedido</dt><dd className="text-xs font-semibold text-[var(--pp-text)]">{c.ultimo_pedido_em ? haQuanto(c.ultimo_pedido_em) : "—"}</dd></div>
          <div><dt>Última mensagem</dt><dd className="text-xs font-semibold text-[var(--pp-text)]">{c.ultima_msg_em ? haQuanto(c.ultima_msg_em) : "—"}</dd></div>
        </dl>
      </div>

      {c.nao_contatar && <p role="status" className="rounded-xl bg-[rgba(200,30,74,0.08)] px-3 py-2 text-xs font-semibold text-[#C81E4A]">🚫 Marcado como “não contatar”: não envie mensagem nova.</p>}

      <section className="space-y-2" aria-label="Mensagem">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Mensagem individual</p>
        <textarea value={msg} onChange={(e) => setMsg(e.target.value.slice(0, 1000))} rows={4} aria-label="Mensagem para o contato" placeholder="Escreva ou use a sugestão…"
          className="w-full rounded-2xl border border-[var(--pp-border)] px-3 py-2.5 text-sm leading-5 outline-none focus:border-[#012E46]" />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnClaro} onClick={() => setMsg(mensagemSugerida(c, { loja, link: linkCardapio }))}>✨ Sugerir mensagem</button>
          <button type="button" className={btnPetroleo} disabled={!msg.trim() || !!ocupado || (c.nao_contatar && !c.conversa_id)} onClick={enviar}>{ocupado === "enviar" ? "Enviando…" : "Enviar pelo WhatsApp"}</button>
          {c.conversa_id && onAbrirAtendimento && <button type="button" className={btnClaro} onClick={onAbrirAtendimento}>Abrir no atendimento</button>}
        </div>
        <p className="text-[10.5px] leading-4 text-[var(--pp-text-muted)]">Uma mensagem por vez, só para quem já falou ou comprou. Disparo em massa pode bloquear o número da loja.</p>
      </section>

      <section className="space-y-3" aria-label="Classificação">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Classificação</p>
        <label className="block text-xs font-semibold text-[var(--pp-text-body)]">Etapa
          <select value={etapaManual} onChange={(e) => setEtapaManual(e.target.value)} className={`${campo} mt-1`}>
            <option value="">Automática</option>
            {ETAPAS.map((e) => <option key={e.id} value={e.id}>{e.rotulo}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold text-[var(--pp-text-body)]">Como chegou até a loja
          <select value={origem} onChange={(e) => setOrigem(e.target.value)} className={`${campo} mt-1`}>
            <option value="">Não informado</option>
            {ORIGENS.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
          </select>
        </label>
        <div>
          <p className="mb-1 text-xs font-semibold text-[var(--pp-text-body)]">Etiquetas</p>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <button key={t} type="button" onClick={() => setTags(tags.filter((x) => x !== t))} aria-label={`Remover etiqueta ${t}`}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-[#012E46] px-2.5 text-[11.5px] font-semibold text-white">{t} <span aria-hidden="true">✕</span></button>
            ))}
            {tags.length === 0 && <span className="text-xs text-[var(--pp-text-muted)]">Nenhuma etiqueta.</span>}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {TAGS_SUGERIDAS.filter((t) => !tags.includes(t)).map((t) => (
              <button key={t} type="button" onClick={() => addTag(t)} className="inline-flex min-h-[32px] items-center rounded-full border border-[var(--pp-border)] px-2.5 text-[11.5px] font-semibold text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]">+ {t}</button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input value={novaTag} onChange={(e) => setNovaTag(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(novaTag); } }} placeholder="Nova etiqueta" aria-label="Nova etiqueta" className={campo} />
            <button type="button" className={btnClaro} onClick={() => addTag(novaTag)} disabled={!novaTag.trim()}>Adicionar</button>
          </div>
        </div>
        <label className="block text-xs font-semibold text-[var(--pp-text-body)]">Próximo contato
          <input type="date" value={proximo} onChange={(e) => setProximo(e.target.value)} className={`${campo} mt-1`} />
        </label>
        <label className="block text-xs font-semibold text-[var(--pp-text-body)]">Observações
          <textarea value={obs} onChange={(e) => setObs(e.target.value.slice(0, 1000))} rows={3} placeholder="Ex.: prefere sem cebola, pede toda sexta…"
            className="mt-1 w-full rounded-2xl border border-[var(--pp-border)] px-3 py-2.5 text-sm outline-none focus:border-[#012E46]" />
        </label>
        <label className="flex min-h-[44px] items-center gap-2 text-xs font-semibold text-[var(--pp-text-body)]">
          <input type="checkbox" checked={naoContatar} onChange={(e) => setNaoContatar(e.target.checked)} className="h-5 w-5" /> Não contatar (pediu para parar)
        </label>
        <button type="button" className={`${btnPetroleo} w-full`} disabled={!!ocupado} onClick={salvar}>{ocupado === "salvar" ? "Salvando…" : "Salvar classificação"}</button>
      </section>

      {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-xs font-semibold ${aviso.tipo === "erro" ? "bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}>{aviso.tipo === "erro" ? "⚠ " : "✓ "}{aviso.texto}</p>}
    </div>
  );
}

export default function CrmWhatsAppAdmin({ lojaId, nomeLoja = "", linkCardapio = "", api = whatsappAutomaticoApi, numeroProprio = "", onAbrirAtendimento, agora }) {
  const [brutos, setBrutos] = useState(null);
  const [erro, setErro] = useState("");
  const [etapa, setEtapa] = useState("todas");
  const [soAbordar, setSoAbordar] = useState(false);
  const [busca, setBusca] = useState("");
  const [tag, setTag] = useState("");
  const [selTel, setSelTel] = useState(null);
  const vivo = useRef(true);

  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    vivo.current = true;
    Promise.resolve(api.crmContatos(lojaId))
      .then((lista) => { if (vivo.current) { setBrutos(lista); setErro(""); } })
      .catch((e) => { if (vivo.current) setErro(e?.message || "Não foi possível carregar o CRM."); });
    return () => { vivo.current = false; };
  }, [api, lojaId, tentativa]);

  const hoje = useMemo(() => agora || new Date(), [agora, brutos]); // eslint-disable-line react-hooks/exhaustive-deps
  const contatos = useMemo(() => {
    const proprio = String(numeroProprio || "").replace(/\D/g, "").replace(/^55/, "");
    const base = classificarTodos((brutos || []).filter((c) => !proprio || c.telefone !== proprio), hoje);
    const fila = new Map(filaAbordagem(base, hoje).map((c) => [c.telefone, c.abordar]));
    return base.map((c) => (fila.has(c.telefone) ? { ...c, abordar: fila.get(c.telefone) } : c));
  }, [brutos, numeroProprio, hoje]);
  const resumo = useMemo(() => resumoFunil(contatos), [contatos]);
  const nAbordar = useMemo(() => contatos.filter((c) => c.abordar).length, [contatos]);
  const todasTags = useMemo(() => [...new Set(contatos.flatMap((c) => c.tags || []))].sort((a, b) => a.localeCompare(b, "pt-BR")), [contatos]);
  const lista = useMemo(() => filtrarContatos(contatos, { etapa, busca, tag, soAbordar })
    .sort((a, b) => (soAbordar ? a.abordar.prioridade - b.abordar.prioridade : 0)), [contatos, etapa, busca, tag, soAbordar]);
  const sel = contatos.find((c) => c.telefone === selTel) || null;

  const aoSalvar = (novo) => setBrutos((bs) => (bs || []).map((b) => (b.telefone === novo.telefone ? { ...b, ...novo } : b)));

  if (!lojaId) return null;
  if (erro && !brutos) {
    return (
      <main className="mx-auto max-w-xl rounded-[2rem] border border-[rgba(200,30,74,0.25)] bg-white p-6 text-center sm:p-8" data-testid="crm-whatsapp">
        <p className="text-4xl" aria-hidden="true">📡</p>
        <h2 className="mt-2 text-lg font-semibold text-[var(--pp-text)]">Não foi possível abrir o CRM</h2>
        <p role="alert" className="mt-1 text-sm leading-6 text-[var(--pp-text-muted)]">{erro}</p>
        <button type="button" className={`${btnPetroleo} mt-4`} onClick={() => { setErro(""); setTentativa((n) => n + 1); }}>Tentar de novo</button>
      </main>
    );
  }
  if (!brutos) {
    return (
      <main className="flex flex-col gap-3" data-testid="crm-whatsapp" aria-busy="true">
        <span className="sr-only">Carregando CRM…</span>
        <div className="h-6 w-48 animate-pulse rounded-lg bg-slate-100" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-slate-100" />)}</div>
        <div className="h-[40vh] animate-pulse rounded-[1.5rem] bg-slate-100" />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-3" data-testid="crm-whatsapp">
      <header className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--pp-text)]">CRM do WhatsApp</h2>
          <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Quem fala com a loja, em que ponto está e quem abordar para virar cliente.</p>
        </div>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0" aria-label="Resumo">
          <Indicador rotulo="Contatos" valor={resumo.total} ativo={etapa === "todas" && !soAbordar} onClick={() => { setEtapa("todas"); setSoAbordar(false); }} />
          <Indicador rotulo="Leads (ainda não pediram)" valor={resumo.leads} />
          <Indicador rotulo="Clientes" valor={resumo.clientes} tom="verde" detalhe={brl(ETAPAS.filter((e) => e.grupo === "cliente").reduce((s, e) => s + resumo.receita[e.id], 0))} />
          <Indicador rotulo="Conversão lead → cliente" valor={pct(resumo.conversao)} />
          <Indicador rotulo="Para abordar" valor={nAbordar} tom={nAbordar ? "alerta" : "neutro"} ativo={soAbordar} onClick={() => { setSoAbordar((v) => !v); setEtapa("todas"); }} />
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Etapas do funil">
        <button type="button" role="tab" aria-selected={etapa === "todas" && !soAbordar} onClick={() => { setEtapa("todas"); setSoAbordar(false); }}
          className={`inline-flex min-h-[44px] items-center rounded-full px-3 text-[11.5px] font-semibold lg:min-h-[32px] ${etapa === "todas" && !soAbordar ? "bg-[#012E46] text-white" : "border border-[var(--pp-border)] text-[var(--pp-text-body)]"}`}>Todos ({resumo.total})</button>
        {ETAPAS.map((e) => (
          <button key={e.id} type="button" role="tab" aria-selected={etapa === e.id} title={e.dica} onClick={() => { setEtapa(e.id); setSoAbordar(false); }}
            className={`inline-flex min-h-[44px] items-center rounded-full px-3 text-[11.5px] font-semibold lg:min-h-[32px] ${etapa === e.id ? "bg-[#012E46] text-white" : "border border-[var(--pp-border)] text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]"}`}>
            {e.rotulo} ({resumo.porEtapa[e.id]})
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, telefone ou etiqueta" aria-label="Buscar contato" type="search" className={`${campo} sm:max-w-xs`} />
        {todasTags.length > 0 && (
          <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filtrar por etiqueta" className={`${campo} sm:max-w-[12rem]`}>
            <option value="">Todas as etiquetas</option>
            {todasTags.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
      </div>

      <div className="grid min-h-[320px] grid-cols-1 overflow-hidden rounded-[1.5rem] border border-[var(--pp-border)] bg-white xl:grid-cols-[1fr_380px]">
        <ul className="max-h-[70vh] divide-y divide-[var(--pp-border)] overflow-y-auto" aria-label="Contatos">
          {lista.length === 0 && (
            <li className="p-8 text-center">
              <p className="text-sm font-semibold text-[var(--pp-text)]">{contatos.length === 0 ? "Nenhum contato ainda" : "Nada neste filtro"}</p>
              <p className="mt-1 text-xs text-[var(--pp-text-muted)]">{contatos.length === 0 ? "Quando clientes falarem com o WhatsApp da loja ou fizerem pedidos, eles aparecem aqui." : "Troque a etapa, a busca ou a etiqueta."}</p>
            </li>
          )}
          {lista.map((c) => (
            <li key={c.telefone}>
              <button type="button" onClick={() => setSelTel(c.telefone)} aria-current={c.telefone === selTel ? "true" : undefined}
                className={`flex min-h-[44px] w-full items-start justify-between gap-3 px-3 py-3 text-left hover:bg-[rgba(1,46,70,0.03)] ${c.telefone === selTel ? "bg-[rgba(1,46,70,0.06)]" : ""}`}>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-[var(--pp-text)]">{nomeDoContato(c) || formatarNumeroWhats(telefoneWhats(c.telefone))}</span>
                    <SeloEtapa etapa={c.etapa} />
                    {c.nao_contatar && <span className="rounded-full bg-[rgba(200,30,74,0.1)] px-2 py-0.5 text-[10.5px] font-semibold text-[#C81E4A]">Não contatar</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-[var(--pp-text-muted)]">
                    {formatarNumeroWhats(telefoneWhats(c.telefone))}
                    {c.pedidos_qtd > 0 ? ` · ${c.pedidos_qtd} pedido(s) · ${brl(c.pedidos_total)}` : ""}
                    {c.ultima_msg_em ? ` · msg ${haQuanto(c.ultima_msg_em)}` : ""}
                  </span>
                  {c.abordar && <span className="mt-1 block text-[11px] font-semibold text-[#8A4A10]">👉 {c.abordar.motivo}</span>}
                  {(c.tags || []).length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">{c.tags.map((t) => <span key={t} className="rounded-full bg-[rgba(1,46,70,0.06)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--pp-text-body)]">{t}</span>)}</span>
                  )}
                </span>
                <span className="shrink-0 text-[11px] font-semibold text-[#012E46]">{ehLead(c.etapa) ? "Lead" : ""}</span>
              </button>
            </li>
          ))}
        </ul>

        <aside className="hidden max-h-[70vh] overflow-y-auto border-l border-[var(--pp-border)] xl:block" aria-label="Contato selecionado">
          {sel
            ? <PainelContato key={sel.telefone} c={sel} loja={nomeLoja || "nossa loja"} linkCardapio={linkCardapio} api={api} lojaId={lojaId} onSalvo={aoSalvar} onFechar={() => setSelTel(null)} onAbrirAtendimento={onAbrirAtendimento} />
            : <p className="p-6 text-center text-xs text-[var(--pp-text-muted)]">Escolha um contato para classificar, anotar e conversar.</p>}
        </aside>
      </div>

      {sel && (
        <div className="fixed inset-0 z-[80] flex justify-end xl:hidden" role="dialog" aria-modal="true" aria-label="Contato">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label="Fechar" onClick={() => setSelTel(null)} />
          <div className="relative h-full w-full max-w-sm overflow-y-auto bg-white shadow-2xl" style={{ paddingTop: "env(safe-area-inset-top)" }}>
            <PainelContato key={sel.telefone} c={sel} loja={nomeLoja || "nossa loja"} linkCardapio={linkCardapio} api={api} lojaId={lojaId} onSalvo={aoSalvar} onFechar={() => setSelTel(null)} onAbrirAtendimento={onAbrirAtendimento} />
          </div>
        </div>
      )}
    </main>
  );
}

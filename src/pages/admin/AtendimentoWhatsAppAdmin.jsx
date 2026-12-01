import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  whatsappAutomaticoApi, formatarNumeroWhats, ROTULO_ORIGEM, pedidosDaConversa, atendenteAssumiu,
} from "../../lib/whatsappAutomatico";

// Atendimento WhatsApp — caixa de entrada do WhatsApp da loja dentro do Pedido
// Prime: conversas, resposta pelo painel (sai pelo número da loja), robô x
// atendente por conversa, respostas rápidas e os pedidos do cliente com o
// botão de reenviar o aviso de status. Toda escrita passa pela Edge Function
// whatsapp-evolution; a leitura usa a RLS da 239 (gestor da loja).
// `api` é injetável (preview/testes).

const STATUS_PEDIDO = {
  received: "Recebido", preparing: "Em preparo", ready: "Pronto", delivered: "Entregue", cancelled: "Cancelado",
  pendente: "Recebido", preparando: "Em preparo", finalizado: "Pronto", entregue: "Entregue", cancelado: "Cancelado",
};
const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const totalPedido = (p) => (p?.items || p?.itens || []).reduce((s, i) => s + (Number(i?.price) || 0) * (Number(i?.quantity) || 0), 0);
const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
const quando = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  const hoje = new Date();
  return d.toDateString() === hoje.toDateString() ? hora(iso) : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};
const nomeDe = (c) => c?.nome_preferido || c?.nome || formatarNumeroWhats(c?.telefone) || "Cliente";
const iniciais = (c) => nomeDe(c).replace(/[^A-Za-zÀ-ÿ0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";

const btnPetroleo = "inline-flex items-center justify-center gap-2 rounded-xl bg-[#012E46] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#023a58] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const btnClaro = "inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[12px] font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";

function Bolha({ m }) {
  const entrada = m.direcao === "entrada";
  const cor = entrada
    ? "bg-white border border-[var(--pp-border)] text-[var(--pp-text)]"
    : m.origem === "atendente" ? "bg-[#012E46] text-white"
    : "bg-[#E8F1F5] text-[var(--pp-text)]";
  if (m.origem === "sistema") {
    return <p className="mx-auto my-1 max-w-[85%] rounded-full bg-[rgba(1,46,70,0.06)] px-3 py-1 text-center text-[11px] text-[var(--pp-text-muted)]">{m.texto}</p>;
  }
  return (
    <div className={`flex ${entrada ? "justify-start" : "justify-end"}`}>
      <div className={`max-w-[80%] rounded-2xl px-3 py-2 shadow-[0_1px_1px_rgba(1,46,70,0.05)] ${cor}`}>
        {!entrada && <p className={`mb-0.5 text-[10px] font-semibold ${m.origem === "atendente" ? "text-white/70" : "text-[var(--pp-text-muted)]"}`}>{ROTULO_ORIGEM[m.origem] || m.origem}{m.pedido_id ? ` · pedido ${m.pedido_id}` : ""}</p>}
        <p className="whitespace-pre-line break-words text-[13px] leading-5">{m.texto}</p>
        <p className={`mt-0.5 text-right text-[10px] ${m.origem === "atendente" && !entrada ? "text-white/60" : "text-[var(--pp-text-muted)]"}`}>{hora(m.criado_em)}</p>
      </div>
    </div>
  );
}

export default function AtendimentoWhatsAppAdmin({ lojaId, pedidos = [], api = whatsappAutomaticoApi, intervaloMs = 5000, onIrConfiguracao }) {
  const [cfg, setCfg] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [conversas, setConversas] = useState([]);
  const [selId, setSelId] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState(null);
  const [nova, setNova] = useState(null); // { numero, nome }
  const [soEquipe, setSoEquipe] = useState(false); // filtro "Precisam da equipe"
  const fimRef = useRef(null);
  const vivo = useRef(true);

  const sel = conversas.find((c) => c.id === selId) || null;

  const recarregarConversas = useCallback(async () => {
    const lista = await api.conversas(lojaId);
    if (!vivo.current) return;
    const proprio = String(cfg?.numero_conectado || "");
    setConversas(lista.filter((c) => !proprio || c.telefone !== proprio));
  }, [api, lojaId, cfg?.numero_conectado]);

  useEffect(() => {
    vivo.current = true;
    api.status(lojaId)
      .then((r) => { if (vivo.current) setCfg(r?.config || null); })
      .catch((e) => { if (vivo.current) setAviso({ tipo: "erro", texto: e.message }); })
      .finally(() => { if (vivo.current) setCarregando(false); });
    return () => { vivo.current = false; };
  }, [api, lojaId]);

  // Lista e conversa aberta se atualizam sozinhas (só com a aba visível).
  useEffect(() => {
    if (!cfg) return undefined;
    let ativo = true;
    const tick = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        await recarregarConversas();
        if (selId && ativo) { const m = await api.mensagensDaConversa(selId); if (ativo && vivo.current) setMensagens(m); }
      } catch { /* próxima volta tenta de novo */ }
    };
    tick();
    const t = setInterval(tick, intervaloMs);
    return () => { ativo = false; clearInterval(t); };
  }, [cfg, selId, recarregarConversas, api, intervaloMs]);

  useEffect(() => { fimRef.current?.scrollIntoView?.({ block: "end" }); }, [mensagens.length, selId]);

  async function abrir(c) {
    setSelId(c.id); setNova(null); setMensagens([]); setTexto(""); setAviso(null);
    try {
      const m = await api.mensagensDaConversa(c.id);
      if (vivo.current) setMensagens(m);
      if (c.nao_lidas > 0) {
        await api.marcarLida(lojaId, c.id);
        if (vivo.current) setConversas((cs) => cs.map((x) => (x.id === c.id ? { ...x, nao_lidas: 0 } : x)));
      }
    } catch (e) { setAviso({ tipo: "erro", texto: e.message }); }
  }

  async function executar(nome, fn, ok) {
    setOcupado(nome); setAviso(null);
    try { await fn(); if (ok) setAviso({ tipo: "ok", texto: ok }); await recarregarConversas(); }
    catch (e) { setAviso({ tipo: "erro", texto: e.message || "Não foi possível concluir." }); }
    finally { if (vivo.current) setOcupado(""); }
  }

  async function enviarTexto() {
    const t = texto.trim();
    if (!t) return;
    await executar("enviar", async () => {
      const r = await api.enviar(lojaId, nova ? { numero: nova.numero, nome: nova.nome, texto: t } : { conversaId: sel.id, texto: t });
      setTexto("");
      if (nova && r?.conversa_id) { setNova(null); setSelId(r.conversa_id); }
      const id = nova ? r?.conversa_id : sel.id;
      if (id) setMensagens(await api.mensagensDaConversa(id));
    });
  }

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const base = soEquipe ? conversas.filter((c) => c.precisa_equipe) : conversas;
    if (!q) return base;
    const dig = q.replace(/\D/g, "");
    return base.filter((c) => String(c.nome_preferido || c.nome || "").toLowerCase().includes(q) || (dig && String(c.telefone || "").includes(dig)));
  }, [conversas, busca, soEquipe]);
  const totalEquipe = conversas.filter((c) => c.precisa_equipe).length;
  const totalNaoLidas = conversas.reduce((s, c) => s + (Number(c.nao_lidas) || 0), 0);
  const pedidosCliente = useMemo(() => pedidosDaConversa(sel, pedidos), [sel, pedidos]);
  const assumiu = atendenteAssumiu(sel);
  const respostas = Array.isArray(cfg?.respostas_rapidas) ? cfg.respostas_rapidas : [];
  const podeEscrever = Boolean(sel || nova);

  if (!lojaId) return null;
  if (carregando) return <p className="p-6 text-sm text-[var(--pp-text-muted)]">Carregando atendimento…</p>;

  if (!cfg || cfg.status !== "conectado") {
    return (
      <main className="mx-auto max-w-xl rounded-[2rem] border border-[var(--pp-border)] bg-white p-6 text-center" data-testid="atendimento-whatsapp">
        <p className="text-3xl">💬</p>
        <h2 className="mt-2 text-lg font-semibold text-[var(--pp-text)]">Conecte o WhatsApp da loja</h2>
        <p className="mt-1 text-sm text-[var(--pp-text-muted)]">O atendimento usa o WhatsApp comercial da empresa. Conecte o número pelo QR Code em Cardápio Externo → WhatsApp.</p>
        {onIrConfiguracao && <button type="button" className={`${btnPetroleo} mt-4`} onClick={onIrConfiguracao}>Conectar WhatsApp</button>}
        {aviso && <p role="alert" className="mt-3 text-xs font-semibold text-[#C81E4A]">⚠ {aviso.texto}</p>}
      </main>
    );
  }

  return (
    <main className="space-y-3" data-testid="atendimento-whatsapp">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[var(--pp-text)]">💬 Atendimento WhatsApp</h2>
          <p className="text-xs text-[var(--pp-text-muted)]">Conversas do WhatsApp da loja ({formatarNumeroWhats(cfg.numero_conectado)}). Responder por aqui pausa o robô naquela conversa.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={btnClaro} onClick={() => { setNova({ numero: "", nome: "" }); setSelId(null); setMensagens([]); }}>＋ Nova conversa</button>
          {onIrConfiguracao && <button type="button" className={btnClaro} onClick={onIrConfiguracao}>⚙ Robô e mensagens</button>}
        </div>
      </div>

      <div className="grid min-h-[560px] overflow-hidden rounded-[1.5rem] border border-[var(--pp-border)] bg-white md:grid-cols-[300px_1fr] xl:grid-cols-[300px_1fr_260px]">
        {/* Lista de conversas */}
        <section className={`flex min-h-0 flex-col border-r border-[var(--pp-border)] ${sel || nova ? "hidden md:flex" : "flex"}`} aria-label="Conversas">
          <div className="border-b border-[var(--pp-border)] p-3">
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome ou telefone" aria-label="Buscar conversa"
              className="w-full rounded-xl border border-[var(--pp-border)] px-3 py-2 text-sm outline-none focus:border-[#012E46]" />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {totalNaoLidas > 0 && <p className="text-[11px] font-semibold text-[#012E46]">{totalNaoLidas} mensagem(ns) não lida(s)</p>}
              {totalEquipe > 0 && (
                <button type="button" onClick={() => setSoEquipe((v) => !v)} aria-pressed={soEquipe}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${soEquipe ? "bg-[#012E46] text-white" : "border border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.1)] text-[#8A4A10]"}`}>
                  ⚠ Precisam da equipe ({totalEquipe})
                </button>
              )}
            </div>
          </div>
          <ul className="flex-1 divide-y divide-[var(--pp-border)] overflow-y-auto">
            {filtradas.length === 0 && <li className="p-4 text-center text-xs text-[var(--pp-text-muted)]">Nenhuma conversa ainda. Quando um cliente mandar mensagem, ela aparece aqui.</li>}
            {filtradas.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => abrir(c)} className={`flex w-full items-start gap-3 px-3 py-3 text-left transition hover:bg-[rgba(1,46,70,0.03)] ${c.id === selId ? "bg-[rgba(1,46,70,0.06)]" : ""}`}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#012E46] text-xs font-semibold text-white">{iniciais(c)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-[var(--pp-text)]">{nomeDe(c)}</span>
                      <span className="shrink-0 text-[10px] text-[var(--pp-text-muted)]">{quando(c.ultima_msg_em)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-[var(--pp-text-muted)]">{c.ultima_direcao === "saida" ? "Você: " : ""}{c.ultima_previa || "—"}</span>
                      {c.nao_lidas > 0 && <span className="shrink-0 rounded-full bg-[#5E8C31] px-1.5 text-[10px] font-semibold text-white">{c.nao_lidas}</span>}
                    </span>
                    <span className="mt-0.5 flex flex-wrap gap-1.5">
                      <span className={`text-[10px] font-semibold ${atendenteAssumiu(c) ? "text-[#8A4A10]" : "text-[#3F6420]"}`}>{atendenteAssumiu(c) ? "👤 Atendente" : "🤖 Robô"}</span>
                      {c.precisa_equipe && <span className="rounded-full bg-[rgba(243,133,37,0.15)] px-1.5 text-[10px] font-semibold text-[#8A4A10]">⚠ Precisa da equipe</span>}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* Conversa */}
        <section className={`flex min-h-0 flex-col ${sel || nova ? "flex" : "hidden md:flex"}`} aria-label="Conversa">
          {!podeEscrever ? (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-[var(--pp-text-muted)]">Escolha uma conversa para ver as mensagens e responder.</div>
          ) : (
            <>
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pp-border)] px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <button type="button" className="md:hidden rounded-lg px-2 py-1 text-sm" onClick={() => { setSelId(null); setNova(null); }} aria-label="Voltar para conversas">←</button>
                  {nova ? (
                    <div className="flex flex-wrap gap-2">
                      <input value={nova.numero} onChange={(e) => setNova((n) => ({ ...n, numero: e.target.value.replace(/\D/g, "").slice(0, 13) }))} placeholder="DDD + número" inputMode="numeric" aria-label="Número do cliente"
                        className="w-40 rounded-xl border border-[var(--pp-border)] px-3 py-1.5 text-sm outline-none focus:border-[#012E46]" />
                      <input value={nova.nome} onChange={(e) => setNova((n) => ({ ...n, nome: e.target.value.slice(0, 80) }))} placeholder="Nome (opcional)" aria-label="Nome do cliente"
                        className="w-40 rounded-xl border border-[var(--pp-border)] px-3 py-1.5 text-sm outline-none focus:border-[#012E46]" />
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{nomeDe(sel)}</p>
                      <p className="text-[11px] text-[var(--pp-text-muted)]">{formatarNumeroWhats(sel.telefone)} · {assumiu ? `atendente até ${hora(sel.humano_ate)}` : "robô respondendo"}</p>
                      {sel.precisa_equipe && <p className="mt-0.5 text-[11px] font-semibold text-[#8A4A10]">⚠ Precisa da equipe{sel.precisa_equipe_motivo ? `: ${sel.precisa_equipe_motivo}` : ""} — responda por aqui para concluir.</p>}
                    </div>
                  )}
                </div>
                {sel && (assumiu
                  ? <button type="button" className={btnClaro} disabled={!!ocupado} onClick={() => executar("devolver", () => api.devolver(lojaId, sel.id), "O robô voltou a responder esta conversa.")}>🤖 Devolver ao robô</button>
                  : <button type="button" className={btnClaro} disabled={!!ocupado} onClick={() => executar("assumir", () => api.assumir(lojaId, sel.id), "Você assumiu a conversa: o robô fica em silêncio.")}>👤 Assumir conversa</button>)}
              </header>

              <div className="flex-1 space-y-2 overflow-y-auto bg-[#F4F7F9] p-3" aria-live="polite">
                {nova && <p className="text-center text-xs text-[var(--pp-text-muted)]">Nova conversa: use só com clientes que pediram contato. Mensagens em massa podem bloquear o número.</p>}
                {mensagens.map((m) => <Bolha key={m.id} m={m} />)}
                <div ref={fimRef} />
              </div>

              {respostas.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto border-t border-[var(--pp-border)] px-3 py-2" aria-label="Respostas rápidas">
                  {respostas.map((r, i) => (
                    <button key={`${r.titulo}-${i}`} type="button" title={r.texto} onClick={() => setTexto((t) => (t ? `${t}\n${r.texto}` : r.texto))}
                      className="shrink-0 rounded-full border border-[var(--pp-border)] bg-white px-3 py-1 text-[11px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.04)]">⚡ {r.titulo}</button>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-2 border-t border-[var(--pp-border)] p-3">
                <textarea value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 4000))} rows={2} placeholder="Escreva a resposta…" aria-label="Mensagem"
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviarTexto(); } }}
                  className="min-h-[44px] flex-1 resize-none rounded-2xl border border-[var(--pp-border)] px-3 py-2 text-sm outline-none focus:border-[#012E46]" />
                <button type="button" className={btnPetroleo} disabled={!texto.trim() || !!ocupado || (nova && nova.numero.length < 10)} onClick={enviarTexto}>
                  {ocupado === "enviar" ? "Enviando…" : "Enviar"}
                </button>
              </div>
            </>
          )}
          {aviso && (
            <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`mx-3 mb-3 rounded-xl px-3 py-2 text-xs font-semibold ${aviso.tipo === "erro" ? "bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}>
              {aviso.tipo === "erro" ? "⚠ " : "✓ "}{aviso.texto}
            </p>
          )}
        </section>

        {/* Pedidos do cliente */}
        <aside className="hidden flex-col border-l border-[var(--pp-border)] xl:flex" aria-label="Pedidos do cliente">
          <p className="border-b border-[var(--pp-border)] px-3 py-2.5 text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Pedidos do cliente</p>
          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {!sel && <p className="text-xs text-[var(--pp-text-muted)]">Abra uma conversa para ver os pedidos deste número.</p>}
            {sel && pedidosCliente.length === 0 && <p className="text-xs text-[var(--pp-text-muted)]">Nenhum pedido recente com este telefone.</p>}
            {pedidosCliente.map((p) => (
              <div key={p.id} className="rounded-xl border border-[var(--pp-border)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--pp-text)]">Pedido {p.id}</p>
                  <span className="rounded-full bg-[rgba(1,46,70,0.06)] px-2 py-0.5 text-[10px] font-semibold text-[#012E46]">{STATUS_PEDIDO[p.status] || p.status}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">{String(p.table || p.mesa || "").replace(/^Externo\s*·\s*/i, "")} · {brl(totalPedido(p))}</p>
                <button type="button" className={`${btnClaro} mt-2 w-full`} disabled={!!ocupado}
                  onClick={() => executar(`status-${p.id}`, async () => { await api.enviarStatus(lojaId, p.id); if (sel) setMensagens(await api.mensagensDaConversa(sel.id)); }, "Status do pedido enviado ao cliente.")}>
                  📣 Enviar status atual
                </button>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </main>
  );
}

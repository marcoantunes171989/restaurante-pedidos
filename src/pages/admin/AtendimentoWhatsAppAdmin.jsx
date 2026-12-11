import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { rotuloNumeroPedido } from "../../lib/numeroPedido";
import {
  whatsappAutomaticoApi, formatarNumeroWhats, ROTULO_ORIGEM, pedidosDaConversa, atendenteAssumiu,
} from "../../lib/whatsappAutomatico";
import { origemDoCliente } from "../../lib/origemClienteWhatsapp";
import { esperaEmMinutos, foraDaMeta, textoEspera } from "../../lib/alertaEspera";
import NotasInternas from "../../components/admin/NotasInternas";

// ════════════════════════════════════════════════════════════
//  Atendimento WhatsApp (menu lateral → WhatsApp → Atendimento)
//  Caixa de entrada do WhatsApp da loja, responsiva:
//    • celular  — uma coluna por vez (lista → conversa → dados do cliente);
//    • tablet   — lista + conversa; dados do cliente em painel lateral;
//    • computador — lista + conversa + dados do cliente lado a lado.
//  Toda escrita passa pela Edge Function whatsapp-evolution; a leitura usa a
//  RLS da 239 (gestor da loja). `api` é injetável (prévia/testes).
// ════════════════════════════════════════════════════════════

const STATUS_PEDIDO = {
  received: ["Recebido", "bg-[rgba(1,46,70,0.08)] text-[#012E46]"], pendente: ["Recebido", "bg-[rgba(1,46,70,0.08)] text-[#012E46]"],
  preparing: ["Em preparo", "bg-[rgba(243,133,37,0.15)] text-[var(--pp-laranja)]"], preparando: ["Em preparo", "bg-[rgba(243,133,37,0.15)] text-[var(--pp-laranja)]"],
  ready: ["Pronto", "bg-[rgba(94,140,49,0.15)] text-[#3F6420]"], finalizado: ["Pronto", "bg-[rgba(94,140,49,0.15)] text-[#3F6420]"],
  delivered: ["Entregue", "bg-[rgba(94,140,49,0.15)] text-[#3F6420]"], entregue: ["Entregue", "bg-[rgba(94,140,49,0.15)] text-[#3F6420]"],
  cancelled: ["Cancelado", "bg-[rgba(200,30,74,0.1)] text-[#C81E4A]"], cancelado: ["Cancelado", "bg-[rgba(200,30,74,0.1)] text-[#C81E4A]"],
};
const FILTROS = [
  { id: "todas", rotulo: "Todas" },
  { id: "naoLidas", rotulo: "Não lidas" },
  { id: "equipe", rotulo: "Precisam da equipe" },
  { id: "atendente", rotulo: "Com atendente" },
  { id: "foraMeta", rotulo: "Fora da meta" },
];
const CORES_AVATAR = ["#012E46", "#5E8C31", "#F38525", "#3B5B7A", "#7A3B69", "#2F6F6A"];

const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const totalPedido = (p) => (p?.items || p?.itens || []).reduce((s, i) => s + (Number(i?.price) || 0) * (Number(i?.quantity) || 0), 0);
const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
const mesmoDia = (a, b) => a.toDateString() === b.toDateString();
const quando = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  const hoje = new Date();
  const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  if (mesmoDia(d, hoje)) return hora(iso);
  if (mesmoDia(d, ontem)) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};
const rotuloDia = (iso) => {
  const d = new Date(iso);
  const hoje = new Date();
  const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  if (mesmoDia(d, hoje)) return "Hoje";
  if (mesmoDia(d, ontem)) return "Ontem";
  return d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
};
const nomeDe = (c) => c?.nome_preferido || c?.nome || formatarNumeroWhats(c?.telefone) || "Cliente";
const iniciais = (c) => nomeDe(c).replace(/[^A-Za-zÀ-ÿ0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";
const corAvatar = (c) => CORES_AVATAR[Math.abs(Number(c?.id) || 0) % CORES_AVATAR.length];

// Áreas de toque: 44 px no celular/tablet (dedo), 40 px no computador (mouse).
const btnPetroleo = "inline-flex min-h-[44px] lg:min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#012E46] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[#023a58] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const btnClaro = "inline-flex min-h-[44px] lg:min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[12.5px] font-semibold text-[var(--pp-text-body)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const btnIcone = "inline-flex h-11 w-11 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)]";

function Avatar({ c, tamanho = "h-10 w-10 text-xs" }) {
  return <span className={`flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${tamanho}`} style={{ background: corAvatar(c) }} aria-hidden="true">{iniciais(c)}</span>;
}

function Bolha({ m }) {
  const entrada = m.direcao === "entrada";
  if (m.origem === "sistema") {
    return <p className="mx-auto my-1 max-w-[90%] rounded-full bg-[rgba(1,46,70,0.06)] px-3 py-1 text-center text-[11px] text-[var(--pp-text-muted)]">{m.texto}</p>;
  }
  const atendente = !entrada && m.origem === "atendente";
  const cor = entrada ? "bg-white border border-[var(--pp-border)] text-[var(--pp-text)] rounded-tl-sm"
    : atendente ? "bg-[#012E46] text-white rounded-tr-sm"
    : "bg-[#E3EEF3] text-[var(--pp-text)] rounded-tr-sm";
  return (
    <div className={`flex ${entrada ? "justify-start" : "justify-end"}`}>
      <div className={`max-w-[85%] rounded-2xl px-3 py-2 shadow-[0_1px_1px_rgba(1,46,70,0.05)] sm:max-w-[75%] ${cor}`}>
        {!entrada && <p className={`mb-0.5 text-[10px] font-semibold ${atendente ? "text-white/70" : "text-[var(--pp-text-muted)]"}`}>{ROTULO_ORIGEM[m.origem] || m.origem}{m.pedido_id ? ` · pedido ${m.pedido_id}` : ""}</p>}
        <p className="whitespace-pre-line break-words text-[13.5px] leading-[1.45]">{m.texto}</p>
        <p className={`mt-0.5 text-right text-[10px] ${atendente ? "text-white/60" : "text-[var(--pp-text-muted)]"}`}>{hora(m.criado_em)}</p>
      </div>
    </div>
  );
}

// Indicador do topo (contador clicável que vira filtro). Números no padrão do admin (20px).
function Indicador({ rotulo, valor, detalhe, tom = "neutro", ativo = false, onClick }) {
  const cores = {
    neutro: "border-[var(--pp-border)] bg-white shadow-[0_1px_2px_rgba(1,46,70,0.05)]",
    verde: "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.06)]",
    alerta: "border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.07)]",
  }[tom];
  const Tag = onClick ? "button" : "div";
  return (
    <Tag {...(onClick ? { type: "button", onClick, "aria-pressed": ativo } : {})}
      className={`min-h-[44px] min-w-[9.5rem] shrink-0 rounded-2xl border px-3.5 py-2.5 text-left transition sm:min-w-0 ${cores} ${onClick ? "hover:shadow-[0_2px_10px_-4px_rgba(1,46,70,0.25)]" : ""} ${ativo ? "ring-2 ring-[#012E46]/70" : ""}`}>
      <span className="block text-[11px] font-semibold text-[var(--pp-text-muted)]">{rotulo}</span>
      <span className="mt-0.5 flex items-baseline gap-1.5">
        <span className="text-[20px] font-semibold leading-none tabular-nums text-[var(--pp-text)]">{valor}</span>
        {detalhe && <span className="truncate text-[11px] font-medium text-[var(--pp-text-muted)]">{detalhe}</span>}
      </span>
    </Tag>
  );
}

function Vazio({ icone, titulo, texto }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[rgba(1,46,70,0.06)] text-2xl" aria-hidden="true">{icone}</span>
      <p className="text-sm font-semibold text-[var(--pp-text)]">{titulo}</p>
      {texto && <p className="max-w-[16rem] text-xs leading-5 text-[var(--pp-text-muted)]">{texto}</p>}
    </div>
  );
}

// Situação do link do cardápio enviado na conversa (migration 249).
function situacaoCardapio(c) {
  const enviado = c?.link_enviado_em ? new Date(c.link_enviado_em) : null;
  const aberto = c?.link_aberto_em ? new Date(c.link_aberto_em) : null;
  const dt = (d) => d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  if (aberto && (!enviado || aberto >= enviado)) return { texto: `Abriu o cardápio em ${dt(aberto)}`, tom: "text-[#3F6420] bg-[rgba(94,140,49,0.1)]", icone: "👀" };
  if (enviado) return { texto: `Recebeu o link em ${dt(enviado)} e ainda não abriu`, tom: "text-[var(--pp-laranja)] bg-[rgba(243,133,37,0.1)]", icone: "🔗" };
  return { texto: "Ainda não recebeu o link do cardápio", tom: "text-[var(--pp-text-muted)] bg-[rgba(1,46,70,0.05)]", icone: "📋" };
}

// "De onde o cliente está falando" (migration 251) — só aparece se o super admin
// liberou a loja. Mostra apenas o que o WhatsApp realmente informa.
function OrigemCliente({ origem }) {
  const [ajuda, setAjuda] = useState(false);
  if (!origem) return null;
  const { aparelho, regiao, localizacao } = origem;
  const linha = "flex items-start gap-2.5 py-2";
  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-3 shadow-[0_1px_2px_rgba(1,46,70,0.05)]" aria-label="De onde o cliente fala" data-testid="origem-cliente">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">De onde fala</p>
        <button type="button" onClick={() => setAjuda((v) => !v)} aria-expanded={ajuda}
          className="-mr-1 inline-flex min-h-[44px] items-center px-1 text-[11px] font-semibold text-[#012E46] underline-offset-2 hover:underline lg:min-h-0">
          {ajuda ? "Fechar" : "O que dá para saber?"}
        </button>
      </div>
      <div className="divide-y divide-[var(--pp-border)]">
        <div className={linha}>
          <span aria-hidden="true" className="text-base leading-5">{aparelho?.icone || "❔"}</span>
          <p className="min-w-0 text-xs leading-5 text-[var(--pp-text-body)]">
            <b className="font-semibold text-[var(--pp-text)]">{aparelho?.rotulo || "Ainda sem mensagem do cliente"}</b>
            {aparelho && <span className="block text-[11px] text-[var(--pp-text-muted)]">{aparelho.detalhe}{aparelho.em ? ` · última mensagem às ${hora(aparelho.em)}` : ""}</span>}
          </p>
        </div>
        <div className={linha}>
          <span aria-hidden="true" className="text-base leading-5">🗺️</span>
          <p className="min-w-0 text-xs leading-5 text-[var(--pp-text-body)]">
            <b className="font-semibold text-[var(--pp-text)]">{regiao ? `${regiao.regiao} · ${regiao.uf}` : "Região não identificada"}</b>
            <span className="block text-[11px] text-[var(--pp-text-muted)]">{regiao ? `Pelo DDD ${regiao.ddd} do número (onde a linha foi registrada)` : "Número de fora do Brasil ou DDD não reconhecido"}</span>
          </p>
        </div>
        <div className={linha}>
          <span aria-hidden="true" className="text-base leading-5">📍</span>
          {localizacao ? (
            <p className="min-w-0 text-xs leading-5 text-[var(--pp-text-body)]">
              <b className="font-semibold text-[var(--pp-text)]">{localizacao.nome || "Localização compartilhada"}</b>
              {localizacao.endereco && <span className="block break-words text-[11px] text-[var(--pp-text-muted)]">{localizacao.endereco}</span>}
              <a href={localizacao.mapa} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-[44px] items-center font-semibold text-[#012E46] underline lg:min-h-0">Abrir no mapa ↗</a>
            </p>
          ) : (
            <p className="min-w-0 text-xs leading-5 text-[var(--pp-text-muted)]">Localização exata só aparece se o cliente compartilhar no WhatsApp.</p>
          )}
        </div>
      </div>
      {ajuda && (
        <p className="mt-2 rounded-xl bg-[rgba(1,46,70,0.05)] px-3 py-2 text-[11px] leading-5 text-[var(--pp-text-body)]">
          O WhatsApp informa só o <b>tipo</b> de aparelho (iPhone, Android, Web ou computador). <b>Marca e modelo não são enviados.</b>{" "}
          A região vem do DDD e pode não ser onde a pessoa está agora. Uso exclusivo da equipe da loja para o atendimento (LGPD).
        </p>
      )}
    </section>
  );
}

function DadosCliente({ sel, pedidosCliente, ocupado, onEnviarStatus, onResolver, origem, lojaId, api, nomeUsuario }) {
  const [copiado, setCopiado] = useState(false);
  if (!sel) return <Vazio icone="👤" titulo="Dados do cliente" texto="Abra uma conversa para ver quem é, os pedidos recentes e se já olhou o cardápio." />;
  const cardapio = situacaoCardapio(sel);
  const copiar = () => { try { navigator.clipboard?.writeText(String(sel.telefone || "")); setCopiado(true); setTimeout(() => setCopiado(false), 1500); } catch { /* sem área de transferência */ } };
  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center gap-3">
        <Avatar c={sel} tamanho="h-12 w-12 text-sm" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{nomeDe(sel)}</p>
          <button type="button" onClick={copiar} className="inline-flex min-h-[44px] items-center text-left text-xs text-[var(--pp-text-muted)] underline-offset-2 hover:underline lg:min-h-0" title="Copiar telefone">
            {formatarNumeroWhats(sel.telefone)} {copiado ? "· copiado ✓" : "· copiar"}
          </button>
        </div>
      </div>
      {sel.nome_preferido && sel.nome && sel.nome !== sel.nome_preferido && (
        <p className="text-[11px] text-[var(--pp-text-muted)]">Prefere ser chamado(a) de <b>{sel.nome_preferido}</b> · nome no WhatsApp: {sel.nome}</p>
      )}
      <p className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[11.5px] font-medium leading-5 ${cardapio.tom}`} data-testid="situacao-cardapio">
        <span aria-hidden="true">{cardapio.icone}</span><span>{cardapio.texto}</span>
      </p>
      <OrigemCliente origem={origem} />
      {sel.precisa_equipe && (
        <div className="rounded-2xl border border-[rgba(243,133,37,0.35)] bg-[rgba(243,133,37,0.08)] p-3">
          <p className="text-xs font-semibold text-[var(--pp-laranja)]">⚠ Precisa da equipe</p>
          {sel.precisa_equipe_motivo && <p className="mt-0.5 text-xs leading-5 text-[var(--pp-text-body)]">{sel.precisa_equipe_motivo}</p>}
          <button type="button" className={`${btnClaro} mt-2 w-full`} disabled={!!ocupado} onClick={onResolver}>✓ Marcar como resolvido</button>
        </div>
      )}
      <NotasInternas key={sel.id} lojaId={lojaId} conversaId={sel.id} api={api} nomeUsuario={nomeUsuario} />
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Pedidos recentes</p>
        {pedidosCliente.length === 0 && <p className="rounded-2xl border border-dashed border-[var(--pp-border)] p-3 text-center text-xs text-[var(--pp-text-muted)]">Nenhum pedido recente com este telefone.</p>}
        <div className="space-y-2">
          {pedidosCliente.map((p) => {
            const [rot, cls] = STATUS_PEDIDO[p.status] || [p.status, "bg-[rgba(1,46,70,0.08)] text-[#012E46]"];
            return (
              <div key={p.id} className="rounded-2xl border border-[var(--pp-border)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-semibold text-[var(--pp-text)]">{rotuloNumeroPedido(p)}</p>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${cls}`}>{rot}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">{String(p.table || p.mesa || "").replace(/^Externo\s*·\s*/i, "")} · {brl(totalPedido(p))}</p>
                <button type="button" className={`${btnClaro} mt-2 w-full`} disabled={!!ocupado} onClick={() => onEnviarStatus(p)}>📣 Enviar status atual</button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function AtendimentoWhatsAppAdmin({ lojaId, pedidos = [], api = whatsappAutomaticoApi, intervaloMs = 5000, onIrConfiguracao, nomeUsuario = "" }) {
  const [cfg, setCfg] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [conversas, setConversas] = useState([]);
  const [listaCarregada, setListaCarregada] = useState(false);
  const [selId, setSelId] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todas");
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState(null);
  const [nova, setNova] = useState(null); // { numero, nome }
  const [painelCliente, setPainelCliente] = useState(false); // tablet/celular: dados do cliente em painel
  const [erroCarga, setErroCarga] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [exibirOrigem, setExibirOrigem] = useState(false); // liberado pelo super admin (migration 251)
  const [slaMin, setSlaMin] = useState(null); // meta de resposta da loja (migration 312); null = sem alerta
  const [agora, setAgora] = useState(() => new Date()); // relógio do alerta de espera
  const fimRef = useRef(null);
  const areaRef = useRef(null);
  const vivo = useRef(true);

  const sel = conversas.find((c) => c.id === selId) || null;

  const recarregarConversas = useCallback(async () => {
    const lista = await api.conversas(lojaId);
    if (!vivo.current) return;
    const proprio = String(cfg?.numero_conectado || "");
    setConversas(lista.filter((c) => !proprio || c.telefone !== proprio));
    setListaCarregada(true);
  }, [api, lojaId, cfg?.numero_conectado]);

  useEffect(() => {
    vivo.current = true;
    api.status(lojaId)
      .then((r) => { if (vivo.current) setCfg(r?.config || null); })
      .catch((e) => { if (vivo.current) setErroCarga(e?.message || "Não foi possível falar com o servidor do WhatsApp."); })
      .finally(() => { if (vivo.current) setCarregando(false); });
    // Sem a 251 ou sem a função na api (prévia/testes) = bloqueado.
    Promise.resolve(api.exibirOrigem?.(lojaId)).then((v) => { if (vivo.current) setExibirOrigem(v === true); }).catch(() => {});
    Promise.resolve(api.crmPassivoSla?.(lojaId)).then((r) => { if (vivo.current && r?.sla) setSlaMin(r.sla); }).catch(() => {});
    return () => { vivo.current = false; };
  }, [api, lojaId, tentativa]);

  // Lista e conversa aberta se atualizam sozinhas (só com a aba visível).
  // Antes só começava depois de `cfg` chegar — e `cfg` vem de api.status(),
  // que chama a Evolution API de verdade (rede externa, pode levar alguns
  // segundos). A lista de conversas (consulta local, rápida) não precisa
  // esperar isso: já carrega em paralelo, então quando o status finalmente
  // responder e a tela sair do "Carregando…", a lista já está pronta.
  useEffect(() => {
    let ativo = true;
    let primeira = true;
    const tick = async () => {
      // A primeira carga acontece sempre; depois, só atualiza com a aba visível.
      if (!primeira && document.visibilityState === "hidden") return;
      primeira = false;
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

  // Alerta ao vivo: o tempo de espera avança sozinho (a cada 30 s, só com a aba visível).
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState !== "hidden") setAgora(new Date()); }, 30000);
    return () => clearInterval(t);
  }, []);

  // Caixa de texto cresce com o conteúdo (até ~6 linhas).
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [texto]);

  async function abrir(c) {
    setSelId(c.id); setNova(null); setMensagens([]); setTexto(""); setAviso(null); setPainelCliente(false);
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

  const contagem = useMemo(() => ({
    todas: conversas.length,
    naoLidas: conversas.filter((c) => c.nao_lidas > 0).length,
    equipe: conversas.filter((c) => c.precisa_equipe).length,
    atendente: conversas.filter((c) => atendenteAssumiu(c)).length,
    foraMeta: slaMin ? conversas.filter((c) => foraDaMeta(c, slaMin, agora)).length : 0,
  }), [conversas, slaMin, agora]);
  const maisAntigaForaMeta = useMemo(() => (slaMin ? Math.max(0, ...conversas.filter((c) => foraDaMeta(c, slaMin, agora)).map((c) => esperaEmMinutos(c, agora))) : 0), [conversas, slaMin, agora]);
  const filtradas = useMemo(() => {
    const porFiltro = {
      todas: () => true, naoLidas: (c) => c.nao_lidas > 0, equipe: (c) => c.precisa_equipe, atendente: (c) => atendenteAssumiu(c), foraMeta: (c) => Boolean(slaMin) && foraDaMeta(c, slaMin, agora),
    }[filtro];
    const base = conversas.filter(porFiltro);
    const q = busca.trim().toLowerCase();
    if (!q) return base;
    const dig = q.replace(/\D/g, "");
    return base.filter((c) => String(c.nome_preferido || c.nome || "").toLowerCase().includes(q) || (dig && String(c.telefone || "").includes(dig)));
  }, [conversas, busca, filtro, slaMin, agora]);
  const totalNaoLidas = conversas.reduce((s, c) => s + (Number(c.nao_lidas) || 0), 0);
  // Indicadores do dia: conversas com movimento hoje e pedidos feitos pelo WhatsApp (origem, migration 247/248).
  const hojeTxt = new Date().toDateString();
  const conversasHoje = conversas.filter((c) => c.ultima_msg_em && new Date(c.ultima_msg_em).toDateString() === hojeTxt).length;
  const pedidosZapHoje = pedidos.filter((p) => p?.origem === "whatsapp" && p.createdAtISO && new Date(p.createdAtISO).toDateString() === hojeTxt
    && !["cancelled", "cancelado"].includes(p.status));
  const totalZapHoje = pedidosZapHoje.reduce((s, p) => s + totalPedido(p), 0);
  const pedidosCliente = useMemo(() => pedidosDaConversa(sel, pedidos), [sel, pedidos]);
  const origem = useMemo(() => origemDoCliente({ config: { exibir_origem_cliente: exibirOrigem }, conversa: sel, mensagens }), [exibirOrigem, sel, mensagens]);
  const assumiu = atendenteAssumiu(sel);
  const respostas = Array.isArray(cfg?.respostas_rapidas) ? cfg.respostas_rapidas : [];
  const podeEscrever = Boolean(sel || nova);
  const mensagensComDia = useMemo(() => {
    const out = [];
    let ultimoDia = "";
    for (const m of mensagens) {
      const dia = m.criado_em ? new Date(m.criado_em).toDateString() : "";
      if (dia && dia !== ultimoDia) { out.push({ separador: true, id: `dia-${dia}`, rotulo: rotuloDia(m.criado_em) }); ultimoDia = dia; }
      out.push(m);
    }
    return out;
  }, [mensagens]);

  const enviarStatus = (p) => executar(`status-${p.id}`, async () => { await api.enviarStatus(lojaId, p.id); if (sel) setMensagens(await api.mensagensDaConversa(sel.id)); }, "Status do pedido enviado ao cliente.");
  const resolver = () => executar("resolver", () => api.resolverEquipe(lojaId, sel.id), "Marcado como resolvido.");

  if (!lojaId) return null;
  // A lista de conversas (consulta local) carrega bem mais rápido que o
  // status do WhatsApp (api.status(), que fala com a Evolution API — rede
  // externa, alguns segundos). Antes a tela inteira ficava presa num
  // esqueleto de carregamento até o status voltar; agora o esqueleto some
  // assim que a lista chega, e a caixa de entrada já aparece — otimista,
  // assumindo conectado — com um selo "Verificando conexão…" no lugar do
  // "Conectado" enquanto `cfg` ainda não chegou. Erro/desconectado só são
  // decididos (e só então trocam a tela) depois que o status realmente
  // responde (`!carregando`).
  if (!listaCarregada) {
    return (
      <main className="flex flex-col gap-3" data-testid="atendimento-whatsapp" aria-busy="true">
        <span className="sr-only">Carregando atendimento…</span>
        <div className="h-6 w-48 animate-pulse rounded-lg bg-slate-100" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-slate-100" />)}</div>
        <div className="h-[50vh] animate-pulse rounded-[1.5rem] bg-slate-100" />
      </main>
    );
  }

  if (!carregando && erroCarga) {
    return (
      <main className="mx-auto max-w-xl rounded-[2rem] border border-[rgba(200,30,74,0.25)] bg-white p-6 text-center sm:p-8" data-testid="atendimento-whatsapp">
        <p className="text-4xl" aria-hidden="true">📡</p>
        <h2 className="mt-2 text-lg font-semibold text-[var(--pp-text)]">Não foi possível abrir o atendimento</h2>
        <p role="alert" className="mt-1 text-sm leading-6 text-[var(--pp-text-muted)]">{erroCarga}</p>
        <button type="button" className={`${btnPetroleo} mt-4`} onClick={() => { setErroCarga(""); setCarregando(true); setTentativa((n) => n + 1); }}>Tentar de novo</button>
      </main>
    );
  }

  if (!carregando && (!cfg || cfg.status !== "conectado")) {
    return (
      <main className="mx-auto max-w-xl rounded-[2rem] border border-[var(--pp-border)] bg-white p-6 text-center sm:p-8" data-testid="atendimento-whatsapp">
        <p className="text-4xl" aria-hidden="true">💬</p>
        <h2 className="mt-2 text-lg font-semibold text-[var(--pp-text)]">Conecte o WhatsApp da loja</h2>
        <p className="mt-1 text-sm leading-6 text-[var(--pp-text-muted)]">O atendimento usa o WhatsApp comercial da empresa. Conecte o número pelo QR Code em <b>WhatsApp → Configurações</b>.</p>
        {onIrConfiguracao && <button type="button" className={`${btnPetroleo} mt-4`} onClick={onIrConfiguracao}>Conectar WhatsApp</button>}
        {aviso && <p role="alert" className="mt-3 text-xs font-semibold text-[#C81E4A]">⚠ {aviso.texto}</p>}
      </main>
    );
  }

  return (
    <main className="flex h-[calc(100dvh-7.5rem)] min-h-[480px] flex-col gap-3" data-testid="atendimento-whatsapp">
      {/* Cabeçalho — no celular some com a conversa aberta (conversa em tela cheia) */}
      <header className={`space-y-3 ${podeEscrever ? "hidden md:block" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[var(--pp-text)]">Atendimento WhatsApp</h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--pp-text-muted)]">
              {cfg ? (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.1)] px-2 py-0.5 font-semibold text-[#3F6420]"><span className="h-1.5 w-1.5 rounded-full bg-[#5E8C31]" />Conectado</span>
                  <span className="font-medium text-[var(--pp-text-body)]">{formatarNumeroWhats(cfg.numero_conectado)}</span>
                  <span className="hidden sm:inline">· {cfg.ia_ativa ? "🤖 IA atendendo" : cfg.robo_ativo ? "🤖 Robô atendendo" : "Robô desligado"}</span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2 py-0.5 font-semibold text-[var(--pp-text-muted)]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--pp-text-muted)]" />Verificando conexão…</span>
              )}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" className={btnClaro} onClick={() => { setNova({ numero: "", nome: "" }); setSelId(null); setMensagens([]); }}>
              <span aria-hidden="true">＋</span><span className="hidden sm:inline">Nova conversa</span><span className="sm:hidden">Nova</span>
            </button>
            {onIrConfiguracao && <button type="button" className={btnClaro} onClick={onIrConfiguracao} aria-label="Configurações do WhatsApp" style={{ minWidth: 44 }}><span aria-hidden="true">⚙</span><span className="hidden sm:inline">Configurações</span></button>}
          </div>
        </div>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0" aria-label="Resumo do dia">
          <Indicador rotulo="Conversas hoje" valor={conversasHoje} ativo={filtro === "todas"} onClick={() => setFiltro("todas")} />
          <Indicador rotulo="Não lidas" valor={totalNaoLidas} detalhe={contagem.naoLidas ? `em ${contagem.naoLidas} conversa(s)` : ""} tom={totalNaoLidas ? "verde" : "neutro"}
            ativo={filtro === "naoLidas"} onClick={() => setFiltro("naoLidas")} />
          <Indicador rotulo="Precisam da equipe" valor={contagem.equipe} tom={contagem.equipe ? "alerta" : "neutro"} ativo={filtro === "equipe"} onClick={() => setFiltro("equipe")} />
          <Indicador rotulo="Pedidos pelo WhatsApp hoje" valor={pedidosZapHoje.length} detalhe={pedidosZapHoje.length ? brl(totalZapHoje) : ""} />
        </div>
      </header>

      {contagem.foraMeta > 0 && (
        <div role="alert" data-testid="alerta-espera" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[rgba(200,30,74,0.35)] bg-[rgba(200,30,74,0.06)] px-3.5 py-2.5">
          <p className="min-w-0 flex-1 text-xs font-semibold leading-5 text-[#C81E4A]">⏱ {contagem.foraMeta} conversa(s) esperando além da meta de {slaMin} min · a mais antiga há {textoEspera(maisAntigaForaMeta)}</p>
          <button type="button" className={btnClaro} onClick={() => setFiltro("foraMeta")}>Ver quem espera</button>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden rounded-[1.5rem] border border-[var(--pp-border)] bg-white md:grid-cols-[minmax(260px,320px)_1fr] xl:grid-cols-[320px_1fr_300px] 2xl:grid-cols-[360px_1fr_340px]">
        {/* ── Lista de conversas ── */}
        <section className={`min-h-0 flex-col border-r border-[var(--pp-border)] ${podeEscrever ? "hidden md:flex" : "flex"}`} aria-label="Conversas">
          <div className="space-y-2 border-b border-[var(--pp-border)] p-3">
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome ou telefone" aria-label="Buscar conversa"
              type="search" className="min-h-[44px] w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm outline-none shadow-[0_1px_2px_rgba(1,46,70,0.05)] focus:border-[#012E46] lg:min-h-[40px]" />
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="tablist" aria-label="Filtrar conversas">
              {FILTROS.map((f) => (
                <button key={f.id} type="button" role="tab" aria-selected={filtro === f.id} onClick={() => setFiltro(f.id)}
                  className={`inline-flex min-h-[44px] shrink-0 items-center rounded-full px-3 text-[11.5px] font-semibold transition lg:min-h-[32px] ${filtro === f.id ? "bg-[#012E46] text-white" : f.id === "equipe" && contagem.equipe > 0 ? "border border-[rgba(243,133,37,0.45)] bg-[rgba(243,133,37,0.1)] text-[var(--pp-laranja)]" : "border border-[var(--pp-border)] text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]"}`}>
                  {f.rotulo}{contagem[f.id] > 0 ? ` (${contagem[f.id]})` : ""}
                </button>
              ))}
            </div>
          </div>
          <ul className="flex-1 divide-y divide-[var(--pp-border)] overflow-y-auto">
            {filtradas.length === 0 && (
              <li>
                {!listaCarregada
                  ? <Vazio icone="⏳" titulo="Carregando conversas…" />
                  : conversas.length === 0
                  ? <Vazio icone="💬" titulo="Nenhuma conversa ainda" texto="Quando um cliente mandar mensagem para o WhatsApp da loja, ela aparece aqui." />
                  : <Vazio icone="🔎" titulo="Nada neste filtro" texto="Troque o filtro ou a busca para ver outras conversas." />}
              </li>
            )}
            {filtradas.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => abrir(c)} aria-current={c.id === selId ? "true" : undefined}
                  className={`flex w-full items-start gap-3 px-3 py-3 text-left transition hover:bg-[rgba(1,46,70,0.03)] ${c.id === selId ? "bg-[rgba(1,46,70,0.06)]" : ""}`}>
                  <Avatar c={c} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={`truncate text-sm ${c.nao_lidas > 0 ? "font-bold" : "font-semibold"} text-[var(--pp-text)]`}>{nomeDe(c)}</span>
                      {slaMin && foraDaMeta(c, slaMin, agora)
                        ? <span className="shrink-0 text-[10.5px] font-semibold tabular-nums text-[#C81E4A]" title={`Esperando além da meta de ${slaMin} min`}>⏱ {textoEspera(esperaEmMinutos(c, agora))}</span>
                        : <span className={`shrink-0 text-[10.5px] ${c.nao_lidas > 0 ? "font-semibold text-[#3F6420]" : "text-[var(--pp-text-muted)]"}`}>{quando(c.ultima_msg_em)}</span>}
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-[var(--pp-text-muted)]">{c.ultima_direcao === "saida" ? "Você: " : ""}{c.ultima_previa || "—"}</span>
                      {c.nao_lidas > 0 && <span className="shrink-0 rounded-full bg-[#5E8C31] px-1.5 text-[10px] font-bold text-white">{c.nao_lidas}</span>}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      <span className={`text-[10px] font-semibold ${atendenteAssumiu(c) ? "text-[var(--pp-laranja)]" : "text-[#3F6420]"}`}>{atendenteAssumiu(c) ? "👤 Atendente" : "🤖 Robô"}</span>
                      {c.precisa_equipe && <span className="rounded-full bg-[rgba(243,133,37,0.15)] px-1.5 text-[10px] font-semibold text-[var(--pp-laranja)]">⚠ Precisa da equipe</span>}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* ── Conversa ── */}
        <section className={`relative min-h-0 flex-col ${podeEscrever ? "flex" : "hidden md:flex"}`} aria-label="Conversa">
          {!podeEscrever ? (
            <div className="flex flex-1 bg-[rgba(1,46,70,0.035)]">
              <Vazio icone="💬" titulo="Escolha uma conversa" texto="Veja as mensagens, responda pelo WhatsApp da loja ou assuma o atendimento no lugar do robô." />
            </div>
          ) : (
            <>
              <header className="flex items-center gap-2 border-b border-[var(--pp-border)] px-2 py-2 sm:px-3">
                <button type="button" className={`${btnIcone} md:hidden`} onClick={() => { setSelId(null); setNova(null); }} aria-label="Voltar para conversas">←</button>
                {nova ? (
                  <div className="flex min-w-0 flex-1 flex-wrap gap-2">
                    <input value={nova.numero} onChange={(e) => setNova((n) => ({ ...n, numero: e.target.value.replace(/\D/g, "").slice(0, 13) }))} placeholder="DDD + número" inputMode="numeric" aria-label="Número do cliente"
                      className="min-h-[40px] w-36 flex-1 rounded-xl border border-[var(--pp-border)] px-3 text-sm outline-none focus:border-[#012E46] sm:flex-none" />
                    <input value={nova.nome} onChange={(e) => setNova((n) => ({ ...n, nome: e.target.value.slice(0, 80) }))} placeholder="Nome (opcional)" aria-label="Nome do cliente"
                      className="min-h-[40px] w-36 flex-1 rounded-xl border border-[var(--pp-border)] px-3 text-sm outline-none focus:border-[#012E46] sm:flex-none" />
                  </div>
                ) : (
                  <button type="button" className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 text-left xl:pointer-events-none" onClick={() => setPainelCliente(true)} aria-label="Ver dados do cliente">
                    <Avatar c={sel} tamanho="h-9 w-9 text-[11px]" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-[var(--pp-text)]">{nomeDe(sel)}</span>
                      <span className="block truncate text-[11px] text-[var(--pp-text-muted)]">
                        {assumiu ? `👤 Atendente até ${hora(sel.humano_ate)}` : "🤖 Robô respondendo"}
                        {origem && (origem.aparelho || origem.regiao) && (
                          <span data-testid="origem-resumo">{` · ${[origem.aparelho?.rotulo, origem.regiao?.uf].filter(Boolean).join(" · ")}`}</span>
                        )}
                      </span>
                    </span>
                  </button>
                )}
                {sel && (
                  <div className="flex shrink-0 rounded-xl border border-[var(--pp-border)] p-0.5" role="group" aria-label="Quem responde esta conversa">
                    <button type="button" disabled={!!ocupado || !assumiu} onClick={() => executar("devolver", () => api.devolver(lojaId, sel.id), "O robô voltou a responder esta conversa.")}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-2.5 text-[11.5px] font-semibold transition lg:min-h-[32px] lg:min-w-0 ${!assumiu ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.05)]"}`}
                      aria-pressed={!assumiu} title="Devolver ao robô">🤖<span className="hidden sm:inline"> Robô</span></button>
                    <button type="button" disabled={!!ocupado || assumiu} onClick={() => executar("assumir", () => api.assumir(lojaId, sel.id), "Você assumiu a conversa: o robô fica em silêncio.")}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-2.5 text-[11.5px] font-semibold transition lg:min-h-[32px] lg:min-w-0 ${assumiu ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.05)]"}`}
                      aria-pressed={assumiu} title="Assumir conversa">👤<span className="hidden sm:inline"> Eu atendo</span></button>
                  </div>
                )}
                {sel && <button type="button" className={`${btnIcone} xl:hidden`} onClick={() => setPainelCliente(true)} aria-label="Dados do cliente">ⓘ</button>}
              </header>

              {sel?.precisa_equipe && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] px-3 py-2">
                  <p className="min-w-0 flex-1 text-xs font-semibold text-[var(--pp-laranja)]">⚠ Precisa da equipe{sel.precisa_equipe_motivo ? `: ${sel.precisa_equipe_motivo}` : ""}</p>
                  <button type="button" className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-2 text-[11px] font-semibold text-[#012E46] underline lg:min-h-[32px]" disabled={!!ocupado} onClick={resolver}>Marcar como resolvido</button>
                </div>
              )}

              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain bg-[rgba(1,46,70,0.035)] px-3 py-3 sm:px-4" aria-live="polite">
                {nova && <p className="mx-auto max-w-md rounded-xl bg-white px-3 py-2 text-center text-xs leading-5 text-[var(--pp-text-muted)]">Nova conversa: use só com clientes que pediram contato. Mensagens em massa podem bloquear o número.</p>}
                {mensagensComDia.map((m) => (m.separador
                  ? <p key={m.id} className="sticky top-0 z-10 mx-auto w-fit rounded-full bg-white/90 px-3 py-0.5 text-[10.5px] font-semibold capitalize text-[var(--pp-text-muted)] shadow-sm">{m.rotulo}</p>
                  : <Bolha key={m.id} m={m} />))}
                <div ref={fimRef} />
              </div>

              {aviso && (
                <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`mx-3 mt-2 rounded-xl px-3 py-2 text-xs font-semibold ${aviso.tipo === "erro" ? "bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}>
                  {aviso.tipo === "erro" ? "⚠ " : "✓ "}{aviso.texto}
                </p>
              )}

              {respostas.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto px-3 pt-2" aria-label="Respostas rápidas">
                  {respostas.map((r, i) => (
                    <button key={`${r.titulo}-${i}`} type="button" title={r.texto} onClick={() => setTexto((t) => (t ? `${t}\n${r.texto}` : r.texto))}
                      className="inline-flex min-h-[44px] shrink-0 items-center rounded-full border border-[rgba(1,46,70,0.16)] bg-white px-3 text-[11.5px] font-semibold text-[#012E46] shadow-[0_1px_2px_rgba(1,46,70,0.06)] hover:bg-[rgba(1,46,70,0.04)] lg:min-h-[32px]">⚡ {r.titulo}</button>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-2 p-3" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}>
                <textarea ref={areaRef} value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 4000))} rows={1} placeholder="Escreva a resposta…" aria-label="Mensagem"
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviarTexto(); } }}
                  className="max-h-40 min-h-[44px] flex-1 resize-none rounded-2xl border border-[var(--pp-border)] px-3 py-2.5 text-sm leading-5 outline-none focus:border-[#012E46]" />
                <button type="button" className={`${btnPetroleo} min-h-[44px]`} disabled={!texto.trim() || !!ocupado || (nova && nova.numero.length < 10)} onClick={enviarTexto}>
                  {ocupado === "enviar" ? "Enviando…" : "Enviar"}
                </button>
              </div>
              <p className="hidden px-3 pb-2 text-[10.5px] text-[var(--pp-text-muted)] lg:block">Enter envia · Shift + Enter quebra a linha · Responder por aqui pausa o robô nesta conversa.</p>
            </>
          )}
        </section>

        {/* ── Dados do cliente: coluna no computador ── */}
        <aside className="hidden min-h-0 overflow-y-auto border-l border-[var(--pp-border)] xl:block" aria-label="Dados do cliente">
          <DadosCliente sel={sel} pedidosCliente={pedidosCliente} ocupado={ocupado} onEnviarStatus={enviarStatus} onResolver={resolver} origem={origem} lojaId={lojaId} api={api} nomeUsuario={nomeUsuario} />
        </aside>
      </div>

      {/* ── Dados do cliente: painel deslizante no tablet/celular ── */}
      {painelCliente && sel && (
        <div className="fixed inset-0 z-[80] flex justify-end xl:hidden" role="dialog" aria-modal="true" aria-label="Dados do cliente">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label="Fechar" onClick={() => setPainelCliente(false)} />
          <div className="relative flex h-full w-full max-w-sm flex-col overflow-y-auto bg-white shadow-2xl" style={{ paddingTop: "env(safe-area-inset-top)" }}>
            <div className="flex items-center justify-between border-b border-[var(--pp-border)] px-4 py-3">
              <p className="text-sm font-semibold text-[var(--pp-text)]">Dados do cliente</p>
              <button type="button" className={btnIcone} onClick={() => setPainelCliente(false)} aria-label="Fechar dados do cliente">✕</button>
            </div>
            <DadosCliente sel={sel} pedidosCliente={pedidosCliente} ocupado={ocupado} onEnviarStatus={enviarStatus} onResolver={resolver} origem={origem} lojaId={lojaId} api={api} nomeUsuario={nomeUsuario} />
          </div>
        </div>
      )}
    </main>
  );
}

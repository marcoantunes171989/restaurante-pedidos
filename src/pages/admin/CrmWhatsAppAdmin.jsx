import { useEffect, useMemo, useRef, useState } from "react";
import { whatsappAutomaticoApi, formatarNumeroWhats } from "../../lib/whatsappAutomatico";
import CrmPassivoAdmin from "./CrmPassivoAdmin";
import {
  FUNIS, ETAPA_POR_ID, ORIGENS, TAGS_SUGERIDAS, etapasDoFunil, classificarTodos, filaAbordagem, resumoFunil, resumoCaptacao, filtrarContatos,
  mensagemSugerida, nomeDoContato, telefoneWhats, haQuanto,
} from "../../lib/crmWhatsapp";

// ════════════════════════════════════════════════════════════
//  CRM do WhatsApp (menu lateral → WhatsApp → CRM) — duas abas:
//    • ATIVO   (a loja procura o cliente): captação e reativação — este arquivo, CrmAtivo;
//    • PASSIVO (o cliente procura a loja): controle do atendimento — CrmPassivoAdmin.jsx.
//  Aba Ativo, dois funis:
//    • Clientes da loja — lead → cliente → VIP/inativo;
//    • Captação Pedido Prime — apresentação → interessado / aguardando retorno / sem interesse.
//  Nada é enviado em massa: a mensagem é sugerida, revisada e enviada uma a uma.
//  Leitura: RPC app_crm_whatsapp_contatos (310/311). Escrita: Edge Function.
// ════════════════════════════════════════════════════════════

const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (n) => `${Math.round((n || 0) * 100)}%`;
const btnPetroleo = "inline-flex min-h-[44px] lg:min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#012E46] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[#023a58] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const btnClaro = "inline-flex min-h-[44px] lg:min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[12.5px] font-semibold text-[var(--pp-text-body)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const campo = "min-h-[44px] w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm outline-none focus:border-[#012E46] lg:min-h-[40px]";
const rotuloSecao = "text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]";
const CORES_AVATAR = ["#012E46", "#5E8C31", "#8A4A10", "#3B5B7A", "#7A3B69", "#2F6F6A"];
const iniciais = (c) => (nomeDoContato(c) || "?").replace(/[^A-Za-zÀ-ÿ0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "#";
const corAvatar = (c) => CORES_AVATAR[Number(String(c.telefone).slice(-2)) % CORES_AVATAR.length];

function Indicador({ rotulo, valor, detalhe, tom = "neutro", ativo = false, onClick }) {
  const cores = { neutro: "border-[var(--pp-border)] bg-white", alerta: "border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.07)]", verde: "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.06)]" }[tom];
  const Tag = onClick ? "button" : "div";
  return (
    <Tag {...(onClick ? { type: "button", onClick, "aria-pressed": ativo } : {})}
      className={`min-h-[44px] min-w-[9.5rem] shrink-0 rounded-2xl border px-3.5 py-2.5 text-left shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition sm:min-w-0 ${cores} ${onClick ? "hover:shadow-[0_2px_10px_-4px_rgba(1,46,70,0.25)]" : ""} ${ativo ? "ring-2 ring-[#012E46]/70" : ""}`}>
      <span className="block text-[11px] font-semibold leading-tight text-[var(--pp-text-muted)]">{rotulo}</span>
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

// Cartão de etapa do funil: clica para filtrar; a barra mostra a proporção do total.
function CartaoEtapa({ etapa, n, total, ativo, onClick }) {
  const largura = total ? Math.max(n ? 6 : 0, Math.round((n / total) * 100)) : 0;
  return (
    <button type="button" role="tab" aria-selected={ativo} title={etapa.dica} onClick={onClick}
      className={`min-h-[64px] rounded-2xl border bg-white p-3 text-left shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:shadow-[0_2px_10px_-4px_rgba(1,46,70,0.25)] active:scale-[0.98] ${ativo ? "border-[#012E46] ring-2 ring-[#012E46]/60" : "border-[var(--pp-border)]"}`}>
      <span className="flex items-baseline justify-between gap-2">
        <span className="truncate text-[11.5px] font-semibold text-[var(--pp-text-body)]">{etapa.rotulo}</span>
        <span className="text-[20px] font-semibold leading-none tabular-nums text-[var(--pp-text)]">{n}</span>
      </span>
      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[rgba(1,46,70,0.08)]" aria-hidden="true">
        <span className="block h-full rounded-full bg-[#012E46] transition-all" style={{ width: `${largura}%` }} />
      </span>
    </button>
  );
}

// Painel da captação: liga/desliga, link para divulgar (wa.me + QR) e texto da apresentação.
function PainelCaptacao({ lojaId, api, cap, onMudou }) {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState(cap.apresentacao || "");
  const [qr, setQr] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState(null);
  const link = cap.link;

  useEffect(() => {
    let vivo = true;
    if (!aberto || !link) return undefined;
    import("qrcode").then((m) => (m.default || m).toDataURL(link, { margin: 1, width: 240 })).then((u) => { if (vivo) setQr(u); }).catch(() => {});
    return () => { vivo = false; };
  }, [aberto, link]);

  async function salvar(dados, ok) {
    setOcupado("salvar"); setAviso(null);
    try { await api.captacaoSalvar(lojaId, dados); onMudou(dados); setAviso({ tipo: "ok", texto: ok }); }
    catch (e) { setAviso({ tipo: "erro", texto: e.message || "Não foi possível salvar." }); }
    finally { setOcupado(""); }
  }
  const copiar = () => { try { navigator.clipboard?.writeText(link); setCopiado(true); setTimeout(() => setCopiado(false), 1500); } catch { /* sem área de transferência */ } };

  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white shadow-[0_1px_2px_rgba(1,46,70,0.05)]" aria-label="Captação automática" data-testid="captacao-painel">
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--pp-text)]">Captação automática <span className={`ml-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${cap.ativa ? "bg-[rgba(94,140,49,0.15)] text-[#3F6420]" : "bg-[rgba(1,46,70,0.08)] text-[var(--pp-text-muted)]"}`}>{cap.ativa ? "Ligada" : "Desligada"}</span></p>
          <p className="mt-0.5 text-xs leading-5 text-[var(--pp-text-muted)]">Quem escrever para este número recebe a apresentação do Pedido Prime sozinho e entra no funil. O robô de cardápio fica pausado nesta linha.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={btnClaro} onClick={() => setAberto((v) => !v)} aria-expanded={aberto}>{aberto ? "Recolher" : "Link, QR e texto"}</button>
          <button type="button" className={btnPetroleo} disabled={!!ocupado || !cap.conectado} onClick={() => salvar({ ativa: !cap.ativa }, cap.ativa ? "Captação desligada." : "Captação ligada.")}>{cap.ativa ? "Desligar" : "Ligar captação"}</button>
        </div>
      </div>
      {!cap.conectado && <p className="mx-3 mb-3 rounded-xl bg-[rgba(243,133,37,0.1)] px-3 py-2 text-xs font-semibold text-[#8A4A10] sm:mx-4">Conecte o WhatsApp da loja (WhatsApp → Configurações) para ligar a captação.</p>}
      {aberto && (
        <div className="grid gap-4 border-t border-[var(--pp-border)] p-3 sm:p-4 lg:grid-cols-[1fr_auto]">
          <div className="space-y-3">
            <div>
              <p className={rotuloSecao}>Link para divulgar</p>
              <p className="mt-1 text-xs leading-5 text-[var(--pp-text-muted)]">Coloque na bio do Instagram, em anúncios, no site e nos materiais. Quem clicar abre a conversa já com a mensagem pronta.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <input readOnly value={link || "Conecte o número para gerar o link"} aria-label="Link da captação" className={`${campo} min-w-0 flex-1 text-xs`} onFocus={(e) => e.target.select()} />
                <button type="button" className={btnClaro} disabled={!link} onClick={copiar}>{copiado ? "Copiado ✓" : "Copiar link"}</button>
              </div>
            </div>
            <div>
              <p className={rotuloSecao}>Texto da apresentação</p>
              <textarea value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 1500))} rows={7} aria-label="Texto da apresentação" placeholder="Vazio = texto padrão do Pedido Prime. Use {nome} para o nome do contato."
                className="mt-2 w-full rounded-2xl border border-[var(--pp-border)] px-3 py-2.5 text-sm leading-5 outline-none focus:border-[#012E46]" />
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={btnPetroleo} disabled={!!ocupado} onClick={() => salvar({ apresentacao: texto }, "Texto salvo.")}>Salvar texto</button>
                <button type="button" className={btnClaro} disabled={!!ocupado || !texto} onClick={() => { setTexto(""); salvar({ apresentacao: "" }, "Voltou ao texto padrão."); }}>Usar texto padrão</button>
              </div>
            </div>
            {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-xs font-semibold ${aviso.tipo === "erro" ? "bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}>{aviso.tipo === "erro" ? "⚠ " : "✓ "}{aviso.texto}</p>}
          </div>
          <div className="flex flex-col items-center gap-2">
            <p className={rotuloSecao}>QR Code</p>
            {qr ? <img src={qr} alt="QR Code da captação" className="h-40 w-40 rounded-xl border border-[var(--pp-border)] sm:h-48 sm:w-48" /> : <div className="flex h-40 w-40 items-center justify-center rounded-xl border border-dashed border-[var(--pp-border)] text-center text-[11px] text-[var(--pp-text-muted)] sm:h-48 sm:w-48">{link ? "Gerando…" : "Sem número conectado"}</div>}
            {qr && <a href={qr} download="qr-captacao-pedido-prime.png" className={btnClaro}>Baixar QR Code</a>}
          </div>
        </div>
      )}
      <p className="border-t border-[var(--pp-border)] px-3 py-2 text-[10.5px] leading-4 text-[var(--pp-text-muted)] sm:px-4">Só entra no funil quem escreveu primeiro. “PARAR” ou “sem interesse” encerra na hora. Acompanhamento de quem não respondeu é uma mensagem por vez, feita pela equipe.</p>
    </section>
  );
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

  const captacao = c.funil === "captacao";
  return (
    <div className="space-y-4 p-4" data-testid="crm-painel">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white" style={{ background: corAvatar(c) }} aria-hidden="true">{iniciais(c)}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{nomeDoContato(c) || formatarNumeroWhats(telefoneWhats(c.telefone))}</p>
          <p className="text-xs text-[var(--pp-text-muted)]">{formatarNumeroWhats(telefoneWhats(c.telefone))}</p>
        </div>
        <button type="button" className={`${btnClaro} xl:hidden`} onClick={onFechar} aria-label="Fechar">✕</button>
      </div>

      <div className="rounded-2xl border border-[var(--pp-border)] p-3">
        <div className="flex items-center gap-2"><SeloEtapa etapa={c.etapa} /><span className="text-[11px] text-[var(--pp-text-muted)]">{c.etapaAuto ? "automática" : "definida pela equipe"}</span></div>
        <p className="mt-1.5 text-xs leading-5 text-[var(--pp-text-body)]">{c.etapaMotivo}</p>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-[var(--pp-text-muted)]">
          {captacao ? (
            <>
              <div><dt>Captado</dt><dd className="text-xs font-semibold text-[var(--pp-text)]">{c.captado_em ? haQuanto(c.captado_em) : "—"}</dd></div>
              <div><dt>Apresentação</dt><dd className="text-xs font-semibold text-[var(--pp-text)]">{c.apresentado_em ? haQuanto(c.apresentado_em) : "—"}</dd></div>
              <div><dt>Última mensagem</dt><dd className="text-xs font-semibold text-[var(--pp-text)]">{c.ultima_msg_em ? haQuanto(c.ultima_msg_em) : "—"}</dd></div>
              <div><dt>Próximo contato</dt><dd className="text-xs font-semibold text-[var(--pp-text)]">{c.proximo_contato_em ? new Date(c.proximo_contato_em).toLocaleDateString("pt-BR") : "—"}</dd></div>
            </>
          ) : (
            <>
              <div><dt>Pedidos</dt><dd className="text-sm font-semibold text-[var(--pp-text)]">{c.pedidos_qtd}</dd></div>
              <div><dt>Total gasto</dt><dd className="text-sm font-semibold text-[var(--pp-text)]">{brl(c.pedidos_total)}</dd></div>
              <div><dt>Último pedido</dt><dd className="text-xs font-semibold text-[var(--pp-text)]">{c.ultimo_pedido_em ? haQuanto(c.ultimo_pedido_em) : "—"}</dd></div>
              <div><dt>Última mensagem</dt><dd className="text-xs font-semibold text-[var(--pp-text)]">{c.ultima_msg_em ? haQuanto(c.ultima_msg_em) : "—"}</dd></div>
            </>
          )}
        </dl>
      </div>

      {c.nao_contatar && <p role="status" className="rounded-xl bg-[rgba(200,30,74,0.08)] px-3 py-2 text-xs font-semibold text-[#C81E4A]">🚫 Marcado como “não contatar”: não envie mensagem nova.</p>}

      <section className="space-y-2" aria-label="Mensagem">
        <p className={rotuloSecao}>Mensagem individual</p>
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
        <p className={rotuloSecao}>Classificação</p>
        <label className="block text-xs font-semibold text-[var(--pp-text-body)]">Etapa
          <select value={etapaManual} onChange={(e) => setEtapaManual(e.target.value)} className={`${campo} mt-1`}>
            <option value="">Automática</option>
            {etapasDoFunil(c.funil || "loja").map((e) => <option key={e.id} value={e.id}>{e.rotulo}</option>)}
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
          <textarea value={obs} onChange={(e) => setObs(e.target.value.slice(0, 1000))} rows={3} placeholder="Ex.: dono de hamburgueria, quer ver o PDV…"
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

function CrmAtivo({ lojaId, nomeLoja = "", linkCardapio = "", api = whatsappAutomaticoApi, numeroProprio = "", onAbrirAtendimento, agora }) {
  const [brutos, setBrutos] = useState(null);
  const [erro, setErro] = useState("");
  const [funil, setFunil] = useState("loja");
  const [etapa, setEtapa] = useState("todas");
  const [soAbordar, setSoAbordar] = useState(false);
  const [busca, setBusca] = useState("");
  const [tag, setTag] = useState("");
  const [selTel, setSelTel] = useState(null);
  const [tentativa, setTentativa] = useState(0);
  const [cap, setCap] = useState(null); // { disponivel, ativa, apresentacao, numero, conectado }
  const vivo = useRef(true);

  useEffect(() => {
    vivo.current = true;
    Promise.resolve(api.crmContatos(lojaId))
      .then((lista) => { if (vivo.current) { setBrutos(lista); setErro(""); } })
      .catch((e) => { if (vivo.current) setErro(e?.message || "Não foi possível carregar o CRM."); });
    Promise.resolve(api.crmCaptacao?.(lojaId)).then((r) => { if (vivo.current && r) setCap(r); }).catch(() => {});
    return () => { vivo.current = false; };
  }, [api, lojaId, tentativa]);

  const hoje = useMemo(() => agora || new Date(), [agora, brutos]); // eslint-disable-line react-hooks/exhaustive-deps
  const contatos = useMemo(() => {
    const proprio = String(numeroProprio || "").replace(/\D/g, "").replace(/^55/, "");
    const base = classificarTodos((brutos || []).filter((c) => !proprio || c.telefone !== proprio), hoje);
    const fila = new Map(filaAbordagem(base, hoje).map((c) => [c.telefone, c.abordar]));
    return base.map((c) => (fila.has(c.telefone) ? { ...c, abordar: fila.get(c.telefone) } : c));
  }, [brutos, numeroProprio, hoje]);

  const doFunil = useMemo(() => contatos.filter((c) => (c.funil || "loja") === funil), [contatos, funil]);
  const qtdCaptacao = useMemo(() => contatos.filter((c) => c.funil === "captacao").length, [contatos]);
  const mostrarCaptacao = Boolean(cap?.disponivel) || qtdCaptacao > 0;
  const resumo = useMemo(() => resumoFunil(doFunil), [doFunil]);
  const resCap = useMemo(() => resumoCaptacao(contatos), [contatos]);
  const nAbordar = useMemo(() => doFunil.filter((c) => c.abordar).length, [doFunil]);
  const todasTags = useMemo(() => [...new Set(doFunil.flatMap((c) => c.tags || []))].sort((a, b) => a.localeCompare(b, "pt-BR")), [doFunil]);
  const lista = useMemo(() => filtrarContatos(doFunil, { etapa, busca, tag, soAbordar })
    .sort((a, b) => (soAbordar ? a.abordar.prioridade - b.abordar.prioridade : 0)), [doFunil, etapa, busca, tag, soAbordar]);
  const sel = contatos.find((c) => c.telefone === selTel) || null;
  const etapasVisiveis = etapasDoFunil(funil);
  const capComLink = useMemo(() => (cap ? { ...cap, link: cap.numero ? `https://wa.me/${String(cap.numero).replace(/\D/g, "")}?text=${encodeURIComponent("Olá! Quero conhecer o Pedido Prime.")}` : "" } : null), [cap]);

  const aoSalvar = (novo) => setBrutos((bs) => (bs || []).map((b) => (b.telefone === novo.telefone ? { ...b, ...novo } : b)));
  const trocarFunil = (id) => { setFunil(id); setEtapa("todas"); setSoAbordar(false); setTag(""); setSelTel(null); };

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

  const captacaoAtual = funil === "captacao";
  const receitaClientes = etapasVisiveis.filter((e) => e.grupo === "cliente").reduce((s, e) => s + resumo.receita[e.id], 0);
  return (
    <main className="flex flex-col gap-3" data-testid="crm-whatsapp">
      <header className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[var(--pp-text)]">CRM do WhatsApp</h2>
            <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">{captacaoAtual ? "Leads que chegaram pelo link de divulgação do Pedido Prime." : "Quem fala com a loja, em que ponto está e quem abordar para virar cliente."}</p>
          </div>
          {mostrarCaptacao && (
            <div className="inline-flex rounded-xl border border-[var(--pp-border)] bg-white p-0.5" role="group" aria-label="Funil">
              {FUNIS.map((f) => (
                <button key={f.id} type="button" aria-pressed={funil === f.id} onClick={() => trocarFunil(f.id)}
                  className={`inline-flex min-h-[44px] items-center rounded-lg px-3 text-[12px] font-semibold transition lg:min-h-[36px] ${funil === f.id ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.05)]"}`}>
                  {f.rotulo}{f.id === "captacao" && qtdCaptacao > 0 ? ` (${qtdCaptacao})` : ""}
                </button>
              ))}
            </div>
          )}
        </div>

        {captacaoAtual && capComLink && cap.disponivel && <PainelCaptacao key={String(cap.ativa)} lojaId={lojaId} api={api} cap={capComLink} onMudou={(d) => setCap((c) => ({ ...c, ...("ativa" in d ? { ativa: d.ativa } : {}), ...("apresentacao" in d ? { apresentacao: d.apresentacao } : {}) }))} />}

        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0" aria-label="Resumo">
          {captacaoAtual ? (
            <>
              <Indicador rotulo="Leads captados" valor={resCap.total} ativo={etapa === "todas" && !soAbordar} onClick={() => { setEtapa("todas"); setSoAbordar(false); }} />
              <Indicador rotulo="Interessados" valor={resCap.interessado} tom="verde" detalhe={pct(resCap.taxaInteresse)} />
              <Indicador rotulo="Aguardando retorno" valor={resCap.aguardando} />
              <Indicador rotulo="Sem interesse" valor={resCap.semInteresse} />
              <Indicador rotulo="Para abordar" valor={nAbordar} tom={nAbordar ? "alerta" : "neutro"} ativo={soAbordar} onClick={() => { setSoAbordar((v) => !v); setEtapa("todas"); }} />
            </>
          ) : (
            <>
              <Indicador rotulo="Contatos" valor={resumo.total} ativo={etapa === "todas" && !soAbordar} onClick={() => { setEtapa("todas"); setSoAbordar(false); }} />
              <Indicador rotulo="Leads" valor={resumo.leads} />
              <Indicador rotulo="Clientes" valor={resumo.clientes} tom="verde" detalhe={brl(receitaClientes)} />
              <Indicador rotulo="Conversão" valor={pct(resumo.conversao)} detalhe="lead → cliente" />
              <Indicador rotulo="Para abordar" valor={nAbordar} tom={nAbordar ? "alerta" : "neutro"} ativo={soAbordar} onClick={() => { setSoAbordar((v) => !v); setEtapa("todas"); }} />
            </>
          )}
        </div>
      </header>

      <div className={`grid grid-cols-2 gap-2 sm:grid-cols-4 ${etapasVisiveis.length > 4 ? "lg:grid-cols-8" : ""}`} role="tablist" aria-label="Etapas do funil">
        {etapasVisiveis.map((e) => (
          <CartaoEtapa key={e.id} etapa={e} n={resumo.porEtapa[e.id] || 0} total={doFunil.length} ativo={etapa === e.id}
            onClick={() => { setEtapa(etapa === e.id ? "todas" : e.id); setSoAbordar(false); }} />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, telefone ou etiqueta" aria-label="Buscar contato" type="search" className={`${campo} sm:max-w-xs`} />
        {todasTags.length > 0 && (
          <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filtrar por etiqueta" className={`${campo} sm:max-w-[12rem]`}>
            <option value="">Todas as etiquetas</option>
            {todasTags.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <p className="ml-auto text-xs text-[var(--pp-text-muted)]" aria-live="polite">{lista.length} contato(s){etapa !== "todas" ? ` · ${ETAPA_POR_ID[etapa]?.rotulo}` : ""}{soAbordar ? " · para abordar" : ""}</p>
      </div>

      <div className="grid min-h-[320px] grid-cols-1 overflow-hidden rounded-[1.5rem] border border-[var(--pp-border)] bg-white xl:grid-cols-[1fr_380px]">
        <ul className="max-h-[65vh] divide-y divide-[var(--pp-border)] overflow-y-auto overscroll-contain xl:max-h-[70vh]" aria-label="Contatos">
          {lista.length === 0 && (
            <li className="p-8 text-center">
              <p className="text-3xl" aria-hidden="true">{doFunil.length === 0 ? (captacaoAtual ? "🎯" : "💬") : "🔎"}</p>
              <p className="mt-2 text-sm font-semibold text-[var(--pp-text)]">{doFunil.length === 0 ? (captacaoAtual ? "Nenhum lead captado ainda" : "Nenhum contato ainda") : "Nada neste filtro"}</p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-[var(--pp-text-muted)]">{doFunil.length === 0
                ? (captacaoAtual ? "Ligue a captação, divulgue o link ou o QR Code e os leads aparecem aqui." : "Quando clientes falarem com o WhatsApp da loja ou fizerem pedidos, eles aparecem aqui.")
                : "Troque a etapa, a busca ou a etiqueta."}</p>
            </li>
          )}
          {lista.map((c) => (
            <li key={c.telefone}>
              <button type="button" onClick={() => setSelTel(c.telefone)} aria-current={c.telefone === selTel ? "true" : undefined}
                className={`flex min-h-[44px] w-full items-start gap-3 px-3 py-3 text-left transition hover:bg-[rgba(1,46,70,0.03)] ${c.telefone === selTel ? "bg-[rgba(1,46,70,0.06)]" : ""}`}>
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: corAvatar(c) }} aria-hidden="true">{iniciais(c)}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-[var(--pp-text)]">{nomeDoContato(c) || formatarNumeroWhats(telefoneWhats(c.telefone))}</span>
                    <SeloEtapa etapa={c.etapa} />
                    {c.nao_contatar && c.etapa !== "sem_interesse" && <span className="rounded-full bg-[rgba(200,30,74,0.1)] px-2 py-0.5 text-[10.5px] font-semibold text-[#C81E4A]">Não contatar</span>}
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
          <div className="relative h-full w-full max-w-md overflow-y-auto bg-white shadow-2xl" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
            <PainelContato key={sel.telefone} c={sel} loja={nomeLoja || "nossa loja"} linkCardapio={linkCardapio} api={api} lojaId={lojaId} onSalvo={aoSalvar} onFechar={() => setSelTel(null)} onAbrirAtendimento={onAbrirAtendimento} />
          </div>
        </div>
      )}
    </main>
  );
}

const ABAS_CRM = [
  { id: "ativo", rotulo: "CRM Ativo", detalhe: "captar e reativar clientes" },
  { id: "passivo", rotulo: "CRM Passivo", detalhe: "controle do atendimento" },
];

export default function CrmWhatsAppAdmin({ nomeUsuario = "", intervaloMs, abaInicial = "ativo", ...props }) {
  const [aba, setAba] = useState(abaInicial);
  return (
    <div className="flex flex-col gap-3" data-testid="crm-whatsapp-abas">
      <div className="inline-flex w-full max-w-xl rounded-2xl border border-[var(--pp-border)] bg-white p-1 shadow-[0_1px_2px_rgba(1,46,70,0.05)]" role="tablist" aria-label="Tipo de CRM">
        {ABAS_CRM.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}
            className={`flex min-h-[48px] flex-1 flex-col items-center justify-center rounded-xl px-2 py-1 transition ${aba === a.id ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.05)]"}`}>
            <span className="text-[13px] font-semibold leading-tight">{a.rotulo}</span>
            <span className={`hidden text-[10.5px] leading-tight sm:block ${aba === a.id ? "text-white/75" : "text-[var(--pp-text-muted)]"}`}>{a.detalhe}</span>
          </button>
        ))}
      </div>
      {aba === "ativo"
        ? <CrmAtivo {...props} />
        : <CrmPassivoAdmin lojaId={props.lojaId} api={props.api} nomeUsuario={nomeUsuario} nomeLoja={props.nomeLoja} onAbrirAtendimento={props.onAbrirAtendimento} agora={props.agora} {...(intervaloMs !== undefined ? { intervaloMs } : {})} />}
    </div>
  );
}

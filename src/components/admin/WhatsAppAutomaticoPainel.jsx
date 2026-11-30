import { useCallback, useEffect, useRef, useState } from "react";
import { whatsappAutomaticoApi, formatarNumeroWhats, ROTULO_ORIGEM } from "../../lib/whatsappAutomatico";
import { MODELOS_AVISO, MARCADORES_AVISO } from "../../../supabase/functions/whatsapp-evolution/robo.js";

// Painel "WhatsApp automático" (aba WhatsApp do Cardápio Digital Externo).
// Cada loja conecta o próprio número por QR Code; o robô responde, a IA
// pode montar o pedido na conversa e o cliente recebe os avisos de status.
// `api` é injetável (preview/testes); o padrão fala com a Edge Function.

const btnPetroleo = "inline-flex items-center justify-center gap-2 rounded-xl bg-[#012E46] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#023a58] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const btnClaro = "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const btnPerigo = "inline-flex items-center justify-center gap-2 rounded-xl border border-[rgba(200,30,74,0.24)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#C81E4A] transition hover:bg-[rgba(200,30,74,0.08)] active:scale-95 disabled:opacity-40";
const inp = "w-full rounded-2xl border border-[var(--pp-border)] bg-white px-4 py-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)] placeholder:text-[var(--pp-text-muted)]";

function Chave({ on, onClick, label, hint, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} disabled={disabled}
      className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--pp-border)] bg-white px-4 py-3 text-left transition hover:bg-[rgba(1,46,70,0.03)] disabled:cursor-not-allowed disabled:opacity-50">
      <span><span className="text-sm font-semibold text-[var(--pp-text)]">{label}</span>{hint && <span className="block text-[11px] text-[var(--pp-text-muted)]">{hint}</span>}</span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-[#5E8C31]" : "bg-[var(--pp-border)]"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} /></span>
    </button>
  );
}

function Selo({ status }) {
  const mapa = {
    conectado: ["Conectado", "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.12)] text-[#3F6420]"],
    aguardando_qr: ["Aguardando leitura do QR", "border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.1)] text-[#8A4A10]"],
    desconectado: ["Desconectado", "border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] text-[var(--pp-text-muted)]"],
  };
  const [txt, cls] = mapa[status] || mapa.desconectado;
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${cls}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{txt}</span>;
}

export default function WhatsAppAutomaticoPainel({ lojaId, api = whatsappAutomaticoApi, intervaloMs = 4000, onAbrirAtendimento }) {
  const [carregando, setCarregando] = useState(true);
  const [cfg, setCfg] = useState(null);
  const [rascunho, setRascunho] = useState(null);
  const [qr, setQr] = useState(null);
  const [iaDisponivel, setIaDisponivel] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState(null);
  const [erroServidor, setErroServidor] = useState("");
  const [numeroTeste, setNumeroTeste] = useState("");
  const [mensagens, setMensagens] = useState([]);
  const vivo = useRef(true);

  const aplicar = useCallback((r) => {
    if (!vivo.current || !r) return;
    if ("config" in r) {
      setCfg(r.config);
      setRascunho((atual) => (atual && r.config && atual.__loja === lojaId ? atual : r.config ? { ...r.config, __loja: lojaId } : null));
      if (r.config?.ia_disponivel != null) setIaDisponivel(r.config.ia_disponivel);
    }
    if (r.ia_disponivel != null) setIaDisponivel(r.ia_disponivel);
    if ("qr" in r) setQr(r.qr || null);
    setErroServidor(r.erro_servidor || "");
  }, [lojaId]);

  const atualizar = useCallback(async () => {
    try { aplicar(await api.status(lojaId)); } catch (e) { if (vivo.current) setErroServidor(e.message); }
    finally { if (vivo.current) setCarregando(false); }
  }, [api, lojaId, aplicar]);

  // Troca de loja remonta o painel (key={lojaId} no uso), então basta carregar 1x.
  useEffect(() => {
    vivo.current = true;
    api.status(lojaId)
      .then(aplicar)
      .catch((e) => { if (vivo.current) setErroServidor(e.message); })
      .finally(() => { if (vivo.current) setCarregando(false); });
    return () => { vivo.current = false; };
  }, [api, lojaId, aplicar]);

  // Enquanto espera o QR ser lido, consulta o status sozinho.
  useEffect(() => {
    if (cfg?.status !== "aguardando_qr") return undefined;
    const t = setInterval(atualizar, intervaloMs);
    return () => clearInterval(t);
  }, [cfg?.status, atualizar, intervaloMs]);

  useEffect(() => {
    if (cfg?.status !== "conectado" || !api.mensagens) return;
    api.mensagens(lojaId).then((m) => vivo.current && setMensagens(m)).catch(() => {});
  }, [cfg?.status, api, lojaId]);

  async function executar(nome, fn, sucesso) {
    setOcupado(nome); setAviso(null);
    try { const r = await fn(); aplicar(r); if (sucesso) setAviso({ tipo: "ok", texto: sucesso }); }
    catch (e) { setAviso({ tipo: "erro", texto: e.message || "Não foi possível concluir." }); }
    finally { if (vivo.current) setOcupado(""); }
  }

  const set = (k, v) => setRascunho((r) => ({ ...r, [k]: v }));
  const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const alterado = rascunho && cfg && (["robo_ativo", "ia_ativa", "pedido_pelo_chat", "avisos_ativos", "mensagem_boas_vindas"].some((k) => (rascunho[k] ?? "") !== (cfg[k] ?? ""))
    || !igual(rascunho.modelos || {}, cfg.modelos || {}) || !igual(rascunho.respostas_rapidas || [], cfg.respostas_rapidas || []));
  const setModelo = (chave, v) => setRascunho((r) => ({ ...r, modelos: { ...(r.modelos || {}), [chave]: v } }));
  const respostas = Array.isArray(rascunho?.respostas_rapidas) ? rascunho.respostas_rapidas : [];
  const setResposta = (i, campo, v) => set("respostas_rapidas", respostas.map((r, j) => (j === i ? { ...r, [campo]: v } : r)));

  if (!lojaId) return null;

  return (
    <div className="space-y-4 rounded-[2rem] border border-[var(--pp-border)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)]" data-testid="whatsapp-automatico">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-[var(--pp-text)]">🤖 WhatsApp automático</h3>
          <p className="mt-1 text-xs leading-5 text-[var(--pp-text-muted)]">Conecte o WhatsApp da loja: o robô responde na hora com o cardápio, a IA pode montar o pedido na conversa e o cliente recebe sozinho os avisos (recebido, em preparo, pronto, entregue).</p>
        </div>
        {cfg && <Selo status={cfg.status} />}
      </div>

      {erroServidor && (
        <p role="alert" className="rounded-2xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] px-3 py-2.5 text-xs font-semibold text-[#C81E4A]">
          ⚠ Servidor do WhatsApp indisponível no momento: {erroServidor}
        </p>
      )}

      {carregando ? (
        <p className="text-xs text-[var(--pp-text-muted)]">Carregando…</p>
      ) : !cfg || cfg.status === "desconectado" ? (
        <div className="space-y-3 rounded-2xl border border-dashed border-[var(--pp-border)] p-4">
          <ol className="list-decimal space-y-1 pl-4 text-xs leading-5 text-[var(--pp-text-body)]">
            <li>Use o celular com o <b>WhatsApp comercial</b> da loja.</li>
            <li>Clique em <b>Conectar WhatsApp</b> para gerar o QR Code.</li>
            <li>No celular: <b>WhatsApp → Dispositivos conectados → Conectar dispositivo</b> e aponte para o QR.</li>
          </ol>
          <button type="button" className={btnPetroleo} disabled={!!ocupado} onClick={() => executar("conectar", () => api.conectar(lojaId))}>
            {ocupado === "conectar" ? "Gerando QR Code…" : "📱 Conectar WhatsApp"}
          </button>
        </div>
      ) : cfg.status === "aguardando_qr" ? (
        <div className="grid gap-4 sm:grid-cols-[220px_1fr] sm:items-center">
          <div className="flex aspect-square w-full max-w-[220px] items-center justify-center rounded-2xl border border-[var(--pp-border)] bg-white p-2">
            {qr ? <img src={qr} alt="QR Code para conectar o WhatsApp" className="h-full w-full object-contain" /> : <span className="text-xs text-[var(--pp-text-muted)]">Gerando QR…</span>}
          </div>
          <div className="space-y-3">
            <p className="text-sm font-semibold text-[var(--pp-text)]">Leia o QR Code com o WhatsApp da loja</p>
            <p className="text-xs leading-5 text-[var(--pp-text-body)]">WhatsApp → <b>Dispositivos conectados</b> → <b>Conectar dispositivo</b>. O QR se renova sozinho; esta tela avisa quando conectar.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnClaro} disabled={!!ocupado} onClick={() => executar("qr", () => api.conectar(lojaId))}>↻ Novo QR</button>
              <button type="button" className={btnClaro} disabled={!!ocupado} onClick={() => executar("reiniciar", async () => { const r = await api.reiniciar(lojaId); return r?.config ? r : api.status(lojaId); }, "Conexão reiniciada. Se aparecer um QR novo, leia de novo.")}>Já li, mas não conectou</button>
              <button type="button" className={btnPerigo} disabled={!!ocupado} onClick={() => executar("desconectar", () => api.desconectar(lojaId))}>Cancelar</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[rgba(94,140,49,0.25)] bg-[rgba(94,140,49,0.08)] px-4 py-3">
            <p className="text-sm font-semibold text-[#3F6420]">✓ Conectado{cfg.numero_conectado ? ` · ${formatarNumeroWhats(cfg.numero_conectado)}` : ""}</p>
            {onAbrirAtendimento && <button type="button" className={btnPetroleo} onClick={onAbrirAtendimento}>💬 Abrir atendimento</button>}
            <button type="button" className={btnPerigo} disabled={!!ocupado} onClick={() => { if (window.confirm("Desconectar o WhatsApp da loja? O robô e os avisos param até conectar de novo.")) executar("desconectar", () => api.desconectar(lojaId), "WhatsApp desconectado."); }}>Desconectar</button>
          </div>

          <Chave on={!!rascunho?.robo_ativo} onClick={() => set("robo_ativo", !rascunho.robo_ativo)} label="Responder clientes automaticamente" hint="Quem mandar mensagem recebe na hora o link do cardápio e um menu (cardápio, status, atendente)" />
          <Chave on={!!rascunho?.ia_ativa} disabled={!iaDisponivel || !rascunho?.robo_ativo} onClick={() => set("ia_ativa", !rascunho.ia_ativa)}
            label="Atendente com IA" hint={iaDisponivel ? "Conversa de forma natural, tira dúvidas do cardápio e monta o pedido com o cliente" : "IA não configurada neste ambiente"} />
          {rascunho?.ia_ativa && (
            <Chave on={!!rascunho?.pedido_pelo_chat} onClick={() => set("pedido_pelo_chat", !rascunho.pedido_pelo_chat)} label="IA pode registrar o pedido" hint="Depois do resumo e do “sim” do cliente, o pedido entra direto na cozinha (preço e horário validados pelo sistema)" />
          )}
          <Chave on={!!rascunho?.avisos_ativos} onClick={() => set("avisos_ativos", !rascunho.avisos_ativos)} label="Avisar o status do pedido" hint="Recebido, em preparo, pronto/saiu para entrega, entregue e cancelado — para pedidos do cardápio externo com telefone" />

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]" htmlFor="wa-boas-vindas">Mensagem de boas-vindas</label>
            <textarea id="wa-boas-vindas" rows={3} maxLength={500} value={rascunho?.mensagem_boas_vindas || ""} onChange={(e) => set("mensagem_boas_vindas", e.target.value)}
              placeholder="Olá! 👋 Bem-vindo(a)! Como posso ajudar?" className={`${inp} resize-y`} />
            <p className="mt-1 text-right text-[10px] text-[var(--pp-text-muted)]">{(rascunho?.mensagem_boas_vindas || "").length}/500</p>
          </div>

          <details className="rounded-2xl border border-[var(--pp-border)] p-3" data-testid="wa-modelos">
            <summary className="cursor-pointer text-sm font-semibold text-[var(--pp-text)]">📣 Mensagens automáticas de status</summary>
            <p className="mt-2 text-[11px] leading-5 text-[var(--pp-text-muted)]">Deixe em branco para usar o texto padrão. Marcadores: {MARCADORES_AVISO.join(" ")}. Use *texto* para negrito no WhatsApp.</p>
            <div className="mt-3 space-y-3">
              {MODELOS_AVISO.map((m) => (
                <div key={m.chave}>
                  <label className="mb-1 block text-xs font-semibold text-[var(--pp-text-body)]" htmlFor={`wa-modelo-${m.chave}`}>{m.rotulo}</label>
                  <textarea id={`wa-modelo-${m.chave}`} rows={3} maxLength={1000} value={rascunho?.modelos?.[m.chave] || ""} placeholder={m.padrao}
                    onChange={(e) => setModelo(m.chave, e.target.value)} className={`${inp} resize-y text-xs`} />
                </div>
              ))}
            </div>
          </details>

          <details className="rounded-2xl border border-[var(--pp-border)] p-3" data-testid="wa-respostas">
            <summary className="cursor-pointer text-sm font-semibold text-[var(--pp-text)]">⚡ Respostas rápidas do atendimento ({respostas.length})</summary>
            <p className="mt-2 text-[11px] leading-5 text-[var(--pp-text-muted)]">Atalhos que aparecem na tela de Atendimento WhatsApp (ex.: chave Pix, tempo de entrega, endereço da loja).</p>
            <div className="mt-3 space-y-2">
              {respostas.map((r, i) => (
                <div key={i} className="flex flex-wrap items-start gap-2">
                  <input value={r.titulo} maxLength={40} onChange={(e) => setResposta(i, "titulo", e.target.value)} placeholder="Título (ex.: Pix)" aria-label={`Título da resposta ${i + 1}`} className={`${inp} w-40 py-2 text-xs`} />
                  <textarea value={r.texto} maxLength={1000} rows={2} onChange={(e) => setResposta(i, "texto", e.target.value)} placeholder="Texto que será inserido na resposta" aria-label={`Texto da resposta ${i + 1}`} className={`${inp} min-w-[200px] flex-1 resize-y py-2 text-xs`} />
                  <button type="button" className={btnPerigo} onClick={() => set("respostas_rapidas", respostas.filter((_, j) => j !== i))} aria-label={`Remover resposta ${i + 1}`}>Remover</button>
                </div>
              ))}
              {respostas.length < 30 && <button type="button" className={btnClaro} onClick={() => set("respostas_rapidas", [...respostas, { titulo: "", texto: "" }])}>＋ Adicionar resposta rápida</button>}
            </div>
          </details>

          <button type="button" className={btnPetroleo} disabled={!alterado || !!ocupado}
            onClick={() => executar("salvar", () => api.salvar(lojaId, {
              robo_ativo: rascunho.robo_ativo, ia_ativa: rascunho.ia_ativa, pedido_pelo_chat: rascunho.pedido_pelo_chat,
              avisos_ativos: rascunho.avisos_ativos, mensagem_boas_vindas: rascunho.mensagem_boas_vindas || "",
              modelos: rascunho.modelos || {}, respostas_rapidas: respostas,
            }).then((r) => { setRascunho(r?.config ? { ...r.config, __loja: lojaId } : null); return r; }), "Configurações do WhatsApp salvas.")}>
            {ocupado === "salvar" ? "Salvando…" : "Salvar WhatsApp automático"}
          </button>

          <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-[var(--pp-border)] p-3">
            <div className="min-w-[200px] flex-1">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]" htmlFor="wa-teste">Enviar teste para</label>
              <input id="wa-teste" type="tel" inputMode="numeric" value={numeroTeste} onChange={(e) => setNumeroTeste(e.target.value.replace(/\D/g, "").slice(0, 13))} placeholder="DDD + número" className={inp} />
            </div>
            <button type="button" className={btnClaro} disabled={numeroTeste.length < 10 || !!ocupado} onClick={() => executar("teste", () => api.teste(lojaId, numeroTeste), "Mensagem de teste enviada.")}>
              {ocupado === "teste" ? "Enviando…" : "Enviar teste"}
            </button>
          </div>

          {mensagens.length > 0 && (
            <div className="rounded-2xl border border-[var(--pp-border)]">
              <p className="border-b border-[var(--pp-border)] px-4 py-2.5 text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Últimas mensagens</p>
              <ul className="max-h-72 divide-y divide-[var(--pp-border)] overflow-y-auto">
                {mensagens.map((m) => (
                  <li key={m.id} className="px-4 py-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--pp-text-muted)]">
                      <span className="font-semibold">{m.direcao === "entrada" ? `⬅ ${m.conversa?.nome || formatarNumeroWhats(m.conversa?.telefone) || "Cliente"}` : `➡ ${ROTULO_ORIGEM[m.origem] || m.origem}`}{m.pedido_id ? ` · pedido ${m.pedido_id}` : ""}</span>
                      <time>{new Date(m.criado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</time>
                    </div>
                    <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-xs text-[var(--pp-text-body)]">{m.texto}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {aviso && (
        <p role={aviso.tipo === "erro" ? "alert" : "status"} aria-live="polite"
          className={`rounded-2xl border px-3 py-2.5 text-xs font-semibold ${aviso.tipo === "erro" ? "border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}>
          {aviso.tipo === "erro" ? "⚠ " : "✓ "}{aviso.texto}
        </p>
      )}

      <p className="rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] px-3 py-2 text-[11px] leading-5 text-[#8A4A10]">
        Use o número comercial da loja e só para atender quem chamou ou fez pedido. Não envie mensagens em massa: o WhatsApp pode bloquear o número. Quando alguém da equipe responder pelo celular, o robô fica 2 horas em silêncio naquela conversa.
      </p>
    </div>
  );
}

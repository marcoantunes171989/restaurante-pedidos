import { useEffect, useRef, useState } from "react";

// Notas internas de uma conversa do WhatsApp (migration 315): recados da EQUIPE para o próximo
// atendente. Nunca são enviadas ao cliente. Usado no Atendimento e no CRM passivo.
// `api` precisa de notas / notaSalvar / notaRemover; sem a 315 (notas() devolve null) o bloco se esconde.

const rotulo = "text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]";
const quando = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

export default function NotasInternas({ lojaId, conversaId, api, nomeUsuario = "" }) {
  const [notas, setNotas] = useState(null); // null = carregando
  const [indisponivel, setIndisponivel] = useState(false);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [apagando, setApagando] = useState(null); // id aguardando confirmação
  const vivo = useRef(true);
  const semApi = !api?.notas || !conversaId;

  useEffect(() => {
    vivo.current = true;
    if (semApi) return undefined;
    Promise.resolve(api.notas(conversaId))
      .then((l) => { if (!vivo.current) return; if (l === null) setIndisponivel(true); else setNotas(l); })
      .catch(() => { if (vivo.current) setNotas([]); });
    return () => { vivo.current = false; };
  }, [api, conversaId, semApi]);

  if (semApi || indisponivel) return null;

  async function adicionar() {
    const t = texto.trim();
    if (!t) return;
    setOcupado(true); setErro("");
    try {
      const r = await api.notaSalvar(lojaId, { conversaId, texto: t, autor: nomeUsuario });
      const nova = r?.nota || { id: `local-${Date.now()}`, autor: nomeUsuario, texto: t, criado_em: new Date().toISOString() };
      setNotas((l) => [nova, ...(l || [])]);
      setTexto("");
    } catch (e) { setErro(e.message || "Não foi possível salvar a nota."); }
    finally { setOcupado(false); }
  }

  async function apagar(id) {
    setOcupado(true); setErro("");
    try { await api.notaRemover(lojaId, id); setNotas((l) => (l || []).filter((n) => n.id !== id)); setApagando(null); }
    catch (e) { setErro(e.message || "Não foi possível apagar a nota."); }
    finally { setOcupado(false); }
  }

  return (
    <section className="space-y-2" aria-label="Notas internas" data-testid="notas-internas">
      <p className={rotulo}>Notas internas <span className="ml-1 normal-case tracking-normal text-[10.5px] font-medium">· só a equipe vê</span></p>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 1000))} rows={2} aria-label="Nova nota interna" placeholder="Ex.: cliente alérgico a amendoim; prometi 10% de desconto…"
        className="w-full rounded-2xl border border-[var(--pp-border)] px-3 py-2 text-sm leading-5 outline-none focus:border-[#012E46]" />
      <button type="button" disabled={!texto.trim() || ocupado} onClick={adicionar}
        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[12.5px] font-semibold text-[var(--pp-text-body)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 lg:min-h-[40px]">
        📝 Adicionar nota
      </button>
      {erro && <p role="alert" className="text-xs font-semibold text-[#C81E4A]">⚠ {erro}</p>}
      {notas === null
        ? <p className="text-xs text-[var(--pp-text-muted)]">Carregando notas…</p>
        : notas.length === 0
          ? <p className="text-xs text-[var(--pp-text-muted)]">Nenhuma nota ainda.</p>
          : (
            <ul className="space-y-2" aria-label="Lista de notas">
              {notas.map((n) => (
                <li key={n.id} className="rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.07)] px-3 py-2">
                  <p className="whitespace-pre-line break-words text-xs leading-5 text-[var(--pp-text)]">{n.texto}</p>
                  <p className="mt-1 flex items-center justify-between gap-2 text-[10.5px] text-[var(--pp-text-muted)]">
                    <span className="truncate">{n.autor ? `${n.autor} · ` : ""}{quando(n.criado_em)}</span>
                    {apagando === n.id
                      ? <span className="flex shrink-0 gap-2"><button type="button" disabled={ocupado} onClick={() => apagar(n.id)} className="min-h-[32px] font-semibold text-[#C81E4A] underline">Confirmar</button><button type="button" onClick={() => setApagando(null)} className="min-h-[32px] font-semibold underline">Cancelar</button></span>
                      : <button type="button" onClick={() => setApagando(n.id)} className="min-h-[32px] shrink-0 font-semibold underline" aria-label="Apagar nota">Apagar</button>}
                  </p>
                </li>
              ))}
            </ul>
          )}
    </section>
  );
}

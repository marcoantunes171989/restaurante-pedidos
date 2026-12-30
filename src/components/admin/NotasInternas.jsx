import { useEffect, useRef, useState } from "react";
import { NotebookPen, TriangleAlert } from "lucide-react";
import { PrimeButton } from "../Prime";
import { CRM_ROTULO as rotulo, CRM_TEXTAREA } from "./CrmUi";
import { CarregandoTexto } from "../Estados.jsx";

// Notas internas de uma conversa do WhatsApp (migration 315): recados da EQUIPE para o próximo
// atendente. Nunca são enviadas ao cliente. Usado no Atendimento e no CRM passivo.
// `api` precisa de notas / notaSalvar / notaRemover; sem a 315 (notas() devolve null) o bloco se esconde.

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
      <p className={rotulo}>Notas internas <span className="ml-1 normal-case tracking-normal text-xs font-medium">· só a equipe vê</span></p>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 1000))} rows={2} aria-label="Nova nota interna" placeholder="Ex.: cliente alérgico a amendoim; prometi 10% de desconto…"
        className={CRM_TEXTAREA} />
      <PrimeButton variante="ghost" disabled={!texto.trim() || ocupado} onClick={adicionar}>
        <NotebookPen className="h-4 w-4" aria-hidden="true" />Adicionar nota
      </PrimeButton>
      {erro && <p role="alert" className="text-xs font-semibold text-[#C81E4A]"><TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />{erro}</p>}
      {notas === null
        ? <CarregandoTexto rotulo="Carregando notas…" />
        : notas.length === 0
          ? <p className="text-xs text-[var(--pp-text-muted)]">Nenhuma nota ainda.</p>
          : (
            <ul className="space-y-2" aria-label="Lista de notas">
              {notas.map((n) => (
                <li key={n.id} className="rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.07)] px-3 py-2">
                  <p className="whitespace-pre-line break-words text-xs leading-5 text-[var(--pp-text)]">{n.texto}</p>
                  <p className="mt-1 flex items-center justify-between gap-2 text-xs text-[var(--pp-text-muted)]">
                    <span className="pp-cabe">{n.autor ? `${n.autor} · ` : ""}{quando(n.criado_em)}</span>
                    {apagando === n.id
                      ? <span className="flex shrink-0 gap-2"><PrimeButton disabled={ocupado} onClick={() => apagar(n.id)} variante="danger">Confirmar</PrimeButton><button type="button" onClick={() => setApagando(null)} className="min-h-[32px] font-semibold underline">Cancelar</button></span>
                      : <button type="button" onClick={() => setApagando(n.id)} className="min-h-[32px] shrink-0 font-semibold underline" aria-label="Apagar nota">Apagar</button>}
                  </p>
                </li>
              ))}
            </ul>
          )}
    </section>
  );
}

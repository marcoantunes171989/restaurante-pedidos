import { useEffect, useRef, useState } from "react";

// Notas internas de uma conversa do WhatsApp (migration 315): recados da EQUIPE para o próximo
// atendente. Nunca são enviadas ao cliente. Visual: whatsapp.css (a tela de Atendimento).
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
    <section aria-label="Notas internas" data-testid="notas-internas">
      <h3>Anotações da equipe</h3>
      {notas === null ? <p className="dp-detalhe">Carregando as anotações</p> : (
        <ul className="wz-notas" aria-label="Lista de notas">
          {notas.map((n) => (
            <li key={n.id}>
              <p>{n.texto}</p>
              <p className="dp-detalhe">{[n.autor, quando(n.criado_em)].filter(Boolean).join(", ")}{" "}
                {apagando === n.id
                  ? <><button type="button" disabled={ocupado} onClick={() => apagar(n.id)}>Confirmar</button>{" "}<button type="button" onClick={() => setApagando(null)}>Cancelar</button></>
                  : <button type="button" onClick={() => setApagando(n.id)} aria-label="Apagar nota">Apagar</button>}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="wz-campos">
        <textarea value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 1000))} rows={2} aria-label="Nova nota interna" placeholder="O cliente não vê" className="wz-campo pp-controle-livre" />
        <button type="button" className="rs-bt" disabled={!texto.trim() || ocupado} onClick={adicionar}>Anotar</button>
      </div>
      {erro && <p role="alert" className="dp-detalhe dp-ruim">{erro}</p>}
    </section>
  );
}

// Página que o link do WhatsApp abre (/cardapio/acompanhar?p=<pedido>&k=<código>, migration 309):
// o cliente acompanha o pedido sem login — situação, código de entrega e o entregador no mapa
// (só entre a saída e a confirmação). Atualiza sozinha a cada 10 s e para quando termina.
import { useEffect, useState } from "react";
import { rotuloNumeroPedido } from "../../lib/numeroPedido";
import { acompanharPorLink, funcaoAusente } from "../../lib/entregadoresApi";
import { embedGoogleMaps, haQuantoTempo, linkGoogleMaps } from "../../lib/geo";
import { hora, situacaoDoPedido } from "../../lib/acompanharLink.js";
import "../../styles/cardapio-premium.css";

const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ETAPAS = [["recebido", "Recebido"], ["preparando", "Em preparo"], ["pronto", "Pronto"], ["saiu", "Saiu para entrega"], ["entregue", "Entregue"]];

export default function CardapioAcompanharLink({ consultar = acompanharPorLink, intervaloMs = 10000 }) {
  const params = new URLSearchParams(window.location.search);
  const pedidoId = params.get("p") || "";
  const token = params.get("k") || "";
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [agora, setAgora] = useState(() => Date.now());

  useEffect(() => {
    let vivo = true;
    let parar = false;
    const buscar = () => {
      if (parar) return;
      consultar(pedidoId, token)
        .then((r) => {
          if (!vivo) return;
          setAgora(Date.now());
          if (!r?.ok) { setErro(r?.motivo === "link_expirado" ? "Este link já expirou. Fale com a loja pelo WhatsApp." : "Link inválido. Confira se abriu o link completo da mensagem."); parar = true; return; }
          setErro(""); setD(r);
          if (r.entregueEm || r.status === "entregue" || r.status === "cancelado") parar = true;
        })
        .catch((e) => { if (vivo) setErro(funcaoAusente(e) ? "Acompanhamento indisponível no momento." : "Sem conexão agora. Tentando de novo…"); });
    };
    buscar();
    const id = setInterval(buscar, intervaloMs);
    return () => { vivo = false; clearInterval(id); };
  }, [pedidoId, token, consultar, intervaloMs]);

  const { etapa, titulo } = situacaoDoPedido(d);
  const total = (d?.itens || []).reduce((s, i) => s + (Number(i.preco) || 0) * (Number(i.qtd) || 0), 0) + (Number(d?.taxaEntrega) || 0);
  const p = d?.posicao;

  return (
    <div className="cx cx-tela" style={{ minHeight: "100dvh" }} data-testid="acompanhar-link">
      <div className="cx-corpo" style={{ maxWidth: 520, margin: "0 auto", padding: 16, display: "grid", gap: 12 }}>
        <header style={{ textAlign: "center", paddingTop: 8 }}>
          <p className="cx-cap">{d?.loja?.nome || "Acompanhar pedido"}</p>
          {d && <h1 className="cx-display" style={{ fontSize: 24, fontWeight: 700, margin: "4px 0 0" }}>{rotuloNumeroPedido({ numero: d.numero, id: d.pedidoId })}</h1>}
        </header>

        {erro && <section className="cx-card" role="alert"><p style={{ margin: 0, fontWeight: 600 }}>{erro}</p></section>}
        {!d && !erro && <section className="cx-card"><p style={{ margin: 0 }}>Carregando…</p></section>}

        {d && (
          <>
            <section className="cx-card" aria-live="polite" style={{ display: "grid", gap: 10 }}>
              <p className="cx-display" style={{ fontSize: 24, fontWeight: 700, margin: 0 }} data-testid="titulo-acompanhar">{titulo}</p>
              {d.entregadorNome && etapa >= 3 && <p className="cx-ck-ajuda" style={{ margin: 0 }}>Entregador: <b>{d.entregadorNome}</b>{d.saiuEm ? ` · saiu às ${hora(d.saiuEm)}` : ""}</p>}
              {etapa >= 0 && (
                <ol style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 4, listStyle: "none", padding: 0, margin: 0 }} aria-label="Etapas do pedido">
                  {ETAPAS.map(([k, rotulo], i) => (
                    <li key={k} style={{ textAlign: "center", fontSize: 12, fontWeight: i === etapa ? 700 : 500, color: i <= etapa ? "#012E46" : "#98A2B3" }}>
                      <span style={{ display: "block", height: 6, borderRadius: 6, marginBottom: 4, background: i <= etapa ? "#F38525" : "#E5E7EB" }} />
                      {rotulo}
                    </li>
                  ))}
                </ol>
              )}
              {d.status === "cancelado" && d.motivoCancelamento && <p style={{ margin: 0 }}>Motivo: {d.motivoCancelamento}</p>}
            </section>

            {d.codigoEntrega && (
              <section className="cx-card cx-mp-codigo" aria-label="Código de entrega" data-testid="codigo-acompanhar">
                <p className="cx-cap">CÓDIGO DE ENTREGA</p>
                <p className="cx-mp-codigo-num">{d.codigoEntrega}</p>
                <p className="cx-ck-ajuda">Informe ao entregador ao receber o pedido.</p>
              </section>
            )}

            {etapa === 3 && (
              <section className="cx-card" aria-label="Onde está o entregador" style={{ display: "grid", gap: 8 }} data-testid="mapa-acompanhar">
                <p className="cx-cap">ONDE ESTÁ O ENTREGADOR</p>
                {p ? (
                  <>
                    <iframe title="Mapa do entregador" src={embedGoogleMaps(p, 15)} loading="lazy" referrerPolicy="no-referrer-when-downgrade"
                      style={{ width: "100%", height: 260, border: 0, borderRadius: 16 }} />
                    <p className="cx-ck-ajuda" style={{ margin: 0 }}>
                      Posição {haQuantoTempo(p.em, agora)}{p.precisao != null ? ` · precisão de ${Math.round(p.precisao)} m` : ""} ·{" "}
                      <a href={linkGoogleMaps(p)} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, color: "inherit", textDecoration: "underline" }}>abrir no Google Maps</a>
                    </p>
                  </>
                ) : <p className="cx-ck-ajuda" style={{ margin: 0 }}>A posição aparece aqui assim que o GPS do entregador for ligado.</p>}
              </section>
            )}

            <section className="cx-card" style={{ display: "grid", gap: 6 }}>
              <p className="cx-cap">SEU PEDIDO</p>
              {(d.itens || []).map((i, n) => (
                <p key={`${i.nome}-${n}`} style={{ margin: 0, display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span>{Number(i.qtd) || 1}x {i.nome}</span><span>{brl((Number(i.preco) || 0) * (Number(i.qtd) || 0))}</span>
                </p>
              ))}
              {Number(d.taxaEntrega) > 0 && <p style={{ margin: 0, display: "flex", justifyContent: "space-between" }}><span>Taxa de entrega</span><span>{brl(d.taxaEntrega)}</span></p>}
              <p style={{ margin: 0, display: "flex", justifyContent: "space-between", fontWeight: 700 }}><span>Total</span><span>{brl(total)}</span></p>
              {d.pagamentoForma && <p className="cx-ck-ajuda" style={{ margin: 0 }}>{d.statusPagamento === "pago" ? "Pago" : `Pagamento na entrega: ${d.pagamentoForma}`}</p>}
            </section>

            {d.loja?.prefixo && (
              <a className="cx-sec" href={`/cardapio?e=${encodeURIComponent(d.loja.prefixo)}`} style={{ textAlign: "center" }}>Ver o cardápio</a>
            )}
          </>
        )}
      </div>
    </div>
  );
}

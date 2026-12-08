// Cliente acompanha o entregador no mapa (migration 306): só entre a saída do
// pedido e a confirmação com o código. Consulta pelo telefone do pedido, igual
// ao acompanhamento; o banco nunca devolve o caminho nem outras entregas.
import { useEffect, useState } from "react";
import { funcaoAusente, localizacaoDaEntrega } from "../../lib/entregadoresApi";
import { embedGoogleMaps, haQuantoTempo, linkGoogleMaps } from "../../lib/geo";

export default function CardapioRastreioEntregador({ lojaId, telefone, pedidoId, intervaloMs = 10000, consultar = localizacaoDaEntrega }) {
  const [dados, setDados] = useState(null);
  const [agora, setAgora] = useState(() => Date.now());

  useEffect(() => {
    if (!lojaId || !telefone || !pedidoId) return undefined;
    let vivo = true;
    let parar = false;
    const buscar = () => {
      if (parar) return;
      consultar(lojaId, telefone, pedidoId)
        .then((r) => { if (vivo) { setDados(r); setAgora(Date.now()); if (r && r.ativo === false && r.motivo === "entrega_encerrada") parar = true; } })
        .catch((e) => { if (vivo && funcaoAusente(e)) { parar = true; setDados({ ativo: false, motivo: "sem_banco" }); } });
    };
    buscar();
    const id = setInterval(buscar, intervaloMs);
    return () => { vivo = false; clearInterval(id); };
  }, [lojaId, telefone, pedidoId, intervaloMs, consultar]);

  if (!dados?.ativo) return null;
  const p = dados.posicao;
  return (
    <section className="cx-card" aria-label="Onde está o entregador" data-testid="rastreio-entregador" style={{ display: "grid", gap: 8 }}>
      <p className="cx-cap">ONDE ESTÁ O ENTREGADOR</p>
      {p ? (
        <>
          <iframe title="Mapa do entregador" src={embedGoogleMaps(p, 15)} loading="lazy" referrerPolicy="no-referrer-when-downgrade"
            style={{ width: "100%", height: 240, border: 0, borderRadius: 16 }} />
          <p className="cx-ck-ajuda">
            {dados.entregadorNome ? `${dados.entregadorNome} · ` : ""}posição {haQuantoTempo(p.em, agora)}
            {p.precisao != null ? ` · precisão de ${Math.round(p.precisao)} m` : ""} ·{" "}
            <a href={linkGoogleMaps(p)} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, color: "inherit", textDecoration: "underline" }}>abrir no Google Maps</a>
          </p>
        </>
      ) : (
        <p className="cx-ck-ajuda">O entregador já saiu. A posição aparece aqui assim que o GPS dele for ligado.</p>
      )}
    </section>
  );
}

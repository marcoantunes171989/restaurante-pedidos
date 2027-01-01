// Alertas da tela Entregadores: GPS parado no meio da rota, entrega confirmada
// sem GPS e entrega confirmada longe do endereço (esta, com a chave do Google).
// Lê app_entregas_mapa (306) e app_entrega_trajeto (308); não grava nada.
import { useEffect, useMemo, useState } from "react";
import { funcaoAusente, mapaEntregas, trajetoDaEntrega } from "../../../lib/entregadoresApi";
import { alertaDaConfirmacao, alertasGpsParado, confirmadasHoje, MINUTOS_GPS_PARADO } from "../../../lib/alertasEntrega";
import { enderecoEmLinha } from "../../../lib/enderecoEntrega";
import { formatarDistancia } from "../../../lib/geo";
import { geocodificar, temChaveGoogleMaps } from "../../../lib/googleMaps";
import { hora } from "../../../lib/relatorios/analiseEntregas.js";

const trajetos = new Map(); // pedido confirmado → trajeto (não muda depois da confirmação)

const entregas = (n) => (n === 1 ? "1 entrega" : `${n} entregas`);
/** [título, explicação, é grave]. */
function textoDoAlerta(a) {
  if (a.tipo === "gps_parado") return [`GPS de ${a.nome} parado há ${a.minutos} min`, `${entregas(a.faltam)} na rua. Peça para abrir Entregas no celular.`, true];
  if (a.tipo === "gps_sem_sinal") return [`O GPS de ${a.nome} ainda não ligou`, `Saiu há ${a.minutos} min com ${entregas(a.faltam)}.`];
  const pedido = `Pedido ${a.numero ?? String(a.pedidoId).slice(-4)}, ${a.cliente || "cliente"}`, por = a.entregador ? ` por ${a.entregador}` : "";
  if (a.tipo === "sem_gps") return [`${pedido}, confirmado sem GPS`, `Às ${hora(a.em)}${por}.`];
  return [`${pedido}, confirmado longe do endereço`, `A ${formatarDistancia(a.distancia)}${por}. Confira com o cliente.`, true];
}

export default function AlertasEntregas({ lojaId = null, orders = [], intervaloMs = 30000, carregarMapa = mapaEntregas, carregarTrajeto = trajetoDaEntrega }) {
  const [mapa, setMapa] = useState([]);
  const [agora, setAgora] = useState(() => Date.now());
  const [confirmacoes, setConfirmacoes] = useState([]);
  const [semBanco, setSemBanco] = useState(false);

  // GPS parado: consulta o mapa a cada 30 s.
  useEffect(() => {
    let vivo = true;
    const buscar = () => carregarMapa(lojaId)
      .then((l) => { if (vivo) { setMapa(l); setAgora(Date.now()); } })
      .catch((e) => { if (vivo && funcaoAusente(e)) setSemBanco(true); });
    buscar();
    const id = setInterval(() => { if (!document.hidden) buscar(); }, intervaloMs);
    return () => { vivo = false; clearInterval(id); };
  }, [lojaId, intervaloMs, carregarMapa]);

  // Confirmações de hoje: o trajeto de cada uma (guardado na sessão) e, com a chave, a distância.
  const hoje = useMemo(() => confirmadasHoje(orders), [orders]);
  const chaveHoje = hoje.map((o) => o.id).join(",");
  useEffect(() => {
    let vivo = true;
    (async () => {
      const achados = [];
      for (const o of hoje) {
        try {
          if (!trajetos.has(o.id)) trajetos.set(o.id, await carregarTrajeto(o.id));
        } catch (e) { if (funcaoAusente(e)) { if (vivo) setSemBanco(true); return; } continue; }
        const t = trajetos.get(o.id);
        const destino = t?.comprovante && temChaveGoogleMaps() ? await geocodificar(enderecoEmLinha(t.endereco)) : null;
        const alerta = alertaDaConfirmacao(o, t, destino);
        if (alerta) achados.push(alerta);
      }
      if (vivo) setConfirmacoes(achados);
    })();
    return () => { vivo = false; };
  }, [chaveHoje]); // eslint-disable-line react-hooks/exhaustive-deps

  const alertas = useMemo(() => [...alertasGpsParado(mapa, agora), ...confirmacoes], [mapa, agora, confirmacoes]);
  if (semBanco || alertas.length === 0) return null;

  return (
    <section className="dp-cartao op-quadro ge-aviso" aria-label="Alertas das entregas" data-testid="alertas-entregas">
      <h2 className="pp-titulo-item">Precisa de atenção</h2>
      <p className="dp-detalhe">GPS parado há {MINUTOS_GPS_PARADO} min ou mais e entregas de hoje confirmadas sem GPS{temChaveGoogleMaps() ? " ou longe do endereço" : ""}</p>
      <ul className="op-linhas">
        {alertas.map((a) => { const [titulo, texto, grave] = textoDoAlerta(a); return <li key={a.chave} className="op-linha" data-testid="alerta-entrega"><div className="op-texto"><p className="op-titulo"><b className={grave ? "dp-ruim" : undefined}>{titulo}</b></p><p>{texto}</p></div></li>; })}
      </ul>
    </section>
  );
}

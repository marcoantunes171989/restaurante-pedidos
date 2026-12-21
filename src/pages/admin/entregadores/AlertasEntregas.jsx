// Alertas da tela Entregadores: GPS parado no meio da rota, entrega confirmada
// sem GPS e entrega confirmada longe do endereço (esta, com a chave do Google).
// Lê app_entregas_mapa (306) e app_entrega_trajeto (308); não grava nada.
import { useEffect, useMemo, useState } from "react";
import { BellRing, CheckCircle2, MapPinOff, SatelliteDish, TriangleAlert } from "lucide-react";
import { Cartao } from "../../../components/graficos/Graficos.jsx";
import { funcaoAusente, mapaEntregas, trajetoDaEntrega } from "../../../lib/entregadoresApi";
import { alertaDaConfirmacao, alertasGpsParado, confirmadasHoje, MINUTOS_GPS_PARADO } from "../../../lib/alertasEntrega";
import { enderecoEmLinha } from "../../../lib/enderecoEntrega";
import { formatarDistancia } from "../../../lib/geo";
import { geocodificar, temChaveGoogleMaps } from "../../../lib/googleMaps";
import { hora } from "../../../lib/relatorios/analiseEntregas.js";

const trajetos = new Map(); // pedido confirmado → trajeto (não muda depois da confirmação)

const ESTILO = {
  gps_parado: { Icone: SatelliteDish, cor: "#C81E4A", fundo: "#FDF2F5" },
  gps_sem_sinal: { Icone: SatelliteDish, cor: "#F38525", fundo: "rgba(243,133,37,0.10)" },
  sem_gps: { Icone: MapPinOff, cor: "#F38525", fundo: "rgba(243,133,37,0.10)" },
  longe: { Icone: TriangleAlert, cor: "#C81E4A", fundo: "#FDF2F5" },
};

function textoDoAlerta(a) {
  if (a.tipo === "gps_parado") return `GPS de ${a.nome} parado há ${a.minutos} min, com ${a.faltam} entrega(s) na rua. Peça para ele abrir "Entregas" no celular.`;
  if (a.tipo === "gps_sem_sinal") return `${a.nome} saiu há ${a.minutos} min e o GPS ainda não ligou (${a.faltam} entrega(s) na rua).`;
  if (a.tipo === "sem_gps") return `Pedido #${a.numero ?? String(a.pedidoId).slice(-4)} (${a.cliente || "cliente"}) confirmado às ${hora(a.em)} sem GPS${a.entregador ? ` por ${a.entregador}` : ""}.`;
  return `Pedido #${a.numero ?? String(a.pedidoId).slice(-4)} (${a.cliente || "cliente"}) confirmado a ${formatarDistancia(a.distancia)} do endereço${a.entregador ? ` por ${a.entregador}` : ""}. Confira com o cliente.`;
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
  if (semBanco) return null;

  return (
    <Cartao titulo="Alertas das entregas" descricao={`GPS parado há ${MINUTOS_GPS_PARADO} min ou mais e confirmações de hoje sem GPS${temChaveGoogleMaps() ? " ou longe do endereço" : ""}.`}
      acao={alertas.length ? <span className="inline-flex items-center gap-1 rounded-full bg-[#C81E4A] px-2.5 py-1 text-xs font-semibold text-white"><BellRing className="h-3.5 w-3.5" aria-hidden="true" />{alertas.length}</span> : null}>
      <div data-testid="alertas-entregas">
        {alertas.length === 0 ? (
          <p className="flex items-center gap-2 rounded-xl bg-[#DFF3E6] px-3 py-2 text-[12.5px] font-semibold text-[#1F7A3D]">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Tudo certo: nenhum GPS parado e nenhuma confirmação de hoje para conferir.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {alertas.map((a) => {
              const e = ESTILO[a.tipo];
              return (
                <li key={a.chave} className="flex items-start gap-2 rounded-xl px-3 py-2 text-[12.5px] font-semibold" style={{ background: e.fundo, color: e.cor }} data-testid="alerta-entrega">
                  <e.Icone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{textoDoAlerta(a)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Cartao>
  );
}

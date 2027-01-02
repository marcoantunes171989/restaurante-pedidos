// Trajeto de uma entrega e o comprovante da confirmação (migration 308): o
// caminho da saída até o código e o ponto de GPS de onde o código foi digitado.
// Com a chave do Google Maps: mapa do Google e a distância até o endereço.
// Sem a chave: desenho do caminho e links que abrem o Google Maps.
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, MapPinned, Route, TriangleAlert } from "lucide-react";
import { funcaoAusente, formatarMinutos, mensagemDeErroEntrega, trajetoDaEntrega } from "../../../lib/entregadoresApi";
import { enderecoEmLinha } from "../../../lib/enderecoEntrega";
import { distanciaMetros, distanciaPercorrida, formatarDistancia, linkGoogleMaps, linkRotaGoogleMaps, linkTrajetoGoogleMaps, situacaoDistancia } from "../../../lib/geo";
import { carregarGoogleMaps, geocodificar, temChaveGoogleMaps } from "../../../lib/googleMaps";
import { hora } from "../../../lib/relatorios/analiseEntregas.js";
import { CarregandoTexto } from "../../../components/Estados.jsx";

const TOM = {
  perto: { cor: "#15803D", fundo: "#DFF3E6", Icone: CheckCircle2 },
  atencao: { cor: "#F38525", fundo: "rgba(243,133,37,0.12)", Icone: TriangleAlert },
  longe: { cor: "#DC2626", fundo: "#FDF2F5", Icone: TriangleAlert },
  neutro: { cor: "#344054", fundo: "#F1F4F6", Icone: MapPinned },
};

/** Desenho do caminho em SVG (sem mapa de fundo), funciona sem chave. */
function DesenhoTrajeto({ pontos, comprovante, destino }) {
  const todos = [...pontos, ...(comprovante ? [comprovante] : []), ...(destino ? [destino] : [])];
  if (!todos.length) return null;
  const lat0 = todos.reduce((s, p) => s + p.lat, 0) / todos.length;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xs = todos.map((p) => p.lng * kx), ys = todos.map((p) => -p.lat);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const W = 320, H = 180, m = 14;
  const esc = Math.min((W - 2 * m) / Math.max(maxX - minX, 1e-6), (H - 2 * m) / Math.max(maxY - minY, 1e-6));
  const ox = (W - (maxX - minX) * esc) / 2, oy = (H - (maxY - minY) * esc) / 2;
  const p2 = (p) => [ox + (p.lng * kx - minX) * esc, oy + (-p.lat - minY) * esc];
  const linha = pontos.map((p) => p2(p).map((n) => n.toFixed(1)).join(",")).join(" ");
  const [sx, sy] = pontos.length ? p2(pontos[0]) : [0, 0];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[180px] w-full rounded-xl bg-[#F7F9FA]" role="img" aria-label="Desenho do trajeto da entrega" data-testid="desenho-trajeto">
      {pontos.length > 1 && <polyline points={linha} fill="none" stroke="#012E46" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />}
      {pontos.length > 0 && <g><circle cx={sx} cy={sy} r="6" fill="#FFFFFF" stroke="#012E46" strokeWidth="3" /><text x={sx + 9} y={sy + 4} fontSize="14" fill="#475467">saída</text></g>}
      {destino && (() => { const [x, y] = p2(destino); return <g><rect x={x - 5} y={y - 5} width="10" height="10" fill="#FFFFFF" stroke="#F38525" strokeWidth="3" /><text x={x + 9} y={y + 4} fontSize="14" fill="#475467">endereço</text></g>; })()}
      {comprovante && (() => { const [x, y] = p2(comprovante); return <g><circle cx={x} cy={y} r="7" fill="#15803D" stroke="#FFFFFF" strokeWidth="2" /><text x={x + 10} y={y - 6} fontSize="14" fill="#15803D">código</text></g>; })()}
    </svg>
  );
}

/** Mapa do Google com o caminho, a saída, o endereço e o ponto da confirmação. */
function MapaTrajetoGoogle({ pontos, comprovante, destino, onFalha }) {
  const div = useRef(null);
  useEffect(() => {
    let vivo = true;
    carregarGoogleMaps().then((gm) => {
      if (!vivo || !div.current) return;
      const mapa = new gm.Map(div.current, { zoom: 15, center: pontos[0] || comprovante || destino, mapTypeControl: false, streetViewControl: false, clickableIcons: false });
      const limites = new gm.LatLngBounds();
      if (pontos.length > 1) new gm.Polyline({ map: mapa, path: pontos, strokeColor: "#012E46", strokeOpacity: 0.85, strokeWeight: 4 });
      if (pontos[0]) new gm.Marker({ map: mapa, position: pontos[0], title: "Saída", label: { text: "S", color: "#FFFFFF" }, icon: { path: gm.SymbolPath.CIRCLE, scale: 10, fillColor: "#012E46", fillOpacity: 1, strokeColor: "#FFFFFF", strokeWeight: 2 } });
      if (destino) new gm.Marker({ map: mapa, position: destino, title: "Endereço do cliente" });
      if (comprovante) {
        new gm.Marker({ map: mapa, position: comprovante, title: "Onde o código foi digitado", label: { text: "✓", color: "#FFFFFF" }, icon: { path: gm.SymbolPath.CIRCLE, scale: 11, fillColor: "#15803D", fillOpacity: 1, strokeColor: "#FFFFFF", strokeWeight: 2 } });
        if (comprovante.precisao > 10) new gm.Circle({ map: mapa, center: comprovante, radius: comprovante.precisao, strokeOpacity: 0, fillColor: "#15803D", fillOpacity: 0.12 });
      }
      [...pontos, comprovante, destino].filter(Boolean).forEach((p) => limites.extend(p));
      if (!limites.isEmpty()) mapa.fitBounds(limites, 40);
    }).catch(() => onFalha?.());
    return () => { vivo = false; };
  }, [pontos, comprovante, destino, onFalha]);
  return <div ref={div} className="h-[240px] w-full overflow-hidden rounded-xl bg-[#F1F4F6]" role="region" aria-label="Mapa do trajeto" data-testid="mapa-trajeto-google" />;
}

export default function TrajetoEntrega({ pedidoId, carregar = trajetoDaEntrega }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [destino, setDestino] = useState(null);
  const [semMapa, setSemMapa] = useState(!temChaveGoogleMaps());

  useEffect(() => {
    let vivo = true;
    carregar(pedidoId)
      .then((r) => { if (vivo) setDados(r || { ok: false }); })
      .catch((e) => { if (vivo) setErro(funcaoAusente(e) ? "O trajeto aparece depois da atualização do banco de dados." : mensagemDeErroEntrega(e)); });
    return () => { vivo = false; };
  }, [pedidoId, carregar]);

  const texto = enderecoEmLinha(dados?.endereco);
  useEffect(() => {
    if (!texto || !temChaveGoogleMaps()) return undefined;
    let vivo = true;
    geocodificar(texto).then((p) => { if (vivo) setDestino(p); });
    return () => { vivo = false; };
  }, [texto]);

  const pontos = useMemo(() => (dados?.pontos || []).map(([lat, lng, em]) => ({ lat, lng, em })), [dados]);
  const comprovante = dados?.comprovante || null;
  const falhaMapa = useMemo(() => () => setSemMapa(true), []);

  if (erro) return <p className="text-[13px] font-semibold text-[#667085]">{erro}</p>;
  if (!dados) return <CarregandoTexto rotulo="Carregando o trajeto…" />;
  if (!dados.ok) return null;

  const distancia = comprovante && destino ? distanciaMetros(comprovante, destino) : null;
  const situacao = situacaoDistancia(distancia);
  const tom = TOM[situacao || "neutro"];
  const percorrido = distanciaPercorrida(pontos);
  const duracaoMin = dados.saiuEm && dados.entregueEm ? (new Date(dados.entregueEm) - new Date(dados.saiuEm)) / 60000 : null;

  let comprovanteTexto;
  if (!dados.entregueEm) comprovanteTexto = "Ainda na rua: o caminho vai até agora.";
  else if (!comprovante) comprovanteTexto = `Código confirmado às ${hora(dados.entregueEm)}, mas o celular não mandou o GPS nesse momento.`;
  else if (distancia != null) comprovanteTexto = `Código confirmado a ${formatarDistancia(distancia)} do endereço${situacao === "longe" ? ", longe do endereço do cliente" : situacao === "atencao" ? ", confira com o cliente" : ""}.`;
  else comprovanteTexto = `Código confirmado às ${hora(dados.entregueEm)} neste ponto (precisão de ${Math.round(comprovante.precisao ?? 0)} m).`;

  return (
    <div className="space-y-2 rounded-xl border border-[var(--pp-border)] bg-white p-3" data-testid="trajeto-entrega">
      <p className="flex items-start gap-2 rounded-lg px-2.5 py-2 text-[13px] font-semibold" style={{ background: tom.fundo, color: tom.cor }} data-testid="comprovante-entrega">
        <tom.Icone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{comprovanteTexto}</span>
      </p>
      {pontos.length === 0 && !comprovante ? (
        <p className="text-[13px] text-[#667085]">Sem pontos de GPS nesta entrega (o celular do entregador estava com a localização desligada).</p>
      ) : semMapa ? (
        <DesenhoTrajeto pontos={pontos} comprovante={comprovante} destino={destino} />
      ) : (
        <MapaTrajetoGoogle pontos={pontos} comprovante={comprovante} destino={destino} onFalha={falhaMapa} />
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#667085]">
        <span className="inline-flex items-center gap-1"><Route className="h-3 w-3" aria-hidden="true" />{formatarDistancia(percorrido)} percorridos</span>
        {duracaoMin != null && <span>{formatarMinutos(duracaoMin)} da saída ao código</span>}
        <span>{pontos.length} {pontos.length === 1 ? "ponto" : "pontos"} de GPS</span>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {pontos.length > 1 && (
          <a href={linkTrajetoGoogleMaps(pontos)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#012E46] hover:underline">
            <ExternalLink className="h-3 w-3" aria-hidden="true" /> Abrir o trajeto no Google Maps
          </a>
        )}
        {comprovante && (
          <a href={texto ? linkRotaGoogleMaps(comprovante, texto) : linkGoogleMaps(comprovante)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#012E46] hover:underline">
            <MapPinned className="h-3 w-3" aria-hidden="true" /> {texto ? "Distância do ponto até o endereço no Google Maps" : "Ver o ponto da confirmação"}
          </a>
        )}
      </div>
    </div>
  );
}

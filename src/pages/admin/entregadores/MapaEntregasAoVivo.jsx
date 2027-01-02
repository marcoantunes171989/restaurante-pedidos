// Mapa ao vivo das entregas (migration 306): onde cada entregador está agora,
// o caminho desde a saída e a ordem das entregas (entregues e as que faltam).
// Com a chave do Google Maps (VITE_GOOGLE_MAPS_API_KEY): um mapa com todos.
// Sem a chave: o mapa do Google embutido na posição do entregador escolhido.
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Circle, Crosshair, ExternalLink, Gauge, Navigation } from "lucide-react";
import { CORES } from "../../../components/graficos/cores.js";
import { funcaoAusente, mapaEntregas, mensagemDeErroEntrega } from "../../../lib/entregadoresApi";
import { enderecoEmLinha } from "../../../lib/enderecoEntrega";
import { embedGoogleMaps, haQuantoTempo, linkGoogleMaps, linkRotaGoogleMaps } from "../../../lib/geo";
import { carregarGoogleMaps, temChaveGoogleMaps } from "../../../lib/googleMaps";
import { hora } from "../../../lib/relatorios/analiseEntregas.js";
import { CarregandoTexto } from "../../../components/Estados.jsx";
import { Botao, Quadro, Vazio } from "../../../components/painel/Pecas.jsx";

const CORES_MAPA = [CORES.laranja, CORES.petroleo, CORES.rampa[2], CORES.sucesso, CORES.rampa[0], CORES.perigo];
const corDe = (i) => CORES_MAPA[i % CORES_MAPA.length];
const geocodificados = new Map(); // endereço em texto → {lat,lng} | null (vale para a sessão)

function useRelogio(ms = 5000) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setAgora(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return agora;
}

/** Mapa do Google com todos os entregadores (precisa da chave). */
function MapaGoogle({ entregadores, selecionado, onFalha }) {
  const div = useRef(null);
  const mapa = useRef(null);
  const camadas = useRef([]);
  const enquadrado = useRef("");
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    let vivo = true;
    carregarGoogleMaps()
      .then((gm) => {
        if (!vivo || !div.current) return;
        mapa.current = new gm.Map(div.current, { center: { lat: -23.55, lng: -46.63 }, zoom: 13, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, clickableIcons: false });
        setPronto(true);
      })
      .catch(() => onFalha?.());
    return () => { vivo = false; };
  }, [onFalha]);

  useEffect(() => {
    const gm = window.google?.maps;
    if (!pronto || !gm || !mapa.current) return;
    camadas.current.forEach((c) => c.setMap(null));
    camadas.current = [];
    const limites = new gm.LatLngBounds();
    let temPonto = false;
    const geocoder = new gm.Geocoder();

    entregadores.forEach((e, i) => {
      const cor = corDe(i);
      const foco = selecionado == null || selecionado === e.entregadorId;
      const opac = foco ? 1 : 0.35;
      if (e.rastro?.length > 1) {
        camadas.current.push(new gm.Polyline({ map: mapa.current, path: e.rastro.map(([lat, lng]) => ({ lat, lng })), strokeColor: cor, strokeOpacity: 0.8 * opac, strokeWeight: 4 }));
      }
      if (e.posicao) {
        const p = { lat: e.posicao.lat, lng: e.posicao.lng };
        camadas.current.push(new gm.Marker({
          map: mapa.current, position: p, title: `${e.nome}, ${haQuantoTempo(e.posicao.em)}`, zIndex: 10,
          label: { text: String(e.nome || "?").charAt(0).toUpperCase(), color: "#FFFFFF", fontWeight: "600" },
          icon: { path: gm.SymbolPath.CIRCLE, scale: 13, fillColor: cor, fillOpacity: opac, strokeColor: "#FFFFFF", strokeWeight: 3 },
        }));
        if (e.posicao.precisao > 15) {
          camadas.current.push(new gm.Circle({ map: mapa.current, center: p, radius: e.posicao.precisao, strokeOpacity: 0, fillColor: cor, fillOpacity: 0.12 * opac }));
        }
        if (foco) { limites.extend(p); temPonto = true; }
      }
      // Destinos das entregas que faltam, numerados na ordem de saída.
      (e.entregas || []).forEach((en, ordem) => {
        if (en.entregueEm) return;
        const texto = enderecoEmLinha(en.endereco);
        if (!texto) return;
        const marcar = (pos) => {
          if (!pos || !mapa.current) return;
          camadas.current.push(new gm.Marker({
            map: mapa.current, position: pos, title: `${ordem + 1}. ${en.cliente || "Cliente"} — ${texto}`,
            label: { text: String(ordem + 1), color: cor, fontWeight: "600" },
            icon: { path: gm.SymbolPath.CIRCLE, scale: 10, fillColor: "#FFFFFF", fillOpacity: opac, strokeColor: cor, strokeWeight: 3 },
          }));
          if (foco && enquadrado.current !== `${selecionado}`) { limites.extend(pos); mapa.current.fitBounds(limites, 60); }
        };
        if (geocodificados.has(texto)) marcar(geocodificados.get(texto));
        else geocoder.geocode({ address: texto, region: "BR" }, (res, st) => {
          const pos = st === "OK" && res?.[0] ? { lat: res[0].geometry.location.lat(), lng: res[0].geometry.location.lng() } : null;
          geocodificados.set(texto, pos);
          marcar(pos);
        });
      });
    });
    // Enquadra ao abrir e quando troca o entregador escolhido (não a cada atualização, para não "pular").
    const chave = `${selecionado}`;
    if (temPonto && enquadrado.current !== chave) {
      mapa.current.fitBounds(limites, 60);
      if (limites.getNorthEast().equals(limites.getSouthWest())) mapa.current.setZoom(16);
      enquadrado.current = chave;
    }
  }, [pronto, entregadores, selecionado]);

  return <div ref={div} className="h-[360px] w-full overflow-hidden rounded-2xl bg-[#F1F4F6] sm:h-[440px]" role="region" aria-label="Mapa das entregas" data-testid="mapa-google" />;
}

/** Sem chave: o mapa embutido do Google na posição do entregador escolhido. */
function MapaEmbutido({ entregador }) {
  if (!entregador?.posicao) {
    return (
      <div className="flex h-[300px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--pp-border)] px-4 text-center sm:h-[400px]">
        <Crosshair className="h-6 w-6 text-[#98A2B3]" aria-hidden="true" />
        <p className="text-sm font-semibold text-[#475467]">Aguardando o GPS do entregador</p>
        <p className="text-xs text-[#667085]">A posição aparece quando ele abrir "Entregas" no celular com a localização liberada.</p>
      </div>
    );
  }
  return (
    <iframe title={`Mapa: ${entregador.nome}`} src={embedGoogleMaps(entregador.posicao)} loading="lazy" referrerPolicy="no-referrer-when-downgrade"
      className="h-[300px] w-full rounded-2xl border-0 sm:h-[400px]" data-testid="mapa-embutido" />
  );
}

function OrdemEntregas({ entregador, cor }) {
  const proxima = (entregador.entregas || []).findIndex((en) => !en.entregueEm);
  return (
    <ol className="mt-2 space-y-1.5" aria-label={`Entregas de ${entregador.nome} na ordem`}>
      {(entregador.entregas || []).map((en, i) => {
        const feito = !!en.entregueEm;
        const agora = i === proxima;
        const texto = enderecoEmLinha(en.endereco).replaceAll(" · ", ", ");
        return (
          <li key={en.id} className={`flex items-start gap-2 rounded-xl px-2 py-1.5 ${agora ? "bg-[#F0F4F6]" : ""}`} data-testid="ordem-entrega">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold"
              style={feito ? { background: "#DFF3E6", color: "#166534" } : { background: agora ? cor : "#FFFFFF", color: agora ? "#FFFFFF" : cor, border: `2px solid ${cor}` }}>
              {feito ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-[#1F2933]">
                Pedido {en.numero || String(en.id).slice(-4)}, {en.cliente || "Cliente"}
                <span className={`ml-1.5 text-[13px] font-semibold ${feito ? "text-[var(--pp-success)]" : agora ? "text-[#012E46]" : "text-[#667085]"}`}>
                  {feito ? `entregue ${hora(en.entregueEm)}` : agora ? "próxima" : "falta"}
                </span>
              </span>
              {texto && <span className="block pp-cabe text-[13px] text-[#667085]" title={texto}>{texto}</span>}
              {agora && texto && entregador.posicao && (
                <a href={linkRotaGoogleMaps(entregador.posicao, texto)} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[13px] font-semibold text-[#012E46] hover:underline">
                  <Navigation className="h-3 w-3" aria-hidden="true" /> Rota até o cliente
                </a>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function MapaEntregasAoVivo({ lojaId = null, carregar = mapaEntregas, intervaloMs = 10000 }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [semBanco, setSemBanco] = useState(false);
  const [selecionado, setSelecionado] = useState(null);
  const [usarEmbutido, setUsarEmbutido] = useState(!temChaveGoogleMaps());
  const [versao, setVersao] = useState(0);
  const agora = useRelogio();

  useEffect(() => {
    let vivo = true;
    const buscar = () => carregar(lojaId)
      .then((l) => { if (vivo) { setDados(l); setErro(""); setSemBanco(false); } })
      .catch((e) => { if (!vivo) return; if (funcaoAusente(e)) setSemBanco(true); else setErro(mensagemDeErroEntrega(e)); setDados((d) => d || []); });
    buscar();
    const id = setInterval(() => { if (!document.hidden) buscar(); }, intervaloMs);
    return () => { vivo = false; clearInterval(id); };
  }, [lojaId, carregar, intervaloMs, versao]);

  const lista = useMemo(() => dados || [], [dados]);
  const escolhido = lista.find((e) => e.entregadorId === selecionado) || lista.find((e) => e.posicao) || lista[0] || null;
  const falhaMapa = useMemo(() => () => setUsarEmbutido(true), []);

  return (
    <Quadro titulo="Mapa ao vivo" apoio="Onde cada um está e a ordem das entregas. Atualiza a cada 10 segundos" acoes={<Botao variante="ghost" aria-label="Atualizar o mapa" onClick={() => setVersao((v) => v + 1)}>Atualizar</Botao>}>
      <div data-testid="mapa-ao-vivo" style={{ marginTop: 14 }}>
        {semBanco ? (
          <p className="rounded-xl bg-[#F1F4F6] px-3 py-2 text-xs font-semibold text-[#344054]">O mapa aparece depois da atualização do banco de dados.</p>
        ) : dados === null ? (
          <CarregandoTexto />
        ) : lista.length === 0 ? (
          <Vazio titulo="Ninguém na rua agora.">O mapa mostra a posição do despacho até a última entrega ser confirmada com o código.</Vazio>
        ) : (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              {usarEmbutido ? <MapaEmbutido entregador={escolhido} /> : <MapaGoogle entregadores={lista} selecionado={selecionado} onFalha={falhaMapa} />}
              {usarEmbutido && <p className="mt-1.5 text-[13px] text-[#667085]">Mostrando o entregador escolhido. Com a chave do Google Maps configurada, todos aparecem no mesmo mapa com o caminho e os destinos.</p>}
            </div>
            <ul className="space-y-2" aria-label="Entregadores na rua">
              {lista.map((e, i) => {
                const cor = corDe(i);
                const ativo = escolhido?.entregadorId === e.entregadorId;
                const faltam = (e.entregas || []).filter((en) => !en.entregueEm).length;
                const kmh = e.posicao?.velocidade != null ? Math.round(e.posicao.velocidade * 3.6) : null;
                const velha = e.posicao && agora - new Date(e.posicao.em).getTime() > 120000;
                return (
                  <li key={e.entregadorId} className={`rounded-2xl border p-3 transition ${ativo ? "border-[#012E46] bg-white" : "border-transparent bg-[#F7F9FA]"}`} data-testid="entregador-mapa">
                    <button type="button" onClick={() => setSelecionado(ativo && selecionado != null ? null : e.entregadorId)} aria-pressed={ativo} className="flex w-full items-start gap-2.5 text-left">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold uppercase text-white" style={{ background: cor }} aria-hidden="true">{String(e.nome || "?").charAt(0)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block pp-cabe text-sm font-semibold text-[#1F2933]">{e.nome}</span>
                        <span className="block text-[13px] text-[#667085]">
                          {faltam} de {(e.entregas || []).length} faltando, saiu {hora(e.desde)}
                        </span>
                        {e.posicao ? (
                          <span className={`mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] ${velha ? "font-semibold text-[var(--pp-warning-text)]" : "text-[#475467]"}`}>
                            <span>GPS {haQuantoTempo(e.posicao.em, agora)}</span>
                            {e.posicao.precisao != null && <span>± {Math.round(e.posicao.precisao)} m</span>}
                            {kmh != null && <span className="inline-flex items-center gap-0.5"><Gauge className="h-3 w-3" aria-hidden="true" />{kmh} km/h</span>}
                          </span>
                        ) : <span className="mt-0.5 flex items-center gap-1 text-[13px] text-[#667085]"><Circle className="h-3 w-3" aria-hidden="true" />sem GPS ainda</span>}
                      </span>
                    </button>
                    {e.posicao && (
                      <a href={linkGoogleMaps(e.posicao)} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 pl-[42px] text-[13px] font-semibold text-[#012E46] hover:underline">
                        <ExternalLink className="h-3 w-3" aria-hidden="true" /> Abrir no Google Maps
                      </a>
                    )}
                    <div className="pl-[34px]"><OrdemEntregas entregador={e} cor={cor} /></div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {erro && <p role="alert" className="mt-2 text-xs font-semibold text-[var(--pp-danger)]">{erro}</p>}
      </div>
    </Quadro>
  );
}

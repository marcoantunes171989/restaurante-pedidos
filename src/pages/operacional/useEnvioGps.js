// Envio do GPS do celular do entregador enquanto ele tem entrega na rua
// (migration 306). Usa o GPS do aparelho com alta precisão, manda no máximo um
// ponto a cada poucos segundos (ou ao andar 20 m) e mantém a tela acesa
// enquanto estiver entregando — o navegador para o GPS com a tela apagada.
import { useEffect, useRef, useState } from "react";
import { funcaoAusente, registrarLocalizacao } from "../../lib/entregadoresApi";
import { deveEnviarPonto } from "../../lib/geo";

/**
 * estado: "desligado" (sem entrega na rua) | "pedindo" | "ativo" | "negado" |
 *         "indisponivel" (aparelho sem GPS) | "sem_banco" (migration 306 ausente) | "erro"
 */
export function useEnvioGps(ativo) {
  const [status, setStatus] = useState({ estado: "desligado", precisao: null, enviadoEm: null });
  const ultimo = useRef(null);
  const enviando = useRef(false);

  useEffect(() => {
    if (!ativo) { setStatus((s) => ({ ...s, estado: "desligado" })); return undefined; }
    if (typeof navigator === "undefined" || !navigator.geolocation) { setStatus((s) => ({ ...s, estado: "indisponivel" })); return undefined; }
    setStatus((s) => ({ ...s, estado: "pedindo" }));

    let travaTela = null;
    const pedirTelaAcesa = async () => {
      try { if (navigator.wakeLock && document.visibilityState === "visible") travaTela = await navigator.wakeLock.request("screen"); } catch { /* sem suporte: segue sem */ }
    };
    pedirTelaAcesa();
    const aoVoltar = () => { if (document.visibilityState === "visible") pedirTelaAcesa(); };
    document.addEventListener("visibilitychange", aoVoltar);

    const id = navigator.geolocation.watchPosition(async (pos) => {
      const ponto = { lat: pos.coords.latitude, lng: pos.coords.longitude, em: Date.now() };
      setStatus((s) => ({ ...s, estado: s.estado === "sem_banco" ? s.estado : "ativo", precisao: Math.round(pos.coords.accuracy) }));
      if (enviando.current || !deveEnviarPonto(ultimo.current, ponto)) return;
      enviando.current = true;
      try {
        await registrarLocalizacao({
          lat: ponto.lat, lng: ponto.lng, precisao: pos.coords.accuracy ?? null,
          velocidade: Number.isFinite(pos.coords.speed) ? pos.coords.speed : null,
          direcao: Number.isFinite(pos.coords.heading) ? pos.coords.heading : null,
        });
        ultimo.current = ponto;
        setStatus((s) => ({ ...s, enviadoEm: new Date().toISOString() }));
      } catch (e) {
        setStatus((s) => ({ ...s, estado: funcaoAusente(e) ? "sem_banco" : "erro" }));
      } finally { enviando.current = false; }
    }, (erro) => {
      setStatus((s) => ({ ...s, estado: erro.code === 1 ? "negado" : "erro" }));
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });

    return () => {
      navigator.geolocation.clearWatch(id);
      document.removeEventListener("visibilitychange", aoVoltar);
      travaTela?.release?.().catch(() => {});
    };
  }, [ativo]);

  return status;
}

/**
 * Manda um ponto de GPS AGORA (antes de confirmar o código): vira o comprovante
 * de onde a entrega foi confirmada (migration 308). Nunca impede a confirmação.
 */
export function enviarPontoAgora(limiteMs = 6000) {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(false);
  return new Promise((resolve) => {
    const desiste = setTimeout(() => resolve(false), limiteMs + 500);
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        await registrarLocalizacao({ lat: pos.coords.latitude, lng: pos.coords.longitude, precisao: pos.coords.accuracy ?? null });
        resolve(true);
      } catch { resolve(false); } finally { clearTimeout(desiste); }
    }, () => { clearTimeout(desiste); resolve(false); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: limiteMs });
  });
}

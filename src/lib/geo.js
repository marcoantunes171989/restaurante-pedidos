/** Contas de localização (GPS) usadas pelo envio do entregador e pelos mapas. */

/** Distância em metros entre dois pontos (fórmula de haversine). */
export function distanciaMetros(a, b) {
  if (!a || !b) return Infinity;
  const R = 6371000;
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Manda o ponto novo? Sim no primeiro, quando andou `metros` ou mais, ou quando
 * passou `segundos` desde o último envio (para o mapa saber que ele segue ali).
 */
export function deveEnviarPonto(ultimo, novo, { metros = 20, segundos = 15, agora = Date.now() } = {}) {
  if (!ultimo) return true;
  if (agora - ultimo.em >= segundos * 1000) return true;
  return distanciaMetros(ultimo, novo) >= metros;
}

/** "agora", "há 40 s", "há 3 min". */
export function haQuantoTempo(iso, agora = Date.now()) {
  if (!iso) return "";
  const s = Math.max(0, Math.round((agora - new Date(iso).getTime()) / 1000));
  if (s < 10) return "agora";
  if (s < 60) return `há ${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
}

/** Links do Google Maps (funcionam sem chave). */
export const linkGoogleMaps = (p) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
export const linkRotaGoogleMaps = (origem, destinoTexto) =>
  `https://www.google.com/maps/dir/?api=1&origin=${origem.lat},${origem.lng}&destination=${encodeURIComponent(destinoTexto)}&travelmode=driving`;
/** Mapa do Google embutido (iframe) num ponto — não precisa de chave. */
export const embedGoogleMaps = (p, zoom = 16) => `https://maps.google.com/maps?q=${p.lat},${p.lng}&z=${zoom}&output=embed`;

// Carrega a API JavaScript do Google Maps uma única vez.
// A chave vem de VITE_GOOGLE_MAPS_API_KEY (variável de ambiente da Vercel/HML).
// Sem chave, as telas usam o mapa embutido do Google num ponto (iframe), que não precisa de chave.

export const CHAVE_GOOGLE_MAPS = (import.meta.env?.VITE_GOOGLE_MAPS_API_KEY || "").trim();

let carregando = null;

export function temChaveGoogleMaps() {
  return CHAVE_GOOGLE_MAPS.length > 0;
}

/** Promessa com `google.maps`. Falha se não houver chave ou se o script não carregar. */
export function carregarGoogleMaps() {
  if (typeof window === "undefined") return Promise.reject(new Error("sem_navegador"));
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (!temChaveGoogleMaps()) return Promise.reject(new Error("sem_chave"));
  if (carregando) return carregando;
  carregando = new Promise((resolve, reject) => {
    const nomeRetorno = "__ppGoogleMapsPronto";
    window[nomeRetorno] = () => { resolve(window.google.maps); delete window[nomeRetorno]; };
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(CHAVE_GOOGLE_MAPS)}&v=weekly&language=pt-BR&region=BR&callback=${nomeRetorno}`;
    script.async = true;
    script.onerror = () => { carregando = null; reject(new Error("falha_ao_carregar")); };
    document.head.appendChild(script);
  });
  return carregando;
}

const enderecosAchados = new Map(); // texto do endereço → Promise<{lat,lng}|null> (vale para a sessão)

/** Coordenadas de um endereço (Geocoding do Google; precisa da chave). null se não achar. */
export function geocodificar(texto) {
  const chave = String(texto || "").trim();
  if (!chave) return Promise.resolve(null);
  if (!enderecosAchados.has(chave)) {
    enderecosAchados.set(chave, carregarGoogleMaps().then((gm) => new Promise((resolve) => {
      new gm.Geocoder().geocode({ address: chave, region: "BR" }, (res, st) => {
        resolve(st === "OK" && res?.[0] ? { lat: res[0].geometry.location.lat(), lng: res[0].geometry.location.lng() } : null);
      });
    })).catch(() => null));
  }
  return enderecosAchados.get(chave);
}

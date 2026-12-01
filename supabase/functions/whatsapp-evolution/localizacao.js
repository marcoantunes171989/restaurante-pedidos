// Localização enviada pelo cliente no WhatsApp → endereço aproximado
// (OpenStreetMap/Nominatim, sem chave). Só as coordenadas vão na consulta —
// nunca nome ou telefone. O endereço é APROXIMADO: rua e número sempre são
// confirmados com o cliente, e a equipe valida antes de sair para entrega.

const UF_POR_NOME = {
  acre: "AC", alagoas: "AL", amapa: "AP", amazonas: "AM", bahia: "BA", ceara: "CE", "distrito federal": "DF",
  "espirito santo": "ES", goias: "GO", maranhao: "MA", "mato grosso": "MT", "mato grosso do sul": "MS",
  "minas gerais": "MG", para: "PA", paraiba: "PB", parana: "PR", pernambuco: "PE", piaui: "PI",
  "rio de janeiro": "RJ", "rio grande do norte": "RN", "rio grande do sul": "RS", rondonia: "RO",
  roraima: "RR", "santa catarina": "SC", "sao paulo": "SP", sergipe: "SE", tocantins: "TO",
};
const semAcento = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Converte a resposta do Nominatim (jsonv2 + addressdetails) no endereço da loja. */
export function enderecoDoNominatim(j) {
  const a = j?.address || {};
  const iso = String(a["ISO3166-2-lvl4"] || "");
  return {
    cep: String(a.postcode || "").replace(/\D/g, "").slice(0, 8),
    rua: String(a.road || a.pedestrian || a.residential || "").trim(),
    numero: String(a.house_number || "").trim(),
    complemento: "",
    bairro: String(a.suburb || a.neighbourhood || a.quarter || a.city_district || "").trim(),
    cidade: String(a.city || a.town || a.village || a.municipality || "").trim(),
    uf: iso.startsWith("BR-") ? iso.slice(3) : (UF_POR_NOME[semAcento(a.state)] || ""),
    referencia: "",
  };
}

/** Endereço aproximado das coordenadas (null se o serviço não responder). */
export async function enderecoDaLocalizacao({ lat, lng } = {}, { fetchFn = fetch, timeoutMs = 6000 } = {}) {
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null;
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=pt-BR&lat=${Number(lat)}&lon=${Number(lng)}`;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchFn(url, { headers: { "User-Agent": "PedidoPrime/1.0 (atendimento WhatsApp)", Accept: "application/json" }, signal: ctl.signal });
    if (!r.ok) return null;
    const e = enderecoDoNominatim(await r.json());
    return e.rua || e.bairro || e.cidade ? e : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Uma linha legível: "Rua X, 123 — Bairro, Cidade/UF — CEP 00000-000". */
export function enderecoEmLinha(e) {
  if (!e) return "";
  const cep = e.cep?.length === 8 ? `CEP ${e.cep.slice(0, 5)}-${e.cep.slice(5)}` : "";
  return [[e.rua, e.numero].filter(Boolean).join(", "), [e.bairro, [e.cidade, e.uf].filter(Boolean).join("/")].filter(Boolean).join(", "), cep]
    .filter(Boolean).join(" — ");
}

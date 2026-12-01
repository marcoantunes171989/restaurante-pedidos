// ════════════════════════════════════════════════════════════
//  WhatsApp — regras de entrega da loja (as mesmas do Cardápio Externo:
//  taxa, tempo, pedido mínimo, bairros/regiões atendidos e observação)
//  e validação do endereço do cliente pelo CEP (ViaCEP, serviço online
//  e gratuito com a base dos Correios).
//
//  Sem Deno/IO direto: o fetch chega por parâmetro (testável no vitest).
// ════════════════════════════════════════════════════════════

const VIACEP = "https://viacep.com.br/ws";

/** "Jardim São Paulo" → "jardim sao paulo" (sem acento, minúsculo, espaços simples). */
export function normalizarTexto(s) {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

/** "8,50" | "R$ 8,50" | 8.5 → 8.5 */
export function moedaParaNumero(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const s = String(v ?? "").replace(/[^\d,.-]/g, "");
  if (!s) return 0;
  const n = s.includes(",") ? Number(s.replace(/\./g, "").replace(",", ".")) : Number(s);
  return Number.isFinite(n) ? n : 0;
}

/** Bairros/regiões atendidos (lista nova ou texto legado separado por vírgula). */
export function areasDaLoja(cfg = {}) {
  const lista = Array.isArray(cfg.areasAtendimento) && cfg.areasAtendimento.length
    ? cfg.areasAtendimento
    : String(cfg.areaAtendimento || "").split(",");
  return lista.map((a) => String(a || "").trim()).filter(Boolean);
}

/** Regras de entrega da loja num formato só. */
export function regrasEntrega(cfg = {}) {
  return {
    entrega: cfg.entrega === true,
    taxa: moedaParaNumero(cfg.taxaEntrega),
    tempoMin: Number(String(cfg.tempoEntregaMin ?? "").replace(/\D/g, "")) || null,
    minimo: moedaParaNumero(cfg.pedidoMinimo),
    areas: areasDaLoja(cfg),
    obs: String(cfg.obsEntrega || "").trim().slice(0, 300),
  };
}

const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Texto das regras de entrega para o prompt da IA. */
export function textoRegrasEntrega(cfg = {}) {
  const r = regrasEntrega(cfg);
  if (!r.entrega) return "A loja não faz entrega (só as outras modalidades).";
  return [
    `Taxa de entrega: ${r.taxa > 0 ? brl(r.taxa) : "grátis"}.`,
    r.tempoMin ? `Tempo médio de entrega: cerca de ${r.tempoMin} min.` : "",
    r.minimo > 0 ? `Pedido mínimo: ${brl(r.minimo)}.` : "",
    r.areas.length ? `Bairros/regiões atendidos: ${r.areas.slice(0, 60).join(", ")}.` : "A loja não cadastrou a lista de bairros atendidos.",
    r.obs ? `Observação da loja sobre entrega: ${r.obs}` : "",
  ].filter(Boolean).join(" ");
}

/** Busca o endereço pelo CEP (ViaCEP). null se não existir ou se o serviço falhar. */
export async function buscarCep(cep, { fetchFn = fetch, timeoutMs = 5000 } = {}) {
  const digitos = String(cep || "").replace(/\D/g, "");
  if (digitos.length !== 8) return null;
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const r = await fetchFn(`${VIACEP}/${digitos}/json/`, ctrl ? { signal: ctrl.signal } : undefined);
    if (!r?.ok) return null;
    const d = await r.json();
    if (!d || d.erro) return null;
    return { cep: digitos, rua: d.logradouro || "", bairro: d.bairro || "", cidade: d.localidade || "", uf: d.uf || "" };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * O bairro (ou a cidade) do cliente está na lista da loja?
 * true/false; null quando a loja não cadastrou bairros (não dá para validar).
 */
export function bairroAtendido(areas, { bairro, cidade } = {}) {
  const lista = (areas || []).map(normalizarTexto).filter(Boolean);
  if (!lista.length) return null;
  const b = normalizarTexto(bairro);
  const c = normalizarTexto(cidade);
  return lista.some((a) => (b && (a === b || (a.length >= 4 && b.includes(a)) || (b.length >= 4 && a.includes(b)))) || (c && a === c));
}

/**
 * Avalia o endereço de entrega do cliente segundo a regra da loja.
 * @returns {{ atende: boolean|null, cep_valido: boolean|null, endereco: object, taxa: number, tempo_min: number|null, pedido_minimo: number, observacao: string, instrucao: string }}
 */
export async function avaliarEntrega({ cfg = {}, endereco = {}, fetchFn = fetch } = {}) {
  const r = regrasEntrega(cfg);
  if (!r.entrega) {
    return { atende: false, cep_valido: null, endereco, taxa: 0, tempo_min: null, pedido_minimo: r.minimo, observacao: "", instrucao: "A loja não faz entrega. Ofereça retirada ou consumo no local, com gentileza." };
  }
  const temCep = String(endereco.cep || "").replace(/\D/g, "").length === 8;
  const doCep = temCep ? await buscarCep(endereco.cep, { fetchFn }) : null;
  const padrao = {
    cep: doCep?.cep || String(endereco.cep || "").replace(/\D/g, ""),
    rua: doCep?.rua || String(endereco.rua || "").trim(),
    numero: String(endereco.numero || "").trim(),
    complemento: String(endereco.complemento || "").trim(),
    bairro: doCep?.bairro || String(endereco.bairro || "").trim(),
    cidade: doCep?.cidade || String(endereco.cidade || "").trim(),
    uf: (doCep?.uf || String(endereco.uf || "")).trim().toUpperCase().slice(0, 2),
    referencia: String(endereco.referencia || "").trim(),
  };
  const atende = bairroAtendido(r.areas, padrao);
  const faltando = [!padrao.rua && "rua", !padrao.numero && "número", !padrao.bairro && "bairro"].filter(Boolean);
  const base = { cep_valido: temCep ? Boolean(doCep) : null, endereco: padrao, taxa: r.taxa, tempo_min: r.tempoMin, pedido_minimo: r.minimo, observacao: r.obs };

  // CEP não localizado ou bairro fora da lista: pode ser endereço novo/atualizado. A IA NÃO
  // recusa — pega os dados com o cliente, segue com o pedido e a equipe valida pessoalmente.
  if (temCep && !doCep) {
    return { ...base, atende: null, validar_com_equipe: true, instrucao: "Não localizei esse CEP na base dos Correios (pode ser um endereço novo ou atualizado). Peça com gentileza para o cliente conferir o CEP e, se estiver certo, mandar rua, número, bairro, cidade e um ponto de referência — e siga com o pedido normalmente: a equipe da loja confere o endereço pessoalmente. Não diga que não entregamos." };
  }
  if (atende === false) {
    return { ...base, atende: false, validar_com_equipe: true, instrucao: `O bairro ${padrao.bairro || "informado"} não aparece na lista de bairros atendidos (pode ser nome diferente ou endereço atualizado). NÃO recuse: diga com carinho que vai confirmar com a equipe se a entrega chega aí; se o cliente quiser, siga com o pedido normalmente — a equipe valida o endereço e avisa por aqui. Se preferir, ofereça também a retirada.` };
  }
  if (faltando.length) return { ...base, atende, instrucao: `Endereço incompleto: falta ${faltando.join(", ")}. Peça só o que falta.` };
  return {
    ...base,
    atende,
    instrucao: atende === null
      ? "A loja não cadastrou os bairros atendidos: siga com o pedido normalmente (a loja confirma ao receber)."
      : "Endereço dentro da área de entrega. Confirme o endereço padronizado com o cliente e informe a taxa.",
  };
}

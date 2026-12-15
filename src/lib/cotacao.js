// Cotação do dólar para o custo estimado das integrações.
// Fonte principal: PTAX (venda) do Banco Central. Reserva: AwesomeAPI. Ambas são
// públicas, sem chave, e a consulta não leva nenhum dado da empresa.

const HORAS_VALIDADE = 12;
const MIN = 1;
const MAX = 20; // fora disso é dado quebrado, não câmbio

const mdY = (d) => `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${d.getFullYear()}`;

const valida = (v) => (Number.isFinite(v) && v > MIN && v < MAX ? Math.round(v * 10000) / 10000 : null);

async function ptax(fetchFn, agora) {
  const ini = new Date(agora.getTime() - 7 * 86400000);
  const url = "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarPeriodo(dataInicial=@i,dataFinalCotacao=@f)"
    + `?@i='${mdY(ini)}'&@f='${mdY(agora)}'&$top=1&$orderby=dataHoraCotacao%20desc&$format=json`;
  const r = await fetchFn(url);
  if (!r.ok) return null;
  const j = await r.json();
  return valida(Number(j?.value?.[0]?.cotacaoVenda));
}

async function awesome(fetchFn) {
  const r = await fetchFn("https://economia.awesomeapi.com.br/json/last/USD-BRL");
  if (!r.ok) return null;
  const j = await r.json();
  return valida(Number(j?.USDBRL?.bid));
}

/** Busca a cotação atual (R$ por US$). Devolve { valor, fonte } ou null se nenhuma fonte respondeu. */
export async function buscarCotacaoDolar({ fetchFn = (...a) => fetch(...a), agora = new Date() } = {}) {
  for (const [fonte, buscar] of [["Banco Central (PTAX)", () => ptax(fetchFn, agora)], ["AwesomeAPI", () => awesome(fetchFn)]]) {
    try {
      const valor = await buscar();
      if (valor) return { valor, fonte };
    } catch { /* tenta a próxima fonte */ }
  }
  return null;
}

/** A cotação guardada está ausente ou velha? Se não sabemos a data, também atualiza. */
export function cotacaoPrecisaAtualizar(precos = [], agora = new Date(), horas = HORAS_VALIDADE) {
  const linha = precos.find((p) => p.chave === "usd_brl");
  if (!linha || !(Number(linha.entrada) > 0)) return true;
  const quando = linha.atualizado_em ? new Date(linha.atualizado_em).getTime() : NaN;
  if (!Number.isFinite(quando)) return true;
  return agora.getTime() - quando > horas * 3600000;
}

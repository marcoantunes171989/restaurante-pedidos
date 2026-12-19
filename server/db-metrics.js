// ════════════════════════════════════════════════════════════
//  Métricas de banco para o Monitoramento do Banco (admin, super admin).
//
//  Mais simples e mais seguro que um ambiente ler o outro: cada site
//  (HML e PROD) chama a RPC SÓ no próprio projeto, com a própria
//  service_role — nenhum cliente, nem autenticado, alcança essa função.
//  O ambiente ("homologacao"/"producao") é descoberto pelo próprio
//  servidor a partir do project-ref do SUPABASE_URL configurado nesta
//  implantação, nunca informado pelo cliente.
// ════════════════════════════════════════════════════════════


const TIMEOUT_MS = 7000;
const HML_PROJECT_REF = "zzixvyspwszewhxzusot";
const PROD_PROJECT_REF = "rwnzggjxhxnfrhstbxkm";

const urlDoSupabase = () => [process.env.SUPABASE_URL, process.env.VITE_SUPABASE_URL].find(Boolean) || "";
const chaveDeServico = () => process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

function ambienteAtual() {
  const url = urlDoSupabase();
  if (url.includes(HML_PROJECT_REF)) return "homologacao";
  if (url.includes(PROD_PROJECT_REF)) return "producao";
  return null;
}

function normalizar(body, ambiente) {
  if (!body || typeof body !== "object" || body.ok !== true) return { ok: false, error: "METRICAS_INDISPONIVEIS" };
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    ok: true,
    ambiente,
    tamanhoBytes: num(body.tamanhoBytes),
    conexoesAtivas: num(body.conexoesAtivas),
    conexoesMax: num(body.conexoesMax),
    tabelas: num(body.tabelas),
    uptimeSegundos: num(body.uptimeSegundos),
    usuariosOnline: num(body.usuariosOnline),
    medidoEm: typeof body.medidoEm === "string" ? body.medidoEm : new Date().toISOString(),
  };
}

// Busca as métricas do banco DESTA implantação (o próprio HML quando
// rodando no site de HML, o próprio PROD quando rodando no site de PROD).
export async function buscarMetricasDoProprioBanco() {
  const url = urlDoSupabase();
  const key = chaveDeServico();
  const ambiente = ambienteAtual();
  if (!url || !key || !ambiente) return { ok: false, error: "METRICS_NOT_CONFIGURED" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${url}/rest/v1/rpc/app_db_metricas`, {
      method: "POST",
      signal: controller.signal,
      headers: { apikey: key, authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    let body = null;
    try { body = await response.json(); } catch { body = null; }
    if (!response.ok) return { ok: false, error: "METRICAS_INDISPONIVEIS" };
    return normalizar(body, ambiente);
  } catch {
    return { ok: false, error: "METRICAS_INDISPONIVEIS" };
  } finally {
    clearTimeout(timer);
  }
}

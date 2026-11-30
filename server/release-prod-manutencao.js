// ════════════════════════════════════════════════════════════
//  Manutenção automática em PROD durante o deploy (RELEASE-AUTO-08).
//
//  Mesmo padrão de confiança de release-prod-check.js (migration 174) e
//  release-prod-migrate.js (migration 231): o servidor do HML só tem a
//  chave anon do PROD, nunca senha de banco. Uma chave de release própria
//  (RELEASE_PROD_MANUTENCAO_KEY, separada das outras duas) autoriza ligar
//  e desligar o aviso "Sistema em atualização" que já existe no app
//  (tab_sistema_status, migration 172; tela TelaManutencao.jsx).
//
//  Fail-soft: isto é uma camada extra de proteção de UX, não a garantia
//  de segurança principal (essa é o checarProducao — ninguém online
//  antes de promover). Se ligar/desligar falhar, quem chama decide o que
//  fazer; nunca trava a publicação por causa disso.
// ════════════════════════════════════════════════════════════

/* global process */

export const PROD_SUPABASE_URL_PADRAO = "https://rwnzggjxhxnfrhstbxkm.supabase.co";
const TIMEOUT_MS = 7000;

// Mesma mensagem calorosa já usada no app (src/lib/sistemaStatus.js,
// MANUTENCAO_MENSAGEM_PADRAO) — mantenha as duas iguais se mudar uma.
const MENSAGEM_PADRAO = "Estamos aplicando melhorias no Pedido Prime. O acesso volta sozinho assim que a atualização terminar — não é preciso fazer nada. Seus dados e pedidos estão seguros.";

const prodUrl = () => process.env.SUPABASE_PROD_URL || PROD_SUPABASE_URL_PADRAO;
const prodAnonKey = () => process.env.SUPABASE_PROD_ANON_KEY || "";
const manutencaoKey = () => process.env.RELEASE_PROD_MANUTENCAO_KEY || "";

export function prodManutencaoConfigurado() {
  return Boolean(prodAnonKey() && manutencaoKey().length >= 32);
}

async function chamarRpcProd(nomeFuncao, payload) {
  if (!prodManutencaoConfigurado()) return { ok: false, error: "PROD_MANUTENCAO_NOT_CONFIGURED" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${prodUrl()}/rest/v1/rpc/${nomeFuncao}`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        apikey: prodAnonKey(),
        Authorization: `Bearer ${prodAnonKey()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    let body = null;
    try { body = await response.json(); } catch { body = null; }
    if (!response.ok || !body || typeof body !== "object" || body.ok !== true) {
      return { ok: false, error: "PROD_MANUTENCAO_FAILED", httpStatus: response.status };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "PROD_MANUTENCAO_UNAVAILABLE" };
  } finally {
    clearTimeout(timer);
  }
}

// Liga o aviso "Sistema em atualização" no PROD. minutos é só a previsão
// mostrada ao usuário (textoPrevisaoRetorno já lida com "falta pouco"
// quando passa do previsto) — não desliga nada sozinho por tempo; quem
// desliga de verdade é desligarManutencaoProd, chamado pelo ciclo da
// release (sucesso, falha ou bloqueio).
export function ligarManutencaoProd({ minutos = 5 } = {}) {
  return chamarRpcProd("app_release_manutencao_ligar", {
    p_chave: manutencaoKey(),
    p_mensagem: MENSAGEM_PADRAO,
    p_minutos: minutos,
  });
}

export function desligarManutencaoProd() {
  return chamarRpcProd("app_release_manutencao_desligar", { p_chave: manutencaoKey() });
}

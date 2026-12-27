// ════════════════════════════════════════════════════════════
//  Monitor SEFAZ — entrada pela /api/fiscal-emitir (não cria função nova:
//  o projeto está no limite de funções da Vercel).
//   { acao: "sefaz_monitor", forcar? }        → qualquer usuário logado
//   { acao: "sefaz_monitor_horas", uf }       → leituras minuto a minuto da UF (24 h)
//   { acao: "sefaz_monitor_config", lojaId }  → só administrador geral
//  Agendamento (pg_cron): mesmo "sefaz_monitor" com o header
//  x-sefaz-monitor-secret = SEFAZ_MONITOR_SECRET, sem usuário.
//  Banco (339): tabelas sem acesso direto; só o servidor (service role).
// ════════════════════════════════════════════════════════════

import process from "node:process";
import { Buffer } from "node:buffer";
import { timingSafeEqual } from "node:crypto";
import { monitorSefaz, retrato, horasDaUf } from "./coleta.js";
import { UFS_SEFAZ } from "../../../src/lib/fiscal/sefazMapa.js";
import { baixarPagina } from "./baixar.js";
import { statusServico } from "../sefaz/emissor.js";
import { cadeiaConfiavelSefaz } from "../sefaz/cadeiaIcp.js";
import { credencialDoCofre } from "../credencialCofre.js";

const supabaseUrl = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const anonKey = () => process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";

// O agendador do banco usa o segredo próprio do monitor ou, na falta dele, o do agendador de
// releases (RELEASE_EXECUTOR_SECRET, o mesmo do Vault: migration 348). Ele só vale para o monitor.
export function segredoDoAgendador(req, esperados = [process.env.SEFAZ_MONITOR_SECRET, process.env.RELEASE_EXECUTOR_SECRET]) {
  const recebido = Buffer.from(String(req.headers?.["x-sefaz-monitor-secret"] || ""));
  let valido = false;
  for (const e of [].concat(esperados)) {
    const esperado = Buffer.from(String(e || ""));
    if (esperado.length < 16) continue;
    if (esperado.length === recebido.length && timingSafeEqual(recebido, esperado)) valido = true;
  }
  return valido;
}

export function criarBanco(fetchFn = fetch) {
  const chamar = async (path, { method = "GET", body, prefer } = {}) => {
    const r = await fetchFn(`${supabaseUrl()}/rest/v1${path}`, {
      method,
      headers: {
        apikey: serviceKey(), authorization: `Bearer ${serviceKey()}`, accept: "application/json",
        ...(body ? { "content-type": "application/json" } : {}), ...(prefer ? { prefer } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const txt = await r.text();
    if (!r.ok) {
      // Tabela inexistente = migration 339 ainda não aplicada.
      const e = new Error(`REST HTTP ${r.status}`);
      if (r.status === 404 || /PGRST205|42P01/.test(txt)) e.code = "MIGRACAO_PENDENTE";
      if (/tab_sefaz_hora/.test(path) && e.code) e.migracao = 347;
      throw e;
    }
    return txt ? JSON.parse(txt) : null;
  };
  return {
    lerColeta: async () => (await chamar("/tab_sefaz_coleta?id=eq.1&select=*"))?.[0] || {},
    // Reserva atômica: só uma chamada consegue atualizar a linha quando o dado está vencido.
    reservar: async (campo, antesDe, agora) => {
      const r = await chamar(`/tab_sefaz_coleta?id=eq.1&or=(${campo}.is.null,${campo}.lt.${antesDe.toISOString()})`,
        { method: "PATCH", body: { [campo]: agora.toISOString() }, prefer: "return=representation" });
      return !!r?.length;
    },
    atualizarColeta: (patch) => chamar("/tab_sefaz_coleta?id=eq.1", { method: "PATCH", body: patch, prefer: "return=minimal" }),
    lerStatus: () => chamar("/tab_sefaz_status?select=*&order=modelo,autorizador"),
    gravarStatus: (linhas) => chamar("/tab_sefaz_status?on_conflict=modelo,autorizador", { method: "POST", body: linhas, prefer: "resolution=merge-duplicates,return=minimal" }),
    gravarHistorico: (linhas) => chamar("/tab_sefaz_historico", { method: "POST", body: linhas, prefer: "return=minimal" }),
    lerHistorico: (desde) => chamar(`/tab_sefaz_historico?select=modelo,autorizador,status,status_anterior,motivo,em&em=gte.${desde.toISOString()}&order=em.desc&limit=100`),
    limparHistorico: (antesDe) => chamar(`/tab_sefaz_historico?em=lt.${antesDe.toISOString()}`, { method: "DELETE", prefer: "return=minimal" }),
    lerHora: (hora) => chamar(`/tab_sefaz_hora?select=*&hora=eq.${hora}`),
    gravarHoras: (linhas) => chamar("/tab_sefaz_hora?on_conflict=modelo,autorizador,hora", { method: "POST", body: linhas, prefer: "resolution=merge-duplicates,return=minimal" }),
    // Só as linhas da UF escolhida: 75 para 24 h (pouco tráfego no banco).
    lerHoras: (chaves, desde) => chamar(`/tab_sefaz_hora?select=*&hora=gte.${desde.toISOString()}&or=(${chaves.map((c) => `and(modelo.eq.${c.modelo},autorizador.eq.${c.autorizador})`).join(",")})&order=hora`),
    limparHoras: (antesDe) => chamar(`/tab_sefaz_hora?hora=lt.${antesDe.toISOString()}`, { method: "DELETE", prefer: "return=minimal" }),
  };
}

async function doUsuario(path, token, fetchFn, init = {}) {
  return fetchFn(`${supabaseUrl()}${path}`, {
    ...init,
    headers: { apikey: anonKey(), authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" },
  });
}

export function criarDepsMonitor({ token, segredoCertificado, fetchFn = fetch }) {
  const conexao = { ca: cadeiaConfiavelSefaz(), timeoutMs: 10000 };
  return {
    db: criarBanco(fetchFn),
    baixar: (url, opcoes) => baixarPagina(url, opcoes),
    consultar: (p) => statusServico({ ...conexao, ...p }),
    credencial: (lojaId) => credencialDoCofre({ segredoCertificado }, lojaId),
    logado: async () => !!token && (await doUsuario("/auth/v1/user", token, fetchFn)).ok,
    superAdmin: async () => {
      if (!token) return false;
      const r = await doUsuario("/rest/v1/rpc/app_is_super", token, fetchFn, { method: "POST", body: "{}" });
      return r.ok && (await r.json()) === true;
    },
  };
}

/** @returns {Promise<{status:number, corpo:object}>} */
export async function processarMonitor(body, deps, { agendado = false } = {}) {
  const resposta = (status, corpo) => ({ status, corpo });
  try {
    if (body.acao === "sefaz_monitor_config") {
      if (!(await deps.superAdmin())) return resposta(403, { ok: false, code: "FORBIDDEN", erro: "Só o administrador geral escolhe o certificado do monitor." });
      let lojaId = null;
      if (body.lojaId != null && body.lojaId !== "") {
        lojaId = Number(body.lojaId);
        if (!Number.isSafeInteger(lojaId) || lojaId <= 0) return resposta(400, { ok: false, code: "ENTRADA_INVALIDA", erro: "Empresa inválida." });
        const c = await deps.credencial(lojaId);
        if (c.erro) return resposta(400, { ok: false, code: c.erro, erro: "Essa empresa não tem um certificado A1 legível cadastrado." });
      }
      await deps.db.atualizarColeta({ loja_certificado_id: lojaId, direta_em: null, direta_erro: null, contingencia_rs: [], contingencia_rs_em: null });
      return resposta(200, await monitorSefaz(deps, { manual: true }));
    }
    if (!agendado && !(await deps.logado())) return resposta(401, { ok: false, erro: "Faça login para continuar." });
    if (body.acao === "sefaz_monitor_horas") {
      const uf = String(body.uf || "");
      if (!UFS_SEFAZ.includes(uf)) return resposta(400, { ok: false, code: "ENTRADA_INVALIDA", erro: "Estado inválido." });
      return resposta(200, await horasDaUf(deps, uf));
    }
    try {
      return resposta(200, await monitorSefaz(deps, { manual: body.forcar === true }));
    } catch (e) {
      if (e?.code === "MIGRACAO_PENDENTE") throw e;
      // A coleta falhou: ainda entrega o último retrato guardado.
      console.error("[sefaz-monitor] coleta falhou", String(e?.message || "").slice(0, 200));
      return resposta(200, { ...(await retrato(deps)), aviso: "Não foi possível atualizar agora. Mostrando o último dado guardado." });
    }
  } catch (e) {
    if (e?.code === "MIGRACAO_PENDENTE") {
      const n = e.migracao || 339;
      return resposta(503, { ok: false, code: "MIGRACAO_PENDENTE", erro: `O banco ainda não tem a migration ${n} (Monitor SEFAZ).` });
    }
    console.error("[sefaz-monitor] falha", String(e?.message || "").slice(0, 200));
    return resposta(500, { ok: false, erro: "Não foi possível ler o monitor agora." });
  }
}

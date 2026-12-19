import { obterDeviceIdEstavel } from "./accessControl/deviceInfo.js";
import { registrarDispositivo } from "./supabase.js";

// Metadados do aparelho enviados ao registrar ou atualizar tab_dispositivos. O
// heartbeat periódico, a associação explícita de mesa e a limpeza do logout, em
// App.jsx, usam este mesmo cálculo.
export function infoAparelhoAtual() {
  const versao = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "local";
  const modosInstalado = ["standalone", "fullscreen"];
  const standalone = !!(
    modosInstalado.some((modo) => window.matchMedia?.(`(display-mode: ${modo})`)?.matches) ||
    window.navigator.standalone
  );
  const plataforma = (navigator.userAgent || "").slice(0, 180);
  return { versao, plataforma, standalone };
}

// Libera a mesa do aparelho (mesa: null) logo no início do logout, ANTES de
// encerrarSessaoAcesso() e logoutSupabaseAuth() invalidarem a prova de sessão
// (session_token ou JWT) que app_dispositivo_registrar exige (migration 125).
// Sem mesa associada não faz chamada nenhuma. É best-effort: uma falha (por
// exemplo, sessão já expirada) NUNCA pode impedir o logout de segurança, só
// registra um aviso. Se a mesa ficar presa, o fallback operacional é o TTL de
// 5 min da checagem de exclusividade (migration 125).
export async function liberarMesaDispositivoNoLogout({ tableNumber, lojaId }) {
  const temMesa = Boolean(tableNumber) && Number(tableNumber) > 0;
  const deviceId = temMesa ? obterDeviceIdEstavel() : null;
  if (!deviceId) return;
  try {
    const { versao, standalone, plataforma } = infoAparelhoAtual();
    await registrarDispositivo({ deviceId, versao, lojaId, plataforma, standalone, mesa: null });
  } catch (erro) {
    console.warn("[tablet] não foi possível liberar a mesa no logout:", erro?.message || erro);
  }
}

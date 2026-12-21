import {
  obterDeviceIdEstavel,
} from "./accessControl/deviceInfo.js";
import { registrarDispositivo } from "./supabase.js";

// Metadados do aparelho que vão ao registrar ou atualizar tab_dispositivos.
// Heartbeat periódico, associação explícita de mesa e limpeza do logout (em
// App.jsx) calculam tudo por esta mesma função.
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

// Solta a mesa do aparelho (mesa: null) no começo do logout, ANTES de
// encerrarSessaoAcesso() e logoutSupabaseAuth() derrubarem a prova de sessão
// (session_token ou JWT) exigida por app_dispositivo_registrar (migration 125).
// Sem mesa associada, nenhuma chamada é feita. Vale o melhor esforço: se algo
// falhar (sessão já expirada, por exemplo), isso NUNCA pode barrar o logout de
// segurança; apenas registra um aviso. Mesa presa se resolve pelo TTL de 5 min
// da checagem de exclusividade (migration 125).
export async function liberarMesaDispositivoNoLogout({ tableNumber, lojaId }) {
  const temMesa = Boolean(tableNumber) && Number(tableNumber) > 0;
  const deviceId = temMesa ? obterDeviceIdEstavel() : null;
  if (!deviceId) { return; }
  try {
    const { versao, standalone, plataforma } = infoAparelhoAtual();
    await registrarDispositivo({ deviceId, versao, lojaId, plataforma, standalone, mesa: null });
  } catch (erro) {
    console.warn("[tablet] não foi possível liberar a mesa no logout:", erro?.message || erro);
  }
}

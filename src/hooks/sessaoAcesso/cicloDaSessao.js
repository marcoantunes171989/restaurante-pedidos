import { iniciarSessaoAcesso, trocarContextoSessaoAcesso } from "../../lib/accessControl/api.js";

/** Contexto de empresa ainda desconhecido (a sessão do aparelho não foi aberta). */
export const SEM_CONTEXTO = "__unset__";

export const estadoInicialDoCiclo = () => ({ iniciada: false, revogada: false, contexto: SEM_CONTEXTO });

/**
 * Só o super admin acompanha a empresa em foco: trocar de empresa reaproveita
 * a sessão do aparelho em vez de abrir outra.
 */
export function deveTrocarDeEmpresa(ciclo, acompanhaEmpresa, contexto) {
  return !!acompanhaEmpresa
    && ciclo.iniciada
    && ciclo.contexto !== SEM_CONTEXTO
    && ciclo.contexto !== contexto;
}

/**
 * Abre (ou reaproveita) a sessão do aparelho e devolve o id dela.
 * app_sessao_iniciar abre a sessão do super admin sem empresa. Quando ele já
 * entra com uma empresa em foco, nada mais dispararia a troca: a sessão ficava
 * sem loja e sumia do Controle de Acessos dessa empresa. Amarra a sessão a ela
 * já na abertura (se a troca falhar, segue com a sessão aberta).
 */
export async function abrirSessaoDoAparelho({ trocarEmpresa, contexto }) {
  if (trocarEmpresa) return trocarContextoSessaoAcesso(contexto);
  const sessionId = await iniciarSessaoAcesso({ loginMethod: "password" });
  if (sessionId && contexto != null) return (await trocarContextoSessaoAcesso(contexto)) || sessionId;
  return sessionId;
}

/** Motivo de revogação quando a abertura da sessão falha (ou null para só ignorar). */
export function motivoDaFalhaDeAbertura(erro) {
  if (erro?.code === "DEVICE_BLOCKED") return "blocked";
  if (erro?.code === "MAINTENANCE_LOGIN_LOCKED") return "maintenance";
  return null;
}

/** Motivo de revogação conforme a resposta do pulso (ou null se a sessão segue viva). */
export function motivoDoPulso(resultado) {
  if (resultado?.status === "closed" || resultado?.status === "expired") return "heartbeat";
  if (resultado?.status === "maintenance") return "maintenance";
  return null;
}

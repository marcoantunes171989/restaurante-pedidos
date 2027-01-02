// Regras puras e acesso à câmera do leitor de QR (sem React).

// Comanda: 1 a 5 letras + hífen + 4 a 8 números (ex.: CMD-000001).
const FORMATO_COMANDA = /^[A-Z]{1,5}-\d{4,8}$/;
// PPLOGIN2 = login por usuário (só o usuário, sem senha); PPLOGIN1 = formato antigo.
const INICIOS_DE_QR_LOGIN = ["PPLOGIN2:", "PPLOGIN1:"];

export const comandaValida = (codigo) => FORMATO_COMANDA.test(String(codigo || "").trim().toUpperCase());

/** Na digitação basta o número: "30" vira "HAM-000030". Código completo passa como está. */
export const completarComanda = (texto, prefixoLoja) => {
  const limpo = String(texto || "").trim().toUpperCase();
  return /^\d{1,8}$/.test(limpo) ? `${String(prefixoLoja).toUpperCase()}-${limpo.padStart(6, "0")}` : limpo;
};

export const qrDeLogin = (texto) => {
  const limpo = String(texto || "").trim();
  return INICIOS_DE_QR_LOGIN.some((inicio) => limpo.startsWith(inicio));
};

export const prefixoDaComanda = (codigo) => String(codigo || "").trim().toUpperCase().split("-")[0];

export const ESPERA_APOS_LER_COMANDA_MS = 900;
export const ESPERA_APOS_LER_LOGIN_MS = 700;
export const ALTURA_DO_VISOR_PX = 280;
export const FONTE_DO_MODAL = "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif";

export const TEXTOS = {
  iniciando: "Iniciando câmera...",
  solicitando: "Solicitando acesso à câmera...",
  leitorFalhou: "Não foi possível iniciar o leitor. Confira a conexão e tente de novo.",
  loginLido: "QR de login lido com sucesso!",
  comandaLida: "Comanda lida com sucesso!",
  qrDeComandaNoLogin: "Este é um QR de comanda de pedido — não serve para login. Use o QR de login gerado em Usuário × Acesso.",
  apontarLogin: "Aponte a câmera para o seu QR Code de login",
  apontarComanda: "Aponte a câmera para o QR Code da comanda",
  permissaoNegada: "Permissão de câmera negada.\n\nClique no ícone de câmera na barra de endereços e permita o acesso.",
  semCamera: "Nenhuma câmera encontrada neste dispositivo.",
  cameraEmUso: "A câmera está sendo usada por outro aplicativo.\n\nFeche outros programas que usem a câmera e tente novamente.",
};

// Ordem de tentativa: câmera frontal exata, frontal preferida, qualquer uma.
const CAMERA_FRONTAL_EXATA = { video: { facingMode: { exact: "user" } } };
const CAMERA_FRONTAL_PREFERIDA = { video: { facingMode: "user" } };
const CAMERA_QUALQUER = { video: true };
const TENTATIVAS_DE_CAMERA = [CAMERA_FRONTAL_EXATA, CAMERA_FRONTAL_PREFERIDA, CAMERA_QUALQUER];

/** Traduz o erro do getUserMedia em uma orientação para o operador. */
export function orientacaoParaErroDeCamera(erro) {
  const nome = erro?.name;
  if (nome === "NotAllowedError" || nome === "PermissionDeniedError") return TEXTOS.permissaoNegada;
  if (nome === "NotFoundError") return TEXTOS.semCamera;
  if (nome === "NotReadableError" || erro?.message?.includes("Could not start")) return TEXTOS.cameraEmUso;
  return `Não foi possível acessar a câmera.\n\n${erro?.message || "Erro desconhecido"}`;
}

// Tenta cada restrição até uma funcionar; devolve o stream ou o último erro.
export async function abrirCameraFrontal() {
  let falha = null;
  for (const restricao of TENTATIVAS_DE_CAMERA) {
    try {
      return { stream: await navigator.mediaDevices.getUserMedia(restricao), erro: null };
    } catch (err) {
      falha = err;
    }
  }
  return { stream: null, erro: falha };
}

export const liberarCamera = (stream) => stream?.getTracks().forEach((faixa) => faixa.stop());

export const mensagemDeComandaDeOutraLoja = (codigo, prefixoLoja, lojaNome) =>
  `Comanda inválida! Esta comanda (${prefixoDaComanda(codigo)}) não pertence à ${lojaNome || "loja atual"} (${prefixoLoja}). Verifique a comanda do estabelecimento atual.`;

const BORDA_DO_MODAL = {
  sucesso: "border-[var(--pp-success)] bg-white",
  erro: "border-[var(--pp-border)] bg-white",
};
export const BORDA_PADRAO_DO_MODAL = "border-[var(--pp-border)] bg-white";
export const bordaDoModal = (status) => BORDA_DO_MODAL[status] || BORDA_PADRAO_DO_MODAL;

const BARRA_DE_MENSAGEM = {
  sucesso: "text-[var(--pp-success-text)] bg-[rgba(21,128,61,0.08)]",
  erro: "text-[var(--pp-danger-text)] bg-[rgba(220,38,38,0.06)]",
  lendo: "text-[var(--pp-petroleo)] bg-[rgba(1,46,70,0.04)]",
};
export const barraDeMensagem = (status) => BARRA_DE_MENSAGEM[status] || "text-[var(--pp-text-muted)]";

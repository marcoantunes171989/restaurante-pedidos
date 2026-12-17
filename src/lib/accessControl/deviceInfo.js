import { detectarPlataforma, ehStandalone } from "../pwaDetection.js";

const CHAVE_DEVICE_ID = "pp_device_id";

/** ID estável do aparelho (localStorage) — usado em bloqueio e sessões. */
export function obterDeviceIdEstavel() {
  try {
    const salvo = localStorage.getItem(CHAVE_DEVICE_ID);
    if (salvo) return salvo;
    const novo = typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(CHAVE_DEVICE_ID, novo);
    return novo;
  } catch {
    return null;
  }
}

/** Fabricante de aparelhos Android a partir do modelo; vale o primeiro padrão que casar. */
const FABRICANTES_ANDROID = [
  [/^pixel/i, "Google"],
  [/^(redmi|mi\s|poco|blackshark)/i, "Xiaomi"],
  [/^(moto|xt\d)/i, "Motorola"],
  [/^(lm-|lg-)/i, "LG"],
  [/^(huawei|honor|lya-|voa-)/i, "Huawei"],
  [/^(oppo|cph|rmx)/i, "OPPO"],
  [/^(vivo|v\d{4})/i, "vivo"],
  [/^oneplus|^kb\d|^le\d/i, "OnePlus"],
  [/^nokia/i, "Nokia"],
  [/^asus|^zenfone/i, "ASUS"],
];

/** Aparelhos da Apple pelo UA, na ordem de checagem. */
const APPLE = [
  [/iphone/, "iPhone"],
  [/ipad/, "iPad"],
  [/ipod/, "iPod"],
  [/macintosh|mac os x/, "Mac"],
];

/** Modelo no UA do Android: "... Android 14; SM-S911B Build/..." ou "... Android 13; Pixel 7 ..." */
function modeloAndroid(ua) {
  const achado = ua.match(/Android\s+[^;]*;\s*([^;)]+?)(?:\s+Build|[;/)]|$)/i);
  if (!achado) return null;
  return achado[1].trim()
    .replace(/\s+wv$/i, "")
    .replace(/^Linux\s+/i, "")
    .trim();
}

function marcaModeloAndroid(modelo, deviceType) {
  // UA genérico (Chrome com privacidade / WebView) não diz o modelo.
  if (!modelo || /^(k|u|mobile|tablet|android)$/i.test(modelo)) {
    return { brand: "Android", model: deviceType === "Tablet" ? "Tablet" : "Smartphone" };
  }
  if (/^sm-|^samsung/i.test(modelo)) {
    return { brand: "Samsung", model: modelo.replace(/^samsung[\s-]*/i, "").trim() || modelo };
  }
  const fabricante = FABRICANTES_ANDROID.find(([padrao]) => padrao.test(modelo));
  return { brand: fabricante ? fabricante[1] : "Android", model: modelo };
}

/**
 * Infere marca e modelo a partir do User-Agent (best-effort).
 * Retorna { brand, model } — model pode repetir o tipo genérico quando UA é opaco.
 */
export function extrairMarcaModelo(ua = "", deviceType = "Desktop") {
  const texto = ua || "";
  const minusculo = texto.toLowerCase();

  const apple = APPLE.find(([padrao]) => padrao.test(minusculo));
  if (apple) return { brand: "Apple", model: apple[1] };

  const modelo = modeloAndroid(texto);
  if (modelo !== null) return marcaModeloAndroid(modelo, deviceType);

  if (/windows/.test(minusculo)) {
    if (/xbox/i.test(texto)) return { brand: "Microsoft", model: "Xbox" };
    if (/surface/i.test(texto)) return { brand: "Microsoft", model: "Surface" };
    return { brand: "PC", model: "Windows" };
  }
  if (/cros/.test(minusculo)) return { brand: "Google", model: "Chromebook" };
  if (/linux/.test(minusculo)) return { brand: "PC", model: "Linux" };

  return { brand: null, model: deviceType || "—" };
}

const NOME_GENERICO = /^(desktop|notebook|tablet|smartphone)$/i;

export function formatarMarcaModelo(sessao) {
  const nome = (sessao?.deviceName || "").trim();
  const tipo = (sessao?.deviceType || "").trim();
  if (nome && nome !== tipo && !NOME_GENERICO.test(nome)) return nome;

  if (sessao?.userAgent) {
    const { brand, model } = extrairMarcaModelo(sessao.userAgent, tipo || "Desktop");
    const rotulo = [brand, model].filter(Boolean).join(" ").trim();
    if (rotulo) return rotulo;
  }
  return tipo || "—";
}

const SISTEMAS = { windows: "Windows", mac: "macOS", ios: "iOS", android: "Android" };
const NAVEGADORES = {
  chrome: "Chrome",
  edge: "Edge",
  firefox: "Firefox",
  safari: "Safari",
  samsung: "Samsung Internet",
};

function tipoDoAparelho(minusculo) {
  if (/mobile|iphone|android.*mobile/.test(minusculo)) return "Smartphone";
  if (/ipad|tablet|android(?!.*mobile)/.test(minusculo)) return "Tablet";
  // iPadOS se apresenta como Mac, mas tem tela de toque.
  const toques = typeof navigator !== "undefined" ? navigator.maxTouchPoints : 0;
  if (/macintosh|mac os x/.test(minusculo) && toques > 1) return "Tablet";
  return "Desktop";
}

function versaoDoNavegador(ua) {
  const achado = ua.match(/Edg\/([\d.]+)/)
    || ua.match(/Chrome\/([\d.]+)/)
    || ua.match(/Firefox\/([\d.]+)/)
    || ua.match(/Version\/([\d.]+).*Safari/)
    || ua.match(/CriOS\/([\d.]+)/);
  return achado ? achado[1] : "";
}

/**
 * Extrai informações técnicas do ambiente para auditoria de sessão.
 * Função pura + leitura opcional de navigator (quando disponível).
 */
export function coletarInfoDispositivo(ua = typeof navigator !== "undefined" ? navigator.userAgent : "") {
  const texto = ua || "";
  const minusculo = texto.toLowerCase();
  const plataforma = detectarPlataforma(texto);
  const deviceType = tipoDoAparelho(minusculo);
  const { brand, model } = extrairMarcaModelo(texto, deviceType);

  return {
    deviceId: obterDeviceIdEstavel(),
    deviceType,
    deviceName: [brand, model].filter(Boolean).join(" ").trim() || deviceType,
    deviceBrand: brand || null,
    deviceModel: model || null,
    os: SISTEMAS[plataforma.so] || (plataforma.so === "outro" && /linux/.test(minusculo) ? "Linux" : "Outro"),
    browser: NAVEGADORES[plataforma.navegador] || "Outro",
    browserVersion: versaoDoNavegador(texto),
    isPwa: typeof window !== "undefined" ? ehStandalone() : false,
    userAgent: texto.slice(0, 500),
  };
}

/** Rótulo curto para tabela: marca/modelo em destaque + SO • navegador. */
export function rotuloDispositivo(sessao) {
  const marcaModelo = formatarMarcaModelo(sessao);
  const software = [sessao?.os, sessao?.browser].filter(Boolean);
  if (sessao?.isPwa) software.push("PWA");
  const textoSoftware = software.join(" • ");

  if (marcaModelo && marcaModelo !== "—") {
    return textoSoftware ? `${marcaModelo} · ${textoSoftware}` : marcaModelo;
  }
  return textoSoftware || (sessao?.deviceType || "—");
}

export function mascararIp(ip) {
  if (!ip || ip === "—" || ip === "unknown") return "—";
  const texto = String(ip);
  const v4 = texto.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) return `${v4[1]}.${v4[2]}.xxx.xxx`;
  if (texto.includes(":")) return `${texto.split(":").slice(0, 3).join(":")}:xxxx`;
  return ip;
}

export function formatarLocalizacao(sessao) {
  const partes = [sessao?.city, sessao?.state, sessao?.country]
    .filter((parte) => parte && String(parte).trim() && String(parte).trim() !== "—");
  return partes.length ? partes.join(" / ") : "—";
}

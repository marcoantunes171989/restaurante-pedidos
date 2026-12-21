import {
  detectarPlataforma,
  ehStandalone,
} from "../pwaDetection.js";

const CHAVE_DEVICE_ID = "pp_device_id";

function gerarIdAparelho() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

// Identificador do aparelho, guardado no localStorage para sobreviver a novos logins.
// Serve ao bloqueio de dispositivos e às sessões. Sem localStorage devolve null.
function lerOuCriarIdDoAparelho() {
  const existente = localStorage.getItem(CHAVE_DEVICE_ID);
  if (existente) return existente;
  const gerado = gerarIdAparelho();
  localStorage.setItem(CHAVE_DEVICE_ID, gerado);
  return gerado;
}

export const obterDeviceIdEstavel = () => {
  try { return lerOuCriarIdDoAparelho(); } catch { return null; }
};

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

/** Windows com hardware próprio da Microsoft (testado no UA original, sem baixar a caixa). */
const WINDOWS_MICROSOFT = [
  [/xbox/i, "Xbox"],
  [/surface/i, "Surface"],
];

/** Sistemas de computador sem fabricante conhecido, depois do Windows. */
const DESKTOP_GENERICO = [
  [/cros/, { brand: "Google", model: "Chromebook" }],
  [/linux/, { brand: "PC", model: "Linux" }],
];

/** Modelo no UA do Android: "... Android 14; SM-S911B Build/..." ou "... Android 13; Pixel 7 ..." */
function modeloAndroid(ua) {
  const achado = ua.match(/Android\s+[^;]*;\s*([^;)]+?)(?:\s+Build|[;/)]|$)/i);
  if (!achado) return null;
  const bruto = achado[1].trim();
  const semMarcaDeWebView = bruto.replace(/\s+wv$/i, "");
  return semMarcaDeWebView.replace(/^Linux\s+/i, "").trim();
}

function marcaModeloAndroid(modelo, deviceType) {
  // UA genérico (Chrome com privacidade / WebView) não diz o modelo.
  if (!modelo || /^(k|u|mobile|tablet|android)$/i.test(modelo)) {
    const modeloGenerico = deviceType === "Tablet" ? "Tablet" : "Smartphone";
    return { brand: "Android", model: modeloGenerico };
  }
  if (/^sm-|^samsung/i.test(modelo)) {
    return { brand: "Samsung", model: modelo.replace(/^samsung[\s-]*/i, "").trim() || modelo };
  }
  const fabricante = FABRICANTES_ANDROID.find(([padrao]) => padrao.test(modelo));
  return { brand: fabricante ? fabricante[1] : "Android", model: modelo };
}

function marcaModeloWindows(texto) {
  const microsoft = WINDOWS_MICROSOFT.find(([padrao]) => padrao.test(texto));
  return microsoft ? { brand: "Microsoft", model: microsoft[1] } : { brand: "PC", model: "Windows" };
}

// Tenta descobrir marca e modelo pelo User-Agent (melhor esforço). Devolve { brand, model };
// quando o UA é opaco, o modelo repete o tipo genérico.
export function extrairMarcaModelo(userAgent = "", tipoDoAparelhoPadrao = "Desktop") {
  const texto = userAgent || "";
  const minusculo = texto.toLowerCase();
  const casa = ([padrao]) => padrao.test(minusculo);

  const apple = APPLE.find(casa);
  if (apple) return { brand: "Apple", model: apple[1] };

  const modelo = modeloAndroid(texto);
  if (modelo !== null) return marcaModeloAndroid(modelo, tipoDoAparelhoPadrao);

  if (minusculo.includes("windows")) return marcaModeloWindows(texto);
  const desktop = DESKTOP_GENERICO.find(casa);
  return desktop ? { ...desktop[1] } : { brand: null, model: tipoDoAparelhoPadrao || "—" };
}

const NOME_GENERICO = /^(desktop|notebook|tablet|smartphone)$/i;

/** "Marca Modelo" sem as partes vazias. */
function juntarMarcaModelo(brand, model) {
  return [brand, model].filter(Boolean).join(" ").trim();
}

export function formatarMarcaModelo(registro) {
  const tipo = (registro?.deviceType || "").trim();
  const nomeInformado = (registro?.deviceName || "").trim();
  if (nomeInformado && nomeInformado !== tipo && !NOME_GENERICO.test(nomeInformado)) return nomeInformado;

  const temUserAgent = Boolean(registro?.userAgent);
  const { brand, model } = temUserAgent ? extrairMarcaModelo(registro.userAgent, tipo || "Desktop") : {};
  const deduzido = temUserAgent ? juntarMarcaModelo(brand, model) : "";
  return deduzido || tipo || "—";
}

const SISTEMAS = { windows: "Windows", mac: "macOS", ios: "iOS", android: "Android" };
const NAVEGADORES = Object.fromEntries([
  ["chrome", "Chrome"],
  ["edge", "Edge"],
  ["firefox", "Firefox"],
  ["safari", "Safari"],
  ["samsung", "Samsung Internet"],
]);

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

function nomeDoSistema(plataforma, minusculo) {
  if (SISTEMAS[plataforma.so]) return SISTEMAS[plataforma.so];
  return plataforma.so === "outro" && /linux/.test(minusculo) ? "Linux" : "Outro";
}

// Informações técnicas do ambiente para a auditoria de sessão: lógica pura sobre o
// User-Agent, mais a leitura opcional de `navigator` quando ele existe.
const lerUserAgentDoNavegador = () => (typeof navigator !== "undefined" ? navigator.userAgent : "");

export function coletarInfoDispositivo(ua = lerUserAgentDoNavegador()) {
  const texto = ua || "";
  const minusculo = texto.toLowerCase();
  const plataforma = detectarPlataforma(texto);
  const deviceType = tipoDoAparelho(minusculo);
  const { brand, model } = extrairMarcaModelo(texto, deviceType);

  const deviceId = obterDeviceIdEstavel();
  const deviceBrand = brand || null;
  const deviceModel = model || null;
  const identificacao = { deviceId, deviceBrand, deviceModel, deviceType };

  const info = {
    ...identificacao,
    deviceName: juntarMarcaModelo(brand, model) || deviceType,
    os: nomeDoSistema(plataforma, minusculo),
    browser: NAVEGADORES[plataforma.navegador] || "Outro",
    browserVersion: versaoDoNavegador(texto),
    isPwa: typeof window === "undefined" ? false : ehStandalone(),
    userAgent: texto.slice(0, 500),
  };
  return info;
}

// Rótulo curto para tabela: marca/modelo em destaque + SO • navegador.
export function rotuloDispositivo(registro) {
  const marcaEModelo = formatarMarcaModelo(registro);
  const software = [registro?.os, registro?.browser, registro?.isPwa && "PWA"].filter(Boolean).join(" • ");
  const semMarcaModelo = !marcaEModelo || marcaEModelo === "—";

  if (semMarcaModelo) return software || registro?.deviceType || "—";
  return software ? [marcaEModelo, software].join(" · ") : marcaEModelo;
}

const SEM_IP = new Set(["—", "unknown"]);

export function mascararIp(endereco) {
  if (!endereco || SEM_IP.has(endereco)) return "—";
  const texto = String(endereco);

  const ipv4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(texto);
  if (ipv4) return [ipv4[1], ipv4[2], "xxx", "xxx"].join(".");
  if (texto.includes(":")) return `${texto.split(":", 3).join(":")}:xxxx`;
  return endereco;
}

const parteUtil = (parte) => Boolean(parte) && !["", "—"].includes(String(parte).trim());

export function formatarLocalizacao(registro) {
  const partes = [registro?.city, registro?.state, registro?.country].filter(parteUtil);
  return partes.length ? partes.join(" / ") : "—";
}

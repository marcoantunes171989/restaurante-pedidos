// ════════════════════════════════════════════════════════════
//  "De onde o cliente está falando" — Atendimento WhatsApp (migration 251)
//
//  O que o WhatsApp/Evolution API realmente permite saber (conferido no
//  código da Evolution v2.3.7 + Baileys, que manda `source: getDevice(key.id)`):
//    • TIPO de aparelho, pelo formato do id da mensagem (iPhone, Android,
//      WhatsApp Web, Desktop). Ids em formato novo/desconhecido → "não
//      identificado" (não chutamos);
//    • REGIÃO pelo DDD — é onde o número foi registrado, não onde a pessoa
//      está agora (portabilidade e viagem mudam isso);
//    • LOCALIZAÇÃO exata só quando o cliente compartilha no chat.
//  Marca, modelo, IP e GPS em segundo plano NÃO chegam pelo WhatsApp.
//
//  Exibição só para a equipe da loja e só se o super admin liberou a loja.
// ════════════════════════════════════════════════════════════

/** Mesma regra do Baileys (Utils/messages.js → getDevice), sem dependência. */
export function aparelhoDoIdMensagem(id) {
  const s = String(id || "");
  if (!s) return "unknown";
  if (/^3A.{18}$/.test(s)) return "ios";
  if (/^3E.{20}$/.test(s)) return "web";
  if (/^(.{21}|.{32})$/.test(s)) return "android";
  if (/^(3F|.{18}$)/.test(s)) return "desktop";
  return "unknown";
}

export const APARELHOS = {
  ios: { rotulo: "iPhone", icone: "📱", detalhe: "WhatsApp no iPhone" },
  android: { rotulo: "Android", icone: "📱", detalhe: "WhatsApp em celular Android" },
  web: { rotulo: "WhatsApp Web", icone: "💻", detalhe: "WhatsApp Web no navegador" },
  desktop: { rotulo: "WhatsApp Desktop", icone: "🖥️", detalhe: "Aplicativo do WhatsApp no computador" },
  unknown: { rotulo: "Não identificado", icone: "❔", detalhe: "O WhatsApp não informou o tipo de aparelho desta mensagem" },
};

/**
 * Aparelho da mensagem MAIS RECENTE do cliente (o cliente pode alternar
 * entre celular e computador). null quando não há mensagem do cliente com id.
 */
export function aparelhoDaConversa(mensagens) {
  const lista = Array.isArray(mensagens) ? mensagens : [];
  for (let i = lista.length - 1; i >= 0; i -= 1) {
    const m = lista[i];
    if (m?.direcao === "entrada" && m.evolution_id) {
      const tipo = aparelhoDoIdMensagem(m.evolution_id);
      return { tipo, ...APARELHOS[tipo], em: m.criado_em || null };
    }
  }
  return null;
}

// DDDs do Brasil (Anatel) → principal cidade/região e UF.
const DDD = {
  11: ["São Paulo e região", "SP"], 12: ["Vale do Paraíba", "SP"], 13: ["Baixada Santista", "SP"], 14: ["Bauru e região", "SP"],
  15: ["Sorocaba e região", "SP"], 16: ["Ribeirão Preto e região", "SP"], 17: ["São José do Rio Preto e região", "SP"], 18: ["Presidente Prudente e região", "SP"],
  19: ["Campinas e região", "SP"],
  21: ["Rio de Janeiro e região", "RJ"], 22: ["Campos dos Goytacazes e região", "RJ"], 24: ["Volta Redonda e região", "RJ"],
  27: ["Vitória e região", "ES"], 28: ["Sul do Espírito Santo", "ES"],
  31: ["Belo Horizonte e região", "MG"], 32: ["Juiz de Fora e região", "MG"], 33: ["Governador Valadares e região", "MG"], 34: ["Uberlândia e região", "MG"],
  35: ["Sul de Minas", "MG"], 37: ["Divinópolis e região", "MG"], 38: ["Montes Claros e região", "MG"],
  41: ["Curitiba e região", "PR"], 42: ["Ponta Grossa e região", "PR"], 43: ["Londrina e região", "PR"], 44: ["Maringá e região", "PR"],
  45: ["Cascavel e Foz do Iguaçu", "PR"], 46: ["Sudoeste do Paraná", "PR"],
  47: ["Joinville e Blumenau", "SC"], 48: ["Florianópolis e região", "SC"], 49: ["Oeste de Santa Catarina", "SC"],
  51: ["Porto Alegre e região", "RS"], 53: ["Pelotas e região", "RS"], 54: ["Caxias do Sul e região", "RS"], 55: ["Santa Maria e região", "RS"],
  61: ["Brasília", "DF"], 62: ["Goiânia e região", "GO"], 63: ["Tocantins", "TO"], 64: ["Sul de Goiás", "GO"],
  65: ["Cuiabá e região", "MT"], 66: ["Interior de Mato Grosso", "MT"], 67: ["Mato Grosso do Sul", "MS"], 68: ["Acre", "AC"], 69: ["Rondônia", "RO"],
  71: ["Salvador e região", "BA"], 73: ["Sul da Bahia", "BA"], 74: ["Norte da Bahia", "BA"], 75: ["Feira de Santana e região", "BA"], 77: ["Oeste da Bahia", "BA"],
  79: ["Sergipe", "SE"],
  81: ["Recife e região", "PE"], 82: ["Alagoas", "AL"], 83: ["Paraíba", "PB"], 84: ["Rio Grande do Norte", "RN"], 85: ["Fortaleza e região", "CE"],
  86: ["Teresina e região", "PI"], 87: ["Sertão de Pernambuco", "PE"], 88: ["Interior do Ceará", "CE"], 89: ["Sul do Piauí", "PI"],
  91: ["Belém e região", "PA"], 92: ["Manaus e região", "AM"], 93: ["Santarém e região", "PA"], 94: ["Marabá e região", "PA"],
  95: ["Roraima", "RR"], 96: ["Amapá", "AP"], 97: ["Interior do Amazonas", "AM"], 98: ["São Luís e região", "MA"], 99: ["Interior do Maranhão", "MA"],
};

/**
 * Região do número pelo DDD. Aceita "5511999998888", "11999998888", "+55 (11) …".
 * Número estrangeiro ou DDD inexistente → null (não adivinhamos).
 */
export function regiaoDoTelefone(telefone) {
  let d = String(telefone || "").split("@")[0].replace(/\D/g, "");
  if (d.length === 12 || d.length === 13) {
    if (!d.startsWith("55")) return null;
    d = d.slice(2);
  }
  // Celular com 11 dígitos começa com 9; com 10 dígitos (fixo, ou celular antigo
  // que o WhatsApp ainda guarda sem o 9) começa de 2 a 9. Fora disso não é BR.
  if (d.length === 11 ? d[2] !== "9" : d.length !== 10 || !/[2-9]/.test(d[2])) return null;
  const ddd = Number(d.slice(0, 2));
  const r = DDD[ddd];
  return r ? { ddd, regiao: r[0], uf: r[1], texto: `${r[0]} · ${r[1]} (DDD ${ddd})` } : null;
}

/** A loja só vê dispositivo/região/localização se o super admin liberou (padrão: bloqueado). */
export function origemLiberada(config) {
  return config?.exibir_origem_cliente === true;
}

/** Localização compartilhada pelo cliente (coluna localizacao, migration 251) — só se for válida. */
export function localizacaoValida(loc) {
  const lat = Number(loc?.lat);
  const lng = Number(loc?.lng);
  if (!loc || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  return {
    lat, lng,
    nome: String(loc.nome || "").slice(0, 120),
    endereco: String(loc.endereco || "").slice(0, 200),
    em: loc.em || null,
    mapa: `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`,
  };
}

/** Tudo que a tela mostra, já filtrado pela liberação. null = nada a mostrar. */
export function origemDoCliente({ config, conversa, mensagens }) {
  if (!origemLiberada(config) || !conversa) return null;
  return {
    aparelho: aparelhoDaConversa(mensagens),
    regiao: regiaoDoTelefone(conversa.telefone),
    localizacao: localizacaoValida(conversa.localizacao),
  };
}

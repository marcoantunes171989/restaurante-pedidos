// Base pública de CNPJ: transforma as linhas da Receita em contatos (segmento, telefone, CNPJ e repetidos).
// Regras PURAS, usadas pelo importador (scripts/captacao/importar-cnpj.mjs). normalizarTelefone também atende o
// cardápio público e o Dashboard (chaveDoCliente.js).

// ── Segmentos (CNAE) ────────────────────────────────────────────
// CNAE 7 dígitos, como vem na base da Receita (sem pontuação).
// Conferir com a tabela CNAE vigente (IBGE) antes de uma carga grande.
export const SEGMENTOS = [
  { id: "restaurante", rotulo: "Restaurantes", cnaes: ["5611201"] },
  { id: "lanchonete", rotulo: "Lanchonetes, sucos e similares", cnaes: ["5611203"] },
  { id: "bar", rotulo: "Bares", cnaes: ["5611202", "5611204", "5611205"] },
  { id: "padaria", rotulo: "Padarias e confeitarias", cnaes: ["1091102", "4721102"] },
  { id: "marmitaria", rotulo: "Marmitas e comida pronta (delivery)", cnaes: ["5620104"] },
  { id: "buffet", rotulo: "Bufê e eventos", cnaes: ["5620102"] },
  { id: "food_truck", rotulo: "Ambulantes e food trucks", cnaes: ["5612100"] },
  // Segmentos por nome fantasia (não existem como CNAE próprio): refinam restaurante/lanchonete.
  { id: "pizzaria", rotulo: "Pizzarias", cnaes: [], palavras: ["pizza", "pizzaria", "pizzeria"] },
  { id: "hamburgueria", rotulo: "Hamburguerias", cnaes: [], palavras: ["hamburg", "burger", "burguer", "smash"] },
  { id: "acaiteria", rotulo: "Açaí e sorvetes", cnaes: [], palavras: ["acai", "sorvet", "gelato", "sundae"] },
  { id: "churrascaria", rotulo: "Churrascarias e espetinhos", cnaes: [], palavras: ["churrasc", "espet", "grill", "parrilla"] },
  { id: "japonesa", rotulo: "Japonesa e sushi", cnaes: [], palavras: ["sushi", "japa", "temaki", "yakisoba"] },
  { id: "pastelaria", rotulo: "Pastelarias e salgados", cnaes: [], palavras: ["pastel", "salgad", "coxinha"] },
];
export const CNAES_PADRAO = [...new Set(SEGMENTOS.flatMap((s) => s.cnaes))];
const CNAE_PARA_SEGMENTO = new Map(SEGMENTOS.flatMap((s) => s.cnaes.map((c) => [c, s.id])));
const SEGMENTOS_REFINAVEIS = new Set(["restaurante", "lanchonete", "bar", "food_truck"]);

const sem = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const digitos = (s) => String(s ?? "").replace(/\D/g, "");

/** Segmento do estabelecimento: CNAE principal, refinado pelo nome fantasia (pizzaria, burger…). */
export function segmentoDoLead(cnae, nomeFantasia = "") {
  const base = CNAE_PARA_SEGMENTO.get(digitos(cnae));
  if (!base) return null;
  if (SEGMENTOS_REFINAVEIS.has(base)) {
    const nome = sem(nomeFantasia);
    for (const s of SEGMENTOS) if (s.palavras?.some((p) => nome.includes(p))) return s.id;
  }
  return base;
}

// ── Telefone ────────────────────────────────────────────────────
const DDDS = new Set("11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99".split(" "));

/**
 * Normaliza DDD + telefone da base da Receita.
 * Devolve { telefone (DDD+número, 10/11 dígitos), tipo: "celular" | "fixo" } ou null se inválido.
 * Só "celular" (11 dígitos, 9 depois do DDD) é candidato a WhatsApp.
 */
export function normalizarTelefone(ddd, numero) {
  let d = digitos(ddd) + digitos(numero);
  if (d.startsWith("55") && d.length > 11) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  if (!DDDS.has(d.slice(0, 2))) return null;
  const local = d.slice(2);
  if (/^(\d)\1+$/.test(local)) return null; // 99999999, 00000000…
  if (d.length === 11) return local[0] === "9" ? { telefone: d, tipo: "celular" } : null;
  if (/^[2-5]/.test(local)) return { telefone: d, tipo: "fixo" };
  // A Receita guarda a maioria dos celulares no formato antigo (8 dígitos começando em 6–9, sem o 9 da frente).
  // Desde 2016 todos ganharam o 9: DDD + 9 + 8 dígitos.
  return /^[6-9]/.test(local) ? { telefone: d.slice(0, 2) + "9" + local, tipo: "celular" } : null;
}

// ── CNPJ ────────────────────────────────────────────────────────
/** Desde julho de 2026 o CNPJ novo pode ter letras: valem 17 (A) em diante, código ASCII menos 48. */
const cnpjLimpo = (s) => String(s ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
export function cnpjValido(cnpj) {
  const c = cnpjLimpo(cnpj);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  const dv = (base) => {
    let soma = 0; let peso = base.length - 7;
    for (const ch of base) { soma += (ch.charCodeAt(0) - 48) * peso--; if (peso < 2) peso = 9; }
    const r = soma % 11; return r < 2 ? 0 : 11 - r;
  };
  const d1 = dv(c.slice(0, 12));
  return d1 === Number(c[12]) && dv(c.slice(0, 12) + d1) === Number(c[13]);
}

const NATUREZA_EMPRESARIO_INDIVIDUAL = "2135"; // telefone costuma ser pessoal do dono (dado de pessoa física)

const titulo = (s) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim()
  .replace(/(^|[\s\-/(])([a-zà-ú])/g, (_, a, b) => a + b.toUpperCase())
  .replace(/\b(Da|De|Do|Das|Dos|E)\b/g, (m) => m.toLowerCase());

/**
 * Converte uma linha da tabela ESTABELECIMENTOS da Receita (arquivo .ESTABELE, já separada por ";")
 * em lead — ou { descartado: motivo }. Posições conforme o layout oficial (30 colunas).
 * Filtros: { cnaes, ufs, municipios (códigos TOM da Receita), somenteMatriz, nascidosAte (AAAAMMDD) }.
 */
export function leadDeEstabelecimento(c, filtros = {}, extras = {}) {
  if (!Array.isArray(c) || c.length < 28) return { descartado: "linha_curta" };
  const cnpj = cnpjLimpo(c[0]) + cnpjLimpo(c[1]).padStart(4, "0") + digitos(c[2]).padStart(2, "0");
  if (c[5] !== "02" && c[5] !== "2") return { descartado: "situacao_nao_ativa" };
  const cnae = digitos(c[11]);
  const cnaes = filtros.cnaes?.length ? filtros.cnaes : CNAES_PADRAO;
  if (!cnaes.includes(cnae)) return { descartado: "cnae_fora" };
  const uf = String(c[19] || "").trim().toUpperCase();
  if (filtros.ufs?.length && !filtros.ufs.includes(uf)) return { descartado: "uf_fora" };
  if (filtros.municipios?.length && !filtros.municipios.includes(String(c[20]).trim())) return { descartado: "municipio_fora" };
  if (filtros.somenteMatriz && String(c[3]) !== "1") return { descartado: "filial" };
  if (!cnpjValido(cnpj)) return { descartado: "cnpj_invalido" };
  if (extras.naturezaJuridica === NATUREZA_EMPRESARIO_INDIVIDUAL && filtros.incluirEmpresarioIndividual !== true) return { descartado: "empresario_individual" };
  const tel = normalizarTelefone(c[21], c[22]) || normalizarTelefone(c[23], c[24]);
  const cel = [normalizarTelefone(c[21], c[22]), normalizarTelefone(c[23], c[24])].find((t) => t?.tipo === "celular");
  const escolhido = cel || tel;
  if (!escolhido) return { descartado: "sem_telefone" };
  if (escolhido.tipo !== "celular") return { descartado: "so_telefone_fixo" };
  const fantasia = String(c[4] || "").trim();
  const razao = String(extras.razaoSocial || "").trim();
  const nome = titulo(fantasia || razao);
  if (!nome && filtros.permitirSemNome !== true) return { descartado: "sem_nome" };
  return {
    lead: {
      cnpj, nome_fantasia: nome, razao_social: razao ? titulo(razao) : null,
      cnae_principal: cnae, segmento: segmentoDoLead(cnae, fantasia || razao),
      uf, municipio_codigo: String(c[20]).trim(), municipio: extras.municipio || null,
      telefone: escolhido.telefone, tipo_telefone: escolhido.tipo,
      email: null, // e-mail da base é ignorado de propósito (minimização — ver doc de conformidade)
      natureza_juridica: extras.naturezaJuridica || null,
      inicio_atividade: /^\d{8}$/.test(String(c[10])) ? `${c[10].slice(0, 4)}-${c[10].slice(4, 6)}-${c[10].slice(6, 8)}` : null,
    },
  };
}

/** Remove duplicados por telefone (mesmo número em vários CNPJs) e por CNPJ; também a lista de bloqueio. */
export function deduplicarLeads(leads, { bloqueados = new Set(), existentes = new Set() } = {}) {
  const tel = new Set(); const cnpjs = new Set();
  const ficam = []; const motivos = { duplicado_telefone: 0, duplicado_cnpj: 0, bloqueado: 0, ja_existente: 0 };
  for (const l of leads) {
    if (bloqueados.has(l.telefone)) { motivos.bloqueado++; continue; }
    if (existentes.has(l.telefone)) { motivos.ja_existente++; continue; }
    if (cnpjs.has(l.cnpj)) { motivos.duplicado_cnpj++; continue; }
    if (tel.has(l.telefone)) { motivos.duplicado_telefone++; continue; }
    tel.add(l.telefone); cnpjs.add(l.cnpj); ficam.push(l);
  }
  return { leads: ficam, motivos };
}

// ── Telefone compartilhado (provável contador) ──────────────────
/**
 * Na base da Receita o telefone costuma ser do escritório de contabilidade. Um mesmo número em
 * vários CNPJs não é do restaurante: devolve os telefones que aparecem mais de `max` vezes.
 */
export function telefonesCompartilhados(leads, max = 2) {
  const n = new Map();
  for (const l of leads) n.set(l.telefone, (n.get(l.telefone) || 0) + 1);
  return new Set([...n].filter(([, q]) => q > max).map(([t]) => t));
}

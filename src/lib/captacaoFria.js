// Captação ativa (contato frio) por WhatsApp — regras PURAS, sem rede e sem envio.
// Tudo aqui é planejamento/validação: transforma linhas da base pública de CNPJ em
// leads, decide quem pode entrar na fila, quando cada mensagem SERIA enviada e
// quando o processo deve parar sozinho. O envio real fica DESLIGADO (ver
// docs/dev/captacao-whatsapp-cnpj.md): este módulo nunca chama a Evolution API.

export const DIA_MS = 86400000;
export const FUSO_OFFSET_H = -3; // America/Sao_Paulo (sem horário de verão desde 2019)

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
export const SEGMENTO_POR_ID = Object.fromEntries(SEGMENTOS.map((s) => [s.id, s]));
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

// ── Limites, horário, aquecimento ───────────────────────────────
export const CONFIG_PADRAO = {
  envio_ativo: false,          // desligado SEMPRE por padrão
  modo: "simulacao",           // simulacao | teste | real
  limite_diario: 10,
  intervalo_min_seg: 90,
  intervalo_max_seg: 240,
  hora_inicio: "09:00",
  hora_fim: "17:00",
  dias_semana: [1, 2, 3, 4, 5], // 0 = domingo
  aquecimento_ativo: true,
  aquecimento_inicio: null,     // AAAA-MM-DD do primeiro dia de envio
  // semana → teto diário; depois disso vale o limite_diario configurado
  aquecimento_degraus: [5, 10, 15, 20],
  numero_teste: "18996992216",
};
export const MODOS = ["simulacao", "teste", "real"];
const ENVIO_REAL_ATUAL_BLOQUEADO = true; // trava de código: só muda com autorização explícita do dono do projeto

/** Valida/limita a configuração recebida da tela (nunca confia no que vem de fora). */
export function sanearConfig(entrada = {}) {
  const c = { ...CONFIG_PADRAO, ...entrada };
  const n = (v, min, max, pad) => { const x = Number(v); return Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x))) : pad; };
  c.limite_diario = n(c.limite_diario, 1, 50, CONFIG_PADRAO.limite_diario); // teto duro 50/dia (número não oficial)
  c.intervalo_min_seg = n(c.intervalo_min_seg, 45, 900, 90);
  c.intervalo_max_seg = Math.max(c.intervalo_min_seg + 15, n(c.intervalo_max_seg, 60, 1800, 240));
  const hh = (v, pad) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v)) ? String(v) : pad);
  c.hora_inicio = hh(c.hora_inicio, "09:00");
  c.hora_fim = hh(c.hora_fim, "17:00");
  if (c.hora_fim <= c.hora_inicio) c.hora_fim = "17:00";
  c.dias_semana = [...new Set((Array.isArray(c.dias_semana) ? c.dias_semana : []).map(Number).filter((d) => d >= 0 && d <= 6))].sort();
  if (!c.dias_semana.length) c.dias_semana = [1, 2, 3, 4, 5];
  c.modo = MODOS.includes(c.modo) ? c.modo : "simulacao";
  c.numero_teste = digitos(c.numero_teste).replace(/^55/, "") || CONFIG_PADRAO.numero_teste;
  c.aquecimento_ativo = c.aquecimento_ativo !== false;
  c.aquecimento_inicio = /^\d{4}-\d{2}-\d{2}$/.test(String(c.aquecimento_inicio || "")) ? c.aquecimento_inicio : null;
  c.envio_ativo = c.envio_ativo === true && c.modo !== "simulacao";
  if (ENVIO_REAL_ATUAL_BLOQUEADO && c.modo === "real") { c.modo = "simulacao"; c.envio_ativo = false; }
  return c;
}

/** Quem estiver "fora de simulação" precisa de autorização: a tela nunca habilita sozinha. */
export const ENVIO_REAL_LIBERADO = !ENVIO_REAL_ATUAL_BLOQUEADO;

const aLocal = (data) => new Date(data.getTime() + FUSO_OFFSET_H * 3600_000); // lê getUTC* como horário de Brasília
const deLocal = (local) => new Date(local.getTime() - FUSO_OFFSET_H * 3600_000);
const minutos = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const dataIso = (local) => local.toISOString().slice(0, 10);

/** Teto de envios no dia, considerando o aquecimento gradual do número. */
export function limiteDoDia(config, dia /* AAAA-MM-DD */) {
  const c = sanearConfig(config);
  if (!c.aquecimento_ativo) return c.limite_diario;
  if (!c.aquecimento_inicio) return Math.min(c.limite_diario, c.aquecimento_degraus[0]);
  const dias = Math.floor((Date.parse(`${dia}T00:00:00Z`) - Date.parse(`${c.aquecimento_inicio}T00:00:00Z`)) / DIA_MS);
  if (dias < 0) return 0;
  const idx = Math.floor(dias / 7);
  const degrau = idx >= c.aquecimento_degraus.length ? Infinity : c.aquecimento_degraus[idx];
  return Math.min(c.limite_diario, degrau);
}

/** O horário (Date) está dentro da janela de envio? */
export function dentroDaJanela(config, quando) {
  const c = sanearConfig(config);
  const l = aLocal(quando);
  const m = l.getUTCHours() * 60 + l.getUTCMinutes();
  return c.dias_semana.includes(l.getUTCDay()) && m >= minutos(c.hora_inicio) && m < minutos(c.hora_fim);
}

/** Gerador pseudoaleatório determinístico (testes e simulação repetível). */
export function criarRng(semente = 1) {
  let s = semente >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/**
 * Planeja a fila (SIMULAÇÃO): para cada dia útil da janela, até o limite do dia, um lead a cada
 * intervalo aleatório entre min e max, só dentro do horário comercial.
 * Não escreve nada nem envia nada. Retorna { itens, porDia }.
 *   leads: [{ id, telefone, ... }] já elegíveis (sem bloqueio); jaEnviadosHoje: quantos já saíram no 1º dia.
 */
export function planejarFila({ leads = [], config = {}, agora = new Date(), dias = 5, jaEnviadosHoje = 0, bloqueados = new Set(), rng = Math.random } = {}) {
  const c = sanearConfig(config);
  const fila = leads.filter((l) => l?.telefone && !bloqueados.has(l.telefone));
  const itens = []; const porDia = [];
  let i = 0;
  const hoje = aLocal(agora);
  for (let d = 0; d < dias + 7 && porDia.length < dias && i < fila.length; d++) {
    const diaLocal = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate() + d));
    if (!c.dias_semana.includes(diaLocal.getUTCDay())) continue;
    const dia = dataIso(diaLocal);
    const teto = Math.max(0, limiteDoDia(c, dia) - (d === 0 ? jaEnviadosHoje : 0));
    let t = Date.UTC(diaLocal.getUTCFullYear(), diaLocal.getUTCMonth(), diaLocal.getUTCDate()) + minutos(c.hora_inicio) * 60_000;
    const fim = Date.UTC(diaLocal.getUTCFullYear(), diaLocal.getUTCMonth(), diaLocal.getUTCDate()) + minutos(c.hora_fim) * 60_000;
    if (d === 0) t = Math.max(t, hoje.getTime());
    let n = 0;
    while (n < teto && i < fila.length && t < fim) {
      itens.push({ lead: fila[i], agendado_para: deLocal(new Date(t)).toISOString(), dia });
      i++; n++;
      t += (c.intervalo_min_seg + rng() * (c.intervalo_max_seg - c.intervalo_min_seg)) * 1000;
    }
    porDia.push({ dia, planejados: n, limite: limiteDoDia(c, dia) });
  }
  return { itens, porDia, restantes: Math.max(0, fila.length - i) };
}

// ── Modelos de mensagem ─────────────────────────────────────────
export const MODELO_PADRAO = {
  nome: "Primeiro contato (pede permissão)",
  texto: `Olá! Aqui é {remetente}, do *Pedido Prime*, sistema para restaurantes (cardápio digital, pedidos por WhatsApp, caixa e nota fiscal).

Vi a {nome} nos dados públicos de empresas (CNPJ) e achei que pode interessar. Posso te mandar uma apresentação rápida?

Responda *SIM* para receber ou *PARAR* para eu não escrever mais.`,
};
export const MODELO_VARIACAO = {
  nome: "Primeiro contato (variação curta)",
  texto: `Oi, tudo bem? Sou {remetente}, do *Pedido Prime* (sistema para restaurantes e delivery). Encontrei a {nome} nos dados públicos de CNPJ.

Quer receber uma apresentação rápida de 1 minuto? Responda *SIM*. Se preferir não receber contato, responda *PARAR*.`,
};

const VARIAVEIS = ["nome", "cidade", "remetente"];
const RE_OPTOUT = /\b(parar|sair)\b/i;
const RE_IDENT = /pedido prime/i;

/** Mensagem de captação fria só é aceita com identificação, saída fácil e sem sinais de spam. */
export function validarModelo(texto) {
  const t = String(texto ?? "");
  const erros = [];
  if (t.trim().length < 40) erros.push("Texto muito curto.");
  if (t.length > 700) erros.push("Texto muito longo (máx. 700 caracteres): mensagens longas parecem spam.");
  if (!RE_IDENT.test(t)) erros.push('Identifique quem é: cite "Pedido Prime".');
  if (!RE_OPTOUT.test(t)) erros.push("Inclua como sair: peça para responder PARAR.");
  if (!/{nome}/i.test(t)) erros.push("Use {nome} para personalizar com o nome do estabelecimento.");
  const links = t.match(/https?:\/\/|www\.|wa\.me/gi) || [];
  if (links.length) erros.push("Sem link na primeira mensagem (aumenta o risco de bloqueio do número).");
  if (/!{2,}|\$\$|grátis|gratis|promoção imperdível|última chance/i.test(t)) erros.push("Evite linguagem de propaganda agressiva (!!, grátis, última chance).");
  const letras = t.replace(/[^A-Za-zÀ-ú]/g, "");
  if (letras.length > 20 && (t.replace(/[^A-ZÀ-Ú]/g, "").length / letras.length) > 0.3) erros.push("Muitas letras maiúsculas.");
  for (const v of (t.match(/{(\w+)}/g) || [])) if (!VARIAVEIS.includes(v.slice(1, -1).toLowerCase())) erros.push(`Variável desconhecida: ${v}.`);
  return { ok: erros.length === 0, erros };
}

/** Preenche o modelo para um lead. */
export function renderizarModelo(texto, lead = {}, { remetente = "da equipe" } = {}) {
  const nome = lead.nome_fantasia || lead.nome || "sua empresa";
  return String(texto)
    .replace(/{nome}/gi, nome)
    .replace(/{cidade}/gi, lead.municipio || "sua cidade")
    .replace(/{remetente}/gi, remetente)
    .slice(0, 900);
}

/** Escolhe o modelo do lead de forma estável (variar o texto reduz padrão de spam). */
export function modeloDoLead(modelos, lead) {
  const ativos = (modelos || []).filter((m) => m.ativo !== false);
  if (!ativos.length) return null;
  const h = [...String(lead?.cnpj || lead?.id || "0")].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return ativos[h % ativos.length];
}

// ── Disjuntor (protege o número) ────────────────────────────────
export const LIMITES_DISJUNTOR = { minEnviadas: 15, maxTaxaOptOut: 0.08, maxTaxaFalha: 0.15, maxFalhasSeguidas: 3, maxTaxaDenuncia: 0.02 };

/**
 * Pausa o processo sozinho quando os sinais pioram (opt-out alto, falhas, bloqueio/denúncia).
 * m: { enviadas, optouts, falhas, falhasSeguidas, denuncias }. Retorna { pausar, motivo }.
 */
export function avaliarDisjuntor(m = {}, L = LIMITES_DISJUNTOR) {
  const env = Number(m.enviadas) || 0;
  if ((m.falhasSeguidas || 0) >= L.maxFalhasSeguidas) return { pausar: true, motivo: `${m.falhasSeguidas} falhas seguidas de envio (possível desconexão ou bloqueio do número).` };
  if ((m.denuncias || 0) > 0 && env > 0 && m.denuncias / env > L.maxTaxaDenuncia) return { pausar: true, motivo: "Denúncias/bloqueios acima do aceitável." };
  if (env >= L.minEnviadas) {
    if ((m.optouts || 0) / env > L.maxTaxaOptOut) return { pausar: true, motivo: `Pedidos de saída acima de ${Math.round(L.maxTaxaOptOut * 100)}% das mensagens enviadas.` };
    if ((m.falhas || 0) / env > L.maxTaxaFalha) return { pausar: true, motivo: `Falhas de envio acima de ${Math.round(L.maxTaxaFalha * 100)}%.` };
  }
  return { pausar: false, motivo: "" };
}

// ── Indicadores do painel ───────────────────────────────────────
export const STATUS_LEAD = [
  { id: "novo", rotulo: "Novo (na lista)" },
  { id: "na_fila", rotulo: "Na fila" },
  { id: "enviado", rotulo: "Mensagem enviada" },
  { id: "respondeu", rotulo: "Respondeu" },
  { id: "interessado", rotulo: "Interessado" },
  { id: "convertido", rotulo: "Virou cliente" },
  { id: "sem_interesse", rotulo: "Sem interesse" },
  { id: "opt_out", rotulo: "Pediu para sair" },
  { id: "invalido", rotulo: "Número inválido" },
  { id: "descartado", rotulo: "Descartado" },
];

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

/** Totais e taxas a partir de { status: quantidade } (como devolve app_captacao_resumo). */
export function indicadores(porStatus = {}) {
  const g = (k) => Number(porStatus[k]) || 0;
  const total = Object.values(porStatus).reduce((s, v) => s + (Number(v) || 0), 0);
  const enviadas = g("enviado") + g("respondeu") + g("interessado") + g("convertido") + g("sem_interesse") + g("opt_out");
  const respostas = g("respondeu") + g("interessado") + g("convertido") + g("sem_interesse") + g("opt_out");
  return {
    total, enviadas, respostas,
    interessados: g("interessado") + g("convertido"), convertidos: g("convertido"), optouts: g("opt_out"), semInteresse: g("sem_interesse"),
    taxaResposta: pct(respostas, enviadas), taxaInteresse: pct(g("interessado") + g("convertido"), enviadas),
    taxaConversao: pct(g("convertido"), enviadas), taxaOptOut: pct(g("opt_out"), enviadas),
  };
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

// ── Resposta de contato frio ────────────────────────────────────
const limpa = (s) => sem(s).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
const RE_SAIR = /\b(parar|pare|para de|sair|stop|descadastr\w*|remov\w*|cancel\w*|me tir\w*|nao (me )?(mande|envie|chame|quero|tenho interesse)|chega|sem interesse)\b/;
const RE_DENUNCIA = /\b(spam|denunci\w*|bloque\w*|golpe|processo|procon|lgpd|anpd|policia)\b/;
const RE_ORIGEM = /(onde|como) (voce )?(consegui\w*|pegou|obteve|achou|arrumou)|quem (e|eh) voce|quem (fala|esta falando)|de onde (e|eh|voce)|qual (a )?empresa/;
const RE_SIM = /^(sim|s|pode|pode ser|quero|claro|ok|okay|tenho interesse|manda|me mostra|pode mandar)$|\b(quero (saber|conhecer|ver|receber)|me (explica|mande|mostra)|quanto custa|valores?|planos?)\b/;
const RE_DEPOIS = /\b(depois|mais tarde|semana que vem|amanha|outro dia|agora nao|mes que vem)\b/;

/**
 * O que o lead respondeu à abordagem fria?
 *  "denuncia" (bloquear + parar tudo) | "optout" | "origem" (explicar de onde veio o contato; gente responde)
 *  | "interesse" | "depois" | "duvida" (gente responde)
 * Na dúvida entre sair e continuar, SAIR vence: contato frio nunca insiste.
 */
export function classificarRespostaFria(texto) {
  const t = limpa(texto);
  if (!t) return "vazio";
  if (RE_DENUNCIA.test(t)) return "denuncia";
  if (RE_SAIR.test(t) && t.split(" ").length <= 12) return "optout";
  if (RE_ORIGEM.test(t)) return "origem";
  if (RE_DEPOIS.test(t)) return "depois";
  if (RE_SIM.test(t)) return "interesse";
  return "duvida";
}

/** Resposta honesta sobre a origem do contato (LGPD art. 9º: transparência). */
export const TEXTO_ORIGEM = "Encontramos o contato da sua empresa nos dados públicos de CNPJ da Receita Federal e escrevemos uma única vez para oferecer o Pedido Prime. Se não quiser receber mais nada, responda PARAR e apagamos você da nossa lista.";
export const TEXTO_CONFIRMA_SAIDA = "Pronto, não vamos mais te escrever e seu número foi colocado na nossa lista de bloqueio. Desculpe o incômodo! 🙏";

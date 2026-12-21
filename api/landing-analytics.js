// Função serverless /api/landing-analytics: visitas à página de apresentação.
//   POST    grava o início, o "ainda aqui" (heartbeat) e o fim de uma visita.
//           É aberta (a página pública chama sem login), então nunca devolve
//           detalhe do banco: ele fica só no log do servidor.
//   GET     relatório das visitas, só para o Super Admin.
//   DELETE  apaga um registro, só para o Super Admin.

// Respostas sempre em JSON e sem cache.
const CABECALHOS_DA_RESPOSTA = [
  ["Content-Type", "application/json; charset=utf-8"],
  ["Cache-Control", "no-store"],
];

function responder(res, status, corpo) {
  Object.assign(res, { statusCode: status });
  for (const [nome, valor] of CABECALHOS_DA_RESPOSTA) res.setHeader(nome, valor);
  res.end(JSON.stringify(corpo));
}

const urlDoSupabase = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const chaveDeServico = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";

// Texto aparado e cortado em `max`; vazio ou ausente vira null.
const clean = (valor, max = 200) => {
  if (valor == null) return null;
  return String(valor).trim().slice(0, max) || null;
};

const DURACAO_MAXIMA_SEGUNDOS = 86400;
const TAMANHO_DA_PAGINA = 10;
const LIMITE_DE_LINHAS = 5000;
const SEM_ATIVIDADE_APOS_MS = 45000;

// Medida de tela entre 0 e 100000 (arredondada); zero ou inválida vira null.
const pixels = (valor) => Math.min(Math.max(Math.round(Number(valor) || 0), 0), 100000) || null;

// Data em ISO, ou `reserva` se o texto não for uma data.
const dataValida = (valor, reserva) => (Number.isNaN(Date.parse(valor)) ? reserva : new Date(valor).toISOString());

// Falha ao gravar: o detalhe vai só para o log do servidor, e quem chamou
// recebe apenas um código curto.
async function registrarFalha(fase, resposta) {
  const detalhe = clean(await resposta.text().catch(() => ""), 240);
  console.error(`[landing-analytics] ${fase} ${resposta.status}:`, detalhe);
  return { ok: false, code: `${fase}_${resposta.status}` };
}

function ipDoVisitante(req) {
  const encaminhado = req.headers["x-forwarded-for"];
  const bruto = typeof encaminhado === "string" ? encaminhado.split(",")[0] : req.headers["x-real-ip"];
  return clean(bruto, 64);
}

// ───────────── quem é Super Admin ─────────────

async function ehSuperAdmin(req) {
  const cabecalho = req.headers.authorization || "";
  const token = cabecalho.startsWith("Bearer ") ? cabecalho.slice(7).trim() : "";
  if (!token || !chaveDeServico() || !urlDoSupabase()) return false;

  // A chave de serviço entra só como apikey, dentro do ambiente protegido da
  // função; quem autentica a sessão é o token do próprio usuário. Isso evita
  // incompatibilidade entre tokens novos e chaves públicas antigas.
  const respostaUsuario = await fetch(`${urlDoSupabase()}/auth/v1/user`, {
    headers: { apikey: chaveDeServico(), authorization: `Bearer ${token}` },
  });
  if (!respostaUsuario.ok) return false;
  const usuario = await respostaUsuario.json();
  const email = clean(usuario?.email, 160)?.toLowerCase();
  if (email === undefined || email === null || email === "") return false;

  // No ilike, "_" e "%" são curingas: sem escapar, um e-mail parecido casaria
  // com o de outra pessoa.
  const filtro = encodeURIComponent(email.replace(/[\\%_*]/g, "\\$&"));
  const respostaPerfil = await fetch(
    `${urlDoSupabase()}/rest/v1/tab_usuarios?email=ilike.${filtro}&select=ativo,super_admin,loja_id,ids_acesso&limit=1`,
    { headers: { apikey: chaveDeServico(), authorization: `Bearer ${chaveDeServico()}` } },
  );
  if (!respostaPerfil.ok) return false;
  const linhas = await respostaPerfil.json();
  const operador = linhas?.[0];
  if (!operador || operador.ativo === false) return false;

  const adminSemLoja = operador.loja_id == null
    && Array.isArray(operador.ids_acesso)
    && operador.ids_acesso.includes("admin");
  return operador.super_admin === true || adminSemLoja;
}

// ───────────── gravação (POST) ─────────────

const COLUNAS_DA_VISITA = "id,visitor_id,session_id,path,referrer,ip_address,city,state,country,device_type,device_name,os,browser,browser_version,screen_width,screen_height,created_at,started_at,last_seen_at,ended_at,duration_seconds";

// Grava (ou atualiza, pela session_id) uma linha em tab_landing_visits.
function gravarNoBanco(linha) {
  const chave = chaveDeServico();
  const cabecalhos = {
    apikey: chave,
    authorization: `Bearer ${chave}`,
    "content-type": "application/json",
    prefer: "resolution=merge-duplicates,return=minimal",
  };
  const endereco = `${urlDoSupabase()}/rest/v1/tab_landing_visits?on_conflict=session_id`;
  return fetch(endereco, {
    method: "POST",
    headers: cabecalhos,
    body: JSON.stringify(linha),
  });
}

// Heartbeat e fim da visita: atualizam a última atividade e a duração (no
// máximo um dia). O fim também grava a hora em que terminou.
async function atualizarVisita(acao, sessionId, corpo) {
  const agora = new Date();
  const inicio = new Date(dataValida(corpo.startedAt, agora.toISOString()));
  const duracao = Math.min(DURACAO_MAXIMA_SEGUNDOS, Math.max(0, Math.round((agora - inicio) / 1000)));
  const alteracoes = {
    session_id: sessionId,
    last_seen_at: agora.toISOString(),
    duration_seconds: duracao,
  };
  if (acao === "end") alteracoes.ended_at = agora.toISOString();

  const resposta = await gravarNoBanco(alteracoes);
  return resposta.ok ? { ok: true } : registrarFalha("heartbeat", resposta);
}

const CABECALHO_REGIAO = "x-vercel-ip-country-region";
const CABECALHO_PAIS = "x-vercel-ip-country";

async function iniciarVisita(req, sessionId, corpo) {
  const inicio = dataValida(corpo.startedAt, new Date().toISOString());
  const cidade = req.headers["x-vercel-ip-city"];
  const linha = {
    visitor_id: clean(corpo.visitorId, 80),
    session_id: sessionId,
    path: clean(corpo.path, 300) || "/",
    referrer: clean(corpo.referrer, 500),
    ip_address: ipDoVisitante(req),
    city: clean(cidade ? decodeURIComponent(cidade) : null, 120),
    state: clean(req.headers[CABECALHO_REGIAO], 80),
    country: clean(req.headers[CABECALHO_PAIS], 8),
    device_type: clean(corpo.deviceType, 40),
    device_name: clean(corpo.deviceName, 120),
    os: clean(corpo.os, 80),
    browser: clean(corpo.browser, 80),
    browser_version: clean(corpo.browserVersion, 40),
    screen_width: pixels(corpo.screenWidth),
    screen_height: pixels(corpo.screenHeight),
    language: clean(corpo.language, 30),
    user_agent: clean(req.headers["user-agent"], 500),
    started_at: inicio,
    last_seen_at: inicio,
    duration_seconds: 0,
  };

  const resposta = await gravarNoBanco(linha);
  return resposta.ok ? { ok: true } : registrarFalha("start", resposta);
}

async function gravarVisita(req, corpo) {
  const acao = clean(corpo.action, 20) || "start";
  const idDaSessao = clean(corpo.sessionId, 80);
  if (!idDaSessao) return false;
  const aindaAberta = acao === "heartbeat" || acao === "end";
  return aindaAberta ? atualizarVisita(acao, idDaSessao, corpo) : iniciarVisita(req, idDaSessao, corpo);
}

// ───────────── relatório (GET) ─────────────

// Quantas linhas há para cada valor de `chave` (valor vazio entra em
// `reserva`), do mais frequente para o menos.
function contarPor(linhas, chave, reserva = "Não identificado") {
  const contagem = new Map();
  for (const linha of linhas) {
    const rotulo = linha[chave] || reserva;
    contagem.set(rotulo, (contagem.get(rotulo) || 0) + 1);
  }
  return [...contagem.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
}

const valoresUnicosOrdenados = (linhas, chave) =>
  [...new Set(linhas.map((linha) => linha[chave]).filter(Boolean))].sort();

// Visita em andamento: sem fim registrado e com atividade recente.
const estaAtiva = (linha, limite) =>
  !linha.ended_at && linha.last_seen_at && new Date(linha.last_seen_at).getTime() >= limite;

// Texto que a busca livre percorre em cada visita.
function textoParaBusca(linha) {
  const tela = linha.screen_width && linha.screen_height ? `${linha.screen_width}x${linha.screen_height}` : null;
  return [
    linha.ip_address, linha.city, linha.state, linha.country, linha.device_type, linha.device_name,
    linha.os, linha.browser, linha.browser_version, linha.path, linha.referrer,
    linha.started_at, linha.ended_at, linha.created_at, linha.duration_seconds, tela,
  ].filter(Boolean).join(" ").toLowerCase();
}

async function relatorioDeVisitas(req, res) {
  const fim = new Date(req.query?.to || Date.now());
  const inicio = new Date(req.query?.from || (Date.now() - 30 * 86400000));
  const pagina = Math.max(1, Number(req.query?.page) || 1);

  const consulta = new URLSearchParams({
    select: COLUNAS_DA_VISITA,
    created_at: `gte.${inicio.toISOString()}`,
    order: "created_at.desc",
    limit: String(LIMITE_DE_LINHAS),
  });
  const resposta = await fetch(`${urlDoSupabase()}/rest/v1/tab_landing_visits?${consulta}`, {
    headers: {
      apikey: chaveDeServico(),
      authorization: `Bearer ${chaveDeServico()}`,
      accept: "application/json",
      Prefer: "count=exact",
    },
  });
  if (!resposta.ok) return responder(res, 503, { error: "Métricas indisponíveis. Aplique a migration 114." });

  // Visita sem fim registrado e parada há mais de 45 s é tratada como
  // encerrada na última atividade (ended_inferred).
  const limiteDeAtividade = Date.now() - SEM_ATIVIDADE_APOS_MS;
  const linhasDoPeriodo = (await resposta.json())
    .filter((linha) => new Date(linha.created_at) <= fim)
    .map((linha) => {
      const manter = linha.ended_at || !linha.last_seen_at || new Date(linha.last_seen_at).getTime() >= limiteDeAtividade;
      return manter ? linha : { ...linha, ended_at: linha.last_seen_at, ended_inferred: true };
    });

  const busca = clean(req.query?.q, 160)?.toLowerCase() || "";
  const filtroDeAparelho = clean(req.query?.device, 60)?.toLowerCase() || "";
  const filtroDeNavegador = clean(req.query?.browser, 60)?.toLowerCase() || "";
  const filtroDeSituacao = clean(req.query?.status, 30)?.toLowerCase() || "";

  const visitas = linhasDoPeriodo.filter((linha) => {
    const ativa = estaAtiva(linha, limiteDeAtividade);
    return (!busca || textoParaBusca(linha).includes(busca))
      && (!filtroDeAparelho || String(linha.device_type || "").toLowerCase() === filtroDeAparelho)
      && (!filtroDeNavegador || String(linha.browser || "").toLowerCase() === filtroDeNavegador)
      && (!filtroDeSituacao || (filtroDeSituacao === "active" ? ativa : !ativa));
  });

  const visitantesUnicos = new Set(visitas.map((v) => v.visitor_id).filter(Boolean)).size;

  const visitasPorDia = new Map();
  for (const visita of visitas) {
    const dia = visita.created_at.slice(0, 10);
    visitasPorDia.set(dia, (visitasPorDia.get(dia) || 0) + 1);
  }

  const semIp = "IP não identificado";
  const dispositivosDoIp = (ip) => new Set(
    visitas.filter((v) => (v.ip_address || semIp) === ip).map((v) => v.device_name || v.device_type),
  ).size;
  const ips = contarPor(visitas, "ip_address", semIp).map((item) => ({ ...item, devices: dispositivosDoIp(item.label) }));

  const duracoes = visitas.map((v) => Number(v.duration_seconds) || 0);
  const visitasPorVisitante = new Map();
  for (const visita of visitas) {
    if (visita.visitor_id) visitasPorVisitante.set(visita.visitor_id, (visitasPorVisitante.get(visita.visitor_id) || 0) + 1);
  }

  const ativasAgora = visitas.filter((v) => estaAtiva(v, limiteDeAtividade)).length;
  const exportarTudo = String(req.query?.export || "") === "1";
  const deslocamento = (pagina - 1) * TAMANHO_DA_PAGINA;
  const somaDasDuracoes = duracoes.reduce((soma, valor) => soma + valor, 0);
  const opcoesDeFiltro = {
    devices: valoresUnicosOrdenados(linhasDoPeriodo, "device_type"),
    browsers: valoresUnicosOrdenados(linhasDoPeriodo, "browser"),
  };

  return responder(res, 200, {
    total: visitas.length,
    unique: visitantesUnicos,
    sessions: new Set(visitas.map((v) => v.session_id).filter(Boolean)).size,
    activeNow: ativasAgora,
    averageDuration: duracoes.length ? Math.round(somaDasDuracoes / duracoes.length) : 0,
    returningVisitors: [...visitasPorVisitante.values()].filter((quantas) => quantas > 1).length,
    shortSessions: duracoes.filter((valor) => valor <= 10).length,
    devices: contarPor(visitas, "device_type"),
    browsers: contarPor(visitas, "browser"),
    systems: contarPor(visitas, "os"),
    locations: contarPor(
      visitas.map((v) => ({ location: [v.city, v.state, v.country].filter(Boolean).join(" / ") })),
      "location",
    ),
    ips,
    byDay: [...visitasPorDia.entries()]
      .map(([date, value]) => ({ date, value }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    filterOptions: opcoesDeFiltro,
    visits: exportarTudo ? visitas : visitas.slice(deslocamento, deslocamento + TAMANHO_DA_PAGINA),
    page: pagina,
    pageSize: TAMANHO_DA_PAGINA,
    totalPages: Math.max(1, Math.ceil(visitas.length / TAMANHO_DA_PAGINA)),
    capped: linhasDoPeriodo.length >= LIMITE_DE_LINHAS,
  });
}

// ───────────── exclusão (DELETE) ─────────────

async function apagarRegistro(req, res) {
  const registroId = clean(req.query?.id, 80);
  if (!registroId) return responder(res, 400, { error: "Registro inválido." });
  const resposta = await fetch(`${urlDoSupabase()}/rest/v1/tab_landing_visits?id=eq.${encodeURIComponent(registroId)}`, {
    method: "DELETE",
    headers: { apikey: chaveDeServico(), authorization: `Bearer ${chaveDeServico()}`, prefer: "return=minimal" },
  });
  return resposta.ok
    ? responder(res, 200, { ok: true })
    : responder(res, 503, { error: "Não foi possível excluir." });
}

// ───────────── entrada da função ─────────────

// Corpo da requisição como objeto: aceita objeto pronto ou texto JSON; o resto vira {}.
function lerCorpoDaVisita(req) {
  let corpo = req.body;
  if (typeof corpo === "string") {
    try {
      corpo = JSON.parse(corpo);
    } catch {
      corpo = {};
    }
  }
  return corpo || {};
}

export default async function handler(req, res) {
  if (req.method === "POST") {
    const semConfiguracao = !chaveDeServico() || !urlDoSupabase();
    if (semConfiguracao) return responder(res, 202, { ok: false, skipped: true });
    const resultado = await gravarVisita(req, lerCorpoDaVisita(req)).catch(() => ({ ok: false, code: "unexpected_error" }));
    return responder(res, 202, resultado);
  }

  if (req.method === "DELETE") {
    if (!(await ehSuperAdmin(req))) return responder(res, 403, { error: "Acesso exclusivo do Super Admin." });
    return apagarRegistro(req, res);
  }

  if (req.method !== "GET") return responder(res, 405, { error: "method_not_allowed" });
  if (!(await ehSuperAdmin(req))) return responder(res, 403, { error: "Acesso exclusivo do Super Admin." });
  return relatorioDeVisitas(req, res);
}

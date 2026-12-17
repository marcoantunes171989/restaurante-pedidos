// Cenários de caracterização (login/acessos). Cada cenário monta um mundo novo, para o
// código antigo e o novo partirem exatamente do mesmo estado.
import { CHAVE, URL_BASE, criarMundo, resp } from "./mundoSupabase.js";

const ENV = { SUPABASE_URL: URL_BASE, SUPABASE_SERVICE_ROLE_KEY: CHAVE };
const bearer = (t) => ({ authorization: `Bearer ${t}` });
const post = (body, headers = {}, extra = {}) => ({ method: "POST", headers, body, ...extra });

function linhaOp(email, extra = {}) {
  return { id: 1, email, loja_id: 9, ativo: true, super_admin: false, ids_acesso: [], perfil: "Operador", ...extra };
}

// ───────────────────────── auth-health ─────────────────────────
export function cenariosAuthHealth() {
  const out = [];
  const base = (tab, opcoes = {}) => () => criarMundo({
    tokens: { tok: "adm@x.com", ruim: "", sem: "sem@x.com" },
    tab,
    auth: [{ id: "a1", email: "adm@x.com" }],
    ...opcoes,
  });
  const reqs = {
    ok: { method: "GET", headers: bearer("tok") },
    post: { method: "POST", headers: bearer("tok") },
    sem: { method: "GET", headers: {} },
    basic: { method: "GET", headers: { authorization: "Basic abc" } },
    minusc: { method: "GET", headers: { authorization: "bearer tok" } },
    espacos: { method: "GET", headers: { authorization: "Bearer   tok  " } },
    maiusc: { method: "GET", headers: { Authorization: "Bearer tok" } },
    invalido: { method: "GET", headers: bearer("outro") },
    semEmail: { method: "GET", headers: bearer("ruim") },
  };
  const perfis = {
    super: linhaOp("adm@x.com", { super_admin: true }),
    idsAdmin: linhaOp("adm@x.com", { ids_acesso: ["admin"] }),
    gerente: linhaOp("adm@x.com", { perfil: " GERENTE " }),
    gestor: linhaOp("adm@x.com", { perfil: "gestor" }),
    admGeral: linhaOp("adm@x.com", { perfil: "Admin Geral" }),
    operador: linhaOp("adm@x.com"),
    inativo: linhaOp("adm@x.com", { super_admin: true, ativo: false }),
    ativoNulo: linhaOp("adm@x.com", { super_admin: true, ativo: null }),
    idsNaoLista: linhaOp("adm@x.com", { ids_acesso: "admin" }),
    perfilNulo: linhaOp("adm@x.com", { perfil: null }),
  };
  const envs = {
    completo: ENV,
    semUrl: { SUPABASE_SERVICE_ROLE_KEY: CHAVE },
    semChave: { SUPABASE_URL: URL_BASE },
    soAnon: { SUPABASE_URL: URL_BASE, SUPABASE_ANON_KEY: "anon" },
    viteAnon: { VITE_SUPABASE_URL: URL_BASE, VITE_SUPABASE_ANON_KEY: "anon" },
    viteUrlChave: { VITE_SUPABASE_URL: URL_BASE, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_abc" },
    chaveJwt: { SUPABASE_URL: URL_BASE, SUPABASE_SERVICE_ROLE_KEY: "a.b.c" },
    chaveEstranha: { SUPABASE_URL: URL_BASE, SUPABASE_SERVICE_ROLE_KEY: "a.b" },
    vazio: {},
  };
  for (const m of ["OPTIONS", "PUT", "DELETE", undefined]) {
    out.push({ nome: `ah/metodo ${m}`, req: { method: m, headers: bearer("tok") }, env: ENV, mundo: base([perfis.super]) });
  }
  for (const [nr, req] of Object.entries(reqs)) {
    out.push({ nome: `ah/req ${nr}`, req, env: ENV, mundo: base([perfis.super]) });
  }
  for (const [np, linha] of Object.entries(perfis)) {
    for (const [ne, env] of Object.entries(envs)) {
      out.push({ nome: `ah/perfil ${np} env ${ne}`, req: reqs.ok, env, mundo: base([linha]) });
    }
  }
  const nosPaths = (caminho, responde) => ({ quando: (r) => r.caminho === caminho, responde });
  const falhas = {
    userErro: [nosPaths("/auth/v1/user", () => resp(500, {}))],
    userLanca: [{ quando: (r) => r.caminho === "/auth/v1/user", lanca: "rede" }],
    userJsonRuim: [nosPaths("/auth/v1/user", () => resp(200, null, { texto: "<html>" }))],
    userNulo: [nosPaths("/auth/v1/user", () => resp(200, null))],
    tabErro: [nosPaths("/rest/v1/tab_usuarios", () => resp(500, {}))],
    tabObjeto: [nosPaths("/rest/v1/tab_usuarios", () => resp(200, { a: 1 }))],
    tabVazio: [nosPaths("/rest/v1/tab_usuarios", () => resp(200, []))],
    tabLanca: [{ quando: (r) => r.caminho === "/rest/v1/tab_usuarios", lanca: "rede" }],
    adminErro: [nosPaths("/auth/v1/admin/users", () => resp(401, {}))],
    adminLanca: [{ quando: (r) => r.caminho === "/auth/v1/admin/users", lanca: "rede" }],
    rpcErro: [{ quando: (r) => r.caminho.endsWith("app_validar_login"), responde: () => resp(500, {}) }],
    rpcLanca: [{ quando: (r) => r.caminho.endsWith("app_validar_login"), lanca: "rede" }],
    ambosErro: [
      nosPaths("/auth/v1/admin/users", () => resp(403, {})),
      { quando: (r) => r.caminho.endsWith("app_validar_login"), responde: () => resp(500, {}) },
    ],
  };
  for (const [nf, f] of Object.entries(falhas)) {
    for (const ne of ["completo", "soAnon", "chaveJwt"]) {
      out.push({ nome: `ah/falha ${nf} env ${ne}`, req: reqs.ok, env: envs[ne], mundo: base([perfis.super], { falhas: f }) });
    }
  }
  for (const e of ["a_b@x.com", "100%@x.com", "a*b@x.com", "a\\b@x.com", "Maiusc@X.COM", " esp@x.com "]) {
    out.push({
      nome: `ah/email ${e}`,
      req: reqs.ok,
      env: ENV,
      mundo: () => criarMundo({ tokens: { tok: e }, tab: [linhaOp(e.trim().toLowerCase(), { super_admin: true }), linhaOp("axb@x.com", { super_admin: true })] }),
    });
  }
  return out;
}

// ───────────────────────── access-event ─────────────────────────
export function cenariosAccessEvent() {
  const out = [];
  const mundoBase = (extra = {}) => () => criarMundo({ tokens: { tok: "u@x.com" }, tab: [linhaOp("u@x.com")], ...extra });
  const ev = { eventType: "LOGIN_DENIED", email: "Teste@Demo.com" };
  const corpos = {
    valido: ev,
    minusculo: { eventType: " login_denied " },
    semTipo: {},
    tipoVazio: { eventType: "   " },
    naoPermitido: { eventType: "LOGIN" },
    tipoNumero: { eventType: 5 },
    completo: {
      eventType: "LOGIN_DENIED", route: "/x".repeat(150), description: "d".repeat(400),
      email: ` ${"E".repeat(200)}@x.com`, userAgent: "u".repeat(700),
      metadata: { os: "o".repeat(100), browser: "Chrome", deviceType: "d".repeat(50) },
    },
    camposVazios: { eventType: "LOGIN_DENIED", route: "", description: "", email: "", userAgent: "", metadata: {} },
    camposNumeros: { eventType: "LOGIN_DENIED", route: 12, description: 0, email: 5, metadata: { os: 1 } },
    strJson: JSON.stringify(ev),
    strRuim: "{nao json",
    nulo: null,
    semCorpo: undefined,
    numero: 5,
    extras: { eventType: "LOGIN_DENIED", loja_id: 4, user_id: "z", session_id: "s", email: "a@b.c" },
  };
  const headersIp = {
    nenhum: {},
    xff: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
    xffLista: { "x-forwarded-for": ["9.9.9.9, 1.1.1.1"] },
    xffVazio: { "x-forwarded-for": "  " },
    real: { "x-real-ip": " 7.7.7.7 " },
    vercel: { "x-vercel-forwarded-for": "8.8.8.8, 1.1.1.1" },
  };
  const envsEv = {
    completo: ENV,
    semChave: { SUPABASE_URL: URL_BASE },
    semUrl: { SUPABASE_SERVICE_ROLE_KEY: CHAVE },
    vite: { VITE_SUPABASE_URL: URL_BASE, SUPABASE_SERVICE_ROLE_KEY: CHAVE },
  };
  for (const [nc, body] of Object.entries(corpos)) {
    for (const [ne, env] of Object.entries(envsEv)) {
      out.push({ nome: `ae/post ${nc} env ${ne}`, req: post(body, { "user-agent": "ua" }), env, mundo: mundoBase() });
    }
  }
  for (const [nh, headers] of Object.entries(headersIp)) {
    out.push({ nome: `ae/post ip ${nh}`, req: { ...post(corpos.valido, headers), socket: { remoteAddress: "10.0.0.1" } }, env: ENV, mundo: mundoBase() });
  }
  const insere = (f) => ({ quando: (r) => r.metodo === "POST" && r.caminho.endsWith("tab_access_events"), ...f });
  const falhasIns = {
    insert500: [insere({ responde: () => resp(500, null, { texto: "x".repeat(500) }) })],
    insertCorpoLanca: [insere({ responde: () => ({ ok: false, status: 400, text: async () => { throw new Error("t"); } }) })],
    insertLanca: [insere({ lanca: "rede" })],
  };
  for (const [nf, falhas] of Object.entries(falhasIns)) {
    out.push({ nome: `ae/falha ${nf}`, req: post(corpos.valido), env: ENV, mundo: mundoBase({ falhas }) });
  }
  // GET (metadados de sessão)
  const geoEdge = {
    nenhum: {},
    vercel: { "x-vercel-ip-city": "S%C3%A3o%20Paulo", "x-vercel-ip-country-region": "SP", "x-vercel-ip-country": "BR" },
    cf: { "cf-ipcity": "Rio", "cf-region": "RJ", "cf-ipcountry": "XX" },
    cfCode: { "cf-region-code": "MG", "cf-ipcountry": "BR" },
    soPais: { "x-vercel-ip-country": "BR" },
    cidadeRuim: { "x-vercel-ip-city": "%E0%A4%A", "x-vercel-ip-country": "BR" },
    arr: { "x-vercel-ip-city": ["Recife", "x"] },
    vazio: { "x-vercel-ip-city": "" },
  };
  const ipapi = (corpo, status = 200) => ({ quando: (r) => r.url.startsWith("https://ipapi.co/"), responde: () => resp(status, corpo) });
  const ipwho = (corpo, status = 200) => ({ quando: (r) => r.url.startsWith("https://ipwho.is/"), responde: () => resp(status, corpo) });
  const lanca = (prefixo) => ({ quando: (r) => r.url.startsWith(prefixo), lanca: "rede" });
  const geoFalhas = {
    nenhuma: [],
    ipapiOk: [ipapi({ city: "A", region: "B", country_name: "C" })],
    ipapiRegionCode: [ipapi({ city: "A", region_code: "RC", country: "BR" })],
    ipapiErro: [ipapi({ error: true, city: "A" })],
    ipapiVazio: [ipapi({}), ipwho({ success: true, city: "W", region: "R", country: "BR" })],
    ipapi500: [ipapi({}, 500), ipwho({ success: true, city: "W", region_code: "RC", country: "BR" })],
    ipwhoFalse: [ipapi({}), ipwho({ success: false, city: "W" })],
    ipwhoVazio: [ipapi({}), ipwho({ success: true })],
    ambosLancam: [lanca("https://ipapi.co/"), lanca("https://ipwho.is/")],
    ipapiLancaIpwhoOk: [lanca("https://ipapi.co/"), ipwho({ city: "Z" })],
  };
  const ipsGeo = {
    publico: { "x-forwarded-for": "200.1.2.3" },
    privado: { "x-forwarded-for": "192.168.0.4" },
    ipv6map: { "x-forwarded-for": "::ffff:10.1.1.1" },
    loopback: { "x-forwarded-for": "127.0.0.1" },
    p172: { "x-forwarded-for": "172.20.1.1" },
    p172fora: { "x-forwarded-for": "172.32.1.1" },
    link: { "x-forwarded-for": "169.254.1.1" },
    nenhum: {},
  };
  for (const [ng, g] of Object.entries(geoEdge)) {
    out.push({ nome: `ae/get edge ${ng}`, req: { method: "GET", headers: { ...g, "x-forwarded-for": "200.1.2.3" } }, env: {}, mundo: mundoBase({ falhas: [ipapi({ city: "AP" })] }) });
  }
  for (const [nip, h] of Object.entries(ipsGeo)) {
    for (const [nf, falhas] of Object.entries(geoFalhas)) {
      out.push({ nome: `ae/get ip ${nip} geo ${nf}`, req: { method: "GET", headers: h, socket: { remoteAddress: "203.0.113.9" } }, env: {}, mundo: mundoBase({ falhas }) });
    }
  }
  for (const m of ["PUT", "DELETE", "OPTIONS", "PATCH", undefined]) {
    out.push({ nome: `ae/metodo ${m}`, req: { method: m, headers: {} }, env: ENV, mundo: mundoBase() });
  }
  // qz-sign
  const pemFalso = "-----BEGIN RSA PRIVATE KEY-----\\nabc\\n-----END RSA PRIVATE KEY-----";
  const hex = "a".repeat(64);
  const qz = (body, headers = bearer("tok"), env = ENV, falhas = [], extra = {}) => ({
    req: { ...post(body, headers), query: { scope: "qz-sign" } }, env: { ...env, ...extra }, mundo: mundoBase({ falhas }),
  });
  const corposQz = {
    hex: { toSign: hex }, hexMaiusc: { toSign: hex.toUpperCase() }, vazio: { toSign: "" }, ausente: {}, curto: { toSign: "abc" },
    longo: { toSign: `${hex}a` }, naoHex: { toSign: "z".repeat(64) }, numero: { toSign: 5 }, str: JSON.stringify({ toSign: hex }),
    strRuim: "{x", nulo: null,
  };
  const headersQz = {
    ok: bearer("tok"), sem: {}, invalido: bearer("outro"), basic: { authorization: "Basic x" },
    espacos: { authorization: "Bearer  tok " }, maiusc: { Authorization: "Bearer tok" },
  };
  for (const [nc, c] of Object.entries(corposQz)) out.push({ nome: `ae/qz corpo ${nc}`, ...qz(c) });
  for (const [nh, h] of Object.entries(headersQz)) out.push({ nome: `ae/qz header ${nh}`, ...qz({ toSign: hex }, h) });
  out.push({ nome: "ae/qz sem config", ...qz({ toSign: hex }, bearer("tok"), {}) });
  out.push({ nome: "ae/qz sem chave", ...qz({ toSign: hex }, bearer("tok"), { SUPABASE_URL: URL_BASE }) });
  out.push({ nome: "ae/qz pem ausente", ...qz({ toSign: hex }) });
  out.push({ nome: "ae/qz pem invalido", ...qz({ toSign: hex }, bearer("tok"), ENV, [], { QZ_PRIVATE_KEY_PEM: pemFalso }) });
  out.push({ nome: "ae/qz pem sem begin", ...qz({ toSign: hex }, bearer("tok"), ENV, [], { QZ_PRIVATE_KEY_PEM: "lixo" }) });
  const usuariosQz = {
    inativo: [linhaOp("u@x.com", { ativo: false })],
    ativoNulo: [linhaOp("u@x.com", { ativo: null })],
    semLinha: [],
  };
  for (const [nu, tab] of Object.entries(usuariosQz)) {
    out.push({ nome: `ae/qz usuario ${nu}`, req: qz({ toSign: hex }).req, env: ENV, mundo: () => criarMundo({ tokens: { tok: "u@x.com" }, tab }) });
  }
  const tabQz = (f) => ({ quando: (r) => r.caminho === "/rest/v1/tab_usuarios", ...f });
  const falhasQz = {
    userErro: [{ quando: (r) => r.caminho === "/auth/v1/user", responde: () => resp(500, {}) }],
    userLanca: [{ quando: (r) => r.caminho === "/auth/v1/user", lanca: "rede" }],
    tabErro: [tabQz({ responde: () => resp(500, {}) })],
    tabLanca: [tabQz({ lanca: "rede" })],
    tabObjeto: [tabQz({ responde: () => resp(200, { a: 1 }) })],
    tabNulo: [tabQz({ responde: () => resp(200, null) })],
  };
  for (const [nf, f] of Object.entries(falhasQz)) out.push({ nome: `ae/qz falha ${nf}`, ...qz({ toSign: hex }, bearer("tok"), ENV, f) });
  for (const e of ["a_b@x.com", "a*b@x.com", "100%@x.com", "a\\b@x.com"]) {
    out.push({ nome: `ae/qz email ${e}`, req: qz({ toSign: hex }).req, env: ENV, mundo: () => criarMundo({ tokens: { tok: e }, tab: [linhaOp(e)] }) });
  }
  out.push({ nome: "ae/qz query outra", req: { ...post({ toSign: hex }, bearer("tok")), query: { scope: "outra" } }, env: ENV, mundo: mundoBase() });
  out.push({ nome: "ae/qz query ausente", req: { ...post({ eventType: "LOGIN_DENIED" }, bearer("tok")), query: undefined }, env: ENV, mundo: mundoBase() });
  return out;
}

// ───────────────────────── login-banco ─────────────────────────
export function cenariosLoginBanco() {
  const out = [];
  const usuario = { id: 7, nome: "Ana", loja_id: 9, perfil: "Gestor", email: "ana@x.com", senha: "nao-deve-sair", ids_acesso: ["admin"] };
  const valida = (u = usuario) => () => resp(200, { ok: true, usuario: u });
  const mundo = (opc = {}) => () => criarMundo({
    auth: opc.auth ?? [{ id: "au1", email: "ana@x.com", user_metadata: { x: 1 } }],
    rpc: { app_validar_login: valida(), app_login_tentativa: () => resp(200, true), app_login_acertou: () => resp(200, null), ...(opc.rpc || {}) },
    falhas: opc.falhas || [],
    opcoes: opc.opcoes || {},
  });
  const req = (body, extra = {}) => ({ method: "POST", headers: { "x-forwarded-for": "5.5.5.5, 6.6.6.6" }, body, ...extra });
  const ok = { email: "Ana@X.com ", senha: "segredo1" };
  const corpos = {
    ok,
    semEmail: { senha: "segredo1" },
    emailSemArroba: { email: "ana", senha: "segredo1" },
    semSenha: { email: "ana@x.com" },
    senhaVazia: { email: "ana@x.com", senha: "" },
    senhaCurta: { email: "ana@x.com", senha: "12345" },
    senhaNumero: { email: "ana@x.com", senha: 1234567 },
    senhaZero: { email: "ana@x.com", senha: 0 },
    strJson: JSON.stringify(ok),
    strRuim: "{x",
    nulo: null,
    semCorpo: undefined,
    emailNumero: { email: 5, senha: "segredo1" },
  };
  const envs = {
    completo: ENV,
    semChave: { SUPABASE_URL: URL_BASE },
    semUrl: { SUPABASE_SERVICE_ROLE_KEY: CHAVE },
    vite: { VITE_SUPABASE_URL: URL_BASE, SUPABASE_SERVICE_ROLE_KEY: CHAVE },
    vazio: {},
  };
  for (const [nc, c] of Object.entries(corpos)) {
    for (const [ne, env] of Object.entries(envs)) out.push({ nome: `lb/corpo ${nc} env ${ne}`, req: req(c), env, mundo: mundo() });
  }
  for (const m of ["GET", "PUT", "DELETE", undefined, "OPTIONS", "post"]) {
    out.push({ nome: `lb/metodo ${m}`, req: { method: m, headers: {}, body: ok }, env: ENV, mundo: mundo() });
  }
  const headersIp = {
    xff: { "x-forwarded-for": "1.1.1.1, 2" },
    xffLista: { "x-forwarded-for": ["3.3.3.3, 4"] },
    real: { "x-real-ip": "4.4.4.4" },
    nenhum: {},
    vazio: { "x-forwarded-for": "" },
  };
  for (const [nh, h] of Object.entries(headersIp)) {
    out.push({ nome: `lb/ip ${nh}`, req: { method: "POST", headers: h, body: ok, socket: { remoteAddress: "9.9.9.9" } }, env: ENV, mundo: mundo() });
  }
  const respostasValidar = {
    inativo: { app_validar_login: () => resp(200, { ok: false, code: "INACTIVE" }) },
    invalida: { app_validar_login: () => resp(200, { ok: false, code: "INVALID_CREDENTIALS" }) },
    outroCodigo: { app_validar_login: () => resp(200, { ok: false, code: "X" }) },
    semCodigo: { app_validar_login: () => resp(200, { ok: false }) },
    nula: { app_validar_login: () => resp(200, null) },
    texto: { app_validar_login: () => resp(200, null, { texto: "\"abc\"" }) },
    okSemUsuario: { app_validar_login: () => resp(200, { ok: true }) },
    erroMsg: { app_validar_login: () => resp(500, { message: "crypt quebrado" }) },
    erroErr: { app_validar_login: () => resp(400, { error: "bad" }) },
    erroSem: { app_validar_login: () => resp(502, null, { texto: "<html>" }) },
    corpoRuimOk: { app_validar_login: () => resp(200, null, { texto: "<html" }) },
    bloqueado: { app_login_tentativa: () => resp(200, false) },
    tentativaNula: { app_login_tentativa: () => resp(200, null) },
    tentativaZero: { app_login_tentativa: () => resp(200, 0) },
    tentativaErro: { app_login_tentativa: () => resp(404, { message: "nope" }) },
    tentativaJsonRuim: { app_login_tentativa: () => resp(200, null, { texto: "x" }) },
    acertouErro: { app_login_acertou: () => resp(500, {}) },
    usuarioMin: { app_validar_login: () => resp(200, { ok: true, usuario: { id: 1 } }) },
    usuarioSemId: { app_validar_login: () => resp(200, { ok: true, usuario: { nome: null, loja_id: 0, perfil: null } }) },
  };
  for (const [nr, rpc] of Object.entries(respostasValidar)) {
    out.push({ nome: `lb/rpc ${nr}`, req: req(ok), env: ENV, mundo: mundo({ rpc }) });
  }
  const grande = (achado) => Array.from({ length: 450 }, (_, i) => ({ id: `u${i}`, email: i === achado ? "ana@x.com" : `u${i}@x.com` }));
  const authCenarios = {
    existente: { auth: [{ id: "au1", email: "Ana@x.com", user_metadata: { a: 1 } }] },
    existenteSemMeta: { auth: [{ id: "au1", email: "ana@x.com" }] },
    ausente: { auth: [] },
    ausenteCriaAninhado: { auth: [], opcoes: { criarAninhado: true } },
    filtroErro: { opcoes: { filtroEmailAuth: "erro" } },
    filtroUnico: { opcoes: { filtroEmailAuth: "unico" } },
    filtroIgnora: { opcoes: { filtroEmailAuth: "ignora" }, auth: grande(430) },
    filtroIgnoraSemAchar: { opcoes: { filtroEmailAuth: "ignora" }, auth: grande(-1) },
    filtroErroSemAchar: { opcoes: { filtroEmailAuth: "erro" }, auth: [] },
  };
  for (const [na, o] of Object.entries(authCenarios)) out.push({ nome: `lb/auth ${na}`, req: req(ok), env: ENV, mundo: mundo(o) });
  const put = (f) => ({ quando: (r) => r.metodo === "PUT", ...f });
  const postAuth = (f) => ({ quando: (r) => r.metodo === "POST" && r.caminho === "/auth/v1/admin/users", ...f });
  const adminFalhas = {
    putErro500: [put({ responde: () => resp(500, { msg: "boom" }) })],
    put401: [put({ responde: () => resp(401, { msg: "x" }) })],
    put403: [put({ responde: () => resp(403, { error_description: "x" }) })],
    putJwt: [put({ responde: () => resp(500, { message: "Invalid JWT" }) })],
    putAssinatura: [put({ responde: () => resp(422, { error: "signature is invalid" }) })],
    putNotAuth: [put({ responde: () => resp(400, { msg: "Not Authorized" }) })],
    putSemCorpo: [put({ responde: () => resp(503, null, { texto: "" }) })],
    putLanca: [put({ lanca: "rede caiu" })],
    postJaExiste: [postAuth({ responde: () => resp(422, { msg: "User already registered" }) })],
    postOutro: [postAuth({ responde: () => resp(500, { msg: "outro erro" }) })],
    postSemId: [postAuth({ responde: () => resp(200, {}) })],
    postUserAninhado: [postAuth({ responde: () => resp(200, { user: { id: "n9" } }) })],
    listaErro: [{ quando: (r) => r.metodo === "GET" && r.caminho === "/auth/v1/admin/users", responde: () => resp(500, { msg: "lista" }) }],
  };
  for (const [nf, falhas] of Object.entries(adminFalhas)) {
    for (const na of ["existente", "ausente"]) {
      out.push({ nome: `lb/authfalha ${nf} ${na}`, req: req(ok), env: ENV, mundo: mundo({ ...authCenarios[na], falhas }) });
    }
  }
  out.push({
    nome: "lb/corrida acha depois",
    req: req(ok),
    env: ENV,
    mundo: () => {
      const m = criarMundo({
        auth: [],
        rpc: { app_validar_login: valida(), app_login_tentativa: () => resp(200, true), app_login_acertou: () => resp(200, null) },
      });
      m.falhas = [postAuth({
        responde: () => { m.auth.push({ id: "corr", email: "ana@x.com", user_metadata: {} }); return resp(422, { msg: "already registered" }); },
      })];
      return m;
    },
  });
  return out;
}

// ───────────────────────── gerenciar-usuario-auth ─────────────────────────
export const OP = {
  gestor: { token: "t-gestor", email: "gestor@lojax.com" },
  super: { token: "t-super", email: "super@plataforma.com" },
  gerente: { token: "t-gerente", email: "gerente@lojax.com" },
  comum: { token: "t-comum", email: "comum@lojax.com" },
  inativo: { token: "t-inativo", email: "inativo@lojax.com" },
  fantasma: { token: "t-fantasma", email: "fantasma@lojax.com" },
};

function linhasGerenciar() {
  const l = (id, email, loja, extra = {}) => ({
    id, email, loja_id: loja, ativo: true, super_admin: false, ids_acesso: [], nome: `Nome ${id}`, perfil: "Operador", cargo_id: null, permissoes_acoes: {}, usuario: `usr${id}`, ...extra,
  });
  return [
    l(1, OP.gestor.email, 9, { ids_acesso: ["admin"], perfil: "Gestor", nome: "Gestor Teste", usuario: "gestor" }),
    l(2, OP.super.email, 1, { super_admin: true, perfil: "Administrador", nome: "Super", usuario: "root" }),
    l(3, OP.gerente.email, 9, { perfil: "Gerente", nome: "Gerente L", usuario: "gerente" }),
    l(4, OP.comum.email, 9, { ids_acesso: ["cashier"], nome: "Comum", usuario: "comum" }),
    l(5, OP.inativo.email, 9, { ativo: false, ids_acesso: ["admin"], nome: "Inativo", usuario: "inativo" }),
    l(10, "alvo9@x.com", 9, { nome: "Maria Silva", usuario: "joao", ids_acesso: ["cashier"], perfil: "Caixa", cargo_id: 3 }),
    l(11, "alvo3@x.com", 3, { nome: "Outro Loja", usuario: "outro" }),
    l(12, "alvosuper@x.com", 1, { super_admin: true, nome: "Super 2", usuario: "root2" }),
    l(13, "tabsemauth@x.com", 9, { nome: "Sem Auth", usuario: "semauth" }),
    l(14, "alvosemloja@x.com", null, { nome: "Sem Loja", usuario: "semloja" }),
    l(15, "a_b@x.com", 9, { nome: "Curinga", usuario: "curinga" }),
    l(16, "axb@x.com", 3, { nome: "Parecido", usuario: "parecido" }),
  ];
}

export function mundoGerenciar(opc = {}) {
  const auth = [
    { id: "auth-op1", email: OP.gestor.email, user_metadata: {} },
    { id: "auth-op2", email: OP.super.email, user_metadata: {} },
    { id: "auth-10", email: "alvo9@x.com", user_metadata: { nome: "Maria Silva", loja_id: 9, extra: 1 } },
    { id: "auth-11", email: "alvo3@x.com", user_metadata: { loja_id: 3 } },
    { id: "auth-12", email: "alvosuper@x.com", user_metadata: {} },
    { id: "auth-orf", email: "orfao@x.com", user_metadata: {} },
    { id: "auth-ban", email: "banido@x.com", user_metadata: {}, banned_until: "2999-01-01T00:00:00Z" },
    { id: "auth-14", email: "alvosemloja@x.com", user_metadata: {} },
  ];
  const tokens = Object.fromEntries(Object.values(OP).map((o) => [o.token, o.email]));
  return criarMundo({
    auth: opc.auth ?? auth,
    tab: opc.tab ?? linhasGerenciar(),
    tokens,
    falhas: opc.falhas || [],
    rpc: opc.rpc || {},
    opcoes: opc.opcoes || {},
  });
}

const base9 = (extra = {}) => ({ acao: "criar", email: "novo@x.com", senha: "senha123", nome: "Novo", lojaId: 9, ...extra });

export function corposGerenciar() {
  const b = {};
  // criar
  b["criar ok loja9"] = base9();
  b["criar maiusc/espaço"] = base9({ email: "  NOVO@X.com " });
  b["criar sem senha"] = base9({ senha: "" });
  b["criar senha curta"] = base9({ senha: "12345" });
  b["criar senha numero"] = base9({ senha: 1234567 });
  b["criar outra loja"] = base9({ lojaId: 3 });
  b["criar loja string"] = base9({ lojaId: "9" });
  b["criar sem loja"] = base9({ lojaId: undefined });
  b["criar loja vazia"] = base9({ lojaId: "" });
  b["criar sem nome"] = base9({ nome: "" });
  b["criar nome em uso"] = base9({ nome: " maria silva " });
  b["criar nome em uso outra loja ok"] = base9({ nome: "Outro Loja" });
  b["criar usuario ok"] = base9({ usuario: "novo.user" });
  b["criar usuario invalido"] = base9({ usuario: "a b" });
  b["criar usuario curto"] = base9({ usuario: "x" });
  b["criar usuario em uso"] = base9({ usuario: "JOAO" });
  b["criar usuario reservado"] = base9({ usuario: "root" });
  b["criar usuario outra loja ok"] = base9({ usuario: "outro" });
  b["criar usuario numero"] = base9({ usuario: 12345 });
  b["criar so usuario sem email"] = base9({ email: "", usuario: "sem.email" });
  b["criar so usuario sem email outra loja"] = base9({ email: "", usuario: "sem.email", lojaId: 3 });
  b["criar sem email sem usuario"] = base9({ email: "", usuario: "" });
  b["criar sem email usuario ruim"] = base9({ email: "", usuario: "a b c" });
  b["criar sem email sem loja"] = base9({ email: "", usuario: "semloja.novo", lojaId: null });
  b["criar sem email usuario em uso"] = base9({ email: "", usuario: "joao" });
  b["criar email existente mesma loja"] = base9({ email: "alvo9@x.com", nome: "Maria Silva" });
  b["criar email existente usuario proprio"] = base9({ email: "alvo9@x.com", usuario: "joao", nome: "Maria Silva" });
  b["criar email existente tab sem auth"] = base9({ email: "tabsemauth@x.com", nome: "Sem Auth" });
  b["criar email de outra loja"] = base9({ email: "alvo3@x.com" });
  b["criar email de super"] = base9({ email: "alvosuper@x.com" });
  b["criar email so auth"] = base9({ email: "orfao@x.com" });
  b["criar email sem arroba"] = base9({ email: "abc" });
  b["criar email curinga %"] = base9({ email: "a%b@x.com" });
  b["criar email curinga *"] = base9({ email: "a*b@x.com" });
  b["criar email barra"] = base9({ email: "a\\b@x.com" });
  b["criar email anterior curinga"] = base9({ emailAnterior: "a%@x.com" });
  b["criar email underscore"] = base9({ email: "a_b@x.com", nome: "Curinga" });
  b["criar email parecido underscore"] = base9({ email: "axb@x.com" });
  b["criar persistir false"] = base9({ persistirPerfil: false });
  b["criar persistir false usuario nome"] = base9({ persistirPerfil: false, usuario: "joao", nome: "Maria Silva" });
  b["criar completo"] = base9({ perfil: "Caixa", cargoId: "4", ativo: false, idsAcesso: ["cashier", "x"], permissoesAcoes: { a: true }, usuario: "cx1" });
  b["criar ids nao lista"] = base9({ idsAcesso: "cashier", permissoesAcoes: "x", ativo: "sim", cargoId: "" });
  b["criar perfil nulo"] = base9({ perfil: null });
  b["criar perfil vazio"] = base9({ perfil: "  " });
  b["criar lojaId 0"] = base9({ lojaId: 0 });
  // perfil
  const p = (extra = {}) => ({ acao: "perfil", usuarioId: 10, ...extra });
  b["perfil por id"] = p({ ativo: false });
  b["perfil por id string"] = p({ usuarioId: "10", ativo: false });
  b["perfil id outra loja"] = p({ usuarioId: 11, ativo: false });
  b["perfil id super"] = p({ usuarioId: 12 });
  b["perfil id inexistente"] = p({ usuarioId: 999 });
  b["perfil id vazio sem email"] = p({ usuarioId: "" });
  b["perfil id vazio com email"] = p({ usuarioId: "", email: "alvo9@x.com", nome: "Maria Silva" });
  b["perfil so email"] = { acao: "perfil", email: "alvo9@x.com", nome: "Novo Nome" };
  b["perfil emailAnterior"] = { acao: "perfil", emailAnterior: "alvo9@x.com", email: "trocado@x.com", nome: "Trocado" };
  b["perfil email novo ocupado"] = p({ email: "alvo3@x.com" });
  b["perfil email novo so auth"] = p({ email: "orfao@x.com" });
  b["perfil email novo livre"] = p({ email: "livre@x.com", senha: "novasenha1" });
  b["perfil senha ok"] = p({ senha: "novasenha1" });
  b["perfil senha curta"] = p({ senha: "123" });
  b["perfil senha sem auth"] = p({ usuarioId: 13, senha: "novasenha1" });
  b["perfil nome sem auth"] = p({ usuarioId: 13, nome: "Outro Nome" });
  b["perfil sem campos"] = p();
  b["perfil nome"] = p({ nome: "Nome Novo" });
  b["perfil nome em uso"] = p({ usuarioId: 13, nome: "Maria Silva" });
  b["perfil nome proprio"] = p({ nome: "Maria Silva" });
  b["perfil usuario em uso"] = p({ usuarioId: 13, usuario: "joao" });
  b["perfil usuario proprio"] = p({ usuario: "joao" });
  b["perfil usuario reservado"] = p({ usuario: "root" });
  b["perfil usuario invalido"] = p({ usuario: "a b" });
  b["perfil usuario novo"] = p({ usuario: "NovoUser" });
  b["perfil loja"] = p({ lojaId: 9, ativo: true });
  b["perfil loja outra"] = p({ lojaId: 3 });
  b["perfil perfil/cargo"] = p({ perfil: "Gerente", cargoId: "7" });
  b["perfil perfil null explicito"] = p({ perfil: null, ativo: true });
  b["perfil ids/permissoes"] = p({ idsAcesso: ["a"], permissoesAcoes: { x: 1 } });
  b["perfil permissoes nulo"] = p({ permissoesAcoes: null, ativo: true });
  b["perfil ativo string"] = p({ ativo: "false" });
  b["perfil persistir false"] = p({ persistirPerfil: false, ativo: false });
  b["perfil sem loja alvo"] = p({ usuarioId: 14, ativo: false });
  // atualizar
  const a = (extra = {}) => ({ acao: "atualizar", email: "alvo9@x.com", nome: "Maria Silva", ...extra });
  b["atualizar ok"] = a();
  b["atualizar senha"] = a({ senha: "novasenha1" });
  b["atualizar senha curta"] = a({ senha: "123" });
  b["atualizar email novo"] = a({ email: "trocado@x.com", emailAnterior: "alvo9@x.com", senha: "novasenha1" });
  b["atualizar email novo sem senha"] = a({ email: "trocado@x.com", emailAnterior: "alvo9@x.com" });
  b["atualizar anterior inexistente"] = a({ email: "trocado@x.com", emailAnterior: "naoexiste@x.com", senha: "novasenha1" });
  b["atualizar email novo ocupado"] = a({ email: "alvo3@x.com", emailAnterior: "alvo9@x.com" });
  b["atualizar outra loja"] = a({ email: "alvo3@x.com", emailAnterior: "alvo3@x.com" });
  b["atualizar loja body outra"] = a({ lojaId: 3 });
  b["atualizar loja body 9"] = a({ lojaId: 9 });
  b["atualizar super alvo"] = a({ email: "alvosuper@x.com" });
  b["atualizar so auth sem senha"] = a({ email: "orfao@x.com" });
  b["atualizar so auth com senha"] = a({ email: "orfao@x.com", senha: "novasenha1" });
  b["atualizar tab sem auth sem senha"] = a({ email: "tabsemauth@x.com", nome: "Sem Auth" });
  b["atualizar tab sem auth com senha"] = a({ email: "tabsemauth@x.com", nome: "Sem Auth", senha: "novasenha1" });
  b["atualizar inexistente sem senha"] = a({ email: "ninguem@x.com" });
  b["atualizar inexistente com senha"] = a({ email: "ninguem@x.com", senha: "novasenha1" });
  b["atualizar inexistente com senha sem loja"] = a({ email: "ninguem@x.com", senha: "novasenha1", lojaId: undefined });
  b["atualizar banido"] = a({ email: "banido@x.com", senha: "novasenha1" });
  b["atualizar sem loja alvo"] = a({ email: "alvosemloja@x.com", nome: "Sem Loja" });
  b["atualizar sem loja alvo com loja"] = a({ email: "alvosemloja@x.com", nome: "Sem Loja", lojaId: 9 });
  b["atualizar nome em uso"] = a({ email: "tabsemauth@x.com", nome: "Maria Silva" });
  b["atualizar usuario em uso"] = a({ email: "tabsemauth@x.com", nome: "Sem Auth", usuario: "joao" });
  b["atualizar usuario reservado"] = a({ usuario: "root" });
  b["atualizar persistir false"] = a({ persistirPerfil: false, usuario: "joao", nome: "Maria Silva", senha: "novasenha1" });
  b["atualizar completo"] = a({ perfil: "Gerente", cargoId: 8, ativo: false, idsAcesso: ["z"], permissoesAcoes: { p: 1 }, usuario: "joao" });
  b["atualizar ativo string"] = a({ ativo: "x" });
  b["atualizar sem nome"] = a({ nome: "" });
  b["atualizar email sem arroba"] = a({ email: "abc" });
  b["atualizar email vazio"] = a({ email: "", emailAnterior: "alvo9@x.com" });
  // excluir
  const e = (extra = {}) => ({ acao: "excluir", email: "alvo9@x.com", ...extra });
  b["excluir ok"] = e();
  b["excluir outra loja"] = e({ email: "alvo3@x.com" });
  b["excluir super"] = e({ email: "alvosuper@x.com" });
  b["excluir so auth"] = e({ email: "orfao@x.com" });
  b["excluir so tab"] = e({ email: "tabsemauth@x.com" });
  b["excluir inexistente"] = e({ email: "ninguem@x.com" });
  b["excluir persistir false"] = e({ persistirPerfil: false });
  b["excluir persistir false so tab"] = e({ email: "tabsemauth@x.com", persistirPerfil: false });
  b["excluir sem loja alvo"] = e({ email: "alvosemloja@x.com" });
  b["excluir loja body"] = e({ lojaId: 3 });
  b["excluir sem email"] = e({ email: "" });
  b["excluir a_b"] = e({ email: "a_b@x.com" });
  // ação inválida
  b["acao invalida"] = { acao: "x", email: "a@x.com" };
  b["acao vazia"] = { email: "a@x.com" };
  b["acao maiuscula"] = { acao: "CRIAR", email: "a@x.com" };
  b["acao espaco"] = { acao: " criar ", email: "novo@x.com", senha: "senha123", lojaId: 9 };
  b["acao numero"] = { acao: 3 };
  b["vazio"] = {};
  return b;
}

const authId = (r) => /^\/auth\/v1\/admin\/users\/.+/.test(r.caminho);

export function cenariosGerenciar() {
  const out = [];
  const bodies = corposGerenciar();
  const hdr = (op) => bearer(OP[op].token);
  for (const op of Object.keys(OP)) {
    for (const [nb, body] of Object.entries(bodies)) {
      out.push({ nome: `gu/${op}/${nb}`, req: post(body, hdr(op)), env: ENV, mundo: () => mundoGerenciar() });
    }
  }
  const okBody = base9();
  const formatos = {
    string: JSON.stringify(okBody), stringRuim: "{x", nulo: null, indefinido: undefined, numero: 3, lista: [1], verdadeiro: true, textoJson: "\"abc\"",
  };
  for (const [nf, b] of Object.entries(formatos)) out.push({ nome: `gu/formato ${nf}`, req: post(b, hdr("gestor")), env: ENV, mundo: () => mundoGerenciar() });
  const headers = {
    sem: {}, basic: { authorization: "Basic x" }, invalido: bearer("zzz"), minusc: { authorization: "bearer t-gestor" },
    espacos: { authorization: "Bearer  t-gestor  " }, maiusc: { Authorization: "Bearer t-gestor" }, vazio: { authorization: "" },
  };
  for (const [nh, h] of Object.entries(headers)) out.push({ nome: `gu/header ${nh}`, req: post(okBody, h), env: ENV, mundo: () => mundoGerenciar() });
  const envs = {
    semUrl: { SUPABASE_SERVICE_ROLE_KEY: CHAVE },
    semChave: { SUPABASE_URL: URL_BASE },
    vazio: {},
    vite: { VITE_SUPABASE_URL: URL_BASE, SUPABASE_SERVICE_ROLE_KEY: CHAVE },
    anon: { SUPABASE_URL: URL_BASE, SUPABASE_SERVICE_ROLE_KEY: CHAVE, SUPABASE_ANON_KEY: "a" },
  };
  for (const [ne, env] of Object.entries(envs)) out.push({ nome: `gu/env ${ne}`, req: post(okBody, hdr("gestor")), env, mundo: () => mundoGerenciar() });
  for (const m of ["GET", "PUT", "DELETE", undefined]) out.push({ nome: `gu/metodo ${m}`, req: { method: m, headers: hdr("gestor"), body: okBody }, env: ENV, mundo: () => mundoGerenciar() });
  out.push({ nome: "gu/metodo OPTIONS", req: { method: "OPTIONS", headers: {} }, env: ENV, mundo: () => mundoGerenciar() });

  const tab = (m, f) => ({ quando: (r) => r.caminho === "/rest/v1/tab_usuarios" && r.metodo === m, ...f });
  const emailParam = (r) => String(r.params.get("email") || "");
  const confirma = (f) => ({ quando: (r) => r.metodo === "GET" && authId(r), responde: f });
  const hash = (f) => ({ quando: (r) => r.caminho.endsWith("app_definir_senha_hash"), ...f });
  const falhas = {
    userErro: [{ quando: (r) => r.caminho === "/auth/v1/user", responde: () => resp(401, {}) }],
    userSemEmail: [{ quando: (r) => r.caminho === "/auth/v1/user", responde: () => resp(200, { id: 1 }) }],
    userLanca: [{ quando: (r) => r.caminho === "/auth/v1/user", lanca: "rede" }],
    operadorTab500: [{ quando: (r) => r.caminho === "/rest/v1/tab_usuarios" && r.metodo === "GET" && emailParam(r).includes("gestor"), responde: () => resp(500, { message: "banco fora" }) }],
    tabGet500: [{ quando: (r) => r.caminho === "/rest/v1/tab_usuarios" && r.metodo === "GET" && !/gestor|super/.test(emailParam(r)), responde: () => resp(500, { message: "lista" }) }],
    tabGet401: [{ quando: (r) => r.caminho === "/rest/v1/tab_usuarios" && r.metodo === "GET" && emailParam(r).includes("alvo"), responde: () => resp(401, { error: "jwt" }) }],
    nomeGet500: [{ quando: (r) => r.metodo === "GET" && r.params.has("nome"), responde: () => resp(500, { hint: "h" }) }],
    usuarioGet500: [{ quando: (r) => r.metodo === "GET" && r.params.has("usuario"), responde: () => resp(503, null, { texto: "ruim" }) }],
    authGetErro: [{ quando: (r) => r.metodo === "GET" && r.caminho === "/auth/v1/admin/users", responde: () => resp(500, { msg: "x" }) }],
    authPut500: [{ quando: (r) => r.metodo === "PUT", responde: () => resp(500, { msg: "put" }) }],
    authPut422: [{ quando: (r) => r.metodo === "PUT", responde: () => resp(422, { msg: "senha fraca" }) }],
    authPost500: [{ quando: (r) => r.metodo === "POST" && r.caminho === "/auth/v1/admin/users", responde: () => resp(500, { error_description: "post" }) }],
    authPost429: [{ quando: (r) => r.metodo === "POST" && r.caminho === "/auth/v1/admin/users", responde: () => resp(429, { message: "limite" }) }],
    authDelete500: [{ quando: (r) => r.metodo === "DELETE" && r.caminho.startsWith("/auth/"), responde: () => resp(500, { msg: "del" }) }],
    authDelete404: [{ quando: (r) => r.metodo === "DELETE" && r.caminho.startsWith("/auth/"), responde: () => resp(404, null, { vazio: true }) }],
    confirmaFalha: [confirma(() => resp(500, {}))],
    confirmaAninhado: [confirma(() => resp(200, { user: { id: "x", email: "y" } }))],
    confirmaIdDiferente: [confirma(() => resp(200, { id: "outro", email: "novo@x.com" }))],
    confirmaBanido: [confirma((r) => resp(200, { id: r.caminho.split("/").pop(), email: "novo@x.com", banned_until: "2999-01-01T00:00:00Z" }))],
    confirmaBanidoPassado: [confirma((r) => resp(200, { id: r.caminho.split("/").pop(), email: "novo@x.com", banned_until: "2000-01-01T00:00:00Z" }))],
    tabPost500: [tab("POST", { responde: () => resp(500, { message: "upsert" }) })],
    tabPost409: [tab("POST", { responde: () => resp(409, { message: "duplicado" }) })],
    tabPostVazio: [tab("POST", { responde: () => resp(201, []) })],
    tabPostObjeto: [tab("POST", { responde: () => resp(201, { id: 77, email: "novo@x.com", senha: "vaza", password: "x", nome: { senha_hash: "h", ok: 1 } }) })],
    tabPatch500: [tab("PATCH", { responde: () => resp(500, { message: "patch" }) })],
    tabPatchColuna: [{ quando: (r) => r.metodo === "PATCH" && r.corpo && "permissoes_acoes" in r.corpo, responde: () => resp(400, { message: "column permissoes_acoes does not exist" }) }],
    tabPatchColunaSempre: [tab("PATCH", { responde: () => resp(400, { message: "column foo does not exist" }) })],
    tabPatchPermiss: [{ quando: (r) => r.metodo === "PATCH" && r.corpo && "permissoes_acoes" in r.corpo, responde: () => resp(404, { message: "permissoes_acoes" }) }],
    tabPatchVazio: [tab("PATCH", { responde: () => resp(200, []) })],
    tabDelete500: [tab("DELETE", { responde: () => resp(500, { message: "delete" }) })],
    rpcHashFalha: [hash({ responde: () => resp(200, { ok: false, code: "SENHA_FRACA" }) })],
    rpcHashFalhaSemCodigo: [hash({ responde: () => resp(200, { ok: false }) })],
    rpcHash500: [hash({ responde: () => resp(500, { message: "rpc" }) })],
    rpcHashTexto: [hash({ responde: () => resp(200, null, { texto: "ok" }) })],
    rpcHashNulo: [hash({ responde: () => resp(200, null) })],
    rpcLanca: [hash({ lanca: "rede" })],
    rollbackFalha: [hash({ responde: () => resp(500, { message: "rpc" }) }), { quando: (r) => r.metodo === "DELETE", lanca: "delete falhou" }],
  };
  const baseSel = [
    "criar ok loja9", "criar completo", "criar email existente mesma loja", "criar email existente tab sem auth", "criar so usuario sem email", "criar nome em uso", "criar persistir false",
    "perfil por id", "perfil senha ok", "perfil email novo livre", "perfil nome sem auth", "perfil sem campos", "perfil ids/permissoes", "perfil senha sem auth",
    "atualizar ok", "atualizar senha", "atualizar email novo", "atualizar so auth com senha", "atualizar tab sem auth com senha", "atualizar inexistente com senha", "atualizar completo",
    "excluir ok", "excluir so auth", "excluir so tab", "excluir persistir false",
  ];
  for (const op of ["gestor", "super"]) {
    for (const [nf, f] of Object.entries(falhas)) {
      for (const nb of baseSel) {
        out.push({ nome: `gu/falha ${op}/${nf}/${nb}`, req: post(bodies[nb], hdr(op)), env: ENV, mundo: () => mundoGerenciar({ falhas: f }) });
      }
    }
  }
  const opcoesMundo = {
    filtroErro: { filtroEmailAuth: "erro" }, filtroUnico: { filtroEmailAuth: "unico" },
    aninhado: { criarAninhado: true, leituraAninhada: true }, ignora: { filtroEmailAuth: "ignora" },
  };
  for (const [no, o] of Object.entries(opcoesMundo)) {
    for (const nb of baseSel) out.push({ nome: `gu/opcao ${no}/${nb}`, req: post(bodies[nb], hdr("gestor")), env: ENV, mundo: () => mundoGerenciar({ opcoes: o }) });
  }
  const muitos = Array.from({ length: 430 }, (_, i) => ({ id: `m${i}`, email: i === 420 ? "alvo9@x.com" : `m${i}@x.com`, user_metadata: {} }));
  for (const nb of ["atualizar senha", "excluir ok", "criar email existente mesma loja", "criar email so auth"]) {
    out.push({ nome: `gu/paginacao ${nb}`, req: post(bodies[nb], hdr("gestor")), env: ENV, mundo: () => mundoGerenciar({ auth: muitos, opcoes: { filtroEmailAuth: "ignora" } }) });
    out.push({ nome: `gu/paginacao super ${nb}`, req: post(bodies[nb], hdr("super")), env: ENV, mundo: () => mundoGerenciar({ auth: muitos, opcoes: { filtroEmailAuth: "erro" } }) });
  }
  const demais = Array.from({ length: 12000 }, (_, i) => ({ id: `m${i}`, email: `m${i}@x.com`, user_metadata: {} }));
  out.push({ nome: "gu/paginacao limite 50", req: post(bodies["atualizar so auth com senha"], hdr("super")), env: ENV, mundo: () => mundoGerenciar({ auth: demais, opcoes: { filtroEmailAuth: "ignora" } }) });
  return out;
}

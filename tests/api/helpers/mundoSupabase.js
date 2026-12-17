// Mundo simulado do Supabase (Auth + PostgREST) para testes de caracterização das rotas de
// login/acessos. Tudo em memória: nenhuma rede, nenhum banco real.
import { createHash } from "node:crypto";

export const URL_BASE = "https://mundo.supabase.co";
export const CHAVE = "service-role-de-teste";

export function resp(status, corpo, { texto, vazio } = {}) {
  const t = vazio ? "" : texto ?? (corpo === undefined ? "" : JSON.stringify(corpo));
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return t; },
    async json() { return JSON.parse(t); },
  };
}

export function regexIlike(padrao) {
  let re = "";
  for (let i = 0; i < padrao.length; i += 1) {
    const c = padrao[i];
    if (c === "\\" && i + 1 < padrao.length) { re += padrao[i + 1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); i += 1; }
    else if (c === "*" || c === "%") re += ".*";
    else if (c === "_") re += ".";
    else re += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "i");
}

export function criarMundo({ auth = [], tab = [], tokens = {}, falhas = [], rpc = {}, opcoes = {} } = {}) {
  return {
    auth: auth.map((u) => ({ ...u })),
    tab: tab.map((r) => ({ ...r })),
    tokens,
    falhas,
    rpc,
    opcoes: { filtroEmailAuth: "users", ...opcoes },
    senhas: [],
    proxAuth: 1000,
    proxTab: 5000,
  };
}

function corpoDe(init) {
  if (init?.body == null) return undefined;
  try { return JSON.parse(init.body); } catch { return init.body; }
}

function filtrar(mundo, params) {
  let linhas = mundo.tab;
  for (const [campo, valor] of params.entries()) {
    if (campo === "select" || campo === "limit" || campo === "on_conflict") continue;
    if (valor.startsWith("ilike.")) {
      const re = regexIlike(valor.slice(6));
      linhas = linhas.filter((r) => re.test(String(r[campo] ?? "")));
    } else if (valor.startsWith("eq.")) {
      linhas = linhas.filter((r) => String(r[campo]) === valor.slice(3));
    }
  }
  const limite = params.get("limit");
  return limite ? linhas.slice(0, Number(limite)) : linhas;
}

// Devolve o fetch simulado. `chamadas` recebe um registro de cada requisição.
export function criarFetch(mundo, chamadas) {
  return async (url, init = {}) => {
    const u = new URL(String(url));
    const metodo = (init.method || "GET").toUpperCase();
    const corpo = corpoDe(init);
    const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    chamadas.push({ metodo, url: String(url), headers, corpo, sinal: !!init.signal });
    const req = { metodo, url: String(url), caminho: u.pathname, params: u.searchParams, corpo, headers };

    for (const f of mundo.falhas) {
      if (f.quando(req)) {
        if (f.lanca) throw new Error(f.lanca);
        return f.responde(req);
      }
    }
    if (u.host !== new URL(URL_BASE).host) return resp(200, { error: false });
    return rotear(mundo, req);
  };
}

function rotear(mundo, req) {
  const { metodo, caminho, params, corpo, headers } = req;
  if (caminho === "/auth/v1/user") {
    const token = String(headers.authorization || "").replace(/^Bearer /, "");
    const email = mundo.tokens[token];
    return email === undefined ? resp(401, { msg: "invalid JWT" }) : resp(200, { id: "op", email });
  }
  if (caminho === "/auth/v1/admin/users" && metodo === "GET") {
    if (params.has("email")) {
      const modo = mundo.opcoes.filtroEmailAuth;
      const alvo = params.get("email");
      const achados = mundo.auth.filter((a) => (a.email || "").toLowerCase() === alvo.toLowerCase());
      if (modo === "erro") return resp(500, { msg: "falha" });
      if (modo === "unico") return achados[0] ? resp(200, achados[0]) : resp(200, { users: [] });
      if (modo === "ignora") return resp(200, { users: mundo.auth });
      return resp(200, { users: achados });
    }
    const pagina = Number(params.get("page") || 1);
    const por = Number(params.get("per_page") || 50);
    return resp(200, { users: mundo.auth.slice((pagina - 1) * por, pagina * por) });
  }
  if (caminho === "/auth/v1/admin/users" && metodo === "POST") {
    if (mundo.auth.some((a) => (a.email || "").toLowerCase() === String(corpo.email).toLowerCase())) {
      return resp(422, { msg: "A user with this email address has already been registered" });
    }
    mundo.proxAuth += 1;
    const novo = { id: `auth-${mundo.proxAuth}`, email: corpo.email, user_metadata: corpo.user_metadata };
    mundo.auth.push(novo);
    return resp(200, mundo.opcoes.criarAninhado ? { user: novo } : novo);
  }
  const m = caminho.match(/^\/auth\/v1\/admin\/users\/(.+)$/);
  if (m) {
    const alvo = mundo.auth.find((a) => a.id === m[1]);
    if (!alvo) return resp(404, { msg: "User not found" });
    if (metodo === "GET") return resp(200, mundo.opcoes.leituraAninhada ? { user: alvo } : alvo);
    if (metodo === "PUT") {
      const { password, ...resto } = corpo;
      Object.assign(alvo, resto);
      if (password !== undefined) alvo.senha = password;
      return resp(200, alvo);
    }
    if (metodo === "DELETE") {
      mundo.auth = mundo.auth.filter((a) => a !== alvo);
      return resp(200, null, { vazio: true });
    }
  }
  if (caminho === "/rest/v1/tab_usuarios") {
    if (metodo === "GET") return resp(200, filtrar(mundo, params));
    if (metodo === "POST") {
      const linha = Array.isArray(corpo) ? corpo[0] : corpo;
      const existente = mundo.tab.find((r) => String(r.email).toLowerCase() === String(linha.email).toLowerCase());
      if (existente) { Object.assign(existente, linha); return resp(200, [existente]); }
      mundo.proxTab += 1;
      const nova = { id: mundo.proxTab, ativo: true, super_admin: false, ...linha };
      mundo.tab.push(nova);
      return resp(201, [nova]);
    }
    if (metodo === "PATCH") {
      const alvos = filtrar(mundo, params);
      alvos.forEach((r) => Object.assign(r, corpo));
      return resp(200, alvos);
    }
    if (metodo === "DELETE") {
      const alvos = filtrar(mundo, params);
      mundo.tab = mundo.tab.filter((r) => !alvos.includes(r));
      return resp(204, null, { vazio: true });
    }
  }
  const rpc = caminho.match(/^\/rest\/v1\/rpc\/(.+)$/);
  if (rpc) {
    if (rpc[1] === "app_definir_senha_hash") mundo.senhas.push({ id: corpo.p_id, tem: !!corpo.p_senha });
    const f = mundo.rpc[rpc[1]];
    return f ? f(corpo, mundo) : resp(200, { ok: true });
  }
  return resp(404, { message: "rota desconhecida" });
}

export const resumo = (v) => createHash("sha1").update(JSON.stringify(v)).digest("hex");

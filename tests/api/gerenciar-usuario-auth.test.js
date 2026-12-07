import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "../../api/gerenciar-usuario-auth.js";

// ════════════════════════════════════════════════════════════
// Gate R0H-C5C10D3 — Fase 5: testes comportamentais da rota Vercel
// /api/gerenciar-usuario-auth (mocking global.fetch — sem HML, sem SQL
// remoto, sem Supabase CLI). Cobre a causa raiz do gate anterior
// (R0H-C5C10D2): usuário existente só em tab_usuarios, sem auth.users,
// recebe reset de senha pela tela /admin/users.
// ════════════════════════════════════════════════════════════

const SUPABASE_URL = "https://test.supabase.co";
const SERVICE_KEY = "test-service-role-key-nao-deve-vazar";

const OPERADOR_EMAIL = "gestor@lojax.com";
const OPERADOR_LOJA = 9;

function encEmail(email) {
  return encodeURIComponent(String(email).trim().toLowerCase());
}

const COLS =
  "id,email,loja_id,ativo,super_admin,ids_acesso,nome,perfil,cargo_id,permissoes_acoes";

function operadorRow({ superAdmin = false } = {}) {
  return {
    id: 1,
    email: OPERADOR_EMAIL,
    loja_id: OPERADOR_LOJA,
    ativo: true,
    super_admin: superAdmin,
    ids_acesso: superAdmin ? [] : ["admin"],
    nome: "Gestor Teste",
    perfil: "Gestor",
    cargo_id: null,
    permissoes_acoes: {},
  };
}

// Rotas fixas de qualquer requisição autenticada: resolve o operador
// (GET /auth/v1/user) e o carrega de tab_usuarios (RBAC).
function rotasOperador(operador) {
  return [
    {
      method: "GET",
      test: (url) => url === `${SUPABASE_URL}/auth/v1/user`,
      respond: () => ({ status: 200, body: { email: OPERADOR_EMAIL } }),
    },
    {
      method: "GET",
      test: (url) =>
        url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?email=ilike.${encEmail(OPERADOR_EMAIL)}`),
      respond: () => ({ status: 200, body: [operador] }),
    },
  ];
}

function makeFetchMock(routes) {
  const calls = [];
  const fn = vi.fn(async (url, opts = {}) => {
    const method = (opts.method || "GET").toUpperCase();
    const urlStr = String(url);
    calls.push({ url: urlStr, method, body: opts.body ? JSON.parse(opts.body) : undefined });
    let rota = routes.find((r) => r.method === method && r.test(urlStr));
    // Conferência de nome repetido na loja (migration 300): sem rota própria
    // no teste, ninguém tem o mesmo nome.
    if (!rota && method === "GET" && urlStr.includes("/rest/v1/tab_usuarios?nome=ilike.")) {
      rota = { respond: () => ({ status: 200, body: [] }) };
    }
    if (!rota) {
      throw new Error(`Unmocked fetch chamado no teste: ${method} ${urlStr}`);
    }
    const { status = 200, body = {} } = rota.respond(urlStr, opts);
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      text: async () => JSON.stringify(body),
      headers: { get: () => "application/json" },
    };
  });
  return { fn, calls };
}

function makeReq(body) {
  return {
    method: "POST",
    headers: { authorization: "Bearer fake-jwt-do-operador" },
    body,
  };
}

function makeRes() {
  return {
    statusCode: 200,
    _headers: {},
    body: null,
    setHeader(k, v) {
      this._headers[k] = v;
    },
    end(payload) {
      this.body = payload;
    },
    json() {
      return JSON.parse(this.body);
    },
  };
}

beforeEach(() => {
  process.env.SUPABASE_URL = SUPABASE_URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY;
  delete process.env.VITE_SUPABASE_URL;
  delete process.env.VITE_SUPABASE_ANON_KEY;
  delete process.env.SUPABASE_ANON_KEY;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("gerenciar-usuario-auth (Vercel) — atualizar: usuário só em tab_usuarios, SEM auth.users", () => {
  it("Fase 5 #1: solicita CRIAÇÃO em auth.users quando o usuário só existe em tab_usuarios", async () => {
    const targetEmail = "cozinha.hamburgueria@demo.com";
    const rowAntes = {
      id: 25, email: targetEmail, loja_id: OPERADOR_LOJA, ativo: true,
      super_admin: false, ids_acesso: ["kitchen"], nome: "Cozinha Burger Station",
      perfil: "Operador", cargo_id: null, permissoes_acoes: {},
    };
    const authIdCriado = "auth-uuid-novo";

    const routes = [
      ...rotasOperador(operadorRow()),
      // 1) SELECT do usuário alvo (RBAC + dados atuais)
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?email=ilike.${encEmail(targetEmail)}`),
        respond: () => ({ status: 200, body: [rowAntes] }),
      },
      // 2) encontrarAuthPorEmail: filtro direto → vazio
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?email=${encEmail(targetEmail)}`),
        respond: () => ({ status: 200, body: { users: [] } }),
      },
      // 3) fallback paginado → vazio (usuário não existe em auth.users)
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=200`),
        respond: () => ({ status: 200, body: { users: [] } }),
      },
      // 4) CRIAÇÃO em auth.users (é isso que provaria a correção da causa raiz)
      {
        method: "POST",
        test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users`,
        respond: () => ({ status: 200, body: { id: authIdCriado, email: targetEmail, email_confirmed_at: new Date().toISOString() } }),
      },
      // 5) update do perfil em tab_usuarios (mantém loja_id/ids_acesso)
      {
        method: "PATCH",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?id=eq.25`),
        respond: () => ({ status: 200, body: [{ ...rowAntes, nome: "Cozinha Burger Station" }] }),
      },
      // 6) grava hash legado (compat) via RPC — nunca texto claro
      {
        method: "POST",
        test: (url) => url === `${SUPABASE_URL}/rest/v1/rpc/app_definir_senha_hash`,
        respond: () => ({ status: 200, body: { ok: true } }),
      },
      // 7) confirmação pós-gravação: releitura do Auth (não usa app_validar_login)
      {
        method: "GET",
        test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users/${authIdCriado}`,
        respond: () => ({ status: 200, body: { id: authIdCriado, email: targetEmail, banned_until: null } }),
      },
    ];
    const { fn, calls } = makeFetchMock(routes);
    vi.stubGlobal("fetch", fn);

    const res = makeRes();
    await handler(
      makeReq({
        acao: "atualizar",
        email: targetEmail,
        emailAnterior: targetEmail,
        senha: "novaSenha123",
        nome: "Cozinha Burger Station",
        lojaId: OPERADOR_LOJA,
        idsAcesso: ["kitchen"],
      }),
      res,
    );

    expect(res.statusCode).toBe(200);
    const payload = res.json();
    expect(payload.ok).toBe(true);

    // A criação em auth.users REALMENTE foi solicitada.
    const chamadaCriacao = calls.find((c) => c.method === "POST" && c.url === `${SUPABASE_URL}/auth/v1/admin/users`);
    expect(chamadaCriacao).toBeTruthy();
    expect(chamadaCriacao.body.email).toBe(targetEmail);
    expect(chamadaCriacao.body.password).toBe("NOVASENHA123"); // senha sempre em caixa alta (migration 300)

    // Compatibilidade legada: hash gravado via RPC existente.
    expect(calls.some((c) => c.url === `${SUPABASE_URL}/rest/v1/rpc/app_definir_senha_hash`)).toBe(true);

    // Nunca chama app_validar_login como prova de sucesso do modo Supabase.
    expect(calls.some((c) => c.url.includes("app_validar_login"))).toBe(false);
  });

  it("Fase 5 #2: usuário JÁ existe em auth.users → backend solicita UPDATE de senha (não cria duplicata)", async () => {
    const targetEmail = "ja.existe@demo.com";
    const authIdExistente = "auth-uuid-existente";
    const rowAntes = {
      id: 30, email: targetEmail, loja_id: OPERADOR_LOJA, ativo: true,
      super_admin: false, ids_acesso: ["cashier"], nome: "Caixa Teste",
      perfil: "Operador", cargo_id: null, permissoes_acoes: {},
    };

    const routes = [
      ...rotasOperador(operadorRow()),
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?email=ilike.${encEmail(targetEmail)}`),
        respond: () => ({ status: 200, body: [rowAntes] }),
      },
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?email=${encEmail(targetEmail)}`),
        respond: () => ({ status: 200, body: { users: [{ id: authIdExistente, email: targetEmail, user_metadata: {} }] } }),
      },
      {
        method: "PUT",
        test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users/${authIdExistente}`,
        respond: () => ({ status: 200, body: { id: authIdExistente, email: targetEmail } }),
      },
      {
        method: "PATCH",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?id=eq.30`),
        respond: () => ({ status: 200, body: [rowAntes] }),
      },
      {
        method: "POST",
        test: (url) => url === `${SUPABASE_URL}/rest/v1/rpc/app_definir_senha_hash`,
        respond: () => ({ status: 200, body: { ok: true } }),
      },
      {
        method: "GET",
        test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users/${authIdExistente}`,
        respond: () => ({ status: 200, body: { id: authIdExistente, email: targetEmail, banned_until: null } }),
      },
    ];
    const { fn, calls } = makeFetchMock(routes);
    vi.stubGlobal("fetch", fn);

    const res = makeRes();
    await handler(
      makeReq({ acao: "atualizar", email: targetEmail, emailAnterior: targetEmail, senha: "outraSenha456" }),
      res,
    );

    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(true);

    // PUT (update), nunca POST de criação — não duplica a conta.
    expect(calls.some((c) => c.method === "PUT" && c.url === `${SUPABASE_URL}/auth/v1/admin/users/${authIdExistente}`)).toBe(true);
    expect(calls.some((c) => c.method === "POST" && c.url === `${SUPABASE_URL}/auth/v1/admin/users`)).toBe(false);
  });
});

describe("gerenciar-usuario-auth (Vercel) — nenhum segredo na resposta", () => {
  it("Fase 5 #4/#5/#6: resposta não contém senha, senha_hash nem a service role key", async () => {
    const targetEmail = "sem.segredo@demo.com";
    const authId = "auth-uuid-x";
    const rowComHash = {
      id: 40, email: targetEmail, loja_id: OPERADOR_LOJA, ativo: true,
      super_admin: false, ids_acesso: ["cashier"], nome: "X",
      perfil: "Operador", cargo_id: null, permissoes_acoes: {},
      // mesmo se o banco devolvesse a coluna por engano, semSegredo() deve remover:
      senha_hash: "$2a$10$naoDeveVazar", senha: null,
    };
    const routes = [
      ...rotasOperador(operadorRow()),
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?email=ilike.${encEmail(targetEmail)}`),
        respond: () => ({ status: 200, body: [rowComHash] }),
      },
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?email=${encEmail(targetEmail)}`),
        respond: () => ({ status: 200, body: { users: [] } }),
      },
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=200`),
        respond: () => ({ status: 200, body: { users: [] } }),
      },
      {
        method: "POST",
        test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users`,
        respond: () => ({ status: 200, body: { id: authId, email: targetEmail } }),
      },
      {
        method: "PATCH",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?id=eq.40`),
        respond: () => ({ status: 200, body: [rowComHash] }),
      },
      {
        method: "POST",
        test: (url) => url === `${SUPABASE_URL}/rest/v1/rpc/app_definir_senha_hash`,
        respond: () => ({ status: 200, body: { ok: true } }),
      },
      {
        method: "GET",
        test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users/${authId}`,
        respond: () => ({ status: 200, body: { id: authId, email: targetEmail, banned_until: null } }),
      },
    ];
    const { fn } = makeFetchMock(routes);
    vi.stubGlobal("fetch", fn);

    const res = makeRes();
    await handler(makeReq({ acao: "atualizar", email: targetEmail, emailAnterior: targetEmail, senha: "abc12345" }), res);

    expect(res.statusCode).toBe(200);
    const raw = res.body;
    expect(raw).not.toMatch(/senha_hash/i);
    expect(raw).not.toMatch(/"senha"/i);
    expect(raw.includes(SERVICE_KEY)).toBe(false);
    expect(raw.toLowerCase()).not.toContain("service_role");
  });
});

describe("gerenciar-usuario-auth (Vercel) — RBAC cross-tenant fail-closed", () => {
  it("Fase 5 #7/#8: gestor da loja X NÃO consegue alterar usuário da loja Y", async () => {
    const targetEmail = "usuario.lojay@demo.com";
    const rowLojaY = {
      id: 50, email: targetEmail, loja_id: 999, ativo: true,
      super_admin: false, ids_acesso: ["cashier"], nome: "Y",
      perfil: "Operador", cargo_id: null, permissoes_acoes: {},
    };
    const routes = [
      ...rotasOperador(operadorRow({ superAdmin: false })),
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?email=ilike.${encEmail(targetEmail)}`),
        respond: () => ({ status: 200, body: [rowLojaY] }),
      },
    ];
    const { fn, calls } = makeFetchMock(routes);
    vi.stubGlobal("fetch", fn);

    const res = makeRes();
    await handler(makeReq({ acao: "atualizar", email: targetEmail, emailAnterior: targetEmail, senha: "tentativa123" }), res);

    expect(res.statusCode).toBe(403);
    expect(res.json().ok).toBeFalsy();
    // Fail-closed: nenhuma escrita em Auth ou tab_usuarios foi tentada.
    expect(calls.some((c) => c.method === "POST" || c.method === "PUT" || c.method === "PATCH")).toBe(false);
  });

  it("Fase 5 #9: super_admin consegue alterar usuário de QUALQUER loja", async () => {
    const targetEmail = "usuario.lojaz@demo.com";
    const authId = "auth-uuid-super";
    const rowLojaZ = {
      id: 60, email: targetEmail, loja_id: 777, ativo: true,
      super_admin: false, ids_acesso: ["cashier"], nome: "Z",
      perfil: "Operador", cargo_id: null, permissoes_acoes: {},
    };
    const routes = [
      ...rotasOperador(operadorRow({ superAdmin: true })),
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?email=ilike.${encEmail(targetEmail)}`),
        respond: () => ({ status: 200, body: [rowLojaZ] }),
      },
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?email=${encEmail(targetEmail)}`),
        respond: () => ({ status: 200, body: { users: [] } }),
      },
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=200`),
        respond: () => ({ status: 200, body: { users: [] } }),
      },
      {
        method: "POST",
        test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users`,
        respond: () => ({ status: 200, body: { id: authId, email: targetEmail } }),
      },
      {
        method: "PATCH",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?id=eq.60`),
        respond: () => ({ status: 200, body: [rowLojaZ] }),
      },
      {
        method: "POST",
        test: (url) => url === `${SUPABASE_URL}/rest/v1/rpc/app_definir_senha_hash`,
        respond: () => ({ status: 200, body: { ok: true } }),
      },
      {
        method: "GET",
        test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users/${authId}`,
        respond: () => ({ status: 200, body: { id: authId, email: targetEmail, banned_until: null } }),
      },
    ];
    const { fn } = makeFetchMock(routes);
    vi.stubGlobal("fetch", fn);

    const res = makeRes();
    await handler(makeReq({ acao: "atualizar", email: targetEmail, emailAnterior: targetEmail, senha: "superSenha123" }), res);

    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(true);
  });
});

describe("gerenciar-usuario-auth (Vercel) — Fase 2: verificação de sucesso não usa app_validar_login", () => {
  it("Fase 5 #10: o texto-fonte da rota não chama mais rpc/app_validar_login", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../../api/gerenciar-usuario-auth.js", import.meta.url), "utf8");
    expect(src).not.toMatch(/rest\/v1\/rpc\/app_validar_login/);
    expect(src).not.toMatch(/function credencialValida/);
    // A nova confirmação relê o Auth via Admin API.
    expect(src).toMatch(/async function confirmarAuthProvisionado/);
    expect(src).toMatch(/admin\/users\/\$\{authId\}/);
  });

  it("Fase 5 #10 (comportamental): quando a releitura do Auth falha, a operação falha (PASSWORD_INCONSISTENT), sem tentar autenticar com service role", async () => {
    const targetEmail = "confirmacao.falha@demo.com";
    const authId = "auth-uuid-falha";
    const rowAntes = {
      id: 70, email: targetEmail, loja_id: OPERADOR_LOJA, ativo: true,
      super_admin: false, ids_acesso: ["cashier"], nome: "F",
      perfil: "Operador", cargo_id: null, permissoes_acoes: {},
    };
    const routes = [
      ...rotasOperador(operadorRow()),
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?email=ilike.${encEmail(targetEmail)}`),
        respond: () => ({ status: 200, body: [rowAntes] }),
      },
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?email=${encEmail(targetEmail)}`),
        respond: () => ({ status: 200, body: { users: [] } }),
      },
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=200`),
        respond: () => ({ status: 200, body: { users: [] } }),
      },
      {
        method: "POST",
        test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users`,
        respond: () => ({ status: 200, body: { id: authId, email: targetEmail } }),
      },
      {
        method: "PATCH",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?id=eq.70`),
        respond: () => ({ status: 200, body: [rowAntes] }),
      },
      {
        method: "POST",
        test: (url) => url === `${SUPABASE_URL}/rest/v1/rpc/app_definir_senha_hash`,
        respond: () => ({ status: 200, body: { ok: true } }),
      },
      // Releitura pós-gravação falha (ex.: e-mail divergente) → fail-closed.
      {
        method: "GET",
        test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users/${authId}`,
        respond: () => ({ status: 200, body: { id: authId, email: "outro@email.com", banned_until: null } }),
      },
    ];
    const { fn, calls } = makeFetchMock(routes);
    vi.stubGlobal("fetch", fn);

    const res = makeRes();
    await handler(makeReq({ acao: "atualizar", email: targetEmail, emailAnterior: targetEmail, senha: "senhaQualquer1" }), res);

    expect(res.statusCode).toBe(500);
    expect(res.json().code).toBe("PASSWORD_INCONSISTENT");
    // Nenhuma chamada tentou autenticar (password grant) com a service role.
    expect(calls.some((c) => c.url.includes("/token?grant_type=password"))).toBe(false);
  });
});

describe("gerenciar-usuario-auth (Vercel) — Fase 5 #11: hash legado só server-side", () => {
  it("definirSenhaHash grava via RPC (crypt/gen_salt no Postgres) — nenhum bcrypt/hash local no JS", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../../api/gerenciar-usuario-auth.js", import.meta.url), "utf8");
    expect(src).toMatch(/rpc\/app_definir_senha_hash/);
    expect(src).not.toMatch(/require\(['"]bcrypt/);
    expect(src).not.toMatch(/from ['"]bcrypt/);
    expect(src).not.toMatch(/crypto\.createHash/);
  });
});

// ════════════════════════════════════════════════════════════
// Gate REL-02C-SUPA-ISO-D — remoção do fallback fixo de produção.
// ════════════════════════════════════════════════════════════
describe("gerenciar-usuario-auth (Vercel) — falha fechada sem configuração", () => {
  it("sem nenhuma URL nem SERVICE_ROLE_KEY: não chama fetch, responde 503 sem revelar detalhes internos", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const fn = vi.fn();
    vi.stubGlobal("fetch", fn);

    const res = makeRes();
    await handler(makeReq({ acao: "criar", email: "novo@demo.com", senha: "senha123", lojaId: OPERADOR_LOJA }), res);

    expect(fn).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(503);
    expect(res.json().error).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY|rwnzggjxhxnfrhstbxkm|https?:\/\//i);
  });

  it("com URL mas sem SERVICE_ROLE_KEY: não chama fetch", async () => {
    process.env.SUPABASE_URL = SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const fn = vi.fn();
    vi.stubGlobal("fetch", fn);

    const res = makeRes();
    await handler(makeReq({ acao: "criar", email: "novo@demo.com", senha: "senha123", lojaId: OPERADOR_LOJA }), res);

    expect(fn).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(503);
  });
});

describe("gerenciar-usuario-auth (Vercel) — precedência SUPABASE_URL > VITE_SUPABASE_URL", () => {
  it("usa SUPABASE_URL (não VITE_SUPABASE_URL) em todas as chamadas ao operar normalmente", async () => {
    process.env.SUPABASE_URL = SUPABASE_URL;
    process.env.VITE_SUPABASE_URL = "https://vite-nao-deve-ser-usada.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY;

    const routes = [
      ...rotasOperador(operadorRow()),
      // acao "perfil" com usuarioId resolve o alvo por id (restSelectUsuarioPorId)
      // antes de checar RBAC/404 — precisa estar mockada ou o fetch real
      // "vaza" sem mock e o handler loga o erro (console.error) ao cair no catch.
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?id=eq.999`),
        respond: () => ({ status: 200, body: [] }),
      },
    ];
    const { fn, calls } = makeFetchMock(routes);
    vi.stubGlobal("fetch", fn);

    const res = makeRes();
    // acao "perfil" com usuarioId inexistente (999) → 404 esperado, e o que
    // importa aqui é qual URL foi usada em todas as chamadas disparadas.
    await handler(makeReq({ acao: "perfil", usuarioId: 999 }), res);

    expect(res.statusCode).toBe(404);
    expect(res.json().error).toMatch(/não encontrado/i);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => c.url.startsWith(SUPABASE_URL))).toBe(true);
    expect(calls.some((c) => c.url.includes("vite-nao-deve-ser-usada"))).toBe(false);

    delete process.env.VITE_SUPABASE_URL;
  });
});

describe("gerenciar-usuario-auth (Vercel) — não referencia mais o projeto fixo de produção", () => {
  it("o código-fonte não contém a URL/ref fixa de produção", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../../api/gerenciar-usuario-auth.js", import.meta.url), "utf8");
    expect(src).not.toMatch(/rwnzggjxhxnfrhstbxkm/);
  });
});

describe("gerenciar-usuario-auth (Vercel) — operador de loja não alcança conta de fora", () => {
  const linha = (extra) => ({
    id: 80, email: "alvo@demo.com", loja_id: OPERADOR_LOJA, ativo: true, super_admin: false,
    ids_acesso: ["cashier"], nome: "Alvo", perfil: "Operador", cargo_id: null, permissoes_acoes: {},
    ...extra,
  });
  const porEmail = (email, linhas) => ({
    method: "GET",
    test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?email=ilike.${encEmail(email)}`),
    respond: () => ({ status: 200, body: linhas }),
  });
  const porId = (id, linhas) => ({
    method: "GET",
    test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?id=eq.${id}&`),
    respond: () => ({ status: 200, body: linhas }),
  });
  const authCom = (usuarios) => ({
    method: "GET",
    test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?`),
    respond: () => ({ status: 200, body: { users: usuarios } }),
  });

  async function chamar(body, rotas, { superAdmin = false } = {}) {
    const { fn, calls } = makeFetchMock([...rotasOperador(operadorRow({ superAdmin })), ...rotas]);
    vi.stubGlobal("fetch", fn);
    const res = makeRes();
    await handler(makeReq(body), res);
    return { res, escritas: calls.filter((c) => c.method !== "GET") };
  }

  function esperaRecusa({ res, escritas }) {
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toMatch(/^Só é possível/);
    expect(escritas).toEqual([]);
  }

  it("não move um usuário para outra empresa", async () => {
    esperaRecusa(await chamar(
      { acao: "perfil", usuarioId: 80, lojaId: 999 },
      [porId(80, [linha()])],
    ));
  });

  it("não altera o administrador geral, mesmo cadastrado na mesma empresa", async () => {
    esperaRecusa(await chamar(
      { acao: "perfil", usuarioId: 80, senha: "tentativa123" },
      [porId(80, [linha({ super_admin: true })])],
    ));
  });

  it("não exclui o administrador geral", async () => {
    esperaRecusa(await chamar(
      { acao: "excluir", email: "alvo@demo.com" },
      [porEmail("alvo@demo.com", [linha({ super_admin: true })])],
    ));
  });

  it("não regrava o acesso de outra empresa pelo cadastro de usuário", async () => {
    esperaRecusa(await chamar(
      { acao: "criar", email: "alvo@demo.com", senha: "tentativa123", lojaId: OPERADOR_LOJA },
      [porEmail("alvo@demo.com", [linha({ loja_id: 999 })])],
    ));
  });

  it("não assume um acesso que existe no Auth sem cadastro no sistema", async () => {
    esperaRecusa(await chamar(
      { acao: "criar", email: "orfao@demo.com", senha: "tentativa123", lojaId: OPERADOR_LOJA },
      [porEmail("orfao@demo.com", []), authCom([{ id: "auth-orfao", email: "orfao@demo.com" }])],
    ));
  });

  it("não troca a senha da vítima informando um e-mail anterior inexistente", async () => {
    esperaRecusa(await chamar(
      { acao: "atualizar", email: "vitima@demo.com", emailAnterior: "nao.existe@demo.com", senha: "tentativa123" },
      [
        porEmail("nao.existe@demo.com", []),
        porEmail("vitima@demo.com", [linha({ email: "vitima@demo.com", loja_id: 999 })]),
        authCom([]),
      ],
    ));
  });

  it("não aponta um usuário próprio para o e-mail de outra empresa", async () => {
    esperaRecusa(await chamar(
      { acao: "perfil", usuarioId: 80, email: "vitima@demo.com", senha: "tentativa123" },
      [porId(80, [linha()]), porEmail("vitima@demo.com", [linha({ id: 81, email: "vitima@demo.com", loja_id: 999 })])],
    ));
  });

  it.each(["%@demo.com", "al*@demo.com", "al\\vo@demo.com"])("recusa curinga no e-mail: %s", async (email) => {
    const { res, escritas } = await chamar({ acao: "excluir", email }, []);
    expect(res.statusCode).toBe(400);
    expect(escritas).toEqual([]);
  });

  it("não confunde e-mails parecidos: '_' não casa com outra letra", async () => {
    const { res, escritas } = await chamar(
      { acao: "excluir", email: "a_vo@demo.com" },
      [porEmail("a_vo@demo.com", [linha({ email: "alvo@demo.com" })]), authCom([])],
      { superAdmin: true },
    );
    expect(res.statusCode).toBe(200);
    expect(escritas).toEqual([]);
  });

  it("exclui o usuário da própria empresa pelo id", async () => {
    const { res, escritas } = await chamar(
      { acao: "excluir", email: "alvo@demo.com" },
      [
        porEmail("alvo@demo.com", [linha()]),
        authCom([]),
        {
          method: "DELETE",
          test: (url) => url === `${SUPABASE_URL}/rest/v1/tab_usuarios?id=eq.80`,
          respond: () => ({ status: 204, body: null }),
        },
      ],
    );
    expect(res.statusCode).toBe(200);
    expect(escritas.map((c) => c.method)).toEqual(["DELETE"]);
  });
});

describe("gerenciar-usuario-auth (Vercel) — criar: rollback completo quando a senha protegida falha", () => {
  it("apaga o login E a linha de tab_usuarios criados agora (não deixa e-mail travado)", async () => {
    const targetEmail = "novo.entregador@lojax.com";
    const authIdNovo = "auth-uuid-rollback";
    const linhaNova = {
      id: 77, email: targetEmail, loja_id: OPERADOR_LOJA, ativo: true, super_admin: false,
      ids_acesso: [], nome: "Novo", perfil: "Entregador", cargo_id: null, permissoes_acoes: {},
    };
    const routes = [
      ...rotasOperador(operadorRow({ superAdmin: true })),
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?email=ilike.${encEmail(targetEmail)}`),
        respond: () => ({ status: 200, body: [] }),
      },
      {
        method: "GET",
        test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?`),
        respond: () => ({ status: 200, body: { users: [] } }),
      },
      {
        method: "POST",
        test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users`,
        respond: () => ({ status: 200, body: { id: authIdNovo, email: targetEmail } }),
      },
      {
        method: "POST",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?on_conflict=email`),
        respond: () => ({ status: 201, body: [linhaNova] }),
      },
      // Banco sem permissão de EXECUTE para service_role (drift visto em HML).
      {
        method: "POST",
        test: (url) => url === `${SUPABASE_URL}/rest/v1/rpc/app_definir_senha_hash`,
        respond: () => ({ status: 403, body: { code: "42501", message: "permission denied for function app_definir_senha_hash" } }),
      },
      {
        method: "DELETE",
        test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users/${authIdNovo}`,
        respond: () => ({ status: 200, body: {} }),
      },
      {
        method: "DELETE",
        test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?id=eq.77`),
        respond: () => ({ status: 204, body: null }),
      },
    ];
    const { fn, calls } = makeFetchMock(routes);
    vi.stubGlobal("fetch", fn);

    const res = makeRes();
    await handler(
      makeReq({ acao: "criar", email: targetEmail, senha: "senha123", nome: "Novo", lojaId: OPERADOR_LOJA, perfil: "Entregador" }),
      res,
    );

    expect(res.statusCode).toBe(500);
    expect(res.json().code).toBe("CREATE_INCONSISTENT");
    expect(calls.some((c) => c.method === "DELETE" && c.url === `${SUPABASE_URL}/auth/v1/admin/users/${authIdNovo}`)).toBe(true);
    expect(calls.some((c) => c.method === "DELETE" && c.url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?id=eq.77`))).toBe(true);
  });
});

describe("gerenciar-usuario-auth (Vercel) — login por usuário (migration 298)", () => {
  it("criar SEM e-mail: gera e-mail interno e grava o usuário", async () => {
    const authId = "auth-uuid-interno";
    const emailInterno = `u${OPERADOR_LOJA}.caixa2@login.pedidoprime.local`;
    const routes = [
      ...rotasOperador(operadorRow({ superAdmin: true })),
      // usuário livre na empresa
      { method: "GET", test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?usuario=ilike.`), respond: () => ({ status: 200, body: [] }) },
      { method: "GET", test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?email=ilike.`), respond: () => ({ status: 200, body: [] }) },
      { method: "GET", test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?`), respond: () => ({ status: 200, body: { users: [] } }) },
      { method: "POST", test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users`, respond: () => ({ status: 200, body: { id: authId, email: emailInterno } }) },
      { method: "POST", test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?on_conflict=email`), respond: (_u, o) => ({ status: 201, body: [{ id: 90, ...JSON.parse(o.body)[0] }] }) },
      { method: "POST", test: (url) => url === `${SUPABASE_URL}/rest/v1/rpc/app_definir_senha_hash`, respond: () => ({ status: 200, body: { ok: true } }) },
      { method: "GET", test: (url) => url === `${SUPABASE_URL}/auth/v1/admin/users/${authId}`, respond: () => ({ status: 200, body: { id: authId, email: emailInterno, banned_until: null } }) },
    ];
    const { fn, calls } = makeFetchMock(routes);
    vi.stubGlobal("fetch", fn);

    const res = makeRes();
    await handler(makeReq({ acao: "criar", email: "", usuario: "caixa2", senha: "senha123", nome: "Caixa 2", lojaId: OPERADOR_LOJA, perfil: "Caixa" }), res);

    expect(res.statusCode).toBe(200);
    const criacao = calls.find((c) => c.method === "POST" && c.url === `${SUPABASE_URL}/auth/v1/admin/users`);
    expect(criacao.body.email).toBe(emailInterno);
    const upsert = calls.find((c) => c.url.includes("on_conflict=email"));
    expect(upsert.body[0].usuario).toBe("CAIXA2");
    expect(upsert.body[0].email).toBe(emailInterno);
  });

  it("recusa usuário que já existe na mesma empresa (409) sem criar login", async () => {
    const routes = [
      ...rotasOperador(operadorRow({ superAdmin: true })),
      { method: "GET", test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?usuario=ilike.`), respond: () => ({ status: 200, body: [{ id: 5, loja_id: OPERADOR_LOJA, super_admin: false, usuario: "Caixa" }] }) },
      { method: "GET", test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?email=ilike.`), respond: () => ({ status: 200, body: [] }) },
      { method: "GET", test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?`), respond: () => ({ status: 200, body: { users: [] } }) },
    ];
    const { fn, calls } = makeFetchMock(routes);
    vi.stubGlobal("fetch", fn);

    const res = makeRes();
    await handler(makeReq({ acao: "criar", email: "novo@lojax.com", usuario: "caixa", senha: "senha123", nome: "Outro", lojaId: OPERADOR_LOJA }), res);

    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe("USUARIO_EM_USO");
    expect(calls.some((c) => c.method === "POST" && c.url === `${SUPABASE_URL}/auth/v1/admin/users`)).toBe(false);
  });

  it("recusa usuário com espaço", async () => {
    const { fn } = makeFetchMock([...rotasOperador(operadorRow({ superAdmin: true }))]);
    vi.stubGlobal("fetch", fn);
    const res = makeRes();
    await handler(makeReq({ acao: "criar", email: "", usuario: "joao silva", senha: "senha123", lojaId: OPERADOR_LOJA }), res);
    expect(res.statusCode).toBe(400);
  });
});

describe("gerenciar-usuario-auth (Vercel) — caixa alta e nome único por loja (migration 300)", () => {
  it("recusa nome completo repetido na mesma loja (409 NOME_EM_USO) sem criar login", async () => {
    const routes = [
      ...rotasOperador(operadorRow({ superAdmin: true })),
      { method: "GET", test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?usuario=ilike.`), respond: () => ({ status: 200, body: [] }) },
      { method: "GET", test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?email=ilike.`), respond: () => ({ status: 200, body: [] }) },
      { method: "GET", test: (url) => url.startsWith(`${SUPABASE_URL}/rest/v1/tab_usuarios?nome=ilike.`), respond: () => ({ status: 200, body: [{ id: 3, loja_id: OPERADOR_LOJA, nome: "Maria Souza" }] }) },
      { method: "GET", test: (url) => url.startsWith(`${SUPABASE_URL}/auth/v1/admin/users?`), respond: () => ({ status: 200, body: { users: [] } }) },
    ];
    const { fn, calls } = makeFetchMock(routes);
    vi.stubGlobal("fetch", fn);
    const res = makeRes();
    await handler(makeReq({ acao: "criar", email: "", usuario: "maria2", senha: "senha123", nome: "maria souza", lojaId: OPERADOR_LOJA }), res);
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe("NOME_EM_USO");
    expect(calls.some((c) => c.method === "POST" && c.url === `${SUPABASE_URL}/auth/v1/admin/users`)).toBe(false);
  });
});

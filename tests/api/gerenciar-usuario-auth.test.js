import {
  afterEach, beforeEach, describe, expect, it, vi,
} from "vitest";
import rotaGerenciarUsuario from "../../api/gerenciar-usuario-auth.js";

const handler = rotaGerenciarUsuario;

// Gate R0H-C5C10D3, fase 5: testes de comportamento da rota Vercel
// /api/gerenciar-usuario-auth, com fetch global simulado (sem HML, sem SQL
// remoto, sem Supabase CLI). Cobre a causa raiz do gate anterior (R0H-C5C10D2):
// usuário que existe só em tab_usuarios, sem auth.users, recebe a redefinição
// de senha pela tela /admin/users.

// ─── Constantes do cenário ──────────────────────────────────────────────────
const URL_SUPABASE = "https://test.supabase.co";
const CHAVE_SERVICO = "test-service-role-key-nao-deve-vazar";
const EMAIL_OPERADOR = "gestor@lojax.com";
const LOJA_DO_OPERADOR = 9;
const LOJA_ALHEIA = 999;

const URL_AUTH_USUARIOS = `${URL_SUPABASE}/auth/v1/admin/users`;
const URL_RPC_SENHA_HASH = `${URL_SUPABASE}/rest/v1/rpc/app_definir_senha_hash`;

// ─── Fábricas de dados ──────────────────────────────────────────────────────
const emailCodificado = (email) => encodeURIComponent(String(email).trim().toLowerCase());

/** Linha de tab_usuarios do operador que chama a rota (gestor da loja ou super admin). */
function linhaDoOperador({ superAdmin = false } = {}) {
  return {
    id: 1,
    email: EMAIL_OPERADOR,
    loja_id: LOJA_DO_OPERADOR,
    ativo: true,
    super_admin: superAdmin,
    ids_acesso: superAdmin ? [] : ["admin"],
    nome: "Gestor Teste",
    perfil: "Gestor",
    cargo_id: null,
    permissoes_acoes: {},
  };
}

/** Linha de tab_usuarios de um usuário-alvo; `campos` sobrescreve qualquer coluna. */
function linhaDoAlvo(id, email, campos = {}) {
  return {
    id,
    email,
    loja_id: LOJA_DO_OPERADOR,
    ativo: true,
    super_admin: false,
    ids_acesso: ["cashier"],
    nome: "Alvo",
    perfil: "Operador",
    cargo_id: null,
    permissoes_acoes: {},
    ...campos,
  };
}

// ─── Montagem de rotas do fetch simulado ────────────────────────────────────
/** Uma rota: método HTTP, predicado sobre a URL e função que produz { status, body }. */
const rota = (method, test, respond) => ({ method, test, respond });
const resposta = (status, body) => () => ({ status, body });
const urlIgual = (esperada) => (url) => url === esperada;
const urlComecaCom = (prefixo) => (url) => url.startsWith(prefixo);

const consultaUsuarioPorEmail = (email) => `${URL_SUPABASE}/rest/v1/tab_usuarios?email=ilike.${emailCodificado(email)}`;
const consultaAuthPorEmail = (email) => `${URL_SUPABASE}/auth/v1/admin/users?email=${emailCodificado(email)}`;
const consultaAuthPaginada = `${URL_SUPABASE}/auth/v1/admin/users?page=1&per_page=200`;

/** Rotas presentes em toda chamada autenticada: identifica o operador e o carrega de tab_usuarios (RBAC). */
function rotasDoOperador(operador) {
  return [
    rota("GET", urlIgual(`${URL_SUPABASE}/auth/v1/user`), resposta(200, { email: EMAIL_OPERADOR })),
    rota("GET", urlComecaCom(consultaUsuarioPorEmail(EMAIL_OPERADOR)), resposta(200, [operador])),
  ];
}

/** Rota que devolve `linhas` ao buscar o usuário por e-mail em tab_usuarios. */
const rotaUsuarioPorEmail = (email, linhas) => rota("GET", urlComecaCom(consultaUsuarioPorEmail(email)), resposta(200, linhas));
/** Rota que devolve `linhas` ao buscar o usuário por id em tab_usuarios. */
const rotaUsuarioPorId = (id, linhas) => rota("GET", urlComecaCom(`${URL_SUPABASE}/rest/v1/tab_usuarios?id=eq.${id}&`), resposta(200, linhas));
/** Rota da busca no Auth (qualquer listagem de admin/users) com os `usuarios` informados. */
const rotaAuthComUsuarios = (usuarios) => rota("GET", urlComecaCom(`${URL_SUPABASE}/auth/v1/admin/users?`), resposta(200, { users: usuarios }));

/** Rotas de "usuário inexistente no Auth": filtro por e-mail e listagem paginada, ambas vazias. */
const rotasAuthSemUsuario = (email) => [
  rota("GET", urlComecaCom(consultaAuthPorEmail(email)), resposta(200, { users: [] })),
  rota("GET", urlComecaCom(consultaAuthPaginada), resposta(200, { users: [] })),
];

const rotaCriarNoAuth = (corpoResposta) => rota("POST", urlIgual(URL_AUTH_USUARIOS), resposta(200, corpoResposta));
const rotaAtualizarTabUsuarios = (id, linhas) => rota("PATCH", urlComecaCom(`${URL_SUPABASE}/rest/v1/tab_usuarios?id=eq.${id}`), resposta(200, linhas));
const rotaGravarHashLegado = () => rota("POST", urlIgual(URL_RPC_SENHA_HASH), resposta(200, { ok: true }));
const rotaReleituraDoAuth = (idAuth, corpo) => rota("GET", urlIgual(`${URL_AUTH_USUARIOS}/${idAuth}`), resposta(200, corpo));

/**
 * fetch simulado: registra cada chamada em `chamadas` e responde pela primeira
 * rota que casar método e URL. Chamada sem rota derruba o teste.
 */
function criarFetchSimulado(rotas) {
  const chamadas = [];
  const fetchFalso = vi.fn(async (urlChamada, opcoes = {}) => {
    const metodo = (opcoes.method || "GET").toUpperCase();
    const url = String(urlChamada);
    chamadas.push({ url, method: metodo, body: opcoes.body ? JSON.parse(opcoes.body) : undefined });

    let rotaEncontrada = rotas.find((candidata) => candidata.method === metodo && candidata.test(url));
    // Conferência de nome repetido na loja (migration 300): sem rota própria
    // no teste, ninguém tem o mesmo nome.
    if (!rotaEncontrada && metodo === "GET" && url.includes("/rest/v1/tab_usuarios?nome=ilike.")) {
      rotaEncontrada = { respond: resposta(200, []) };
    }
    if (!rotaEncontrada) {
      throw new Error(`Unmocked fetch chamado no teste: ${metodo} ${url}`);
    }

    const { status = 200, body = {} } = rotaEncontrada.respond(url, opcoes);
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      text: async () => JSON.stringify(body),
      headers: { get: () => "application/json" },
    };
  });
  return { fetchFalso, chamadas };
}

// ─── Requisição, resposta e execução ────────────────────────────────────────
function criarRequisicao(corpo) {
  return {
    method: "POST",
    headers: { authorization: "Bearer fake-jwt-do-operador" },
    body: corpo,
  };
}

function criarResposta() {
  return {
    statusCode: 200,
    _headers: {},
    body: null,
    setHeader(nome, valor) {
      this._headers[nome] = valor;
    },
    end(conteudo) {
      this.body = conteudo;
    },
    json() {
      return JSON.parse(this.body);
    },
  };
}

/** Instala o fetch simulado, chama o handler com `corpo` e devolve resposta + chamadas registradas. */
async function executar(corpo, rotas) {
  const { fetchFalso, chamadas } = criarFetchSimulado(rotas);
  vi.stubGlobal("fetch", fetchFalso);
  const res = criarResposta();
  await handler(criarRequisicao(corpo), res);
  return { res, chamadas, fetchFalso };
}

const esperarStatus = (resposta, statusEsperado) => expect(resposta.statusCode).toBe(statusEsperado);

const lerCodigoFonteDaRota = async () => {
  const { readFileSync } = await import("node:fs");
  return readFileSync(new URL("../../api/gerenciar-usuario-auth.js", import.meta.url), "utf8");
};

beforeEach(() => {
  process.env.SUPABASE_URL = URL_SUPABASE;
  process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_SERVICO;
  delete process.env["VITE_SUPABASE_URL"];
  delete process.env["VITE_SUPABASE_ANON_KEY"];
  delete process.env["SUPABASE_ANON_KEY"];
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ─── Atualizar senha: com e sem conta em auth.users ─────────────────────────
describe("gerenciar-usuario-auth (Vercel): atualizar usuário que existe só em tab_usuarios, sem auth.users", () => {
  it("fase 5 nº 1: pede a CRIAÇÃO em auth.users quando o usuário só existe em tab_usuarios", async () => {
    const emailAlvo = "cozinha.hamburgueria@demo.com";
    const idAuthCriado = "auth-uuid-novo";
    const linhaAntes = linhaDoAlvo(25, emailAlvo, { ids_acesso: ["kitchen"], nome: "Cozinha Burger Station" });

    const rotas = [
      ...rotasDoOperador(linhaDoOperador()),
      // 1) SELECT do usuário alvo (RBAC + dados atuais)
      rotaUsuarioPorEmail(emailAlvo, [linhaAntes]),
      // 2 e 3) encontrarAuthPorEmail: filtro direto e fallback paginado, ambos vazios (não existe em auth.users)
      ...rotasAuthSemUsuario(emailAlvo),
      // 4) CRIAÇÃO em auth.users: é o que prova a correção da causa raiz
      rotaCriarNoAuth({ id: idAuthCriado, email: emailAlvo, email_confirmed_at: new Date().toISOString() }),
      // 5) atualização do perfil em tab_usuarios (mantém loja_id e ids_acesso)
      rotaAtualizarTabUsuarios(25, [{ ...linhaAntes, nome: "Cozinha Burger Station" }]),
      // 6) hash legado (compatibilidade) via RPC, nunca em texto claro
      rotaGravarHashLegado(),
      // 7) confirmação pós-gravação: releitura do Auth (sem app_validar_login)
      rotaReleituraDoAuth(idAuthCriado, { id: idAuthCriado, email: emailAlvo, banned_until: null }),
    ];

    const { res, chamadas } = await executar(
      {
        acao: "atualizar",
        email: emailAlvo,
        emailAnterior: emailAlvo,
        senha: "novaSenha123",
        nome: "Cozinha Burger Station",
        lojaId: LOJA_DO_OPERADOR,
        idsAcesso: ["kitchen"],
      },
      rotas,
    );

    esperarStatus(res, 200);
    expect(res.json().ok === true).toBe(true);

    // A criação em auth.users foi realmente solicitada.
    const chamadaDeCriacao = chamadas.find((chamada) => chamada.method === "POST" && chamada.url === URL_AUTH_USUARIOS);
    expect(chamadaDeCriacao).toBeTruthy();
    expect(chamadaDeCriacao.body.email).toBe(emailAlvo);
    expect(chamadaDeCriacao.body.password).toBe("novaSenha123"); // senha como digitada (migration 301)

    // Compatibilidade legada: hash gravado pela RPC existente.
    expect(chamadas.some((chamada) => chamada.url === URL_RPC_SENHA_HASH)).toBe(true);

    // app_validar_login nunca serve de prova de sucesso no modo Supabase.
    expect(chamadas.some((chamada) => chamada.url.includes("app_validar_login"))).toBe(false);
  });

  it("fase 5 nº 2: usuário que JÁ existe em auth.users recebe UPDATE de senha, sem duplicar a conta", async () => {
    const emailAlvo = "ja.existe@demo.com";
    const idAuthExistente = "auth-uuid-existente";
    const linhaAntes = linhaDoAlvo(30, emailAlvo, { nome: "Caixa Teste" });

    const rotas = [
      ...rotasDoOperador(linhaDoOperador()),
      rotaUsuarioPorEmail(emailAlvo, [linhaAntes]),
      rota("GET", urlComecaCom(consultaAuthPorEmail(emailAlvo)), resposta(200, {
        users: [{ id: idAuthExistente, email: emailAlvo, user_metadata: {} }],
      })),
      rota("PUT", urlIgual(`${URL_AUTH_USUARIOS}/${idAuthExistente}`), resposta(200, { id: idAuthExistente, email: emailAlvo })),
      rotaAtualizarTabUsuarios(30, [linhaAntes]),
      rotaGravarHashLegado(),
      rotaReleituraDoAuth(idAuthExistente, { id: idAuthExistente, email: emailAlvo, banned_until: null }),
    ];

    const { res, chamadas } = await executar(
      { acao: "atualizar", email: emailAlvo, emailAnterior: emailAlvo, senha: "outraSenha456" },
      rotas,
    );

    esperarStatus(res, 200);
    expect(res.json().ok === true).toBe(true);

    // Vai PUT (atualização) e nunca POST de criação: a conta não é duplicada.
    expect(chamadas.some((chamada) => chamada.method === "PUT" && chamada.url === `${URL_AUTH_USUARIOS}/${idAuthExistente}`)).toBe(true);
    expect(chamadas.some((chamada) => chamada.method === "POST" && chamada.url === URL_AUTH_USUARIOS)).toBe(false);
  });
});

describe("gerenciar-usuario-auth (Vercel): nenhum segredo na resposta", () => {
  it("fase 5 nº 4, 5 e 6: a resposta não contém senha, senha_hash nem a service role key", async () => {
    const emailAlvo = "sem.segredo@demo.com";
    const idAuth = "auth-uuid-x";
    const linhaComHash = linhaDoAlvo(40, emailAlvo, {
      nome: "X",
      // Mesmo que o banco devolvesse as colunas por engano, semSegredo() precisa removê-las.
      senha_hash: "$2a$10$naoDeveVazar",
      senha: null,
    });

    const rotas = [
      ...rotasDoOperador(linhaDoOperador()),
      rotaUsuarioPorEmail(emailAlvo, [linhaComHash]),
      ...rotasAuthSemUsuario(emailAlvo),
      rotaCriarNoAuth({ id: idAuth, email: emailAlvo }),
      rotaAtualizarTabUsuarios(40, [linhaComHash]),
      rotaGravarHashLegado(),
      rotaReleituraDoAuth(idAuth, { id: idAuth, email: emailAlvo, banned_until: null }),
    ];

    const { res } = await executar(
      { acao: "atualizar", email: emailAlvo, emailAnterior: emailAlvo, senha: "abc12345" },
      rotas,
    );

    esperarStatus(res, 200);
    const textoDaResposta = res.body;
    expect(textoDaResposta).not.toMatch(/senha_hash/i);
    expect(textoDaResposta).not.toMatch(/"senha"/i);
    expect(textoDaResposta.includes(CHAVE_SERVICO)).toBe(false);
    expect(textoDaResposta.toLowerCase()).not.toContain("service_role");
  });
});

describe("gerenciar-usuario-auth (Vercel): RBAC entre empresas fecha por padrão", () => {
  it("fase 5 nº 7 e 8: gestor da loja X NÃO consegue alterar usuário da loja Y", async () => {
    const emailAlvo = "usuario.lojay@demo.com";
    const linhaLojaY = linhaDoAlvo(50, emailAlvo, { loja_id: LOJA_ALHEIA, nome: "Y" });
    const rotas = [
      ...rotasDoOperador(linhaDoOperador({ superAdmin: false })),
      rotaUsuarioPorEmail(emailAlvo, [linhaLojaY]),
    ];

    const { res, chamadas } = await executar(
      { acao: "atualizar", email: emailAlvo, emailAnterior: emailAlvo, senha: "tentativa123" },
      rotas,
    );

    esperarStatus(res, 403);
    expect(res.json().ok).toBeFalsy();
    // Falha fechada: nenhuma escrita em Auth ou em tab_usuarios foi tentada.
    expect(chamadas.some((chamada) => chamada.method === "POST" || chamada.method === "PUT" || chamada.method === "PATCH")).toBe(false);
  });

  it("fase 5 nº 9: super_admin consegue alterar usuário de QUALQUER loja", async () => {
    const emailAlvo = "usuario.lojaz@demo.com";
    const idAuth = "auth-uuid-super";
    const linhaLojaZ = linhaDoAlvo(60, emailAlvo, { loja_id: 777, nome: "Z" });
    const rotas = [
      ...rotasDoOperador(linhaDoOperador({ superAdmin: true })),
      rotaUsuarioPorEmail(emailAlvo, [linhaLojaZ]),
      ...rotasAuthSemUsuario(emailAlvo),
      rotaCriarNoAuth({ id: idAuth, email: emailAlvo }),
      rotaAtualizarTabUsuarios(60, [linhaLojaZ]),
      rotaGravarHashLegado(),
      rotaReleituraDoAuth(idAuth, { id: idAuth, email: emailAlvo, banned_until: null }),
    ];

    const { res } = await executar(
      { acao: "atualizar", email: emailAlvo, emailAnterior: emailAlvo, senha: "superSenha123" },
      rotas,
    );

    esperarStatus(res, 200);
    expect(res.json().ok === true).toBe(true);
  });
});

describe("gerenciar-usuario-auth (Vercel): fase 2, a verificação de sucesso não usa app_validar_login", () => {
  it("fase 5 nº 10: o texto-fonte da rota não chama mais rpc/app_validar_login", async () => {
    const codigoFonte = await lerCodigoFonteDaRota();
    expect(codigoFonte).not.toMatch(/rest\/v1\/rpc\/app_validar_login/);
    expect(codigoFonte).not.toMatch(/function credencialValida/);
    // A nova confirmação relê o Auth pela Admin API.
    expect(codigoFonte).toMatch(/async function conferirProvisionamentoNoAuth/);
    expect(codigoFonte).toMatch(/admin\/users\/\$\{idAuth\}/);
  });

  it("fase 5 nº 10 (comportamento): se a releitura do Auth falha, a operação falha com PASSWORD_INCONSISTENT, sem autenticar com a service role", async () => {
    const emailAlvo = "confirmacao.falha@demo.com";
    const idAuth = "auth-uuid-falha";
    const linhaAntes = linhaDoAlvo(70, emailAlvo, { nome: "F" });
    const rotas = [
      ...rotasDoOperador(linhaDoOperador()),
      rotaUsuarioPorEmail(emailAlvo, [linhaAntes]),
      ...rotasAuthSemUsuario(emailAlvo),
      rotaCriarNoAuth({ id: idAuth, email: emailAlvo }),
      rotaAtualizarTabUsuarios(70, [linhaAntes]),
      rotaGravarHashLegado(),
      // A releitura pós-gravação falha (e-mail divergente) e a operação fecha por padrão.
      rotaReleituraDoAuth(idAuth, { id: idAuth, email: "outro@email.com", banned_until: null }),
    ];

    const { res, chamadas } = await executar(
      { acao: "atualizar", email: emailAlvo, emailAnterior: emailAlvo, senha: "senhaQualquer1" },
      rotas,
    );

    esperarStatus(res, 500);
    expect(res.json().code).toBe("PASSWORD_INCONSISTENT");
    // Nenhuma chamada tentou autenticar (password grant) com a service role.
    expect(chamadas.some((chamada) => chamada.url.includes("/token?grant_type=password"))).toBe(false);
  });
});

describe("gerenciar-usuario-auth (Vercel): fase 5 nº 11, hash legado só no servidor", () => {
  it("definirSenhaHash grava pela RPC (crypt/gen_salt no Postgres), sem bcrypt nem hash local em JS", async () => {
    const codigoFonte = await lerCodigoFonteDaRota();
    expect(codigoFonte).toMatch(/rpc\/app_definir_senha_hash/);
    expect(codigoFonte).not.toMatch(/require\(['"]bcrypt/);
    expect(codigoFonte).not.toMatch(/from ['"]bcrypt/);
    expect(codigoFonte).not.toMatch(/crypto\.createHash/);
  });
});

// ─── Gate REL-02C-SUPA-ISO-D: sem URL fixa de produção como reserva ─────────
describe("gerenciar-usuario-auth (Vercel): falha fechada sem configuração", () => {
  const pedidoDeCriacao = { acao: "criar", email: "novo@demo.com", senha: "senha123", lojaId: LOJA_DO_OPERADOR };

  it("sem URL e sem chave de serviço: não chama fetch e responde 503 sem expor detalhes internos", async () => {
    delete process.env["SUPABASE_URL"];
    delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
    const fetchFalso = vi.fn();
    vi.stubGlobal("fetch", fetchFalso);

    const res = criarResposta();
    await handler(criarRequisicao(pedidoDeCriacao), res);

    expect(fetchFalso).not.toHaveBeenCalled();
    esperarStatus(res, 503);
    expect(res.json().error).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY|rwnzggjxhxnfrhstbxkm|https?:\/\//i);
  });

  it("com URL mas sem chave de serviço: não chama fetch", async () => {
    process.env.SUPABASE_URL = URL_SUPABASE;
    delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
    const fetchFalso = vi.fn();
    vi.stubGlobal("fetch", fetchFalso);

    const res = criarResposta();
    await handler(criarRequisicao(pedidoDeCriacao), res);

    expect(fetchFalso).not.toHaveBeenCalled();
    esperarStatus(res, 503);
  });
});

describe("gerenciar-usuario-auth (Vercel): SUPABASE_URL tem precedência sobre VITE_SUPABASE_URL", () => {
  it("usa SUPABASE_URL (e não VITE_SUPABASE_URL) em todas as chamadas da operação normal", async () => {
    process.env.SUPABASE_URL = URL_SUPABASE;
    process.env.VITE_SUPABASE_URL = "https://vite-nao-deve-ser-usada.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE_SERVICO;

    const rotas = [
      ...rotasDoOperador(linhaDoOperador()),
      // A ação "perfil" com usuarioId resolve o alvo por id (restSelectUsuarioPorId)
      // antes de checar RBAC/404. Sem esta rota o fetch real "vazaria" e o handler
      // registraria o erro (console.error) ao cair no catch.
      rota("GET", urlComecaCom(`${URL_SUPABASE}/rest/v1/tab_usuarios?id=eq.999`), resposta(200, [])),
    ];

    // Usuário inexistente (999): o esperado é 404; o que importa aqui é a URL
    // usada em todas as chamadas disparadas.
    const { res, chamadas } = await executar({ acao: "perfil", usuarioId: 999 }, rotas);

    esperarStatus(res, 404);
    expect(res.json().error).toMatch(/não encontrado/i);
    expect(chamadas.length).toBeGreaterThan(0);
    expect(chamadas.every((chamada) => chamada.url.startsWith(URL_SUPABASE))).toBe(true);
    expect(chamadas.some((chamada) => chamada.url.includes("vite-nao-deve-ser-usada"))).toBe(false);

    delete process.env["VITE_SUPABASE_URL"];
  });
});

describe("gerenciar-usuario-auth (Vercel): sem referência ao projeto fixo de produção", () => {
  it("o código-fonte da rota não contém a URL/ref fixa de produção", async () => {
    const codigoFonte = await lerCodigoFonteDaRota();
    expect(codigoFonte).not.toMatch(/rwnzggjxhxnfrhstbxkm/);
  });
});

// ─── Operador de loja não alcança contas de fora ────────────────────────────
describe("gerenciar-usuario-auth (Vercel): operador de loja não alcança conta de fora", () => {
  const EMAIL_ALVO = "alvo@demo.com";
  const ID_ALVO = 80;
  const linhaDaLoja = (campos) => linhaDoAlvo(ID_ALVO, EMAIL_ALVO, campos);

  /** Executa a ação e devolve a resposta junto das chamadas que escrevem (qualquer método diferente de GET). */
  async function chamar(corpo, rotasExtras, { superAdmin = false } = {}) {
    const { res, chamadas } = await executar(corpo, [...rotasDoOperador(linhaDoOperador({ superAdmin })), ...rotasExtras]);
    return { res, escritas: chamadas.filter((chamada) => chamada.method !== "GET") };
  }

  function esperarRecusa({ res, escritas }) {
    esperarStatus(res, 403);
    expect(res.json().error).toMatch(/^Só é possível/);
    expect(escritas).toEqual([]);
  }

  it("não move um usuário para outra empresa", async () => {
    esperarRecusa(await chamar(
      { acao: "perfil", usuarioId: ID_ALVO, lojaId: LOJA_ALHEIA },
      [rotaUsuarioPorId(ID_ALVO, [linhaDaLoja()])],
    ));
  });

  it("não altera o administrador geral, nem quando cadastrado na mesma empresa", async () => {
    esperarRecusa(await chamar(
      { acao: "perfil", usuarioId: ID_ALVO, senha: "tentativa123" },
      [rotaUsuarioPorId(ID_ALVO, [linhaDaLoja({ super_admin: true })])],
    ));
  });

  it("não exclui o administrador geral", async () => {
    esperarRecusa(await chamar(
      { acao: "excluir", email: EMAIL_ALVO },
      [rotaUsuarioPorEmail(EMAIL_ALVO, [linhaDaLoja({ super_admin: true })])],
    ));
  });

  it("não regrava o acesso de outra empresa pelo cadastro de usuário", async () => {
    esperarRecusa(await chamar(
      { acao: "criar", email: EMAIL_ALVO, senha: "tentativa123", lojaId: LOJA_DO_OPERADOR },
      [rotaUsuarioPorEmail(EMAIL_ALVO, [linhaDaLoja({ loja_id: LOJA_ALHEIA })])],
    ));
  });

  it("não assume um acesso que existe no Auth mas não tem cadastro no sistema", async () => {
    esperarRecusa(await chamar(
      { acao: "criar", email: "orfao@demo.com", senha: "tentativa123", lojaId: LOJA_DO_OPERADOR },
      [rotaUsuarioPorEmail("orfao@demo.com", []), rotaAuthComUsuarios([{ id: "auth-orfao", email: "orfao@demo.com" }])],
    ));
  });

  it("não troca a senha da vítima usando um e-mail anterior que não existe", async () => {
    esperarRecusa(await chamar(
      { acao: "atualizar", email: "vitima@demo.com", emailAnterior: "nao.existe@demo.com", senha: "tentativa123" },
      [
        rotaUsuarioPorEmail("nao.existe@demo.com", []),
        rotaUsuarioPorEmail("vitima@demo.com", [linhaDaLoja({ email: "vitima@demo.com", loja_id: LOJA_ALHEIA })]),
        rotaAuthComUsuarios([]),
      ],
    ));
  });

  it("não aponta um usuário próprio para o e-mail de outra empresa", async () => {
    esperarRecusa(await chamar(
      { acao: "perfil", usuarioId: ID_ALVO, email: "vitima@demo.com", senha: "tentativa123" },
      [
        rotaUsuarioPorId(ID_ALVO, [linhaDaLoja()]),
        rotaUsuarioPorEmail("vitima@demo.com", [linhaDoAlvo(81, "vitima@demo.com", { loja_id: LOJA_ALHEIA })]),
      ],
    ));
  });

  it.each(["%@demo.com", "al*@demo.com", "al\\vo@demo.com"])("recusa curinga no e-mail: %s", async (email) => {
    const { res, escritas } = await chamar({ acao: "excluir", email }, []);
    esperarStatus(res, 400);
    expect(escritas).toEqual([]);
  });

  it("não confunde e-mails parecidos: o '_' não casa com outra letra", async () => {
    const { res, escritas } = await chamar(
      { acao: "excluir", email: "a_vo@demo.com" },
      [rotaUsuarioPorEmail("a_vo@demo.com", [linhaDaLoja({ email: EMAIL_ALVO })]), rotaAuthComUsuarios([])],
      { superAdmin: true },
    );
    esperarStatus(res, 200);
    expect(escritas).toEqual([]);
  });

  it("exclui pelo id o usuário da própria empresa", async () => {
    const { res, escritas } = await chamar(
      { acao: "excluir", email: EMAIL_ALVO },
      [
        rotaUsuarioPorEmail(EMAIL_ALVO, [linhaDaLoja()]),
        rotaAuthComUsuarios([]),
        rota("DELETE", urlIgual(`${URL_SUPABASE}/rest/v1/tab_usuarios?id=eq.${ID_ALVO}`), resposta(204, null)),
      ],
    );
    esperarStatus(res, 200);
    expect(escritas.map((chamada) => chamada.method)).toEqual(["DELETE"]);
  });
});

describe("gerenciar-usuario-auth (Vercel): criar desfaz tudo quando a senha protegida falha", () => {
  it("apaga o login E a linha de tab_usuarios criados agora, sem deixar o e-mail travado", async () => {
    const emailAlvo = "novo.entregador@lojax.com";
    const idAuthNovo = "auth-uuid-rollback";
    const linhaNova = linhaDoAlvo(77, emailAlvo, { ids_acesso: [], nome: "Novo", perfil: "Entregador" });
    const rotas = [
      ...rotasDoOperador(linhaDoOperador({ superAdmin: true })),
      rotaUsuarioPorEmail(emailAlvo, []),
      rotaAuthComUsuarios([]),
      rotaCriarNoAuth({ id: idAuthNovo, email: emailAlvo }),
      rota("POST", urlComecaCom(`${URL_SUPABASE}/rest/v1/tab_usuarios?on_conflict=email`), resposta(201, [linhaNova])),
      // Banco sem permissão de EXECUTE para service_role (divergência vista em HML).
      rota("POST", urlIgual(URL_RPC_SENHA_HASH), resposta(403, { code: "42501", message: "permission denied for function app_definir_senha_hash" })),
      rota("DELETE", urlIgual(`${URL_AUTH_USUARIOS}/${idAuthNovo}`), resposta(200, {})),
      rota("DELETE", urlComecaCom(`${URL_SUPABASE}/rest/v1/tab_usuarios?id=eq.77`), resposta(204, null)),
    ];

    const { res, chamadas } = await executar(
      { acao: "criar", email: emailAlvo, senha: "senha123", nome: "Novo", lojaId: LOJA_DO_OPERADOR, perfil: "Entregador" },
      rotas,
    );

    esperarStatus(res, 500);
    expect(res.json().code).toBe("CREATE_INCONSISTENT");
    expect(chamadas.some((chamada) => chamada.method === "DELETE" && chamada.url === `${URL_AUTH_USUARIOS}/${idAuthNovo}`)).toBe(true);
    expect(chamadas.some((chamada) => chamada.method === "DELETE" && chamada.url.startsWith(`${URL_SUPABASE}/rest/v1/tab_usuarios?id=eq.77`))).toBe(true);
  });
});

// ─── Login por usuário (migration 298) e nome único (migration 300) ─────────
describe("gerenciar-usuario-auth (Vercel): login por usuário (migration 298)", () => {
  const consultaPorUsuario = `${URL_SUPABASE}/rest/v1/tab_usuarios?usuario=ilike.`;
  const consultaPorEmail = `${URL_SUPABASE}/rest/v1/tab_usuarios?email=ilike.`;

  it("criar SEM e-mail gera um e-mail interno e grava o usuário", async () => {
    const idAuth = "auth-uuid-interno";
    const emailInterno = `u${LOJA_DO_OPERADOR}.caixa2@login.pedidoprime.local`;
    const rotas = [
      ...rotasDoOperador(linhaDoOperador({ superAdmin: true })),
      // nome de usuário livre na empresa
      rota("GET", urlComecaCom(consultaPorUsuario), resposta(200, [])),
      rota("GET", urlComecaCom(consultaPorEmail), resposta(200, [])),
      rotaAuthComUsuarios([]),
      rotaCriarNoAuth({ id: idAuth, email: emailInterno }),
      rota("POST", urlComecaCom(`${URL_SUPABASE}/rest/v1/tab_usuarios?on_conflict=email`), (_url, opcoes) => ({
        status: 201,
        body: [{ id: 90, ...JSON.parse(opcoes.body)[0] }],
      })),
      rotaGravarHashLegado(),
      rotaReleituraDoAuth(idAuth, { id: idAuth, email: emailInterno, banned_until: null }),
    ];

    const { res, chamadas } = await executar(
      { acao: "criar", email: "", usuario: "caixa2", senha: "senha123", nome: "Caixa 2", lojaId: LOJA_DO_OPERADOR, perfil: "Caixa" },
      rotas,
    );

    esperarStatus(res, 200);
    const criacaoNoAuth = chamadas.find((chamada) => chamada.method === "POST" && chamada.url === URL_AUTH_USUARIOS);
    expect(criacaoNoAuth.body.email).toBe(emailInterno);
    const gravacaoDoUsuario = chamadas.find((chamada) => chamada.url.includes("on_conflict=email"));
    expect(gravacaoDoUsuario.body[0].usuario).toBe("caixa2");
    expect(gravacaoDoUsuario.body[0].email).toBe(emailInterno);
  });

  it("recusa (409) um usuário que já existe na mesma empresa, sem criar login", async () => {
    const rotas = [
      ...rotasDoOperador(linhaDoOperador({ superAdmin: true })),
      rota("GET", urlComecaCom(consultaPorUsuario), resposta(200, [{ id: 5, loja_id: LOJA_DO_OPERADOR, super_admin: false, usuario: "Caixa" }])),
      rota("GET", urlComecaCom(consultaPorEmail), resposta(200, [])),
      rotaAuthComUsuarios([]),
    ];

    const { res, chamadas } = await executar(
      { acao: "criar", email: "novo@lojax.com", usuario: "caixa", senha: "senha123", nome: "Outro", lojaId: LOJA_DO_OPERADOR },
      rotas,
    );

    esperarStatus(res, 409);
    expect(res.json().code).toBe("USUARIO_EM_USO");
    expect(chamadas.some((chamada) => chamada.method === "POST" && chamada.url === URL_AUTH_USUARIOS)).toBe(false);
  });

  it("recusa usuário que contém espaço", async () => {
    const { res } = await executar(
      { acao: "criar", email: "", usuario: "joao silva", senha: "senha123", lojaId: LOJA_DO_OPERADOR },
      rotasDoOperador(linhaDoOperador({ superAdmin: true })),
    );
    esperarStatus(res, 400);
  });
});

describe("gerenciar-usuario-auth (Vercel): nome único por loja (migration 300)", () => {
  it("recusa (409 NOME_EM_USO) nome completo repetido na mesma loja, sem criar login", async () => {
    const rotas = [
      ...rotasDoOperador(linhaDoOperador({ superAdmin: true })),
      rota("GET", urlComecaCom(`${URL_SUPABASE}/rest/v1/tab_usuarios?usuario=ilike.`), resposta(200, [])),
      rota("GET", urlComecaCom(`${URL_SUPABASE}/rest/v1/tab_usuarios?email=ilike.`), resposta(200, [])),
      rota("GET", urlComecaCom(`${URL_SUPABASE}/rest/v1/tab_usuarios?nome=ilike.`), resposta(200, [{ id: 3, loja_id: LOJA_DO_OPERADOR, nome: "Maria Souza" }])),
      rotaAuthComUsuarios([]),
    ];

    const { res, chamadas } = await executar(
      { acao: "criar", email: "", usuario: "maria2", senha: "senha123", nome: "maria souza", lojaId: LOJA_DO_OPERADOR },
      rotas,
    );

    esperarStatus(res, 409);
    expect(res.json().code).toBe("NOME_EM_USO");
    expect(chamadas.some((chamada) => chamada.method === "POST" && chamada.url === URL_AUTH_USUARIOS)).toBe(false);
  });
});

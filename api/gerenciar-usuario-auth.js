// ════════════════════════════════════════════════════════════
//  Vercel Serverless Function: /api/gerenciar-usuario-auth
//  Cria / atualiza / exclui usuários no Supabase Auth (auth.users)
//  E na tabela tab_usuarios — para o login (AUTH_MODE=supabase) e o
//  cadastro no Admin ficarem consistentes com o banco real.
//
//  A SERVICE ROLE KEY fica SÓ no servidor (env na Vercel), nunca no front.
//  Vercel → Settings → Environment Variables →
//    SUPABASE_SERVICE_ROLE_KEY = <service_role do projeto>
//  (Production + Preview) → Redeploy.
//
//  Segurança: exige JWT válido + usuário ativo com acesso "admin"
//  (ou super_admin). Operador de loja só gerencia a própria loja.
// ════════════════════════════════════════════════════════════

const SENHA_MIN = 6;

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function supabaseUrl() {
  return process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
}

function anonKey() {
  return process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
}

function serviceKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

async function authAdmin(path, { method = "GET", body } = {}) {
  const key = serviceKey();
  const url = `${supabaseUrl()}/auth/v1${path}`;
  const headers = {
    apikey: key,
    authorization: `Bearer ${key}`,
    "content-type": "application/json",
  };
  const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await r.json(); } catch { /* vazio (ex.: DELETE) */ }
  if (!r.ok) {
    const msg = data?.msg || data?.error_description || data?.message || data?.error || `Auth Admin HTTP ${r.status}`;
    const err = new Error(msg);
    err.status = r.status;
    throw err;
  }
  return data;
}

async function rest(path, { method = "GET", body, prefer } = {}) {
  const key = serviceKey();
  const headers = {
    apikey: key,
    authorization: `Bearer ${key}`,
    accept: "application/json",
    "content-type": "application/json",
  };
  if (prefer) headers.prefer = prefer;
  const r = await fetch(`${supabaseUrl()}/rest/v1${path}`, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await r.text();
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (!r.ok) {
    const msg = data?.message || data?.error || data?.hint || `REST HTTP ${r.status}`;
    const err = new Error(msg);
    err.status = r.status;
    throw err;
  }
  return data;
}

function filtroEmail(email) {
  // ilike sem wildcard = match case-insensitive (e-mails legados com casing misto).
  return `email=ilike.${encodeURIComponent(String(email || "").trim().toLowerCase())}`;
}

// Fase 7.2.2 (§10): allowlist de colunas seguras. NUNCA inclui senha nem
// senha_hash — evita que `select=*` devolva a credencial pós-migration 112.
const COLS_USUARIO_SEGURAS =
  "id,email,usuario,loja_id,ativo,super_admin,ids_acesso,nome,perfil,cargo_id,permissoes_acoes";

// Login por usuário (migration 298): nome de acesso único POR EMPRESA.
const USUARIO_RE = /^[A-Za-z0-9._+-]{2,40}$/;
// Domínio do e-mail INTERNO gerado quando o cadastro vem sem e-mail.
const DOMINIO_EMAIL_INTERNO = "login.pedidoprime.local";

// Usuário como digitado (maiúsculas e minúsculas, migration 301); a
// comparação de repetidos e o login não diferenciam maiúsculas.
function normalizarUsuario(valor) {
  return String(valor ?? "").trim();
}

function validarUsuario(usuario) {
  if (!usuario) return "Informe o usuário de acesso.";
  if (!USUARIO_RE.test(usuario)) {
    return "Usuário deve ter de 2 a 40 caracteres: letras, números, ponto, hífen ou sublinhado (sem espaços).";
  }
  return null;
}

// Devolve a recusa (texto) se o usuário já existe na empresa — ou se é o nome de
// acesso de um administrador geral (que entra por qualquer empresa) —, senão null.
async function recusaUsuarioEmUso(usuario, lojaId, ignorarId = null) {
  const alvo = usuario.toLowerCase();
  const rows = await rest(
    `/tab_usuarios?usuario=ilike.${encodeURIComponent(alvo)}&select=id,loja_id,super_admin,usuario`,
  );
  const iguais = (Array.isArray(rows) ? rows : [])
    .filter((r) => String(r?.usuario || "").toLowerCase() === alvo)
    .filter((r) => ignorarId == null || String(r.id) !== String(ignorarId));
  if (iguais.some((r) => r.super_admin)) return "Este usuário é reservado. Escolha outro nome de acesso.";
  const loja = lojaId == null || lojaId === "" ? null : String(lojaId);
  if (iguais.some((r) => (r.loja_id == null ? null : String(r.loja_id)) === loja)) {
    return "Este usuário já existe nesta empresa. Escolha outro nome de acesso.";
  }
  return null;
}

// Nome completo único por loja (migration 300). Devolve a recusa ou null.
async function recusaNomeEmUso(nome, lojaId, ignorarId = null) {
  const alvo = String(nome || "").trim().toLowerCase();
  if (!alvo) return null;
  const rows = await rest(`/tab_usuarios?nome=ilike.${encodeURIComponent(alvo)}&select=id,loja_id,nome`);
  const loja = lojaId == null || lojaId === "" ? null : String(lojaId);
  const repetido = (Array.isArray(rows) ? rows : [])
    .filter((r) => String(r?.nome || "").trim().toLowerCase() === alvo)
    .filter((r) => ignorarId == null || String(r.id) !== String(ignorarId))
    .some((r) => (r.loja_id == null ? null : String(r.loja_id)) === loja);
  return repetido ? "Já existe um usuário com este nome nesta loja." : null;
}

// E-mail interno (invisível) para quem é cadastrado só com usuário.
async function gerarEmailInterno(usuario, lojaId) {
  const base = `u${lojaId ?? 0}.${usuario.toLowerCase().replace(/[^a-z0-9._-]/g, "")}`;
  for (let n = 1; n <= 50; n += 1) {
    const email = `${n === 1 ? base : `${base}${n}`}@${DOMINIO_EMAIL_INTERNO}`;
    const linha = await restSelectUsuarioPorEmail(email);
    if (!linha && !(await encontrarAuthPorEmail(email))) return email;
  }
  throw new Error("Não foi possível gerar o acesso interno do usuário.");
}

// Fase 7.2.2 (§26): remove qualquer chave sensível de um payload de resposta.
const CHAVES_SEGREDO = ["senha", "password", "senha_hash", "password_hash", "secret", "token"];
function semSegredo(valor) {
  if (Array.isArray(valor)) return valor.map(semSegredo);
  if (valor && typeof valor === "object") {
    const out = {};
    for (const [k, v] of Object.entries(valor)) {
      if (CHAVES_SEGREDO.includes(String(k).toLowerCase())) continue;
      out[k] = semSegredo(v);
    }
    return out;
  }
  return valor;
}

// No `ilike`, `_` também é curinga: a linha só vale se o e-mail for exatamente o pedido.
async function restSelectUsuarioPorEmail(email) {
  const alvo = String(email || "").trim().toLowerCase();
  if (!alvo) return null;
  const rows = await rest(
    `/tab_usuarios?${filtroEmail(alvo)}&select=${COLS_USUARIO_SEGURAS}`,
  );
  const lista = Array.isArray(rows) ? rows : [];
  return lista.find((r) => String(r?.email || "").trim().toLowerCase() === alvo) || null;
}

async function upsertTabUsuario(row) {
  const rows = await rest(`/tab_usuarios?on_conflict=email&select=${COLS_USUARIO_SEGURAS}`, {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=representation",
    body: [row],
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

async function updateTabUsuarioPorId(id, campos) {
  const rows = await rest(`/tab_usuarios?id=eq.${encodeURIComponent(id)}&select=${COLS_USUARIO_SEGURAS}`, {
    method: "PATCH",
    prefer: "return=representation",
    body: campos,
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

// Fase 2 (gate R0H-C5C10D3): confirma que o Auth foi REALMENTE provisionado
// — não usa mais app_validar_login/tab_usuarios.senha_hash como prova (esse
// caminho é legado; o login em AUTH_MODE=supabase autentica só via
// auth.users). Relê o usuário pela mesma Admin API que o criou/atualizou e
// confere id, e-mail e que a conta não está banida — sem jamais tentar
// autenticar com a service role (isso seria "inventar login" server-side).
// Nunca expõe senha, hash nem a service role no retorno/erro.
async function confirmarAuthProvisionado(authId, emailEsperado) {
  const alvo = String(emailEsperado || "").trim().toLowerCase();
  if (!authId || !alvo) {
    const err = new Error("Não foi possível confirmar o provisionamento do acesso.");
    err.code = "AUTH_NOT_CONFIRMED";
    throw err;
  }
  let resposta;
  try {
    resposta = await authAdmin(`/admin/users/${authId}`);
  } catch {
    const err = new Error("Não foi possível reconfirmar o usuário no Auth após a gravação.");
    err.code = "AUTH_NOT_CONFIRMED";
    throw err;
  }
  const u = resposta?.user || resposta || {};
  const emailUsuario = String(u.email || "").trim().toLowerCase();
  const banido = !!u.banned_until && new Date(u.banned_until) > new Date();
  if (u.id !== authId || emailUsuario !== alvo || banido) {
    const err = new Error("A conta no Auth não corresponde ao esperado após a gravação.");
    err.code = "AUTH_NOT_CONFIRMED";
    throw err;
  }
}

async function deleteTabUsuarioPorId(id) {
  await rest(`/tab_usuarios?id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
    prefer: "return=minimal",
  });
}

// Perfis com poder administrativo (gerenciam usuários da PRÓPRIA loja).
// Mesmo conjunto reconhecido pela leitura em app_listar_usuarios (migration 095),
// para que "quem vê a tela" e "quem pode salvar" fiquem consistentes.
const PERFIS_ADMIN = new Set([
  "admin", "administrador", "admin geral", "administrador geral",
  "gestor", "gerente",
]);

function ehPerfilAdmin(perfil) {
  return PERFIS_ADMIN.has(String(perfil || "").trim().toLowerCase());
}

async function operadorDoToken(req) {
  const auth = req.headers.authorization || req.headers.Authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  // Valida o JWT do usuário no GoTrue. O `apikey` só precisa ser uma chave
  // VÁLIDA do projeto (quem identifica o usuário é o Bearer). Preferimos a
  // service role — garantida presente (senão o handler já respondeu 503) — em
  // vez de depender da anon key estar exposta no RUNTIME da função. Sem isso,
  // se a anon não estivesse no ambiente da função, esta função devolvia
  // "Sem permissão" para TODO admin, mesmo super_admin. Mesmo padrão da Edge
  // Function (admin.auth.getUser(token) usa a service role).
  const apikey = serviceKey() || anonKey();
  const url = supabaseUrl();
  if (!apikey || !url) return null;
  const r = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey, authorization: `Bearer ${token}` },
  });
  if (!r.ok) return null;
  const user = await r.json();
  const email = (user?.email || "").trim();
  if (!email) return null;
  const row = await restSelectUsuarioPorEmail(email);
  if (!row || row.ativo === false) return null;
  const ids = Array.isArray(row.ids_acesso) ? row.ids_acesso : [];
  // Admin por super_admin OU ids_acesso 'admin' OU perfil administrativo
  // (Gestor/Gerente). O isolamento por loja é garantido depois em
  // podeGerenciarLoja — um Gestor só gerencia usuários da própria loja.
  const podeAdmin = !!row.super_admin || ids.includes("admin") || ehPerfilAdmin(row.perfil);
  if (!podeAdmin) return null;
  return {
    email,
    lojaId: row.loja_id ?? null,
    superAdmin: !!row.super_admin,
  };
}

async function encontrarAuthPorEmail(email) {
  const alvo = String(email || "").trim().toLowerCase();
  if (!alvo) return null;
  // Filtro direto (GoTrue) — evita paginar todos os usuários.
  try {
    const data = await authAdmin(`/admin/users?email=${encodeURIComponent(alvo)}`);
    const users = data?.users || (data?.id ? [data] : []);
    const hit = users.find((u) => (u.email || "").toLowerCase() === alvo);
    if (hit) return hit;
  } catch { /* fallback paginado */ }
  let page = 1;
  for (;;) {
    const data = await authAdmin(`/admin/users?page=${page}&per_page=200`);
    const users = data?.users || [];
    const hit = users.find((u) => (u.email || "").toLowerCase() === alvo);
    if (hit) return hit;
    if (users.length < 200) return null;
    page += 1;
    if (page > 50) return null;
  }
}

function validarSenha(senha) {
  if (!senha || String(senha).length < SENHA_MIN) {
    return `Senha deve ter no mínimo ${SENHA_MIN} caracteres (exigência do login).`;
  }
  return null;
}

function podeGerenciarLoja(operador, lojaIdAlvo) {
  if (operador.superAdmin) return true;
  if (lojaIdAlvo == null || lojaIdAlvo === "") return false;
  return String(operador.lojaId) === String(lojaIdAlvo);
}

// Fase 7.2.1: NUNCA grava `senha` (texto claro) no tab_usuarios. A credencial
// vai só para senha_hash, via a RPC app_definir_senha_hash (ver definirSenhaHash).
function montarRowApp({ email, usuario, nome, lojaId, perfil, cargoId, ativo, idsAcesso, permissoesAcoes }) {
  const row = {
    email: email != null ? String(email).trim().toLowerCase() : undefined,
    usuario: usuario != null ? (String(usuario).trim() || undefined) : undefined,
    nome: nome != null ? (String(nome).trim() || undefined) : undefined,
    perfil: perfil != null ? (String(perfil).trim() || "Operador") : undefined,
    ativo: typeof ativo === "boolean" ? ativo : undefined,
    ids_acesso: Array.isArray(idsAcesso) ? idsAcesso : undefined,
    permissoes_acoes: permissoesAcoes != null && typeof permissoesAcoes === "object" ? permissoesAcoes : undefined,
  };
  if (lojaId != null && lojaId !== "") row.loja_id = lojaId;
  if (cargoId != null && cargoId !== "") row.cargo_id = Number(cargoId);
  Object.keys(row).forEach((k) => { if (row[k] === undefined) delete row[k]; });
  return row;
}

// Fase 7.2.1: grava a senha SOMENTE como hash (bcrypt), via RPC service-role.
// Nunca escreve texto claro no banco. Lança se falhar (o login depende do hash).
async function definirSenhaHash(id, senha) {
  if (id == null || senha == null || String(senha) === "") return;
  const out = await rest("/rpc/app_definir_senha_hash", {
    method: "POST",
    body: { p_id: Number(id), p_senha: String(senha) },
  });
  if (out && out.ok === false) {
    throw new Error(`Falha ao gravar a credencial (hash): ${out.code || "erro"}`);
  }
}

async function restSelectUsuarioPorId(id) {
  if (id == null || id === "") return null;
  const rows = await rest(
    `/tab_usuarios?id=eq.${encodeURIComponent(id)}&select=${COLS_USUARIO_SEGURAS}`,
  );
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

const RECUSA_OUTRA_EMPRESA = {
  criar: "Só é possível cadastrar usuários da sua empresa.",
  atualizar: "Só é possível editar usuários da sua empresa.",
  perfil: "Só é possível editar usuários da sua empresa.",
  excluir: "Só é possível excluir usuários da sua empresa.",
};

// Quem não é administrador geral só mexe em acessos da própria empresa. Confere a
// empresa pedida e cada conta que o pedido alcança (id, e-mail atual e e-mail novo),
// porque cada ação localiza o alvo por um desses campos. Devolve a recusa ou null.
async function recusaAoOperadorDeLoja(operador, { acao, lojaId, usuarioId, emails }) {
  if (operador.superAdmin) return null;
  const outraEmpresa = RECUSA_OUTRA_EMPRESA[acao];
  if (lojaId != null && !podeGerenciarLoja(operador, lojaId)) return outraEmpresa;

  const alvos = [];
  if (acao === "perfil" && usuarioId != null) {
    const linha = await restSelectUsuarioPorId(usuarioId);
    if (linha) alvos.push(linha);
  }
  for (const e of new Set(emails.filter((v) => v.includes("@")))) {
    const linha = await restSelectUsuarioPorEmail(e);
    if (linha) alvos.push(linha);
    else if (await encontrarAuthPorEmail(e)) {
      return "Só é possível usar um e-mail sem acesso anterior ou de um usuário da sua empresa. Fale com o administrador geral.";
    }
  }
  if (alvos.some((u) => !podeGerenciarLoja(operador, u.loja_id))) return outraEmpresa;
  if (alvos.some((u) => u.super_admin)) {
    return "Só é possível alterar um administrador geral com acesso de administrador geral.";
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    return res.end();
  }
  if (req.method !== "POST") return json(res, 405, { error: "Método não permitido." });

  if (!serviceKey() || !supabaseUrl()) {
    return json(res, 503, {
      error: "Configuração do Supabase ausente na Vercel. Defina as variáveis de ambiente e faça redeploy.",
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  try {
    const operador = await operadorDoToken(req);
    if (!operador) return json(res, 401, { error: "Sem permissão para gerenciar usuários de login." });

    const acao = String(body.acao || "").trim();
    let email = String(body.email || "").trim().toLowerCase();
    // Nome de acesso (login por usuário). Vazio = não altera (ou, ao criar, o
    // banco usa o trecho antes do "@" do e-mail).
    const usuarioAcesso = body.usuario != null ? normalizarUsuario(body.usuario) : "";
    const emailAnterior = String(body.emailAnterior || "").trim().toLowerCase();
    // Senha exatamente como digitada (diferencia maiúsculas e minúsculas).
    const senha = body.senha != null ? String(body.senha) : "";
    const nome = String(body.nome || "").trim();
    const lojaId = body.lojaId != null && body.lojaId !== "" ? body.lojaId : null;
    const perfil = body.perfil != null ? String(body.perfil) : "Operador";
    const cargoId = body.cargoId != null && body.cargoId !== "" ? body.cargoId : null;
    const ativo = typeof body.ativo === "boolean" ? body.ativo : undefined;
    const idsAcesso = Array.isArray(body.idsAcesso) ? body.idsAcesso : undefined;
    const permissoesAcoes = body.permissoesAcoes != null && typeof body.permissoesAcoes === "object"
      ? body.permissoesAcoes
      : undefined;
    const usuarioId = body.usuarioId != null && body.usuarioId !== "" ? body.usuarioId : null;
    // persistirPerfil=false → só Auth (compat); padrão true grava tab_usuarios.
    const persistirPerfil = !(body.persistirPerfil === false && operador.superAdmin);

    if (!["criar", "atualizar", "excluir", "perfil"].includes(acao)) {
      return json(res, 400, { error: "Ação inválida." });
    }
    if (usuarioAcesso) {
      const errUsuario = validarUsuario(usuarioAcesso);
      if (errUsuario) return json(res, 400, { error: errUsuario });
    }
    // E-mail é opcional no cadastro: sem ele, o acesso usa um e-mail interno.
    if (acao === "criar" && !email) {
      const errUsuario = validarUsuario(usuarioAcesso);
      if (errUsuario) return json(res, 400, { error: errUsuario });
      email = await gerarEmailInterno(usuarioAcesso, lojaId);
    }
    // "perfil" pode vir só com usuarioId (ex.: só ids_acesso / ativo).
    if (acao !== "perfil" && (!email || !email.includes("@"))) {
      return json(res, 400, { error: "E-mail inválido." });
    }
    // Curingas de busca não fazem parte de um e-mail válido aqui.
    if ([email, emailAnterior].some((e) => /[%*\\]/.test(e))) {
      return json(res, 400, { error: "E-mail inválido." });
    }

    const recusa = await recusaAoOperadorDeLoja(operador, {
      acao, lojaId, usuarioId, emails: [email, emailAnterior],
    });
    if (recusa) return json(res, 403, { error: recusa });

    if (acao === "criar") {
      if (!podeGerenciarLoja(operador, lojaId)) {
        return json(res, 403, { error: "Só é possível cadastrar usuários da sua empresa." });
      }
      const errSenha = validarSenha(senha);
      if (errSenha) return json(res, 400, { error: errSenha });
      if (usuarioAcesso && persistirPerfil) {
        const linhaMesmoEmail = await restSelectUsuarioPorEmail(email);
        const emUso = await recusaUsuarioEmUso(usuarioAcesso, lojaId, linhaMesmoEmail?.id ?? null);
        if (emUso) return json(res, 409, { error: emUso, code: "USUARIO_EM_USO" });
      }
      if (nome && persistirPerfil) {
        const linhaMesmoEmail = await restSelectUsuarioPorEmail(email);
        const nomeEmUso = await recusaNomeEmUso(nome, lojaId, linhaMesmoEmail?.id ?? null);
        if (nomeEmUso) return json(res, 409, { error: nomeEmUso, code: "NOME_EM_USO" });
      }

      // Fail-closed (§4/§15/§28): coordena Auth + tab_usuarios + hash e só
      // responde ok se a credencial autenticar de fato. Se o Auth foi criado
      // NESTA operação e algo falhar, faz rollback compensatório do Auth.
      let authId = null;
      const existente = await encontrarAuthPorEmail(email);
      const authCriadoAgora = !existente;
      // Linha em tab_usuarios criada NESTA operação também entra no rollback:
      // antes ficava órfã (sem login) e travava o e-mail ("já vinculado").
      const linhaAnterior = persistirPerfil ? await restSelectUsuarioPorEmail(email) : null;
      let linhaCriadaId = null;
      try {
        if (existente) {
          await authAdmin(`/admin/users/${existente.id}`, {
            method: "PUT",
            body: {
              password: senha,
              email_confirm: true,
              user_metadata: { ...(existente.user_metadata || {}), nome, loja_id: lojaId },
            },
          });
          authId = existente.id;
        } else {
          const criado = await authAdmin("/admin/users", {
            method: "POST",
            body: {
              email,
              password: senha,
              email_confirm: true,
              user_metadata: { nome, loja_id: lojaId },
            },
          });
          authId = criado?.id || criado?.user?.id || null;
        }

        let usuario = null;
        if (persistirPerfil) {
          usuario = await upsertTabUsuario(montarRowApp({
            email, usuario: usuarioAcesso || undefined, nome, lojaId, perfil, cargoId,
            ativo: ativo !== false,
            idsAcesso: Array.isArray(idsAcesso) ? idsAcesso : [],
            permissoesAcoes: permissoesAcoes || {},
          }));
          if (!linhaAnterior && usuario?.id) linhaCriadaId = usuario.id;
          // Credencial → apenas hash (bcrypt), nunca texto claro.
          if (usuario?.id) await definirSenhaHash(usuario.id, senha);
        }

        // Fase 2: confirma que o Auth foi provisionado de fato (não o
        // hash legado) — releitura via Admin API, sem tentar autenticar.
        await confirmarAuthProvisionado(authId, email);

        return json(res, 200, semSegredo({ ok: true, id: authId, atualizado: !!existente, usuario }));
      } catch (e) {
        // Rollback compensatório: só remove o Auth se ele foi criado agora.
        if (authCriadoAgora && authId) {
          try { await authAdmin(`/admin/users/${authId}`, { method: "DELETE" }); } catch { /* registra abaixo */ }
        }
        if (linhaCriadaId != null) {
          try { await deleteTabUsuarioPorId(linhaCriadaId); } catch { /* registra abaixo */ }
        }
        console.error("[gerenciar-usuario-auth] criar falhou (rollback):", e?.message || e);
        return json(res, 500, {
          error: "Não foi possível concluir o cadastro do usuário. Nenhum acesso parcial foi mantido.",
          code: "CREATE_INCONSISTENT",
        });
      }
    }

    // Atualiza só tab_usuarios (cadastro / permissões / ativo) — senha opcional.
    if (acao === "perfil") {
      const rowApp = usuarioId
        ? await restSelectUsuarioPorId(usuarioId)
        : await restSelectUsuarioPorEmail(emailAnterior || email);
      if (!rowApp) return json(res, 404, { error: "Usuário não encontrado no banco." });
      if (!podeGerenciarLoja(operador, rowApp.loja_id) && !operador.superAdmin) {
        return json(res, 403, { error: "Só é possível editar usuários da sua empresa." });
      }
      if (senha) {
        const errSenha = validarSenha(senha);
        if (errSenha) return json(res, 400, { error: errSenha });
      }
      const emailNovo = email && email.includes("@") ? email : rowApp.email;
      if (usuarioAcesso) {
        const lojaAlvo = lojaId != null ? lojaId : rowApp.loja_id;
        const emUso = await recusaUsuarioEmUso(usuarioAcesso, lojaAlvo, rowApp.id);
        if (emUso) return json(res, 409, { error: emUso, code: "USUARIO_EM_USO" });
      }
      if (nome) {
        const nomeEmUso = await recusaNomeEmUso(nome, lojaId != null ? lojaId : rowApp.loja_id, rowApp.id);
        if (nomeEmUso) return json(res, 409, { error: nomeEmUso, code: "NOME_EM_USO" });
      }
      const campos = montarRowApp({
        email: emailNovo,
        usuario: usuarioAcesso || undefined,
        nome: nome || undefined,
        lojaId: lojaId != null ? lojaId : undefined,
        perfil: body.perfil != null ? perfil : undefined,
        cargoId: cargoId != null ? cargoId : undefined,
        ativo,
        idsAcesso,
        permissoesAcoes,
      });
      if (!Object.keys(campos).length) {
        return json(res, 400, { error: "Nenhum campo para atualizar." });
      }
      let usuario;
      try {
        usuario = await updateTabUsuarioPorId(rowApp.id, campos);
      } catch (e) {
        // Coluna permissoes_acoes pode não existir ainda.
        if (campos.permissoes_acoes != null && /permissoes_acoes|column/i.test(String(e.message || ""))) {
          const { permissoes_acoes, ...rest } = campos;
          usuario = await updateTabUsuarioPorId(rowApp.id, rest);
        } else {
          throw e;
        }
      }
      // Credencial (se enviada) → apenas hash (bcrypt), nunca texto claro.
      const alvoId = usuario?.id ?? rowApp?.id;
      if (senha && alvoId) await definirSenhaHash(alvoId, senha);
      // Alinha Supabase Auth. Se a SENHA mudou, a sincronização é OBRIGATÓRIA
      // (fail-closed, §12/§15); para só metadata/nome/e-mail, é best-effort.
      let authIdTocado = null;
      if (senha || (emailNovo && emailNovo !== String(rowApp.email || "").toLowerCase()) || nome) {
        try {
          let authUser = await encontrarAuthPorEmail(rowApp.email);
          if (!authUser && emailNovo !== rowApp.email) authUser = await encontrarAuthPorEmail(emailNovo);
          if (authUser?.id) {
            const patch = {
              email_confirm: true,
              user_metadata: {
                ...(authUser.user_metadata || {}),
                nome: nome || rowApp.nome,
                loja_id: rowApp.loja_id,
              },
            };
            if (senha) patch.password = senha;
            if (emailNovo && emailNovo !== String(authUser.email || "").toLowerCase()) patch.email = emailNovo;
            await authAdmin(`/admin/users/${authUser.id}`, { method: "PUT", body: patch });
            authIdTocado = authUser.id;
          } else if (senha) {
            const criado = await authAdmin("/admin/users", {
              method: "POST",
              body: {
                email: emailNovo,
                password: senha,
                email_confirm: true,
                user_metadata: { nome: nome || rowApp.nome, loja_id: rowApp.loja_id },
              },
            });
            authIdTocado = criado?.id || criado?.user?.id || null;
          }
        } catch (e) {
          if (senha) {
            console.error("[gerenciar-usuario-auth] Auth password sync FALHOU (perfil):", e?.message || e);
            return json(res, 500, {
              error: "Não foi possível concluir a redefinição de senha. Tente novamente.",
              code: "PASSWORD_SYNC_FAILED",
            });
          }
          console.warn("[gerenciar-usuario-auth] Auth best-effort (perfil):", e?.message || e);
        }
      }
      // Fase 2: confirma que o Auth foi provisionado de fato (não mais
      // app_validar_login/senha_hash — sistema que o login não usa mais).
      if (senha) {
        try {
          await confirmarAuthProvisionado(authIdTocado, emailNovo);
        } catch {
          return json(res, 500, {
            error: "A nova senha não pôde ser confirmada. Tente novamente.",
            code: "PASSWORD_INCONSISTENT",
          });
        }
      }
      return json(res, 200, semSegredo({ ok: true, usuario }));
    }

    if (acao === "atualizar") {
      const emailBusca = emailAnterior || email;
      const rowApp = await restSelectUsuarioPorEmail(emailBusca);
      if (rowApp && !podeGerenciarLoja(operador, rowApp.loja_id) && !operador.superAdmin) {
        return json(res, 403, { error: "Só é possível editar usuários da sua empresa." });
      }
      const lojaEfetiva = lojaId != null ? lojaId : (rowApp?.loja_id ?? null);
      if (lojaEfetiva != null && !podeGerenciarLoja(operador, lojaEfetiva)) {
        return json(res, 403, { error: "Só é possível editar usuários da sua empresa." });
      }
      if (senha) {
        const errSenha = validarSenha(senha);
        if (errSenha) return json(res, 400, { error: errSenha });
      }
      if (usuarioAcesso && persistirPerfil) {
        const emUso = await recusaUsuarioEmUso(usuarioAcesso, lojaEfetiva, rowApp?.id ?? null);
        if (emUso) return json(res, 409, { error: emUso, code: "USUARIO_EM_USO" });
      }
      if (nome && persistirPerfil) {
        const nomeEmUso = await recusaNomeEmUso(nome, lojaEfetiva, rowApp?.id ?? null);
        if (nomeEmUso) return json(res, 409, { error: nomeEmUso, code: "NOME_EM_USO" });
      }

      let authUser = await encontrarAuthPorEmail(emailBusca);
      if (!authUser && email !== emailBusca) {
        authUser = await encontrarAuthPorEmail(email);
      }

      let authId = null;
      if (!authUser) {
        if (!senha) return json(res, 400, { error: "Informe a senha para criar o login deste usuário." });
        const criado = await authAdmin("/admin/users", {
          method: "POST",
          body: {
            email,
            password: senha,
            email_confirm: true,
            user_metadata: { nome, loja_id: lojaEfetiva },
          },
        });
        authId = criado?.id || criado?.user?.id || null;
      } else {
        const patch = {
          email_confirm: true,
          user_metadata: {
            ...(authUser.user_metadata || {}),
            nome,
            loja_id: lojaEfetiva ?? authUser.user_metadata?.loja_id,
          },
        };
        if (senha) patch.password = senha;
        if (email && email !== (authUser.email || "").toLowerCase()) patch.email = email;
        await authAdmin(`/admin/users/${authUser.id}`, { method: "PUT", body: patch });
        authId = authUser.id;
      }

      let usuario = null;
      if (persistirPerfil) {
        const campos = montarRowApp({
          email,
          usuario: usuarioAcesso || undefined,
          nome: nome || rowApp?.nome,
          lojaId: lojaEfetiva,
          perfil: body.perfil != null ? perfil : (rowApp?.perfil || perfil),
          cargoId: cargoId != null ? cargoId : rowApp?.cargo_id,
          ativo: typeof ativo === "boolean" ? ativo : (rowApp?.ativo !== false),
          idsAcesso: Array.isArray(idsAcesso) ? idsAcesso : (rowApp?.ids_acesso || []),
          permissoesAcoes: permissoesAcoes != null ? permissoesAcoes : undefined,
        });
        if (rowApp?.id) {
          try {
            usuario = await updateTabUsuarioPorId(rowApp.id, campos);
          } catch (e) {
            if (campos.permissoes_acoes != null && /permissoes_acoes|column/i.test(String(e.message || ""))) {
              const { permissoes_acoes, ...rest } = campos;
              usuario = await updateTabUsuarioPorId(rowApp.id, rest);
            } else throw e;
          }
        } else {
          if (!senha) {
            return json(res, 400, { error: "Informe a senha para criar o registro do usuário no banco." });
          }
          usuario = await upsertTabUsuario(campos);
        }
        // Credencial (se enviada) → apenas hash (bcrypt), nunca texto claro.
        if (senha && usuario?.id) await definirSenhaHash(usuario.id, senha);
      }
      // Fase 2: confirma que o Auth foi provisionado de fato — releitura via
      // Admin API (id + e-mail + conta não banida). Não usa mais
      // app_validar_login/tab_usuarios.senha_hash como prova: esse é o
      // sistema legado que o login em AUTH_MODE=supabase não consulta.
      if (senha) {
        try {
          await confirmarAuthProvisionado(authId, email);
        } catch {
          return json(res, 500, {
            error: "A nova senha não pôde ser confirmada. Tente novamente.",
            code: "PASSWORD_INCONSISTENT",
          });
        }
      }
      return json(res, 200, semSegredo({ ok: true, id: authId, usuario }));
    }

    // excluir
    const rowApp = await restSelectUsuarioPorEmail(email);
    if (rowApp && !podeGerenciarLoja(operador, rowApp.loja_id) && !operador.superAdmin) {
      return json(res, 403, { error: "Só é possível excluir usuários da sua empresa." });
    }
    const authUser = await encontrarAuthPorEmail(email);
    if (authUser) {
      await authAdmin(`/admin/users/${authUser.id}`, { method: "DELETE" });
    }
    if (persistirPerfil && rowApp) {
      await deleteTabUsuarioPorId(rowApp.id);
    }
    return json(res, 200, { ok: true, removido: !!authUser, perfilRemovido: persistirPerfil });
  } catch (e) {
    console.error("[gerenciar-usuario-auth]", e);
    return json(res, e.status && e.status < 500 ? e.status : 500, {
      error: e.message || "Falha ao sincronizar login no Auth.",
    });
  }
}

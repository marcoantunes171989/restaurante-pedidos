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
const POR_PAGINA_AUTH = 200;
const MAX_PAGINAS_AUTH = 50;

// ── ambiente e respostas ─────────────────────────────────────

const lerEnv = (...nomes) => nomes.map((n) => process.env[n]).find(Boolean) || "";
const supabaseUrl = () => lerEnv("SUPABASE_URL", "VITE_SUPABASE_URL");
const anonKey = () => lerEnv("SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY");
const serviceKey = () => lerEnv("SUPABASE_SERVICE_ROLE_KEY");

function responder(res, status, corpo) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(corpo));
}

const recusar = (res, status, error, extra = {}) => responder(res, status, { error, ...extra });

// ── acesso ao Supabase (service role) ────────────────────────

// JSON da resposta, ou null quando vem vazio/inválido (ex.: DELETE).
async function jsonOuNulo(r) {
  try {
    return await r.json();
  } catch {
    return null;
  }
}

const cabecalhosServico = (extra = {}) => ({
  apikey: serviceKey(),
  authorization: `Bearer ${serviceKey()}`,
  ...extra,
});

async function authAdmin(caminho, { method = "GET", body } = {}) {
  const r = await fetch(`${supabaseUrl()}/auth/v1${caminho}`, {
    method,
    headers: cabecalhosServico({ "content-type": "application/json" }),
    body: body ? JSON.stringify(body) : undefined,
  });
  const dados = await jsonOuNulo(r);
  if (!r.ok) {
    const msg = dados?.msg || dados?.error_description || dados?.message || dados?.error || `Auth Admin HTTP ${r.status}`;
    throw Object.assign(new Error(msg), { status: r.status });
  }
  return dados;
}

async function rest(caminho, { method = "GET", body, prefer } = {}) {
  const headers = cabecalhosServico({ accept: "application/json", "content-type": "application/json" });
  if (prefer) headers.prefer = prefer;
  const r = await fetch(`${supabaseUrl()}/rest/v1${caminho}`, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined,
  });
  const texto = await r.text();
  let dados = null;
  if (texto) {
    try { dados = JSON.parse(texto); } catch { dados = texto; }
  }
  if (!r.ok) {
    const msg = dados?.message || dados?.error || dados?.hint || `REST HTTP ${r.status}`;
    throw Object.assign(new Error(msg), { status: r.status });
  }
  return dados;
}

// ── tab_usuarios ─────────────────────────────────────────────

// Fase 7.2.2 (§10): allowlist de colunas seguras. NUNCA inclui senha nem
// senha_hash — evita que `select=*` devolva a credencial pós-migration 112.
const COLS_USUARIO_SEGURAS =
  "id,email,usuario,loja_id,ativo,super_admin,ids_acesso,nome,perfil,cargo_id,permissoes_acoes";

const minusculo = (valor) => String(valor || "").trim().toLowerCase();

// ilike sem curinga = comparação sem diferenciar maiúsculas (e-mails legados com caixa mista).
const filtroEmail = (email) => `email=ilike.${encodeURIComponent(minusculo(email))}`;

// No `ilike`, `_` também é curinga: a linha só vale se o e-mail for exatamente o pedido.
async function restSelectUsuarioPorEmail(email) {
  const alvo = minusculo(email);
  if (!alvo) return null;
  const rows = await rest(`/tab_usuarios?${filtroEmail(alvo)}&select=${COLS_USUARIO_SEGURAS}`);
  const lista = Array.isArray(rows) ? rows : [];
  return lista.find((r) => minusculo(r?.email) === alvo) || null;
}

async function restSelectUsuarioPorId(id) {
  if (id == null || id === "") return null;
  const rows = await rest(`/tab_usuarios?id=eq.${encodeURIComponent(id)}&select=${COLS_USUARIO_SEGURAS}`);
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

// Resposta do PostgREST com `return=representation`: a primeira linha (ou o próprio valor).
const primeiraLinha = (rows) => (Array.isArray(rows) ? rows[0] : rows);

async function upsertTabUsuario(linha) {
  return primeiraLinha(await rest(`/tab_usuarios?on_conflict=email&select=${COLS_USUARIO_SEGURAS}`, {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=representation",
    body: [linha],
  }));
}

async function updateTabUsuarioPorId(id, campos) {
  return primeiraLinha(await rest(`/tab_usuarios?id=eq.${encodeURIComponent(id)}&select=${COLS_USUARIO_SEGURAS}`, {
    method: "PATCH",
    prefer: "return=representation",
    body: campos,
  }));
}

// Atualiza por id; se a coluna permissoes_acoes ainda não existir no banco, tenta sem ela.
async function atualizarLinhaTolerandoColuna(id, campos) {
  try {
    return await updateTabUsuarioPorId(id, campos);
  } catch (e) {
    const faltaColuna = campos.permissoes_acoes != null && /permissoes_acoes|column/i.test(String(e.message || ""));
    if (!faltaColuna) throw e;
    const { permissoes_acoes: _ignorada, ...semPermissoes } = campos;
    return updateTabUsuarioPorId(id, semPermissoes);
  }
}

async function deleteTabUsuarioPorId(id) {
  await rest(`/tab_usuarios?id=eq.${encodeURIComponent(id)}`, { method: "DELETE", prefer: "return=minimal" });
}

// Fase 7.2.1: NUNCA grava `senha` (texto claro) no tab_usuarios. A credencial
// vai só para senha_hash, via a RPC app_definir_senha_hash (ver definirSenhaHash).
function montarRowApp({ email, usuario, nome, lojaId, perfil, cargoId, ativo, idsAcesso, permissoesAcoes }) {
  const aparado = (valor) => String(valor).trim();
  const campos = {
    email: email != null ? aparado(email).toLowerCase() : undefined,
    usuario: usuario != null ? (aparado(usuario) || undefined) : undefined,
    nome: nome != null ? (aparado(nome) || undefined) : undefined,
    perfil: perfil != null ? (aparado(perfil) || "Operador") : undefined,
    ativo: typeof ativo === "boolean" ? ativo : undefined,
    ids_acesso: Array.isArray(idsAcesso) ? idsAcesso : undefined,
    permissoes_acoes: permissoesAcoes != null && typeof permissoesAcoes === "object" ? permissoesAcoes : undefined,
  };
  if (lojaId != null && lojaId !== "") campos.loja_id = lojaId;
  if (cargoId != null && cargoId !== "") campos.cargo_id = Number(cargoId);
  return Object.fromEntries(Object.entries(campos).filter(([, valor]) => valor !== undefined));
}

// Fase 7.2.1: grava a senha SOMENTE como hash (bcrypt), via RPC service-role.
// Nunca escreve texto claro no banco. Lança se falhar (o login depende do hash).
async function definirSenhaHash(id, senha) {
  if (id == null || senha == null || String(senha) === "") return;
  const saida = await rest("/rpc/app_definir_senha_hash", {
    method: "POST",
    body: { p_id: Number(id), p_senha: String(senha) },
  });
  if (saida && saida.ok === false) {
    throw new Error(`Falha ao gravar a credencial (hash): ${saida.code || "erro"}`);
  }
}

// Fase 7.2.2 (§26): remove qualquer chave sensível de um payload de resposta.
const CHAVES_SEGREDO = ["senha", "password", "senha_hash", "password_hash", "secret", "token"];
function semSegredo(valor) {
  if (Array.isArray(valor)) return valor.map(semSegredo);
  if (!valor || typeof valor !== "object") return valor;
  const limpo = {};
  for (const [chave, v] of Object.entries(valor)) {
    if (!CHAVES_SEGREDO.includes(String(chave).toLowerCase())) limpo[chave] = semSegredo(v);
  }
  return limpo;
}

// ── login por usuário (migrations 298/300/301) ───────────────

// Nome de acesso único POR EMPRESA.
const USUARIO_RE = /^[A-Za-z0-9._+-]{2,40}$/;
// Domínio do e-mail INTERNO gerado quando o cadastro vem sem e-mail.
const DOMINIO_EMAIL_INTERNO = "login.pedidoprime.local";

// Usuário como digitado (maiúsculas e minúsculas, migration 301); a
// comparação de repetidos e o login não diferenciam maiúsculas.
const normalizarUsuario = (valor) => String(valor ?? "").trim();

function validarUsuario(usuario) {
  if (!usuario) return "Informe o usuário de acesso.";
  if (!USUARIO_RE.test(usuario)) {
    return "Usuário deve ter de 2 a 40 caracteres: letras, números, ponto, hífen ou sublinhado (sem espaços).";
  }
  return null;
}

// Empresa de uma linha do banco / de um pedido, como texto comparável (null = sem empresa).
const lojaDaLinha = (linha) => (linha.loja_id == null ? null : String(linha.loja_id));
const lojaDoPedido = (lojaId) => (lojaId == null || lojaId === "" ? null : String(lojaId));

const deOutroRegistro = (ignorarId) => (linha) => ignorarId == null || String(linha.id) !== String(ignorarId);

// Devolve a recusa (texto) se o usuário já existe na empresa — ou se é o nome de
// acesso de um administrador geral (que entra por qualquer empresa) —, senão null.
async function recusaUsuarioEmUso(usuario, lojaId, ignorarId = null) {
  const alvo = usuario.toLowerCase();
  const rows = await rest(`/tab_usuarios?usuario=ilike.${encodeURIComponent(alvo)}&select=id,loja_id,super_admin,usuario`);
  const iguais = (Array.isArray(rows) ? rows : [])
    .filter((r) => String(r?.usuario || "").toLowerCase() === alvo)
    .filter(deOutroRegistro(ignorarId));
  if (iguais.some((r) => r.super_admin)) return "Este usuário é reservado. Escolha outro nome de acesso.";
  const loja = lojaDoPedido(lojaId);
  if (iguais.some((r) => lojaDaLinha(r) === loja)) {
    return "Este usuário já existe nesta empresa. Escolha outro nome de acesso.";
  }
  return null;
}

// Nome completo único por loja (migration 300). Devolve a recusa ou null.
async function recusaNomeEmUso(nome, lojaId, ignorarId = null) {
  const alvo = minusculo(nome);
  if (!alvo) return null;
  const rows = await rest(`/tab_usuarios?nome=ilike.${encodeURIComponent(alvo)}&select=id,loja_id,nome`);
  const loja = lojaDoPedido(lojaId);
  const repetido = (Array.isArray(rows) ? rows : [])
    .filter((r) => minusculo(r?.nome) === alvo)
    .filter(deOutroRegistro(ignorarId))
    .some((r) => lojaDaLinha(r) === loja);
  return repetido ? "Já existe um usuário com este nome nesta loja." : null;
}

// E-mail interno (invisível) para quem é cadastrado só com usuário.
async function gerarEmailInterno(usuario, lojaId) {
  const base = `u${lojaId ?? 0}.${usuario.toLowerCase().replace(/[^a-z0-9._-]/g, "")}`;
  for (let n = 1; n <= 50; n += 1) {
    const email = `${n === 1 ? base : `${base}${n}`}@${DOMINIO_EMAIL_INTERNO}`;
    const emUso = (await restSelectUsuarioPorEmail(email)) || (await encontrarAuthPorEmail(email));
    if (!emUso) return email;
  }
  throw new Error("Não foi possível gerar o acesso interno do usuário.");
}

// ── Supabase Auth ────────────────────────────────────────────

const mesmoEmail = (alvo) => (u) => (u.email || "").toLowerCase() === alvo;

async function encontrarAuthPorEmail(email) {
  const alvo = minusculo(email);
  if (!alvo) return null;
  // Filtro direto (GoTrue) — evita paginar todos os usuários.
  try {
    const dados = await authAdmin(`/admin/users?email=${encodeURIComponent(alvo)}`);
    const achado = (dados?.users || (dados?.id ? [dados] : [])).find(mesmoEmail(alvo));
    if (achado) return achado;
  } catch { /* fallback paginado */ }
  for (let pagina = 1; pagina <= MAX_PAGINAS_AUTH; pagina += 1) {
    const dados = await authAdmin(`/admin/users?page=${pagina}&per_page=${POR_PAGINA_AUTH}`);
    const usuarios = dados?.users || [];
    const achado = usuarios.find(mesmoEmail(alvo));
    if (achado) return achado;
    if (usuarios.length < POR_PAGINA_AUTH) return null;
  }
  return null;
}

// Conta criada no Auth: o id vem na raiz ou dentro de `user`, conforme a versão do GoTrue.
const idDaContaCriada = (criada) => criada?.id || criada?.user?.id || null;

// Fase 2 (gate R0H-C5C10D3): confirma que o Auth foi REALMENTE provisionado
// — não usa mais app_validar_login/tab_usuarios.senha_hash como prova (esse
// caminho é legado; o login em AUTH_MODE=supabase autentica só via
// auth.users). Relê o usuário pela mesma Admin API que o criou/atualizou e
// confere id, e-mail e que a conta não está banida — sem jamais tentar
// autenticar com a service role (isso seria "inventar login" server-side).
// Nunca expõe senha, hash nem a service role no retorno/erro.
function erroNaoConfirmado(mensagem) {
  return Object.assign(new Error(mensagem), { code: "AUTH_NOT_CONFIRMED" });
}

async function confirmarAuthProvisionado(authId, emailEsperado) {
  const alvo = minusculo(emailEsperado);
  if (!authId || !alvo) throw erroNaoConfirmado("Não foi possível confirmar o provisionamento do acesso.");
  let resposta;
  try {
    resposta = await authAdmin(`/admin/users/${authId}`);
  } catch {
    throw erroNaoConfirmado("Não foi possível reconfirmar o usuário no Auth após a gravação.");
  }
  const u = resposta?.user || resposta || {};
  const banido = !!u.banned_until && new Date(u.banned_until) > new Date();
  if (u.id !== authId || minusculo(u.email) !== alvo || banido) {
    throw erroNaoConfirmado("A conta no Auth não corresponde ao esperado após a gravação.");
  }
}

// ── permissões do operador ───────────────────────────────────

// Perfis com poder administrativo (gerenciam usuários da PRÓPRIA loja).
// Mesmo conjunto reconhecido pela leitura em app_listar_usuarios (migration 095),
// para que "quem vê a tela" e "quem pode salvar" fiquem consistentes.
const PERFIS_ADMIN = new Set([
  "admin", "administrador", "admin geral", "administrador geral",
  "gestor", "gerente",
]);
const ehPerfilAdmin = (perfil) => PERFIS_ADMIN.has(minusculo(perfil));

// Admin por super_admin OU ids_acesso 'admin' OU perfil administrativo (Gestor/Gerente).
// O isolamento por loja é garantido depois em podeGerenciarLoja — um Gestor só
// gerencia usuários da própria loja.
function temAcessoAdmin(linha) {
  const ids = Array.isArray(linha.ids_acesso) ? linha.ids_acesso : [];
  return !!linha.super_admin || ids.includes("admin") || ehPerfilAdmin(linha.perfil);
}

function tokenDoCabecalho(req) {
  const valor = req.headers.authorization || req.headers.Authorization || "";
  return valor.startsWith("Bearer ") ? valor.slice(7).trim() : "";
}

async function operadorDoToken(req) {
  const token = tokenDoCabecalho(req);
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
  const resposta = await fetch(`${url}/auth/v1/user`, { headers: { apikey, authorization: `Bearer ${token}` } });
  if (!resposta.ok) return null;
  const email = ((await resposta.json())?.email || "").trim();
  if (!email) return null;
  const cadastro = await restSelectUsuarioPorEmail(email);
  const inativo = !cadastro || cadastro.ativo === false;
  if (inativo || !temAcessoAdmin(cadastro)) return null;
  return { email, lojaId: cadastro.loja_id ?? null, superAdmin: !!cadastro.super_admin };
}

// Super admin gerencia qualquer loja; os demais, só a própria.
function podeGerenciarLoja(operador, lojaIdAlvo) {
  if (operador.superAdmin) return true;
  const semLojaAlvo = lojaIdAlvo == null || lojaIdAlvo === "";
  return !semLojaAlvo && String(operador.lojaId) === String(lojaIdAlvo);
}

// Operador de loja não mexe em usuário de outra loja (só o administrador geral).
const naoPodeMexerNaLinha = (operador, linha) =>
  !!linha && !podeGerenciarLoja(operador, linha.loja_id) && !operador.superAdmin;

function validarSenha(senha) {
  const curtaDemais = !senha || String(senha).length < SENHA_MIN;
  return curtaDemais ? `Senha deve ter no mínimo ${SENHA_MIN} caracteres (exigência do login).` : null;
}

const RECUSA_OUTRA_EMPRESA = {
  criar: "Só é possível cadastrar usuários da sua empresa.",
  atualizar: "Só é possível editar usuários da sua empresa.",
  perfil: "Só é possível editar usuários da sua empresa.",
  excluir: "Só é possível excluir usuários da sua empresa.",
};
const RECUSA_EMAIL_DE_OUTRO_ACESSO =
  "Só é possível usar um e-mail sem acesso anterior ou de um usuário da sua empresa. Fale com o administrador geral.";
const RECUSA_ALTERAR_SUPER =
  "Só é possível alterar um administrador geral com acesso de administrador geral.";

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
    else if (await encontrarAuthPorEmail(e)) return RECUSA_EMAIL_DE_OUTRO_ACESSO;
  }
  if (alvos.some((u) => !podeGerenciarLoja(operador, u.loja_id))) return outraEmpresa;
  if (alvos.some((u) => u.super_admin)) return RECUSA_ALTERAR_SUPER;
  return null;
}

// ── leitura do pedido ────────────────────────────────────────

const vazioParaNulo = (valor) => (valor != null && valor !== "" ? valor : null);

// Campos do corpo já normalizados; o que o corpo não traz fica `undefined`/vazio.
function lerPedido(body, operador) {
  return {
    acao: String(body.acao || "").trim(),
    email: String(body.email || "").trim().toLowerCase(),
    // Nome de acesso (login por usuário). Vazio = não altera (ou, ao criar, o
    // banco usa o trecho antes do "@" do e-mail).
    usuarioAcesso: body.usuario != null ? normalizarUsuario(body.usuario) : "",
    emailAnterior: String(body.emailAnterior || "").trim().toLowerCase(),
    // Senha exatamente como digitada (diferencia maiúsculas e minúsculas).
    senha: body.senha != null ? String(body.senha) : "",
    nome: String(body.nome || "").trim(),
    lojaId: vazioParaNulo(body.lojaId),
    perfil: body.perfil != null ? String(body.perfil) : "Operador",
    cargoId: vazioParaNulo(body.cargoId),
    ativo: typeof body.ativo === "boolean" ? body.ativo : undefined,
    idsAcesso: Array.isArray(body.idsAcesso) ? body.idsAcesso : undefined,
    permissoesAcoes: body.permissoesAcoes != null && typeof body.permissoesAcoes === "object"
      ? body.permissoesAcoes
      : undefined,
    usuarioId: vazioParaNulo(body.usuarioId),
    perfilEnviado: body.perfil != null,
    // persistirPerfil=false → só Auth (compat); padrão true grava tab_usuarios.
    persistirPerfil: !(body.persistirPerfil === false && operador.superAdmin),
  };
}

// ── ações ────────────────────────────────────────────────────

async function criar(res, operador, p) {
  const { email, senha, nome, lojaId, usuarioAcesso, persistirPerfil } = p;
  if (!podeGerenciarLoja(operador, lojaId)) {
    return recusar(res, 403, "Só é possível cadastrar usuários da sua empresa.");
  }
  const errSenha = validarSenha(senha);
  if (errSenha) return recusar(res, 400, errSenha);
  if (usuarioAcesso && persistirPerfil) {
    const linhaMesmoEmail = await restSelectUsuarioPorEmail(email);
    const emUso = await recusaUsuarioEmUso(usuarioAcesso, lojaId, linhaMesmoEmail?.id ?? null);
    if (emUso) return recusar(res, 409, emUso, { code: "USUARIO_EM_USO" });
  }
  if (nome && persistirPerfil) {
    const linhaMesmoEmail = await restSelectUsuarioPorEmail(email);
    const nomeEmUso = await recusaNomeEmUso(nome, lojaId, linhaMesmoEmail?.id ?? null);
    if (nomeEmUso) return recusar(res, 409, nomeEmUso, { code: "NOME_EM_USO" });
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
      authId = idDaContaCriada(await authAdmin("/admin/users", {
        method: "POST",
        body: { email, password: senha, email_confirm: true, user_metadata: { nome, loja_id: lojaId } },
      }));
    }

    let usuario = null;
    if (persistirPerfil) {
      usuario = await upsertTabUsuario(montarRowApp({
        email,
        usuario: usuarioAcesso || undefined,
        nome,
        lojaId,
        perfil: p.perfil,
        cargoId: p.cargoId,
        ativo: p.ativo !== false,
        idsAcesso: Array.isArray(p.idsAcesso) ? p.idsAcesso : [],
        permissoesAcoes: p.permissoesAcoes || {},
      }));
      if (!linhaAnterior && usuario?.id) linhaCriadaId = usuario.id;
      // Credencial → apenas hash (bcrypt), nunca texto claro.
      if (usuario?.id) await definirSenhaHash(usuario.id, senha);
    }

    // Fase 2: confirma que o Auth foi provisionado de fato (não o
    // hash legado) — releitura via Admin API, sem tentar autenticar.
    await confirmarAuthProvisionado(authId, email);

    return responder(res, 200, semSegredo({ ok: true, id: authId, atualizado: !!existente, usuario }));
  } catch (e) {
    // Rollback compensatório: só remove o Auth se ele foi criado agora.
    if (authCriadoAgora && authId) {
      try { await authAdmin(`/admin/users/${authId}`, { method: "DELETE" }); } catch { /* registra abaixo */ }
    }
    if (linhaCriadaId != null) {
      try { await deleteTabUsuarioPorId(linhaCriadaId); } catch { /* registra abaixo */ }
    }
    console.error("[gerenciar-usuario-auth] criar falhou (rollback):", e?.message || e);
    return recusar(res, 500, "Não foi possível concluir o cadastro do usuário. Nenhum acesso parcial foi mantido.", {
      code: "CREATE_INCONSISTENT",
    });
  }
}

// Alinha o Supabase Auth depois de mexer em tab_usuarios (ação "perfil").
// Devolve o id da conta tocada (ou null se não havia o que alinhar).
async function alinharAuthDoPerfil(rowApp, { emailNovo, senha, nome }) {
  let authUser = await encontrarAuthPorEmail(rowApp.email);
  if (!authUser && emailNovo !== rowApp.email) authUser = await encontrarAuthPorEmail(emailNovo);
  const nomeMeta = nome || rowApp.nome;
  if (authUser?.id) {
    const patch = {
      email_confirm: true,
      user_metadata: { ...(authUser.user_metadata || {}), nome: nomeMeta, loja_id: rowApp.loja_id },
    };
    if (senha) patch.password = senha;
    if (emailNovo && emailNovo !== String(authUser.email || "").toLowerCase()) patch.email = emailNovo;
    await authAdmin(`/admin/users/${authUser.id}`, { method: "PUT", body: patch });
    return authUser.id;
  }
  if (!senha) return null;
  const criada = await authAdmin("/admin/users", {
    method: "POST",
    body: {
      email: emailNovo,
      password: senha,
      email_confirm: true,
      user_metadata: { nome: nomeMeta, loja_id: rowApp.loja_id },
    },
  });
  return idDaContaCriada(criada);
}

// Atualiza só tab_usuarios (cadastro / permissões / ativo) — senha opcional.
async function atualizarPerfil(res, operador, p) {
  const { email, emailAnterior, senha, nome, lojaId, usuarioAcesso, usuarioId } = p;
  const rowApp = usuarioId
    ? await restSelectUsuarioPorId(usuarioId)
    : await restSelectUsuarioPorEmail(emailAnterior || email);
  if (!rowApp) return recusar(res, 404, "Usuário não encontrado no banco.");
  if (naoPodeMexerNaLinha(operador, rowApp)) {
    return recusar(res, 403, "Só é possível editar usuários da sua empresa.");
  }
  if (senha) {
    const errSenha = validarSenha(senha);
    if (errSenha) return recusar(res, 400, errSenha);
  }
  const emailNovo = email && email.includes("@") ? email : rowApp.email;
  const lojaAlvo = lojaId != null ? lojaId : rowApp.loja_id;
  if (usuarioAcesso) {
    const emUso = await recusaUsuarioEmUso(usuarioAcesso, lojaAlvo, rowApp.id);
    if (emUso) return recusar(res, 409, emUso, { code: "USUARIO_EM_USO" });
  }
  if (nome) {
    const nomeEmUso = await recusaNomeEmUso(nome, lojaAlvo, rowApp.id);
    if (nomeEmUso) return recusar(res, 409, nomeEmUso, { code: "NOME_EM_USO" });
  }
  const campos = montarRowApp({
    email: emailNovo,
    usuario: usuarioAcesso || undefined,
    nome: nome || undefined,
    lojaId: lojaId != null ? lojaId : undefined,
    perfil: p.perfilEnviado ? p.perfil : undefined,
    cargoId: p.cargoId != null ? p.cargoId : undefined,
    ativo: p.ativo,
    idsAcesso: p.idsAcesso,
    permissoesAcoes: p.permissoesAcoes,
  });
  if (!Object.keys(campos).length) return recusar(res, 400, "Nenhum campo para atualizar.");

  const usuario = await atualizarLinhaTolerandoColuna(rowApp.id, campos);
  // Credencial (se enviada) → apenas hash (bcrypt), nunca texto claro.
  const alvoId = usuario?.id ?? rowApp?.id;
  if (senha && alvoId) await definirSenhaHash(alvoId, senha);

  // Alinha Supabase Auth. Se a SENHA mudou, a sincronização é OBRIGATÓRIA
  // (fail-closed, §12/§15); para só metadata/nome/e-mail, é best-effort.
  let authIdTocado = null;
  const mudouEmail = emailNovo && emailNovo !== String(rowApp.email || "").toLowerCase();
  if (senha || mudouEmail || nome) {
    try {
      authIdTocado = await alinharAuthDoPerfil(rowApp, { emailNovo, senha, nome });
    } catch (e) {
      if (!senha) {
        console.warn("[gerenciar-usuario-auth] Auth best-effort (perfil):", e?.message || e);
      } else {
        console.error("[gerenciar-usuario-auth] Auth password sync FALHOU (perfil):", e?.message || e);
        return recusar(res, 500, "Não foi possível concluir a redefinição de senha. Tente novamente.", {
          code: "PASSWORD_SYNC_FAILED",
        });
      }
    }
  }
  // Fase 2: confirma que o Auth foi provisionado de fato (não mais
  // app_validar_login/senha_hash — sistema que o login não usa mais).
  if (senha) {
    try {
      await confirmarAuthProvisionado(authIdTocado, emailNovo);
    } catch {
      return recusar(res, 500, "A nova senha não pôde ser confirmada. Tente novamente.", { code: "PASSWORD_INCONSISTENT" });
    }
  }
  return responder(res, 200, semSegredo({ ok: true, usuario }));
}

async function atualizar(res, operador, p) {
  const { email, emailAnterior, senha, nome, lojaId, usuarioAcesso, persistirPerfil } = p;
  const mensagemOutraEmpresa = "Só é possível editar usuários da sua empresa.";
  const emailBusca = emailAnterior || email;
  const rowApp = await restSelectUsuarioPorEmail(emailBusca);
  if (naoPodeMexerNaLinha(operador, rowApp)) return recusar(res, 403, mensagemOutraEmpresa);
  const lojaEfetiva = lojaId != null ? lojaId : (rowApp?.loja_id ?? null);
  if (lojaEfetiva != null && !podeGerenciarLoja(operador, lojaEfetiva)) {
    return recusar(res, 403, mensagemOutraEmpresa);
  }
  if (senha) {
    const errSenha = validarSenha(senha);
    if (errSenha) return recusar(res, 400, errSenha);
  }
  if (usuarioAcesso && persistirPerfil) {
    const emUso = await recusaUsuarioEmUso(usuarioAcesso, lojaEfetiva, rowApp?.id ?? null);
    if (emUso) return recusar(res, 409, emUso, { code: "USUARIO_EM_USO" });
  }
  if (nome && persistirPerfil) {
    const nomeEmUso = await recusaNomeEmUso(nome, lojaEfetiva, rowApp?.id ?? null);
    if (nomeEmUso) return recusar(res, 409, nomeEmUso, { code: "NOME_EM_USO" });
  }

  let authUser = await encontrarAuthPorEmail(emailBusca);
  if (!authUser && email !== emailBusca) authUser = await encontrarAuthPorEmail(email);

  let authId;
  if (!authUser) {
    if (!senha) return recusar(res, 400, "Informe a senha para criar o login deste usuário.");
    authId = idDaContaCriada(await authAdmin("/admin/users", {
      method: "POST",
      body: { email, password: senha, email_confirm: true, user_metadata: { nome, loja_id: lojaEfetiva } },
    }));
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
      perfil: p.perfilEnviado ? p.perfil : (rowApp?.perfil || p.perfil),
      cargoId: p.cargoId != null ? p.cargoId : rowApp?.cargo_id,
      ativo: typeof p.ativo === "boolean" ? p.ativo : (rowApp?.ativo !== false),
      idsAcesso: Array.isArray(p.idsAcesso) ? p.idsAcesso : (rowApp?.ids_acesso || []),
      permissoesAcoes: p.permissoesAcoes != null ? p.permissoesAcoes : undefined,
    });
    if (rowApp?.id) {
      usuario = await atualizarLinhaTolerandoColuna(rowApp.id, campos);
    } else {
      if (!senha) return recusar(res, 400, "Informe a senha para criar o registro do usuário no banco.");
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
      return recusar(res, 500, "A nova senha não pôde ser confirmada. Tente novamente.", { code: "PASSWORD_INCONSISTENT" });
    }
  }
  return responder(res, 200, semSegredo({ ok: true, id: authId, usuario }));
}

async function excluir(res, operador, p) {
  const rowApp = await restSelectUsuarioPorEmail(p.email);
  if (naoPodeMexerNaLinha(operador, rowApp)) {
    return recusar(res, 403, "Só é possível excluir usuários da sua empresa.");
  }
  const authUser = await encontrarAuthPorEmail(p.email);
  if (authUser) await authAdmin(`/admin/users/${authUser.id}`, { method: "DELETE" });
  if (p.persistirPerfil && rowApp) await deleteTabUsuarioPorId(rowApp.id);
  return responder(res, 200, { ok: true, removido: !!authUser, perfilRemovido: p.persistirPerfil });
}

const ACOES = { criar, perfil: atualizarPerfil, atualizar, excluir };

// ── entrada ──────────────────────────────────────────────────

function responderPreflight(res) {
  res.statusCode = 204;
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  return res.end();
}

function lerCorpo(req) {
  let corpo = req.body;
  if (typeof corpo === "string") {
    try { corpo = JSON.parse(corpo); } catch { corpo = {}; }
  }
  return corpo || {};
}

// Validações comuns antes de qualquer ação. Devolve a recusa { status, error } ou null.
// Pode preencher p.email (e-mail interno de quem é cadastrado só com usuário).
async function validarPedido(p) {
  if (!Object.hasOwn(ACOES, p.acao)) return { status: 400, error: "Ação inválida." };
  if (p.usuarioAcesso) {
    const errUsuario = validarUsuario(p.usuarioAcesso);
    if (errUsuario) return { status: 400, error: errUsuario };
  }
  // E-mail é opcional no cadastro: sem ele, o acesso usa um e-mail interno.
  if (p.acao === "criar" && !p.email) {
    const errUsuario = validarUsuario(p.usuarioAcesso);
    if (errUsuario) return { status: 400, error: errUsuario };
    p.email = await gerarEmailInterno(p.usuarioAcesso, p.lojaId);
  }
  // "perfil" pode vir só com usuarioId (ex.: só ids_acesso / ativo).
  if (p.acao !== "perfil" && (!p.email || !p.email.includes("@"))) return { status: 400, error: "E-mail inválido." };
  // Curingas de busca não fazem parte de um e-mail válido aqui.
  if ([p.email, p.emailAnterior].some((e) => /[%*\\]/.test(e))) return { status: 400, error: "E-mail inválido." };
  return null;
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return responderPreflight(res);
  if (req.method !== "POST") return recusar(res, 405, "Método não permitido.");

  if (!serviceKey() || !supabaseUrl()) {
    return recusar(res, 503, "Configuração do Supabase ausente na Vercel. Defina as variáveis de ambiente e faça redeploy.");
  }

  const body = lerCorpo(req);

  try {
    const operador = await operadorDoToken(req);
    if (!operador) return recusar(res, 401, "Sem permissão para gerenciar usuários de login.");

    const pedido = lerPedido(body, operador);
    const invalido = await validarPedido(pedido);
    if (invalido) return recusar(res, invalido.status, invalido.error);

    const recusa = await recusaAoOperadorDeLoja(operador, {
      acao: pedido.acao,
      lojaId: pedido.lojaId,
      usuarioId: pedido.usuarioId,
      emails: [pedido.email, pedido.emailAnterior],
    });
    if (recusa) return recusar(res, 403, recusa);

    return await ACOES[pedido.acao](res, operador, pedido);
  } catch (e) {
    console.error("[gerenciar-usuario-auth]", e);
    return recusar(res, e.status && e.status < 500 ? e.status : 500, e.message || "Falha ao sincronizar login no Auth.");
  }
}

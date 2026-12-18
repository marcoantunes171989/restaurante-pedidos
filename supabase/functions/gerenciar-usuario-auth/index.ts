// ════════════════════════════════════════════════════════════
//  Edge Function: gerenciar-usuario-auth
//  Espelho da Vercel Function /api/gerenciar-usuario-auth.
//  Usa SERVICE_ROLE para criar/atualizar/excluir no Auth E em
//  tab_usuarios quando o admin cadastra no app.
//
//  Deploy (opcional se a rota Vercel já estiver ativa com a env):
//    supabase functions deploy gerenciar-usuario-auth
// ════════════════════════════════════════════════════════════

import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SENHA_MIN = 6;
const POR_PAGINA_AUTH = 200;
const MAX_PAGINAS_AUTH = 50;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

type Operador = { email: string; lojaId: unknown; superAdmin: boolean };

const minusculo = (valor: unknown) => String(valor || "").trim().toLowerCase();

// ── tab_usuarios ─────────────────────────────────────────────

// Fase 1 (gate R0H-C5C10D3): allowlist de colunas seguras — mesma allowlist
// da rota Vercel (api/gerenciar-usuario-auth.js). NUNCA inclui senha nem
// senha_hash — evita que um `.select()` sem lista de colunas devolva a
// credencial ao chamador.
const COLS_USUARIO_SEGURAS =
  "id,email,loja_id,ativo,super_admin,ids_acesso,nome,perfil,cargo_id,permissoes_acoes";

// No `ilike`, `_` também é curinga: a linha só vale se o e-mail for exatamente o pedido.
// deno-lint-ignore no-explicit-any
async function usuarioPorEmail(email: string, colunas: string): Promise<any> {
  const alvo = email.trim().toLowerCase();
  if (!alvo) return null;
  const { data, error } = await admin.from("tab_usuarios").select(colunas).ilike("email", alvo);
  if (error) throw error;
  // deno-lint-ignore no-explicit-any
  return ((data || []) as any[]).find((r) => minusculo(r.email) === alvo) || null;
}

// Fase 1: NUNCA grava `senha` (texto claro) em tab_usuarios — a coluna foi
// neutralizada (NULL) pela migration 112 e deve permanecer assim. A
// credencial só é gravada como hash, via definirSenhaHash() (RPC existente
// app_definir_senha_hash) — nenhum mecanismo criptográfico novo é criado
// aqui, e o hash nunca é gerado no browser.
function montarRowApp(p: {
  email: string; nome: string; lojaId: unknown;
  perfil: string; cargoId: unknown; ativo: boolean; idsAcesso: unknown[];
}) {
  const preenchido = (valor: unknown) => valor != null && valor !== "";
  const linha: Record<string, unknown> = {
    email: p.email,
    nome: p.nome || p.email,
    perfil: p.perfil || "Operador",
    ativo: p.ativo !== false,
    ids_acesso: Array.isArray(p.idsAcesso) ? p.idsAcesso : [],
  };
  if (preenchido(p.lojaId)) linha.loja_id = p.lojaId;
  if (preenchido(p.cargoId)) linha.cargo_id = Number(p.cargoId);
  return linha;
}

// Fase 1: grava a senha SOMENTE como hash (bcrypt), via a mesma RPC
// service-role já usada pela rota Vercel (app_definir_senha_hash, migration
// 112). Nunca escreve texto claro; nunca retorna o hash.
async function definirSenhaHash(id: number | string, senha: string) {
  if (id == null || !senha) return;
  const { data, error } = await admin.rpc("app_definir_senha_hash", {
    p_id: Number(id),
    p_senha: senha,
  });
  if (error) throw error;
  if (data && (data as { ok?: boolean }).ok === false) {
    throw new Error(`Falha ao gravar a credencial (hash): ${(data as { code?: string }).code || "erro"}`);
  }
}

// ── Supabase Auth ────────────────────────────────────────────

async function encontrarAuthPorEmail(email: string) {
  const alvo = email.trim().toLowerCase();
  for (let pagina = 1; pagina <= MAX_PAGINAS_AUTH; pagina += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: POR_PAGINA_AUTH });
    if (error) throw error;
    const usuarios = data?.users || [];
    const achado = usuarios.find((u) => (u.email || "").toLowerCase() === alvo);
    if (achado) return achado;
    if (usuarios.length < POR_PAGINA_AUTH) return null;
  }
  return null;
}

// ── permissões do operador ───────────────────────────────────

// Perfis administrativos (gerenciam usuários da própria loja) — mesmo conjunto
// da leitura (app_listar_usuarios/095) e da Vercel Function.
const PERFIS_ADMIN = new Set([
  "admin", "administrador", "admin geral", "administrador geral",
  "gestor", "gerente",
]);
const ehPerfilAdmin = (p: unknown) => PERFIS_ADMIN.has(String(p ?? "").trim().toLowerCase());

async function operadorDoToken(req: Request): Promise<Operador | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user?.email) return null;
  const u = await usuarioPorEmail(data.user.email, "id, email, loja_id, ativo, super_admin, ids_acesso, perfil");
  if (!u || u.ativo === false) return null;
  const ids = Array.isArray(u.ids_acesso) ? u.ids_acesso : [];
  // Admin por super_admin OU ids_acesso 'admin' OU perfil administrativo. O
  // isolamento por loja é garantido depois em podeGerenciarLoja.
  if (!u.super_admin && !ids.includes("admin") && !ehPerfilAdmin(u.perfil)) return null;
  return { email: data.user.email, lojaId: u.loja_id ?? null, superAdmin: !!u.super_admin };
}

// Super admin gerencia qualquer loja; os demais, só a própria.
function podeGerenciarLoja(operador: { superAdmin: boolean; lojaId: unknown }, lojaIdAlvo: unknown) {
  if (operador.superAdmin) return true;
  const semLojaAlvo = lojaIdAlvo == null || lojaIdAlvo === "";
  return !semLojaAlvo && String(operador.lojaId) === String(lojaIdAlvo);
}

// Operador de loja não mexe em usuário de outra loja (só o administrador geral).
// deno-lint-ignore no-explicit-any
const naoPodeMexerNaLinha = (operador: Operador, linha: any) =>
  !!linha && !podeGerenciarLoja(operador, linha.loja_id) && !operador.superAdmin;

const RECUSA_OUTRA_EMPRESA: Record<string, string> = {
  criar: "Só é possível cadastrar usuários da sua empresa.",
  atualizar: "Só é possível editar usuários da sua empresa.",
  excluir: "Só é possível excluir usuários da sua empresa.",
};
const RECUSA_EMAIL_DE_OUTRO_ACESSO =
  "Só é possível usar um e-mail sem acesso anterior ou de um usuário da sua empresa. Fale com o administrador geral.";
const RECUSA_ALTERAR_SUPER =
  "Só é possível alterar um administrador geral com acesso de administrador geral.";

// Quem não é administrador geral só mexe em acessos da própria empresa. Confere a
// empresa pedida e cada conta que o pedido alcança (e-mail atual e e-mail novo).
// Mesma regra da rota Vercel. Devolve a recusa ou null.
async function recusaAoOperadorDeLoja(
  operador: Operador,
  p: { acao: string; lojaId: unknown; emails: string[] },
) {
  if (operador.superAdmin) return null;
  const outraEmpresa = RECUSA_OUTRA_EMPRESA[p.acao];
  if (p.lojaId != null && !podeGerenciarLoja(operador, p.lojaId)) return outraEmpresa;
  const alvos = [];
  for (const e of new Set(p.emails.filter((v) => v.includes("@")))) {
    const linha = await usuarioPorEmail(e, "email, loja_id, super_admin");
    if (linha) alvos.push(linha);
    else if (await encontrarAuthPorEmail(e)) return RECUSA_EMAIL_DE_OUTRO_ACESSO;
  }
  if (alvos.some((u) => !podeGerenciarLoja(operador, u.loja_id))) return outraEmpresa;
  if (alvos.some((u) => u.super_admin)) return RECUSA_ALTERAR_SUPER;
  return null;
}

function validarSenha(senha: string) {
  return !senha || senha.length < SENHA_MIN
    ? `Senha deve ter no mínimo ${SENHA_MIN} caracteres (exigência do login).`
    : null;
}

// ── leitura do pedido ────────────────────────────────────────

// deno-lint-ignore no-explicit-any
function lerPedido(body: any) {
  return {
    acao: String(body?.acao || "").trim(),
    email: String(body?.email || "").trim().toLowerCase(),
    emailAnterior: String(body?.emailAnterior || "").trim().toLowerCase(),
    senha: body?.senha != null ? String(body.senha) : "",
    nome: String(body?.nome || "").trim(),
    lojaId: body?.lojaId != null && body.lojaId !== "" ? body.lojaId : null,
    perfil: body?.perfil != null ? String(body.perfil) : "Operador",
    perfilEnviado: body?.perfil != null,
    cargoId: body?.cargoId != null && body.cargoId !== "" ? body.cargoId : null,
    ativo: body?.ativo !== false,
    idsAcesso: Array.isArray(body?.idsAcesso) ? body.idsAcesso : [],
    idsAcessoEnviado: Array.isArray(body?.idsAcesso),
    persistirPerfil: body?.persistirPerfil !== false,
  };
}
type Pedido = ReturnType<typeof lerPedido>;

// ── ações ────────────────────────────────────────────────────

async function criar(operador: Operador, p: Pedido) {
  const { email, senha, nome, lojaId, persistirPerfil } = p;
  if (!podeGerenciarLoja(operador, lojaId)) return json({ error: RECUSA_OUTRA_EMPRESA.criar }, 403);
  const errSenha = validarSenha(senha);
  if (errSenha) return json({ error: errSenha }, 400);

  let authId: string | null = null;
  const existente = await encontrarAuthPorEmail(email);
  if (existente) {
    const { error } = await admin.auth.admin.updateUserById(existente.id, {
      password: senha,
      email_confirm: true,
      user_metadata: { ...(existente.user_metadata || {}), nome, loja_id: lojaId },
    });
    if (error) throw error;
    authId = existente.id;
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { nome, loja_id: lojaId },
    });
    if (error) throw error;
    authId = data.user?.id ?? null;
  }

  let usuario = null;
  if (persistirPerfil) {
    const { data, error } = await admin.from("tab_usuarios").upsert(
      montarRowApp({ email, nome, lojaId, perfil: p.perfil, cargoId: p.cargoId, ativo: p.ativo, idsAcesso: p.idsAcesso }),
      { onConflict: "email" },
    ).select(COLS_USUARIO_SEGURAS).single();
    if (error) throw error;
    usuario = data;
    // Credencial → apenas hash (bcrypt), nunca texto claro.
    if (usuario?.id && senha) await definirSenhaHash(usuario.id, senha);
  }
  return json({ ok: true, id: authId, atualizado: !!existente, usuario });
}

async function atualizar(operador: Operador, p: Pedido) {
  const { email, emailAnterior, senha, nome, lojaId, persistirPerfil } = p;
  const emailBusca = emailAnterior || email;
  const rowApp = await usuarioPorEmail(emailBusca, "id, email, loja_id, nome, perfil, cargo_id, ids_acesso");
  if (naoPodeMexerNaLinha(operador, rowApp)) return json({ error: RECUSA_OUTRA_EMPRESA.atualizar }, 403);
  const lojaEfetiva = lojaId != null ? lojaId : (rowApp?.loja_id ?? null);
  if (lojaEfetiva != null && !podeGerenciarLoja(operador, lojaEfetiva)) {
    return json({ error: RECUSA_OUTRA_EMPRESA.atualizar }, 403);
  }
  if (senha) {
    const errSenha = validarSenha(senha);
    if (errSenha) return json({ error: errSenha }, 400);
  }

  let authUser = await encontrarAuthPorEmail(emailBusca);
  if (!authUser && email !== emailBusca) authUser = await encontrarAuthPorEmail(email);

  let authId: string | null = null;
  if (!authUser) {
    if (!senha) return json({ error: "Informe a senha para criar o login deste usuário." }, 400);
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { nome, loja_id: lojaEfetiva },
    });
    if (error) throw error;
    authId = data.user?.id ?? null;
  } else {
    const patch: Record<string, unknown> = {
      email_confirm: true,
      user_metadata: { ...(authUser.user_metadata || {}), nome, loja_id: lojaEfetiva ?? authUser.user_metadata?.loja_id },
    };
    if (senha) patch.password = senha;
    if (email && email !== (authUser.email || "").toLowerCase()) patch.email = email;
    const { error } = await admin.auth.admin.updateUserById(authUser.id, patch);
    if (error) throw error;
    authId = authUser.id;
  }

  let usuario = null;
  if (persistirPerfil) {
    const campos = montarRowApp({
      email,
      nome: nome || rowApp?.nome || email,
      lojaId: lojaEfetiva,
      perfil: p.perfilEnviado ? p.perfil : (rowApp?.perfil || p.perfil),
      cargoId: p.cargoId != null ? p.cargoId : rowApp?.cargo_id,
      ativo: p.ativo,
      idsAcesso: p.idsAcessoEnviado ? p.idsAcesso : (rowApp?.ids_acesso || []),
    });
    if (rowApp?.id) {
      const { data, error } = await admin.from("tab_usuarios").update(campos).eq("id", rowApp.id)
        .select(COLS_USUARIO_SEGURAS).single();
      if (error) throw error;
      usuario = data;
    } else {
      if (!senha) return json({ error: "Informe a senha para criar o registro do usuário no banco." }, 400);
      const { data, error } = await admin.from("tab_usuarios").upsert(campos, { onConflict: "email" })
        .select(COLS_USUARIO_SEGURAS).single();
      if (error) throw error;
      usuario = data;
    }
    // Credencial (se enviada) → apenas hash (bcrypt), nunca texto claro.
    if (senha && usuario?.id) await definirSenhaHash(usuario.id, senha);
  }
  return json({ ok: true, id: authId, usuario });
}

async function excluir(operador: Operador, p: Pedido) {
  const { email, persistirPerfil } = p;
  const rowApp = await usuarioPorEmail(email, "id, email, loja_id");
  if (naoPodeMexerNaLinha(operador, rowApp)) return json({ error: RECUSA_OUTRA_EMPRESA.excluir }, 403);
  const authUser = await encontrarAuthPorEmail(email);
  if (authUser) {
    const { error } = await admin.auth.admin.deleteUser(authUser.id);
    if (error) throw error;
  }
  if (persistirPerfil && rowApp) {
    const { error } = await admin.from("tab_usuarios").delete().eq("id", rowApp.id);
    if (error) throw error;
  }
  return json({ ok: true, removido: !!authUser, perfilRemovido: persistirPerfil });
}

const ACOES: Record<string, (operador: Operador, p: Pedido) => Promise<Response>> = { criar, atualizar, excluir };

// ── entrada ──────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  try {
    const operador = await operadorDoToken(req);
    if (!operador) return json({ error: "Sem permissão para gerenciar usuários de login." }, 401);

    const p = lerPedido(await req.json());
    if (!Object.hasOwn(ACOES, p.acao)) return json({ error: "Ação inválida." }, 400);
    if (!p.email || !p.email.includes("@")) return json({ error: "E-mail inválido." }, 400);
    // Curingas de busca não fazem parte de um e-mail válido aqui.
    if ([p.email, p.emailAnterior].some((e) => /[%*\\]/.test(e))) return json({ error: "E-mail inválido." }, 400);

    const recusa = await recusaAoOperadorDeLoja(operador, { acao: p.acao, lojaId: p.lojaId, emails: [p.email, p.emailAnterior] });
    if (recusa) return json({ error: recusa }, 403);

    return await ACOES[p.acao](operador, p);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Falha ao sincronizar login no Auth.";
    console.error("[gerenciar-usuario-auth]", msg);
    return json({ error: msg }, 500);
  }
});

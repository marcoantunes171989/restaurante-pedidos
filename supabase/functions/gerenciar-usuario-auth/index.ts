// ============================================================
//  Edge Function (Deno): gerenciar-usuario-auth
//
//  Espelho da função da Vercel /api/gerenciar-usuario-auth. Usa a service
//  role para criar, atualizar e excluir usuários no Auth E em tab_usuarios
//  quando o administrador faz o cadastro no app.
//
//  Publicação (opcional, se a rota da Vercel já estiver ativa com a env):
//    supabase functions deploy gerenciar-usuario-auth
// ============================================================

import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const TAMANHO_MINIMO_SENHA = 6;
const ITENS_POR_PAGINA_AUTH = 200;
const LIMITE_PAGINAS_AUTH = 50;

const CABECALHOS_CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": ["authorization", "x-client-info", "apikey", "content-type"].join(", "),
  "Access-Control-Allow-Methods": ["POST", "OPTIONS"].join(", "),
};

const responderJson = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CABECALHOS_CORS, "Content-Type": "application/json" },
  });

const negar = (mensagem: string, status: number) => responderJson({ error: mensagem }, status);

const OPCOES_SEM_SESSAO = { auth: { autoRefreshToken: false, persistSession: false } };
const banco = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, OPCOES_SEM_SESSAO);

type Operador = { email: string; lojaId: unknown; superAdmin: boolean };

const emMinusculas = (valor: unknown) => String(valor || "").trim().toLowerCase();

// ── tab_usuarios ─────────────────────────────────────────────

// Colunas seguras (fase 1, gate R0H-C5C10D3): a mesma lista da rota da Vercel
// (api/gerenciar-usuario-auth.js). Nunca inclui senha nem senha_hash, para que
// um `.select()` sem lista de colunas não devolva a credencial ao chamador.
const COLUNAS_PUBLICAS_USUARIO =
  "id,email,loja_id,ativo,super_admin,ids_acesso,nome,perfil,cargo_id,permissoes_acoes";

// No `ilike` o "_" também é curinga, por isso a linha só vale se o e-mail for idêntico ao pedido.
// deno-lint-ignore no-explicit-any
async function buscarUsuarioPorEmail(email: string, colunas: string): Promise<any> {
  const procurado = email.trim().toLowerCase();
  if (!procurado) return null;
  const { data, error } = await banco.from("tab_usuarios").select(colunas).ilike("email", procurado);
  if (error) throw error;
  // deno-lint-ignore no-explicit-any
  return ((data || []) as any[]).find((linha) => emMinusculas(linha.email) === procurado) || null;
}

// Monta a linha de tab_usuarios. A senha em texto claro NUNCA é gravada aqui: a
// coluna foi zerada (NULL) pela migration 112 e assim deve ficar. A credencial
// vira hash pela RPC app_definir_senha_hash (ver definirHashDaSenha); nenhum
// mecanismo criptográfico novo existe aqui e o hash nunca é gerado no navegador.
type DadosDeUsuario = {
  email: string;
  nome: string;
  lojaId: unknown;
  perfil: string;
  cargoId: unknown;
  ativo: boolean;
  idsAcesso: unknown[];
};

function montarLinhaDeUsuario(dados: DadosDeUsuario) {
  const preenchido = (valor: unknown) => valor !== undefined && valor !== null && valor !== "";
  const linha: Record<string, unknown> = {
    email: dados.email,
    nome: dados.nome || dados.email,
    perfil: dados.perfil || "Operador",
    ativo: dados.ativo !== false,
    ids_acesso: Array.isArray(dados.idsAcesso) ? dados.idsAcesso : [],
  };
  if (preenchido(dados.lojaId)) linha.loja_id = dados.lojaId;
  if (preenchido(dados.cargoId)) linha.cargo_id = Number(dados.cargoId);
  return linha;
}

// Grava a senha SOMENTE como hash (bcrypt), pela mesma RPC com service role que a
// rota da Vercel usa (app_definir_senha_hash, migration 112). Nunca escreve texto
// claro e nunca devolve o hash.
async function definirHashDaSenha(id: number | string, senha: string) {
  if (id == null || !senha) return;
  const { data, error } = await banco.rpc("app_definir_senha_hash", { p_id: Number(id), p_senha: senha });
  if (error) throw error;
  const retorno = data as { ok?: boolean; code?: string } | null;
  if (retorno && retorno.ok === false) {
    throw new Error(`Falha ao gravar a credencial (hash): ${retorno.code || "erro"}`);
  }
}

// ── Supabase Auth ────────────────────────────────────────────

async function buscarContaAuthPorEmail(email: string) {
  const procurado = email.trim().toLowerCase();
  for (let pagina = 1; pagina <= LIMITE_PAGINAS_AUTH; pagina += 1) {
    const { data, error } = await banco.auth.admin.listUsers({ page: pagina, perPage: ITENS_POR_PAGINA_AUTH });
    if (error) throw error;
    const contas = data?.users || [];
    const encontrada = contas.find((conta) => (conta.email || "").toLowerCase() === procurado);
    if (encontrada) return encontrada;
    if (contas.length < ITENS_POR_PAGINA_AUTH) return null;
  }
  return null;
}

// ── permissões de quem está operando ─────────────────────────

// Perfis administrativos, que gerenciam os usuários da própria loja. É o mesmo
// conjunto da leitura (app_listar_usuarios, migration 095) e da função da Vercel.
const PERFIS_ADMINISTRATIVOS = new Set([
  "admin", "administrador", "admin geral", "administrador geral",
  "gestor", "gerente",
]);
const perfilEhAdministrativo = (perfil: unknown) => PERFIS_ADMINISTRATIVOS.has(String(perfil ?? "").trim().toLowerCase());

// Identifica quem chamou pelo JWT e confere o cadastro; null se não puder administrar.
async function identificarOperador(req: Request): Promise<Operador | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (token === "") return null;
  const { data, error } = await banco.auth.getUser(token);
  const emailDoToken = error ? undefined : data?.user?.email;
  if (!emailDoToken) return null;
  const cadastro = await buscarUsuarioPorEmail(emailDoToken, "id, email, loja_id, ativo, super_admin, ids_acesso, perfil");
  if (!cadastro || cadastro.ativo === false) return null;
  const idsAcesso = Array.isArray(cadastro.ids_acesso) ? cadastro.ids_acesso : [];
  // Administra quem é super_admin, tem "admin" em ids_acesso ou perfil administrativo.
  // O isolamento por loja vem depois, em operadorPodeNaLoja.
  const administrador = cadastro.super_admin || idsAcesso.includes("admin") || perfilEhAdministrativo(cadastro.perfil);
  if (!administrador) return null;
  return { email: emailDoToken, lojaId: cadastro.loja_id ?? null, superAdmin: !!cadastro.super_admin };
}

// O administrador geral mexe em qualquer loja; os demais, só na própria.
function operadorPodeNaLoja(operador: { superAdmin: boolean; lojaId: unknown }, lojaAlvo: unknown) {
  const lojaIndefinida = lojaAlvo === undefined || lojaAlvo === null || lojaAlvo === "";
  return operador.superAdmin || (!lojaIndefinida && String(operador.lojaId) === String(lojaAlvo));
}

// Operador de loja não mexe em usuário de outra loja; só o administrador geral.
// deno-lint-ignore no-explicit-any
const linhaForaDoAlcance = (operador: Operador, linha: any) =>
  !!linha && !operadorPodeNaLoja(operador, linha.loja_id) && !operador.superAdmin;

const MENSAGEM_POR_ACAO_OUTRA_EMPRESA: Record<string, string> = {
  criar: "Só é possível cadastrar usuários da sua empresa.",
  atualizar: "Só é possível editar usuários da sua empresa.",
  excluir: "Só é possível excluir usuários da sua empresa.",
};
const MENSAGEM_EMAIL_DE_OUTRO_ACESSO =
  "Só é possível usar um e-mail sem acesso anterior ou de um usuário da sua empresa. Fale com o administrador geral.";
const MENSAGEM_ALTERAR_ADMIN_GERAL =
  "Só é possível alterar um administrador geral com acesso de administrador geral.";

// Quem não é administrador geral só mexe nos acessos da própria empresa. Confere a
// empresa pedida e cada conta que o pedido alcança (e-mail atual e novo), com a mesma
// regra da rota da Vercel. Devolve a recusa, ou null se está liberado.
async function motivoRecusaParaOperadorDeLoja(
  operador: Operador,
  pedido: { acao: string; lojaId: unknown; emails: string[] },
) {
  if (operador.superAdmin) return null;
  const mensagemOutraEmpresa = MENSAGEM_POR_ACAO_OUTRA_EMPRESA[pedido.acao];
  if (pedido.lojaId != null && !operadorPodeNaLoja(operador, pedido.lojaId)) return mensagemOutraEmpresa;
  const contasAlcancadas = [];
  for (const email of new Set(pedido.emails.filter((valor) => valor.includes("@")))) {
    const linha = await buscarUsuarioPorEmail(email, "email, loja_id, super_admin");
    if (linha) contasAlcancadas.push(linha);
    else if (await buscarContaAuthPorEmail(email)) return MENSAGEM_EMAIL_DE_OUTRO_ACESSO;
  }
  if (contasAlcancadas.some((conta) => !operadorPodeNaLoja(operador, conta.loja_id))) return mensagemOutraEmpresa;
  if (contasAlcancadas.some((conta) => conta.super_admin)) return MENSAGEM_ALTERAR_ADMIN_GERAL;
  return null;
}

function mensagemSenhaInvalida(senha: string) {
  const curta = !senha || senha.length < TAMANHO_MINIMO_SENHA;
  return curta ? `Senha deve ter no mínimo ${TAMANHO_MINIMO_SENHA} caracteres (exigência do login).` : null;
}

// ── leitura do pedido ────────────────────────────────────────

const valorOuNulo = (valor: unknown) => (valor != null && valor !== "" ? valor : null);

// deno-lint-ignore no-explicit-any
function lerPedido(corpo: any) {
  return {
    acao: String(corpo?.acao || "").trim(),
    email: String(corpo?.email || "").trim().toLowerCase(),
    emailAnterior: String(corpo?.emailAnterior || "").trim().toLowerCase(),
    senha: corpo?.senha != null ? String(corpo.senha) : "",
    nome: String(corpo?.nome || "").trim(),
    lojaId: valorOuNulo(corpo?.lojaId),
    perfil: corpo?.perfil != null ? String(corpo.perfil) : "Operador",
    perfilEnviado: corpo?.perfil != null,
    cargoId: valorOuNulo(corpo?.cargoId),
    ativo: corpo?.ativo !== false,
    idsAcesso: Array.isArray(corpo?.idsAcesso) ? corpo.idsAcesso : [],
    idsAcessoEnviado: Array.isArray(corpo?.idsAcesso),
    persistirPerfil: corpo?.persistirPerfil !== false,
  };
}
type Pedido = ReturnType<typeof lerPedido>;

// ── ações ────────────────────────────────────────────────────

async function criar(operador: Operador, pedido: Pedido) {
  const { email, senha, nome, lojaId, persistirPerfil } = pedido;
  if (!operadorPodeNaLoja(operador, lojaId)) return negar(MENSAGEM_POR_ACAO_OUTRA_EMPRESA.criar, 403);
  const erroSenha = mensagemSenhaInvalida(senha);
  if (erroSenha) return negar(erroSenha, 400);

  let idAuth: string | null = null;
  const contaExistente = await buscarContaAuthPorEmail(email);
  if (contaExistente) {
    const metadados = { ...(contaExistente.user_metadata || {}), nome, loja_id: lojaId };
    const { error } = await banco.auth.admin.updateUserById(contaExistente.id, {
      password: senha,
      email_confirm: true,
      user_metadata: metadados,
    });
    if (error) throw error;
    idAuth = contaExistente.id;
  } else {
    const novaConta = { email, password: senha, email_confirm: true, user_metadata: { nome, loja_id: lojaId } };
    const { data, error } = await banco.auth.admin.createUser(novaConta);
    if (error) throw error;
    idAuth = data.user?.id ?? null;
  }

  let usuario = null;
  if (persistirPerfil) {
    const linha = montarLinhaDeUsuario({
      email, nome, lojaId, perfil: pedido.perfil, cargoId: pedido.cargoId, ativo: pedido.ativo, idsAcesso: pedido.idsAcesso,
    });
    const { data, error } = await banco.from("tab_usuarios").upsert(linha, { onConflict: "email" })
      .select(COLUNAS_PUBLICAS_USUARIO).single();
    if (error) throw error;
    usuario = data;
    // Credencial: só o hash (bcrypt), nunca texto claro.
    if (usuario?.id && senha) await definirHashDaSenha(usuario.id, senha);
  }
  return responderJson({ ok: true, id: idAuth, atualizado: !!contaExistente, usuario });
}

async function atualizar(operador: Operador, pedido: Pedido) {
  const { email, emailAnterior, senha, nome, lojaId, persistirPerfil } = pedido;
  const emailDeBusca = emailAnterior || email;
  const linha = await buscarUsuarioPorEmail(emailDeBusca, "id, email, loja_id, nome, perfil, cargo_id, ids_acesso");
  if (linhaForaDoAlcance(operador, linha)) return negar(MENSAGEM_POR_ACAO_OUTRA_EMPRESA.atualizar, 403);
  const lojaEfetiva = lojaId != null ? lojaId : (linha?.loja_id ?? null);
  if (lojaEfetiva != null && !operadorPodeNaLoja(operador, lojaEfetiva)) {
    return negar(MENSAGEM_POR_ACAO_OUTRA_EMPRESA.atualizar, 403);
  }
  if (senha) {
    const erroSenha = mensagemSenhaInvalida(senha);
    if (erroSenha) return negar(erroSenha, 400);
  }

  let conta = await buscarContaAuthPorEmail(emailDeBusca);
  if (!conta && email !== emailDeBusca) conta = await buscarContaAuthPorEmail(email);

  let idAuth: string | null = null;
  if (!conta) {
    if (!senha) return negar("Informe a senha para criar o login deste usuário.", 400);
    const novaConta = { email, password: senha, email_confirm: true, user_metadata: { nome, loja_id: lojaEfetiva } };
    const { data, error } = await banco.auth.admin.createUser(novaConta);
    if (error) throw error;
    idAuth = data.user?.id ?? null;
  } else {
    const metadadosAtuais = conta.user_metadata || {};
    const alteracao: Record<string, unknown> = {
      email_confirm: true,
      user_metadata: { ...metadadosAtuais, nome, loja_id: lojaEfetiva ?? conta.user_metadata?.loja_id },
    };
    if (senha) Object.assign(alteracao, { password: senha });
    if (email && email !== (conta.email || "").toLowerCase()) Object.assign(alteracao, { email });
    const { error } = await banco.auth.admin.updateUserById(conta.id, alteracao);
    if (error) throw error;
    idAuth = conta.id;
  }

  let usuario = null;
  if (persistirPerfil) {
    const colunas = montarLinhaDeUsuario({
      email,
      nome: nome || linha?.nome || email,
      lojaId: lojaEfetiva,
      perfil: pedido.perfilEnviado ? pedido.perfil : (linha?.perfil || pedido.perfil),
      cargoId: pedido.cargoId != null ? pedido.cargoId : linha?.cargo_id,
      ativo: pedido.ativo,
      idsAcesso: pedido.idsAcessoEnviado ? pedido.idsAcesso : (linha?.ids_acesso || []),
    });
    if (!linha?.id && !senha) return negar("Informe a senha para criar o registro do usuário no banco.", 400);
    const gravacao = linha?.id
      ? banco.from("tab_usuarios").update(colunas).eq("id", linha.id)
      : banco.from("tab_usuarios").upsert(colunas, { onConflict: "email" });
    const { data, error } = await gravacao.select(COLUNAS_PUBLICAS_USUARIO).single();
    if (error) throw error;
    usuario = data;
    // Credencial (se enviada): só o hash (bcrypt), nunca texto claro.
    if (senha && usuario?.id) await definirHashDaSenha(usuario.id, senha);
  }
  return responderJson({ ok: true, id: idAuth, usuario });
}

async function excluir(operador: Operador, pedido: Pedido) {
  const { email, persistirPerfil } = pedido;
  const linha = await buscarUsuarioPorEmail(email, "id, email, loja_id");
  if (linhaForaDoAlcance(operador, linha)) return negar(MENSAGEM_POR_ACAO_OUTRA_EMPRESA.excluir, 403);
  const conta = await buscarContaAuthPorEmail(email);
  if (conta) {
    const { error } = await banco.auth.admin.deleteUser(conta.id);
    if (error) throw error;
  }
  if (persistirPerfil && linha) {
    const { error } = await banco.from("tab_usuarios").delete().eq("id", linha.id);
    if (error) throw error;
  }
  return responderJson({ ok: true, removido: !!conta, perfilRemovido: persistirPerfil });
}

const ACOES: Record<string, (operador: Operador, pedido: Pedido) => Promise<Response>> = { criar, atualizar, excluir };

// ── entrada ──────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CABECALHOS_CORS });
  if (req.method !== "POST") return negar("Método não permitido.", 405);

  try {
    const operador = await identificarOperador(req);
    if (!operador) return negar("Sem permissão para gerenciar usuários de login.", 401);

    const pedido = lerPedido(await req.json());
    if (!Object.hasOwn(ACOES, pedido.acao)) return negar("Ação inválida.", 400);
    if (!pedido.email || !pedido.email.includes("@")) return negar("E-mail inválido.", 400);
    // Curingas de busca não fazem parte de um e-mail válido.
    if ([pedido.email, pedido.emailAnterior].some((valor) => /[%*\\]/.test(valor))) return negar("E-mail inválido.", 400);

    const recusa = await motivoRecusaParaOperadorDeLoja(operador, {
      acao: pedido.acao,
      lojaId: pedido.lojaId,
      emails: [pedido.email, pedido.emailAnterior],
    });
    if (recusa) return negar(recusa, 403);

    return await ACOES[pedido.acao](operador, pedido);
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : "Falha ao sincronizar login no Auth.";
    console.error("[gerenciar-usuario-auth]", mensagem);
    return negar(mensagem, 500);
  }
});

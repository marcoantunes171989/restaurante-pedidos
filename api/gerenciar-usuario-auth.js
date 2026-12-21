// ════════════════════════════════════════════════════════
//  Função serverless (Vercel): /api/gerenciar-usuario-auth
//
//  Mantém o login e o cadastro de usuários coerentes entre duas fontes:
//  o Supabase Auth (auth.users) e a tabela tab_usuarios. Cada ação do
//  painel (criar, atualizar, perfil, excluir) passa por aqui.
//
//  A chave service role existe SÓ no servidor. Para configurar:
//  Vercel → Settings → Environment Variables → SUPABASE_SERVICE_ROLE_KEY
//  (Production e Preview) e depois refazer o deploy. Nunca vai para o front.
//
//  Quem pode chamar: JWT válido de usuário ativo com acesso de administrador
//  (ou administrador geral). Operador de loja só mexe na própria empresa.
// ════════════════════════════════════════════════════════

const TAMANHO_MINIMO_SENHA = 6;
const ITENS_POR_PAGINA_AUTH = 200;
const LIMITE_PAGINAS_AUTH = 50;
const TENTATIVAS_EMAIL_INTERNO = 50;

// ── ambiente e respostas ─────────────────────────────────────

// Primeira variável de ambiente preenchida entre as listadas ("" se nenhuma).
const primeiraVariavel = (...nomes) => nomes.map((nome) => process.env[nome]).find(Boolean) || "";
const urlSupabase = () => primeiraVariavel("SUPABASE_URL", "VITE_SUPABASE_URL");
const chaveAnonima = () => primeiraVariavel("SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY");
const chaveServico = () => primeiraVariavel("SUPABASE_SERVICE_ROLE_KEY");

const TIPO_JSON_UTF8 = "application/json; charset=utf-8";

function enviarJson(res, status, corpo) {
  Object.assign(res, { statusCode: status });
  res.setHeader("Content-Type", TIPO_JSON_UTF8);
  res.end(JSON.stringify(corpo));
}

// Resposta de erro: { error, ...extras }.
const negar = (res, status, error, extras = {}) => enviarJson(res, status, { error, ...extras });

// ── chamadas ao Supabase com a chave de serviço ──────────────

// JSON da resposta; null quando vem vazia ou inválida (ex.: DELETE).
async function lerJsonOuNulo(resposta) {
  try {
    return await resposta.json();
  } catch {
    return null;
  }
}

const cabecalhosDeServico = (adicionais = {}) => ({
  apikey: chaveServico(),
  authorization: `Bearer ${chaveServico()}`,
  ...adicionais,
});

// Erro com o status HTTP anexado, para o handler repassar ao cliente.
const erroComStatus = (mensagem, status) => Object.assign(new Error(mensagem), { status });

async function chamarAuthAdmin(caminho, { method = "GET", body } = {}) {
  const resposta = await fetch(`${urlSupabase()}/auth/v1${caminho}`, {
    method,
    headers: cabecalhosDeServico({ "content-type": "application/json" }),
    body: body ? JSON.stringify(body) : undefined,
  });
  const dados = await lerJsonOuNulo(resposta);
  if (!resposta.ok) {
    const mensagem = dados?.msg || dados?.error_description || dados?.message || dados?.error
      || `Auth Admin HTTP ${resposta.status}`;
    throw erroComStatus(mensagem, resposta.status);
  }
  return dados;
}

// Corpo do PostgREST: JSON quando possível, senão o texto cru; null se vazio.
function interpretarCorpoRest(texto) {
  if (!texto) return null;
  try {
    return JSON.parse(texto);
  } catch {
    return texto;
  }
}

async function chamarRest(caminho, { method = "GET", body, prefer } = {}) {
  const cabecalhos = cabecalhosDeServico({ accept: "application/json", "content-type": "application/json" });
  if (prefer) cabecalhos.prefer = prefer;
  const corpoSerializado = body === undefined || body === null ? undefined : JSON.stringify(body);
  const resposta = await fetch(`${urlSupabase()}/rest/v1${caminho}`, { method, headers: cabecalhos, body: corpoSerializado });
  const dados = interpretarCorpoRest(await resposta.text());
  if (!resposta.ok) {
    const mensagem = dados?.message || dados?.error || dados?.hint || `REST HTTP ${resposta.status}`;
    throw erroComStatus(mensagem, resposta.status);
  }
  return dados;
}

// ── tab_usuarios ─────────────────────────────────────────────

// Só estas colunas voltam nas leituras. Senha e senha_hash ficam de fora de
// propósito: um `select=*` devolveria a credencial.
const COLUNAS_PUBLICAS_USUARIO =
  "id,email,usuario,loja_id,ativo,super_admin,ids_acesso,nome,perfil,cargo_id,permissoes_acoes";

const idVazio = (id) => id === undefined || id === null || id === "";

const emMinusculas = (valor) => String(valor || "").trim().toLowerCase();

const comoLista = (linhas) => (Array.isArray(linhas) ? linhas : []);

// `ilike` sem curinga compara sem diferenciar maiúsculas (há e-mails antigos com caixa mista).
const filtroPorEmail = (email) => `email=ilike.${encodeURIComponent(emMinusculas(email))}`;

// No `ilike` o "_" também é curinga, por isso a linha só vale se o e-mail for idêntico.
async function buscarUsuarioPorEmail(email) {
  const procurado = emMinusculas(email);
  if (!procurado) return null;
  const linhas = await chamarRest(`/tab_usuarios?${filtroPorEmail(procurado)}&select=${COLUNAS_PUBLICAS_USUARIO}`);
  return comoLista(linhas).find((linha) => emMinusculas(linha?.email) === procurado) || null;
}

async function buscarUsuarioPorId(id) {
  if (idVazio(id)) return null;
  const linhas = await chamarRest(`/tab_usuarios?id=eq.${encodeURIComponent(id)}&select=${COLUNAS_PUBLICAS_USUARIO}`);
  return Array.isArray(linhas) && linhas[0] ? linhas[0] : null;
}

// Com `return=representation` o PostgREST devolve uma lista; interessa a primeira linha.
const linhaDaRepresentacao = (resposta) => (Array.isArray(resposta) ? resposta[0] : resposta);

async function gravarUsuarioPorEmail(linha) {
  const opcoes = { method: "POST", prefer: "resolution=merge-duplicates,return=representation", body: [linha] };
  const resposta = await chamarRest(`/tab_usuarios?on_conflict=email&select=${COLUNAS_PUBLICAS_USUARIO}`, opcoes);
  return linhaDaRepresentacao(resposta);
}

async function alterarUsuarioPorId(id, campos) {
  const opcoes = { method: "PATCH", prefer: "return=representation", body: campos };
  const resposta = await chamarRest(`/tab_usuarios?id=eq.${encodeURIComponent(id)}&select=${COLUNAS_PUBLICAS_USUARIO}`, opcoes);
  return linhaDaRepresentacao(resposta);
}

// Se o banco ainda não tem a coluna permissoes_acoes, repete a alteração sem ela.
async function alterarUsuarioTolerandoColuna(id, campos) {
  try {
    return await alterarUsuarioPorId(id, campos);
  } catch (erro) {
    const colunaAusente = campos.permissoes_acoes != null && /permissoes_acoes|column/i.test(String(erro.message || ""));
    if (!colunaAusente) throw erro;
    const { permissoes_acoes: _descartada, ...camposSemPermissoes } = campos;
    return alterarUsuarioPorId(id, camposSemPermissoes);
  }
}

async function removerUsuarioPorId(id) {
  await chamarRest(`/tab_usuarios?id=eq.${encodeURIComponent(id)}`, { method: "DELETE", prefer: "return=minimal" });
}

// Monta as colunas de tab_usuarios a partir do pedido; só entra o que veio definido.
// A senha em texto claro nunca é gravada aqui: ela só vira hash, pela RPC de definirHashDaSenha.
const ehObjeto = (valor) => valor !== null && valor !== undefined && typeof valor === "object";

function montarColunasUsuario({ email, usuario, nome, lojaId, perfil, cargoId, ativo, idsAcesso, permissoesAcoes }) {
  const aparar = (valor) => String(valor).trim();
  const colunas = {
    email: email != null ? aparar(email).toLowerCase() : undefined,
    usuario: usuario != null ? (aparar(usuario) || undefined) : undefined,
    nome: nome != null ? (aparar(nome) || undefined) : undefined,
    perfil: perfil != null ? (aparar(perfil) || "Operador") : undefined,
    ativo: [true, false].includes(ativo) ? ativo : undefined,
    ids_acesso: idsAcesso instanceof Array ? idsAcesso : undefined,
    permissoes_acoes: ehObjeto(permissoesAcoes) ? permissoesAcoes : undefined,
  };
  if (lojaId != null && lojaId !== "") colunas.loja_id = lojaId;
  if (cargoId != null && cargoId !== "") colunas.cargo_id = Number(cargoId);
  return Object.fromEntries(Object.entries(colunas).filter(([, valor]) => valor !== undefined));
}

// Grava a senha só como hash (bcrypt), pela RPC com chave de serviço. Falha em voz alta:
// o login depende desse hash.
async function definirHashDaSenha(id, senha) {
  if (id == null || senha == null || String(senha) === "") return;
  const retorno = await chamarRest("/rpc/app_definir_senha_hash", {
    method: "POST",
    body: { p_id: Number(id), p_senha: String(senha) },
  });
  if (retorno && retorno.ok === false) {
    throw new Error(`Falha ao gravar a credencial (hash): ${retorno.code || "erro"}`);
  }
}

// Nenhuma resposta pode carregar chave sensível, nem aninhada.
const CHAVES_SENSIVEIS = ["senha", "password", "senha_hash", "password_hash", "secret", "token"];
function removerSegredos(valor) {
  if (Array.isArray(valor)) return valor.map(removerSegredos);
  if (!valor || typeof valor !== "object") return valor;
  const limpo = {};
  for (const [chave, conteudo] of Object.entries(valor)) {
    if (!CHAVES_SENSIVEIS.includes(String(chave).toLowerCase())) limpo[chave] = removerSegredos(conteudo);
  }
  return limpo;
}

// ── login por usuário (migrations 298, 300 e 301) ────────────

// Nome de acesso: único por empresa.
const FORMATO_USUARIO = /^[A-Za-z0-9._+-]{2,40}$/;
// Domínio do e-mail interno, gerado quando o cadastro não traz e-mail.
const DOMINIO_EMAIL_INTERNO = "login.pedidoprime.local";

// O usuário fica como foi digitado; só a comparação ignora a caixa (migration 301).
const aparaUsuario = (valor) => String(valor ?? "").trim();

function mensagemUsuarioInvalido(usuario) {
  if (!usuario) return "Informe o usuário de acesso.";
  if (!FORMATO_USUARIO.test(usuario)) {
    return "Usuário deve ter de 2 a 40 caracteres: letras, números, ponto, hífen ou sublinhado (sem espaços).";
  }
  return null;
}

// Empresa como texto comparável (null = sem empresa), vinda do banco ou do pedido.
const empresaDaLinha = (linha) => (linha.loja_id == null ? null : String(linha.loja_id));
const empresaDoPedido = (lojaId) => (lojaId == null || lojaId === "" ? null : String(lojaId));

// Filtro para ignorar o próprio registro quando ele está sendo editado.
const registroDiferenteDe = (idIgnorado) => (linha) => idIgnorado == null || String(linha.id) !== String(idIgnorado);

// Recusa (texto) se o usuário já existe na empresa, ou se é o nome de um administrador
// geral (que entra por qualquer empresa). Sem conflito, devolve null.
async function motivoUsuarioIndisponivel(usuario, lojaId, idIgnorado = null) {
  const procurado = usuario.toLowerCase();
  const linhas = await chamarRest(`/tab_usuarios?usuario=ilike.${encodeURIComponent(procurado)}&select=id,loja_id,super_admin,usuario`);
  const iguais = comoLista(linhas)
    .filter((linha) => String(linha?.usuario || "").toLowerCase() === procurado)
    .filter(registroDiferenteDe(idIgnorado));
  if (iguais.some((linha) => linha.super_admin)) return "Este usuário é reservado. Escolha outro nome de acesso.";
  const empresa = empresaDoPedido(lojaId);
  if (iguais.some((linha) => empresaDaLinha(linha) === empresa)) {
    return "Este usuário já existe nesta empresa. Escolha outro nome de acesso.";
  }
  return null;
}

// Nome completo também é único por loja (migration 300).
async function motivoNomeIndisponivel(nome, lojaId, idIgnorado = null) {
  const procurado = emMinusculas(nome);
  if (!procurado) return null;
  const linhas = await chamarRest(`/tab_usuarios?nome=ilike.${encodeURIComponent(procurado)}&select=id,loja_id,nome`);
  const empresa = empresaDoPedido(lojaId);
  const jaExiste = comoLista(linhas)
    .filter((linha) => emMinusculas(linha?.nome) === procurado)
    .filter(registroDiferenteDe(idIgnorado))
    .some((linha) => empresaDaLinha(linha) === empresa);
  return jaExiste ? "Já existe um usuário com este nome nesta loja." : null;
}

// E-mail interno (nunca exibido) para quem é cadastrado só com o nome de usuário.
async function criarEmailInterno(usuario, lojaId) {
  const prefixo = `u${lojaId ?? 0}.${usuario.toLowerCase().replace(/[^a-z0-9._-]/g, "")}`;
  for (let tentativa = 1; tentativa <= TENTATIVAS_EMAIL_INTERNO; tentativa += 1) {
    const sufixo = tentativa === 1 ? prefixo : `${prefixo}${tentativa}`;
    const candidato = `${sufixo}@${DOMINIO_EMAIL_INTERNO}`;
    const ocupado = (await buscarUsuarioPorEmail(candidato)) || (await buscarContaAuthPorEmail(candidato));
    if (!ocupado) return candidato;
  }
  throw new Error("Não foi possível gerar o acesso interno do usuário.");
}

// ── Supabase Auth ────────────────────────────────────────────

const contaComEmail = (procurado) => (conta) => (conta.email || "").toLowerCase() === procurado;

async function buscarContaAuthPorEmail(email) {
  const procurado = emMinusculas(email);
  if (!procurado) return null;
  // Primeiro o filtro direto do GoTrue, que evita percorrer todos os usuários.
  try {
    const dados = await chamarAuthAdmin(`/admin/users?email=${encodeURIComponent(procurado)}`);
    const candidatas = dados?.users || (dados?.id ? [dados] : []);
    const encontrada = candidatas.find(contaComEmail(procurado));
    if (encontrada) return encontrada;
  } catch { /* segue para a busca paginada */ }
  for (let pagina = 1; pagina <= LIMITE_PAGINAS_AUTH; pagina += 1) {
    const dados = await chamarAuthAdmin(`/admin/users?page=${pagina}&per_page=${ITENS_POR_PAGINA_AUTH}`);
    const contas = dados?.users || [];
    const encontrada = contas.find(contaComEmail(procurado));
    if (encontrada) return encontrada;
    if (contas.length < ITENS_POR_PAGINA_AUTH) return null;
  }
  return null;
}

// Conta recém-criada: conforme a versão do GoTrue, o id vem na raiz ou dentro de `user`.
const idDaContaNova = (conta) => conta?.id || conta?.user?.id || null;

// Confirmação pós-gravação: relê a conta pela Admin API e confere id, e-mail e se não
// está banida. Nunca tenta autenticar com a chave de serviço e nunca devolve senha,
// hash ou chave em erro algum.
function erroProvisionamento(mensagem) {
  return Object.assign(new Error(mensagem), { code: "AUTH_NOT_CONFIRMED" });
}

const contaEstaBanida = (conta) => !!conta.banned_until && new Date(conta.banned_until) > new Date();

async function conferirProvisionamentoNoAuth(idAuth, emailEsperado) {
  const esperado = emMinusculas(emailEsperado);
  if (!idAuth || !esperado) throw erroProvisionamento("Não foi possível confirmar o provisionamento do acesso.");
  const resposta = await chamarAuthAdmin(`/admin/users/${idAuth}`).catch(() => {
    throw erroProvisionamento("Não foi possível reconfirmar o usuário no Auth após a gravação.");
  });
  const conta = resposta?.user || resposta || {};
  if (conta.id !== idAuth || emMinusculas(conta.email) !== esperado || contaEstaBanida(conta)) {
    throw erroProvisionamento("A conta no Auth não corresponde ao esperado após a gravação.");
  }
}

// Depois de trocar a senha, confirma no Auth que a conta ficou como esperado.
async function senhaConfere(idAuth, email) {
  const divergiu = await conferirProvisionamentoNoAuth(idAuth, email).then(() => false, () => true);
  return !divergiu;
}

// Corpo do POST /admin/users: conta nova já confirmada, com nome e loja nos metadados.
const corpoDeContaNova = ({ email, senha, nome, lojaId }) => {
  const metadados = { nome, loja_id: lojaId };
  return { email, password: senha, email_confirm: true, user_metadata: metadados };
};

const recusarSenhaNaoConfirmada = (res) =>
  negar(res, 500, "A nova senha não pôde ser confirmada. Tente novamente.", { code: "PASSWORD_INCONSISTENT" });

// ── permissões de quem está operando ─────────────────────────

// Perfis administrativos que gerenciam usuários da própria loja. É o mesmo conjunto
// que app_listar_usuarios reconhece (migration 095): quem vê a tela é quem pode salvar.
const PERFIS_ADMINISTRATIVOS = new Set([
  "admin", "administrador", "admin geral", "administrador geral",
  "gestor", "gerente",
]);
const perfilEhAdministrativo = (perfil) => PERFIS_ADMINISTRATIVOS.has(emMinusculas(perfil));

// Administra quem é super_admin, tem "admin" em ids_acesso ou perfil administrativo.
// O isolamento por loja vem depois, em operadorPodeNaLoja.
function temAcessoAdministrativo(linha) {
  const idsAcesso = Array.isArray(linha.ids_acesso) ? linha.ids_acesso : [];
  return !!linha.super_admin || idsAcesso.includes("admin") || perfilEhAdministrativo(linha.perfil);
}

function extrairTokenBearer(req) {
  const cabecalho = req.headers.authorization || req.headers.Authorization || "";
  return cabecalho.startsWith("Bearer ") ? cabecalho.slice(7).trim() : "";
}

// Identifica quem chamou: valida o JWT no GoTrue e confere o cadastro em tab_usuarios.
// O `apikey` só precisa ser uma chave válida do projeto (o usuário é identificado pelo
// Bearer). A chave de serviço é preferida porque o handler já exigiu que ela exista;
// depender só da chave anônima negaria até o administrador geral quando ela faltasse
// no ambiente da função.
async function identificarOperador(req) {
  const token = extrairTokenBearer(req);
  const apikey = chaveServico() || chaveAnonima();
  const url = urlSupabase();
  if (!token || !apikey || !url) return null;
  const resposta = await fetch(`${url}/auth/v1/user`, { headers: { apikey, authorization: `Bearer ${token}` } });
  if (!resposta.ok) return null;
  const email = ((await resposta.json())?.email || "").trim();
  if (email === "") return null;
  const cadastro = await buscarUsuarioPorEmail(email);
  const semAcesso = !cadastro || cadastro.ativo === false;
  if (semAcesso || !temAcessoAdministrativo(cadastro)) return null;
  return { email, lojaId: cadastro.loja_id ?? null, superAdmin: !!cadastro.super_admin };
}

// Administrador geral mexe em qualquer loja; os demais, só na própria.
function operadorPodeNaLoja(operador, lojaAlvo) {
  const lojaIndefinida = idVazio(lojaAlvo);
  return !!operador.superAdmin || (!lojaIndefinida && String(operador.lojaId) === String(lojaAlvo));
}

// Operador de loja não mexe em usuário de outra loja; só o administrador geral.
const linhaForaDoAlcance = (operador, linha) =>
  !!linha && !operadorPodeNaLoja(operador, linha.loja_id) && !operador.superAdmin;

function mensagemSenhaInvalida(senha) {
  const curta = !senha || String(senha).length < TAMANHO_MINIMO_SENHA;
  return curta ? `Senha deve ter no mínimo ${TAMANHO_MINIMO_SENHA} caracteres (exigência do login).` : null;
}

const MENSAGEM_EDITAR_OUTRA_EMPRESA = "Só é possível editar usuários da sua empresa.";
const MENSAGEM_POR_ACAO_OUTRA_EMPRESA = {
  criar: "Só é possível cadastrar usuários da sua empresa.",
  atualizar: MENSAGEM_EDITAR_OUTRA_EMPRESA,
  perfil: MENSAGEM_EDITAR_OUTRA_EMPRESA,
  excluir: "Só é possível excluir usuários da sua empresa.",
};
const MENSAGEM_EMAIL_DE_OUTRO_ACESSO =
  "Só é possível usar um e-mail sem acesso anterior ou de um usuário da sua empresa. Fale com o administrador geral.";
const MENSAGEM_ALTERAR_ADMIN_GERAL =
  "Só é possível alterar um administrador geral com acesso de administrador geral.";

// Quem não é administrador geral só mexe na própria empresa. Confere a empresa pedida
// e cada conta que o pedido alcança (id, e-mail atual e e-mail novo), já que cada ação
// localiza o alvo por um desses campos. Devolve a recusa, ou null se está liberado.
async function motivoRecusaParaOperadorDeLoja(operador, { acao, lojaId, usuarioId, emails }) {
  if (operador.superAdmin) return null;
  const mensagemOutraEmpresa = MENSAGEM_POR_ACAO_OUTRA_EMPRESA[acao];
  if (lojaId != null && !operadorPodeNaLoja(operador, lojaId)) return mensagemOutraEmpresa;

  const contasAlcancadas = [];
  if (acao === "perfil" && usuarioId != null) {
    const linha = await buscarUsuarioPorId(usuarioId);
    if (linha) contasAlcancadas.push(linha);
  }
  for (const email of new Set(emails.filter((valor) => valor.includes("@")))) {
    const linha = await buscarUsuarioPorEmail(email);
    if (linha) contasAlcancadas.push(linha);
    else if (await buscarContaAuthPorEmail(email)) return MENSAGEM_EMAIL_DE_OUTRO_ACESSO;
  }
  if (contasAlcancadas.some((conta) => !operadorPodeNaLoja(operador, conta.loja_id))) return mensagemOutraEmpresa;
  if (contasAlcancadas.some((conta) => conta.super_admin)) return MENSAGEM_ALTERAR_ADMIN_GERAL;
  return null;
}

// ── leitura do pedido ────────────────────────────────────────

const vazioViraNulo = (valor) => (valor != null && valor !== "" ? valor : null);

const textoAparado = (valor) => String(valor || "").trim();
const textoAparadoMinusculo = (valor) => textoAparado(valor).toLowerCase();
const objetoOuIndefinido = (valor) => (valor != null && typeof valor === "object" ? valor : undefined);

// Normaliza o corpo recebido. O que o corpo não traz fica vazio ou `undefined`.
function lerPedido(corpo, operador) {
  return {
    acao: textoAparado(corpo.acao),
    email: textoAparadoMinusculo(corpo.email),
    // Nome de acesso (login por usuário). Vazio = não altera; ao criar, o banco usa
    // o trecho do e-mail antes do "@".
    usuarioAcesso: corpo.usuario != null ? aparaUsuario(corpo.usuario) : "",
    emailAnterior: textoAparadoMinusculo(corpo.emailAnterior),
    // A senha segue exatamente como foi digitada (a caixa importa).
    senha: corpo.senha != null ? String(corpo.senha) : "",
    nome: textoAparado(corpo.nome),
    lojaId: vazioViraNulo(corpo.lojaId),
    perfil: corpo.perfil != null ? String(corpo.perfil) : "Operador",
    cargoId: vazioViraNulo(corpo.cargoId),
    ativo: typeof corpo.ativo === "boolean" ? corpo.ativo : undefined,
    idsAcesso: Array.isArray(corpo.idsAcesso) ? corpo.idsAcesso : undefined,
    permissoesAcoes: objetoOuIndefinido(corpo.permissoesAcoes),
    usuarioId: vazioViraNulo(corpo.usuarioId),
    perfilEnviado: corpo.perfil != null,
    // persistirPerfil=false grava só no Auth (compatibilidade) e vale só para o
    // administrador geral; o padrão grava também em tab_usuarios.
    persistirPerfil: !(corpo.persistirPerfil === false && operador.superAdmin),
  };
}

// ── ações ────────────────────────────────────────────────────

// Verificações de duplicidade do cadastro novo. Devolve { status, mensagem, code } ou null.
async function conferirDuplicidadeNaCriacao({ email, nome, lojaId, usuarioAcesso, persistirPerfil }) {
  if (usuarioAcesso && persistirPerfil) {
    const mesmoEmail = await buscarUsuarioPorEmail(email);
    const motivo = await motivoUsuarioIndisponivel(usuarioAcesso, lojaId, mesmoEmail?.id ?? null);
    if (motivo) return { motivo, code: "USUARIO_EM_USO" };
  }
  if (nome && persistirPerfil) {
    const mesmoEmail = await buscarUsuarioPorEmail(email);
    const motivo = await motivoNomeIndisponivel(nome, lojaId, mesmoEmail?.id ?? null);
    if (motivo) return { motivo, code: "NOME_EM_USO" };
  }
  return null;
}

// Colunas de tab_usuarios na ação "criar": o que o pedido não traz assume o padrão do cadastro novo.
function colunasDoCadastro(pedido, { email, nome, lojaId, usuarioAcesso }) {
  return montarColunasUsuario({
    email,
    usuario: usuarioAcesso || undefined,
    nome,
    lojaId,
    perfil: pedido.perfil,
    cargoId: pedido.cargoId,
    ativo: pedido.ativo !== false,
    idsAcesso: Array.isArray(pedido.idsAcesso) ? pedido.idsAcesso : [],
    permissoesAcoes: pedido.permissoesAcoes || {},
  });
}

// Cria (ou assume, se o e-mail já existir) a conta no Auth. Devolve o id.
async function criarOuAtualizarContaAuth(existente, { email, senha, nome, lojaId }) {
  const metadados = { ...(existente?.user_metadata || {}), nome, loja_id: lojaId };
  if (!existente) {
    const corpoCriacao = corpoDeContaNova({ email, senha, nome, lojaId });
    const nova = await chamarAuthAdmin("/admin/users", { method: "POST", body: corpoCriacao });
    return idDaContaNova(nova);
  }
  const corpoAtualizacao = { password: senha, email_confirm: true, user_metadata: metadados };
  await chamarAuthAdmin(`/admin/users/${existente.id}`, { method: "PUT", body: corpoAtualizacao });
  return existente.id;
}

// Desfaz o que a operação criou agora (conta Auth e linha de tab_usuarios), sem mascarar o erro original.
async function desfazerCriacao({ idAuthCriado, idLinhaCriada }) {
  if (idAuthCriado) {
    try { await chamarAuthAdmin(`/admin/users/${idAuthCriado}`, { method: "DELETE" }); } catch { /* o erro original é registrado depois */ }
  }
  if (idLinhaCriada != null) {
    try { await removerUsuarioPorId(idLinhaCriada); } catch { /* o erro original é registrado depois */ }
  }
}

// Falha fechada: Auth, tab_usuarios e hash são coordenados e só há sucesso se a conta
// provisionada confere. O que foi criado nesta chamada é desfeito se algo falhar; uma
// linha órfã em tab_usuarios (sem login) travaria o e-mail como "já vinculado".
async function criar(res, operador, pedido) {
  const { email, senha, nome, lojaId, usuarioAcesso, persistirPerfil } = pedido;
  if (!operadorPodeNaLoja(operador, lojaId)) {
    return negar(res, 403, "Só é possível cadastrar usuários da sua empresa.");
  }
  const erroSenha = mensagemSenhaInvalida(senha);
  if (erroSenha) return negar(res, 400, erroSenha);
  const duplicidade = await conferirDuplicidadeNaCriacao(pedido);
  if (duplicidade) return negar(res, 409, duplicidade.motivo, { code: duplicidade.code });

  const contaExistente = await buscarContaAuthPorEmail(email);
  const contaCriadaAgora = !contaExistente;
  const linhaAnterior = persistirPerfil ? await buscarUsuarioPorEmail(email) : null;
  let idAuth = null;
  let idLinhaCriada = null;
  try {
    idAuth = await criarOuAtualizarContaAuth(contaExistente, { email, senha, nome, lojaId });

    const usuario = persistirPerfil
      ? await gravarUsuarioPorEmail(colunasDoCadastro(pedido, { email, nome, lojaId, usuarioAcesso }))
      : null;
    if (!linhaAnterior && usuario?.id) idLinhaCriada = usuario.id;
    if (usuario?.id) await definirHashDaSenha(usuario.id, senha);

    await conferirProvisionamentoNoAuth(idAuth, email);

    return enviarJson(res, 200, removerSegredos({ ok: true, id: idAuth, atualizado: !!contaExistente, usuario }));
  } catch (erro) {
    await desfazerCriacao({ idAuthCriado: contaCriadaAgora ? idAuth : null, idLinhaCriada });
    console.error("[gerenciar-usuario-auth] criar falhou (rollback):", erro?.message || erro);
    return negar(res, 500, "Não foi possível concluir o cadastro do usuário. Nenhum acesso parcial foi mantido.", {
      code: "CREATE_INCONSISTENT",
    });
  }
}

// Alinha o Auth depois de alterar tab_usuarios (ação "perfil").
// Devolve o id da conta mexida, ou null se não havia o que alinhar.
async function alinharContaAuthDoPerfil(linha, { emailNovo, senha, nome }) {
  let conta = await buscarContaAuthPorEmail(linha.email);
  if (!conta && emailNovo !== linha.email) conta = await buscarContaAuthPorEmail(emailNovo);
  const nomeNosMetadados = nome || linha.nome;
  if (conta?.id) {
    const alteracao = {
      email_confirm: true,
      user_metadata: { ...(conta.user_metadata || {}), nome: nomeNosMetadados, loja_id: linha.loja_id },
    };
    if (senha) Object.assign(alteracao, { password: senha });
    if (emailNovo && emailNovo !== String(conta.email || "").toLowerCase()) alteracao.email = emailNovo;
    await chamarAuthAdmin(`/admin/users/${conta.id}`, { method: "PUT", body: alteracao });
    return conta.id;
  }
  if (!senha) return null;
  const corpoNovaConta = corpoDeContaNova({ email: emailNovo, senha, nome: nomeNosMetadados, lojaId: linha.loja_id });
  return idDaContaNova(await chamarAuthAdmin("/admin/users", { method: "POST", body: corpoNovaConta }));
}

// Colunas da ação "perfil": só vai o que o pedido traz de fato.
function colunasDoPerfil(pedido, emailNovo) {
  const { usuarioAcesso, nome, lojaId } = pedido;
  const vazioViraIndefinido = (valor) => valor || undefined;
  const identificacao = {
    email: emailNovo,
    usuario: vazioViraIndefinido(usuarioAcesso),
    nome: vazioViraIndefinido(nome),
    lojaId: lojaId ?? undefined,
  };
  return montarColunasUsuario({
    ...identificacao,
    perfil: pedido.perfilEnviado ? pedido.perfil : undefined,
    cargoId: pedido.cargoId != null ? pedido.cargoId : undefined,
    ativo: pedido.ativo,
    idsAcesso: pedido.idsAcesso,
    permissoesAcoes: pedido.permissoesAcoes,
  });
}

// Alinha o Auth no "perfil": sem senha vira aviso (melhor esforço); com senha a falha é fechada.
// Devolve { id } ou { falhou: true }.
async function alinharAuthDoPerfilComTolerancia(linha, dados) {
  try {
    return { id: await alinharContaAuthDoPerfil(linha, dados) };
  } catch (erro) {
    if (!dados.senha) {
      console.warn("[gerenciar-usuario-auth] Auth best-effort (perfil):", erro?.message || erro);
      return { id: null };
    }
    console.error("[gerenciar-usuario-auth] Auth password sync FALHOU (perfil):", erro?.message || erro);
    return { falhou: true };
  }
}

// Atualiza tab_usuarios (cadastro, permissões, ativo); a senha é opcional.
async function atualizarPerfil(res, operador, pedido) {
  const { email, emailAnterior, senha, nome, lojaId, usuarioAcesso, usuarioId } = pedido;
  const linha = usuarioId
    ? await buscarUsuarioPorId(usuarioId)
    : await buscarUsuarioPorEmail(emailAnterior || email);
  if (!linha) return negar(res, 404, "Usuário não encontrado no banco.");
  if (linhaForaDoAlcance(operador, linha)) return negar(res, 403, MENSAGEM_EDITAR_OUTRA_EMPRESA);
  const recusaSenha = senha ? mensagemSenhaInvalida(senha) : null;
  if (recusaSenha) return negar(res, 400, recusaSenha);
  const emailNovo = email?.includes("@") ? email : linha.email;
  const lojaAlvo = lojaId ?? linha.loja_id;
  if (usuarioAcesso) {
    const motivo = await motivoUsuarioIndisponivel(usuarioAcesso, lojaAlvo, linha.id);
    if (motivo) return negar(res, 409, motivo, { code: "USUARIO_EM_USO" });
  }
  if (nome) {
    const motivo = await motivoNomeIndisponivel(nome, lojaAlvo, linha.id);
    if (motivo) return negar(res, 409, motivo, { code: "NOME_EM_USO" });
  }
  const colunas = colunasDoPerfil(pedido, emailNovo);
  if (!Object.keys(colunas).length) return negar(res, 400, "Nenhum campo para atualizar.");

  const usuario = await alterarUsuarioTolerandoColuna(linha.id, colunas);
  const idParaHash = usuario?.id ?? linha?.id;
  if (senha && idParaHash) await definirHashDaSenha(idParaHash, senha);

  // Trocar a senha exige o Auth em sincronia (falha fechada). Para nome, e-mail ou
  // metadados basta o melhor esforço.
  let idAuthAlinhado = null;
  const emailMudou = emailNovo && emailNovo !== String(linha.email || "").toLowerCase();
  if (senha || emailMudou || nome) {
    const alinhamento = await alinharAuthDoPerfilComTolerancia(linha, { emailNovo, senha, nome });
    if (alinhamento.falhou) {
      return negar(res, 500, "Não foi possível concluir a redefinição de senha. Tente novamente.", {
        code: "PASSWORD_SYNC_FAILED",
      });
    }
    idAuthAlinhado = alinhamento.id;
  }
  if (senha && !(await senhaConfere(idAuthAlinhado, emailNovo))) return recusarSenhaNaoConfirmada(res);
  return enviarJson(res, 200, removerSegredos({ ok: true, usuario }));
}

// Colunas de tab_usuarios na ação "atualizar": o que o pedido não traz vem da linha atual.
function colunasDaAtualizacao(pedido, linha, lojaEfetiva) {
  return montarColunasUsuario({
    email: pedido.email,
    usuario: pedido.usuarioAcesso || undefined,
    nome: pedido.nome || linha?.nome,
    lojaId: lojaEfetiva,
    perfil: pedido.perfilEnviado ? pedido.perfil : (linha?.perfil || pedido.perfil),
    cargoId: pedido.cargoId != null ? pedido.cargoId : linha?.cargo_id,
    ativo: typeof pedido.ativo === "boolean" ? pedido.ativo : (linha?.ativo !== false),
    idsAcesso: Array.isArray(pedido.idsAcesso) ? pedido.idsAcesso : (linha?.ids_acesso || []),
    permissoesAcoes: pedido.permissoesAcoes != null ? pedido.permissoesAcoes : undefined,
  });
}

// Atualiza a conta que já existe no Auth (metadados, senha e e-mail só se mudaram). Devolve o id.
async function atualizarContaAuthExistente(conta, { email, senha, nome, lojaEfetiva }) {
  const metadadosAtuais = conta.user_metadata || {};
  const alteracao = Object.assign({ email_confirm: true }, {
    user_metadata: { ...metadadosAtuais, nome, loja_id: lojaEfetiva ?? conta.user_metadata?.loja_id },
  });
  if (senha) Object.assign(alteracao, { password: senha });
  if (email && email !== (conta.email || "").toLowerCase()) Object.assign(alteracao, { email });
  await chamarAuthAdmin(`/admin/users/${conta.id}`, { method: "PUT", body: alteracao });
  return conta.id;
}

// Grava o perfil na ação "atualizar": altera a linha existente ou cria uma; com senha, grava o hash.
async function gravarPerfilDaAtualizacao({ pedido, linha, lojaEfetiva, senha }) {
  const colunas = colunasDaAtualizacao(pedido, linha, lojaEfetiva);
  const usuario = linha?.id
    ? await alterarUsuarioTolerandoColuna(linha.id, colunas)
    : await gravarUsuarioPorEmail(colunas);
  if (senha && usuario?.id) await definirHashDaSenha(usuario.id, senha);
  return usuario;
}

async function atualizar(res, operador, pedido) {
  const { email, emailAnterior, senha, nome, lojaId, usuarioAcesso, persistirPerfil } = pedido;
  const emailDeBusca = emailAnterior || email;
  const linha = await buscarUsuarioPorEmail(emailDeBusca);
  if (linhaForaDoAlcance(operador, linha)) return negar(res, 403, MENSAGEM_EDITAR_OUTRA_EMPRESA);
  const lojaEfetiva = lojaId != null ? lojaId : (linha?.loja_id ?? null);
  if (lojaEfetiva != null && !operadorPodeNaLoja(operador, lojaEfetiva)) {
    return negar(res, 403, MENSAGEM_EDITAR_OUTRA_EMPRESA);
  }
  const erroSenhaNova = senha ? mensagemSenhaInvalida(senha) : null;
  if (erroSenhaNova) return negar(res, 400, erroSenhaNova);
  if (usuarioAcesso && persistirPerfil) {
    const motivo = await motivoUsuarioIndisponivel(usuarioAcesso, lojaEfetiva, linha?.id ?? null);
    if (motivo) return negar(res, 409, motivo, { code: "USUARIO_EM_USO" });
  }
  if (nome && persistirPerfil) {
    const motivo = await motivoNomeIndisponivel(nome, lojaEfetiva, linha?.id ?? null);
    if (motivo) return negar(res, 409, motivo, { code: "NOME_EM_USO" });
  }

  let conta = await buscarContaAuthPorEmail(emailDeBusca);
  if (!conta && email !== emailDeBusca) conta = await buscarContaAuthPorEmail(email);

  if (!conta && !senha) return negar(res, 400, "Informe a senha para criar o login deste usuário.");
  const idAuth = conta
    ? await atualizarContaAuthExistente(conta, { email, senha, nome, lojaEfetiva })
    : idDaContaNova(await chamarAuthAdmin("/admin/users", {
      method: "POST",
      body: corpoDeContaNova({ email, senha, nome, lojaId: lojaEfetiva }),
    }));

  if (persistirPerfil && !linha?.id && !senha) {
    return negar(res, 400, "Informe a senha para criar o registro do usuário no banco.");
  }
  const usuario = persistirPerfil ? await gravarPerfilDaAtualizacao({ pedido, linha, lojaEfetiva, senha }) : null;
  if (senha && !(await senhaConfere(idAuth, email))) return recusarSenhaNaoConfirmada(res);
  return enviarJson(res, 200, removerSegredos({ ok: true, id: idAuth, usuario }));
}

async function excluir(res, operador, pedido) {
  const linha = await buscarUsuarioPorEmail(pedido.email);
  if (linhaForaDoAlcance(operador, linha)) {
    return negar(res, 403, "Só é possível excluir usuários da sua empresa.");
  }
  const conta = await buscarContaAuthPorEmail(pedido.email);
  if (conta) await chamarAuthAdmin(`/admin/users/${conta.id}`, { method: "DELETE" });
  if (pedido.persistirPerfil && linha) await removerUsuarioPorId(linha.id);
  return enviarJson(res, 200, { ok: true, removido: !!conta, perfilRemovido: pedido.persistirPerfil });
}

const ACOES = { criar, perfil: atualizarPerfil, atualizar, excluir };

// ── entrada ──────────────────────────────────────────────────

const CABECALHOS_PREFLIGHT = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function responderPreflight(res) {
  Object.assign(res, { statusCode: 204 });
  for (const [nome, valor] of Object.entries(CABECALHOS_PREFLIGHT)) res.setHeader(nome, valor);
  return res.end();
}

function lerCorpo(req) {
  let corpo = req.body;
  if (typeof corpo === "string") {
    try { corpo = JSON.parse(corpo); } catch { corpo = {}; }
  }
  return corpo || {};
}

// Validações comuns a todas as ações. Devolve a recusa { status, error } ou null.
// Pode preencher pedido.email (e-mail interno de quem é cadastrado só com usuário).
async function validarPedido(pedido) {
  if (!Object.hasOwn(ACOES, pedido.acao)) return { status: 400, error: "Ação inválida." };
  if (pedido.usuarioAcesso) {
    const erroUsuario = mensagemUsuarioInvalido(pedido.usuarioAcesso);
    if (erroUsuario) return { status: 400, error: erroUsuario };
  }
  // No cadastro o e-mail é opcional: sem ele, o acesso usa um e-mail interno.
  if (pedido.acao === "criar" && !pedido.email) {
    const erroUsuario = mensagemUsuarioInvalido(pedido.usuarioAcesso);
    if (erroUsuario) return { status: 400, error: erroUsuario };
    pedido.email = await criarEmailInterno(pedido.usuarioAcesso, pedido.lojaId);
  }
  // A ação "perfil" pode vir só com usuarioId (ex.: só ids_acesso ou ativo).
  if (pedido.acao !== "perfil" && (!pedido.email || !pedido.email.includes("@"))) {
    return { status: 400, error: "E-mail inválido." };
  }
  // Curingas de busca não fazem parte de um e-mail válido.
  if ([pedido.email, pedido.emailAnterior].some((valor) => /[%*\\]/.test(valor))) {
    return { status: 400, error: "E-mail inválido." };
  }
  return null;
}

export default async function handler(requisicao, res) {
  if (requisicao.method === "OPTIONS") return responderPreflight(res);
  if (requisicao.method !== "POST") return negar(res, 405, "Método não permitido.");

  if (!chaveServico() || !urlSupabase()) {
    return negar(res, 503, "Configuração do Supabase ausente na Vercel. Defina as variáveis de ambiente e faça redeploy.");
  }

  const corpo = lerCorpo(requisicao);

  try {
    const operador = await identificarOperador(requisicao);
    if (!operador) return negar(res, 401, "Sem permissão para gerenciar usuários de login.");

    const pedido = lerPedido(corpo, operador);
    const invalido = await validarPedido(pedido);
    if (invalido) return negar(res, invalido.status, invalido.error);

    const recusa = await motivoRecusaParaOperadorDeLoja(operador, {
      acao: pedido.acao,
      lojaId: pedido.lojaId,
      usuarioId: pedido.usuarioId,
      emails: [pedido.email, pedido.emailAnterior],
    });
    if (recusa) return negar(res, 403, recusa);

    return await ACOES[pedido.acao](res, operador, pedido);
  } catch (erro) {
    console.error("[gerenciar-usuario-auth]", erro);
    return negar(res, erro.status && erro.status < 500 ? erro.status : 500, erro.message || "Falha ao sincronizar login no Auth.");
  }
}

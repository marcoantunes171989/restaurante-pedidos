// Cadastro de usuários e acessos do App, fora do componente gigante.
//
// As ações recebem tudo por `ctx`, que o App remonta a cada render (estado
// atual + setters + serviços). O ctx é lido NO MOMENTO DA CHAMADA, para manter
// as closures do render. Senha: a do admin logado só circula em memória (nunca
// em storage) e a lista global de usuários nunca guarda senha.
//
// ctx = {
//   currentUser, canAccess(user, id), notify(tipo, texto), auditar(...), dbReady,
//   lojaAtual, isSuperAdmin, users, cargos, userForm,
//   setUsers, setCurrentUser, setReautenticarAdmin,
//   servicos: { usandoSupabaseAuth, gerenciarUsuarioAuth, mapUsuarioDb,
//     persistirUsuarioCampos, criarUsuarioNoBanco, excluirUsuario,
//     acessosIniciaisDoPerfil, SENHA_MIN_AUTH },
// }

const ERRO_SEM_PERMISSAO = "Usuário sem permissão administrativa.";

// Erro de validação com `code`, que o modal de usuário mostra inline.
const erroDeCadastro = (mensagem, code) => Object.assign(new Error(mensagem), { code });

const minusculo = (v) => String(v || "").toLowerCase();
const mesmaLoja = (a, b) => String(a.lojaId ?? "") === String(b ?? "");

// Duplicidades (a API continua sendo a fonte da verdade). Na edição, o próprio
// usuário (`ignorarId`) fica de fora.
function conferirDuplicidades(users, { edicao = false, ignorarId, email, usuario, nome, lojaId }) {
  const outros = edicao ? users.filter((u) => u.id !== ignorarId) : users;
  if (email && outros.some((u) => minusculo(u.email) === email)) {
    throw erroDeCadastro("Este e-mail já está vinculado a outro usuário.", "DUPLICATE");
  }
  if (usuario && outros.some((u) => mesmaLoja(u, lojaId) && minusculo(u.usuario) === usuario.toLowerCase())) {
    throw erroDeCadastro("Este usuário já existe nesta empresa.", "USUARIO_EM_USO");
  }
  if (nome && outros.some((u) => mesmaLoja(u, lojaId) && String(u.name || "").trim().toLowerCase() === nome.toLowerCase())) {
    throw erroDeCadastro("Já existe um usuário com este nome nesta loja.", "NOME_EM_USO");
  }
}

export function criarAcoesUsuarios(ctx) {
  const { currentUser, canAccess, notify, auditar, dbReady, lojaAtual, isSuperAdmin, users, cargos, userForm, setUsers, setCurrentUser } = ctx;
  const s = ctx.servicos;

  // Reautenticação pontual para RPCs administrativas sensíveis: a senha do login
  // só existe em memória; depois de um F5 ela é pedida de volta uma vez por
  // sessão (e guardada só em memória, nunca em storage).
  async function obterSenhaAdminAtual() {
    if (!currentUser?.email) return "";
    if (currentUser.password) return currentUser.password;
    const senha = await new Promise((resolve) => ctx.setReautenticarAdmin({ resolve }));
    if (senha) setCurrentUser((cu) => (cu ? { ...cu, password: senha } : cu));
    return senha || "";
  }

  // Credenciais do admin para as RPCs app_admin_* (modo legacy).
  async function credenciaisDoAdmin() {
    const senhaAdmin = await obterSenhaAdminAtual();
    return currentUser?.email ? { email: currentUser.email, password: senhaAdmin } : null;
  }

  const semSenha = (usuario) => {
    const limpo = { ...usuario };
    delete limpo.password;
    return limpo;
  };
  const atualizarNaLista = (uid, mudar) => setUsers((cur) => cur.map((u) => (u.id === uid ? mudar(u) : u)));

  // Usuários — edição: fluxo CANÔNICO e FAIL-CLOSED. Uma única operação
  // coordena Supabase Auth + tab_usuarios + hash. Lança em falha (o modal
  // exibe a mensagem inline).
  async function editarUsuario(uid, dados) {
    if (!canAccess(currentUser, "admin")) { notify("error", ERRO_SEM_PERMISSAO); return false; }
    const atual = users.find((u) => u.id === uid);
    if (!atual) { notify("error", "Usuário não encontrado."); return false; }
    // Senha NÃO sofre trim (§47): espaço pode fazer parte da credencial.
    const senhaNova = dados.password != null ? String(dados.password) : "";
    if (senhaNova && senhaNova.length < s.SENHA_MIN_AUTH) throw erroDeCadastro("Senha muito curta.", "INVALID_INPUT");
    const cargoId = dados.cargoId != null && dados.cargoId !== "" ? Number(dados.cargoId) : (atual.cargoId ?? null);
    // E-mail é opcional (login por usuário): em branco mantém o atual.
    const emailNovo = String(dados.email || atual.email || "").trim().toLowerCase();
    const usuarioNovo = String(dados.usuario ?? atual.usuario ?? "").trim();
    const nome = String(dados.name ?? atual.name ?? "").trim();
    const role = dados.role || atual.role;
    const cargoMudou = String(cargoId ?? "") !== String(atual.cargoId ?? "") || role !== atual.role;
    const accessIds = cargoMudou ? s.acessosIniciaisDoPerfil(role) : (atual.accessIds || []);
    const lojaId = atual.lojaId ?? lojaAtual; // gestor não move usuário de empresa
    const ativo = typeof dados.active === "boolean" ? dados.active : (atual.active !== false);

    if (!dbReady) {
      atualizarNaLista(uid, (u) => ({ ...u, name: nome, email: emailNovo, role, cargoId, active: ativo, accessIds }));
      notify("success", "Usuário atualizado (modo local).");
      return true;
    }

    conferirDuplicidades(users, { edicao: true, ignorarId: uid, email: emailNovo, usuario: usuarioNovo, nome, lojaId });

    let salvo;
    if (s.usandoSupabaseAuth()) {
      const res = await s.gerenciarUsuarioAuth({
        acao: "atualizar",
        email: emailNovo,
        usuario: usuarioNovo || undefined,
        emailAnterior: atual.email,
        senha: senhaNova || undefined, // undefined = mantém a senha atual
        nome,
        lojaId,
        perfil: role,
        cargoId,
        ativo,
        idsAcesso: accessIds,
        permissoesAcoes: atual.permissoesAcoes || {},
        persistirPerfil: true,
      });
      salvo = res?.usuario
        ? s.mapUsuarioDb(res.usuario)
        : { ...atual, name: nome, email: emailNovo, usuario: usuarioNovo || atual.usuario, role, cargoId, active: ativo, accessIds };
    } else {
      const adminCreds = await credenciaisDoAdmin();
      salvo = await s.persistirUsuarioCampos(uid, {
        name: nome, email: emailNovo, emailAnterior: atual.email,
        password: senhaNova || undefined, role, cargoId, lojaId, active: ativo,
        accessIds, permissoesAcoes: atual.permissoesAcoes || {},
      }, adminCreds);
    }

    const salvoSemSenha = semSenha(salvo);
    setUsers((cur) => cur.map((u) => ((u.id === uid || u.id === salvoSemSenha.id) ? { ...u, ...salvoSemSenha } : u)));
    if (currentUser?.id === (salvoSemSenha.id ?? uid)) {
      setCurrentUser((cu) => (cu ? { ...cu, ...salvoSemSenha } : cu));
    }
    notify("success", "Usuário atualizado com sucesso.");
    return true;
  }

  async function removerUsuario(uid) {
    if (!canAccess(currentUser, "admin")) return notify("error", ERRO_SEM_PERMISSAO);
    const alvo = users.find((u) => u.id === uid);
    if (dbReady && s.usandoSupabaseAuth() && alvo?.email) {
      try {
        await s.gerenciarUsuarioAuth({
          acao: "excluir",
          email: alvo.email,
          lojaId: alvo.lojaId ?? lojaAtual,
          persistirPerfil: true,
        });
        setUsers((cur) => cur.filter((u) => u.id !== uid));
        notify("success", "Usuário excluído do login e do banco.");
        return;
      } catch (e) {
        return notify("error", "Não foi possível remover o usuário: " + (e.message || e));
      }
    }
    if (dbReady) try { await s.excluirUsuario(uid); } catch (e) { notify("error", "Erro ao excluir: " + e.message); return; }
    setUsers((cur) => cur.filter((u) => u.id !== uid));
    notify("success", "Usuário excluído.");
  }

  // Recebe `dados` do modal único (fallback para userForm por compat). Fluxo
  // CANÔNICO e FAIL-CLOSED: lança em falha (o modal mostra a mensagem).
  async function addUser(dados = null) {
    if (!canAccess(currentUser, "admin")) { notify("error", ERRO_SEM_PERMISSAO); return false; }
    const origem = dados || {
      name: userForm.name, email: userForm.email, password: userForm.password,
      role: (cargos.find((c) => c.id === Number(userForm.cargoId))?.nome) || userForm.role || "Operador",
      cargoId: userForm.cargoId || null, lojaId: userForm.lojaId || lojaAtual, active: true,
    };
    const email = String(origem.email || "").trim().toLowerCase();
    const usuario = String(origem.usuario || "").trim();
    const novo = {
      name: String(origem.name || "").trim(),
      email,
      usuario,
      password: origem.password, // sem trim (§47)
      role: origem.role || "Operador",
      cargoId: origem.cargoId ?? null,
      active: origem.active !== false,
      accessIds: s.acessosIniciaisDoPerfil(origem.role || "Operador"),
      lojaId: origem.lojaId || lojaAtual,
    };
    // Guardas de defesa (o modal já valida inline).
    if (isSuperAdmin && !novo.lojaId) throw erroDeCadastro("Selecione a empresa do usuário.", "INVALID_INPUT");
    if (!novo.name || !novo.usuario) throw erroDeCadastro("Informe nome e usuário.", "INVALID_INPUT");
    if (!novo.password || String(novo.password).length < s.SENHA_MIN_AUTH) throw erroDeCadastro("Senha muito curta.", "INVALID_INPUT");
    if (!novo.cargoId) throw erroDeCadastro("Selecione o cargo/perfil.", "INVALID_INPUT");
    conferirDuplicidades(users, { email, usuario: usuario || "", nome: novo.name, lojaId: novo.lojaId });

    if (!dbReady) {
      const local = { ...semSenha(novo), id: Date.now() };
      setUsers((cur) => [local, ...cur]);
      notify("success", "Usuário cadastrado (modo local).");
      return true;
    }

    let salvo;
    if (s.usandoSupabaseAuth()) {
      // UMA operação server-side: Auth + tab_usuarios + senha_hash + validação
      // (a API faz rollback compensatório e lança se algo falhar).
      const res = await s.gerenciarUsuarioAuth({
        acao: "criar",
        email: novo.email, usuario: novo.usuario, senha: novo.password, nome: novo.name,
        lojaId: novo.lojaId, perfil: novo.role, cargoId: novo.cargoId,
        ativo: true, idsAcesso: novo.accessIds, persistirPerfil: true,
      });
      salvo = res?.usuario
        ? s.mapUsuarioDb(res.usuario)
        : { id: res?.id ?? Date.now(), name: novo.name, email: novo.email, usuario: novo.usuario, role: novo.role, cargoId: novo.cargoId, active: true, accessIds: novo.accessIds, lojaId: novo.lojaId };
    } else {
      const adminCreds = await credenciaisDoAdmin();
      salvo = await s.criarUsuarioNoBanco(novo, adminCreds);
    }

    const salvoSemSenha = semSenha(salvo);
    setUsers((cur) => [salvoSemSenha, ...cur.filter((u) => u.id !== salvoSemSenha.id && minusculo(u.email) !== minusculo(salvoSemSenha.email))]);
    auditar("criar", "usuario", salvoSemSenha.id, { nome: novo.name, usuario: novo.usuario, cargo: novo.role });
    notify("success", "Usuário cadastrado com sucesso.");
    return true;
  }

  // Atualização otimista de um campo do usuário, gravada no banco (modo
  // legacy) e desfeita se a gravação falhar; `msgOk` (opcional) avisa o sucesso.
  async function salvarCampoDoUsuario(uid, { otimista, campos, desfazer, msgErro, msgOk }) {
    if (!canAccess(currentUser, "admin")) return notify("error", ERRO_SEM_PERMISSAO);
    const user = users.find((u) => u.id === uid);
    if (!user) return notify("error", "Usuário não encontrado.");
    const proposta = otimista(user);
    atualizarNaLista(uid, (u) => ({ ...u, ...proposta }));
    if (!dbReady) return;
    try {
      const adminCreds = await credenciaisDoAdmin();
      const salvo = await s.persistirUsuarioCampos(uid, {
        email: user.email,
        ...campos(proposta),
        lojaId: user.lojaId ?? lojaAtual,
      }, adminCreds);
      atualizarNaLista(uid, (u) => ({ ...u, ...salvo }));
      if (msgOk) notify("success", msgOk(proposta));
    } catch (e) {
      atualizarNaLista(uid, (u) => ({ ...u, ...desfazer(user) }));
      notify("error", msgErro + (e.message || e));
    }
  }

  const toggleUserAccess = (uid, aid) => salvarCampoDoUsuario(uid, {
    otimista: (user) => {
      const tinha = (user.accessIds || []).includes(aid);
      return { accessIds: tinha ? user.accessIds.filter((id) => id !== aid) : [...(user.accessIds || []), aid] };
    },
    campos: ({ accessIds }) => ({ accessIds }),
    desfazer: (user) => ({ accessIds: user.accessIds || [] }),
    msgErro: "Erro ao salvar acessos no banco: ",
  });

  // Define o conjunto completo de acessos de uma vez (liberar/bloquear todas).
  const definirAcessos = (uid, accessIds) => salvarCampoDoUsuario(uid, {
    otimista: () => ({ accessIds: Array.isArray(accessIds) ? accessIds : [] }),
    campos: ({ accessIds: proximos }) => ({ accessIds: proximos }),
    desfazer: (user) => ({ accessIds: user.accessIds || [] }),
    msgErro: "Erro ao salvar acessos no banco: ",
    msgOk: () => "Acessos atualizados no banco.",
  });

  // Mapa de ações por módulo do usuário (migration 032).
  const definirAcoesUsuario = (uid, permissoesAcoes) => salvarCampoDoUsuario(uid, {
    otimista: () => ({ permissoesAcoes: permissoesAcoes || {} }),
    campos: ({ permissoesAcoes: proximas }) => ({ permissoesAcoes: proximas }),
    desfazer: (user) => ({ permissoesAcoes: user.permissoesAcoes || {} }),
    msgErro: "Erro ao salvar permissões no banco: ",
  });

  const toggleUserStatus = (uid) => salvarCampoDoUsuario(uid, {
    otimista: (user) => ({ active: !user.active }),
    campos: ({ active }) => ({ active }),
    desfazer: (user) => ({ active: user.active }),
    msgErro: "Erro ao atualizar status no banco: ",
    msgOk: ({ active }) => (active ? "Usuário ativado no banco." : "Usuário inativado no banco."),
  });

  return { editarUsuario, removerUsuario, addUser, toggleUserAccess, definirAcessos, definirAcoesUsuario, toggleUserStatus, obterSenhaAdminAtual };
}

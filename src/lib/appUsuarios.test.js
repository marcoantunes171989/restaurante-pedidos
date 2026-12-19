import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { criarAcoesUsuarios } from "./appUsuarios";

// ── Referência: cópia textual do App.jsx antigo (HEAD d6a889c7) ──────────────
// (só o invólucro `antigo(ctx)` e o `ctx.servicos` foram acrescentados)
function antigo(ctx) {
  const { currentUser, canAccess, notify, auditar, dbReady, lojaAtual, isSuperAdmin, users, cargos, userForm, setUsers, setCurrentUser } = ctx;
  const { usandoSupabaseAuth, gerenciarUsuarioAuth, mapUsuarioDb, persistirUsuarioCampos, criarUsuarioNoBanco, excluirUsuario, acessosIniciaisDoPerfil, SENHA_MIN_AUTH } = ctx.servicos;
  const setReautenticarAdmin = ctx.setReautenticarAdmin;
  async function obterSenhaAdminAtual() {
    // Sem e-mail não há como reautenticar: devolve vazio.
    if (!currentUser?.email) return "";
    // Senha já conhecida na sessão: reaproveita.
    if (currentUser.password) return currentUser.password;
    // Caso contrário, pede a senha ao administrador e a memoriza no usuário atual.
    const senhaDigitada = await new Promise((resolver) => setReautenticarAdmin({ resolve: resolver }));
    if (senhaDigitada) setCurrentUser((atual) => (atual ? { ...atual, password: senhaDigitada } : atual));
    return senhaDigitada || "";
  }
  async function editarUsuario(uid, dados) {
    if (!canAccess(currentUser, "admin")) { notify("error", "Usuário sem permissão administrativa."); return false; }
    const atual = users.find((u) => u.id === uid);
    if (!atual) { notify("error", "Usuário não encontrado."); return false; }
    // Senha NÃO sofre trim (§47): espaço pode fazer parte da credencial.
    const senhaNova = dados.password != null ? String(dados.password) : "";
    if (senhaNova && senhaNova.length < SENHA_MIN_AUTH) {
      throw Object.assign(new Error("Senha muito curta."), { code: "INVALID_INPUT" });
    }
    const cargoId = dados.cargoId != null && dados.cargoId !== "" ? Number(dados.cargoId) : (atual.cargoId ?? null);
    // E-mail é opcional (login por usuário): em branco mantém o atual (que
    // pode ser o e-mail interno, nunca mostrado na tela).
    const emailNovo = String(dados.email || atual.email || "").trim().toLowerCase();
    const usuarioNovo = String(dados.usuario ?? atual.usuario ?? "").trim();
    const nome = String(dados.name ?? atual.name ?? "").trim();
    const role = dados.role || atual.role;
    const cargoMudou = String(cargoId ?? "") !== String(atual.cargoId ?? "") || role !== atual.role;
    const accessIds = cargoMudou ? acessosIniciaisDoPerfil(role) : (atual.accessIds || []);
    const lojaId = atual.lojaId ?? lojaAtual; // gestor não move usuário de empresa
    const ativo = typeof dados.active === "boolean" ? dados.active : (atual.active !== false);

    if (!dbReady) {
      setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, name: nome, email: emailNovo, role, cargoId, active: ativo, accessIds } : u));
      notify("success", "Usuário atualizado (modo local).");
      return true;
    }

    // E-mail/usuário duplicado (outro usuário) — defesa; a API é a fonte da verdade.
    if (emailNovo && users.some((u) => u.id !== uid && (u.email || "").toLowerCase() === emailNovo)) {
      throw Object.assign(new Error("Este e-mail já está vinculado a outro usuário."), { code: "DUPLICATE" });
    }
    if (usuarioNovo && users.some((u) => u.id !== uid && String(u.lojaId ?? "") === String(lojaId ?? "") && String(u.usuario || "").toLowerCase() === usuarioNovo.toLowerCase())) {
      throw Object.assign(new Error("Este usuário já existe nesta empresa."), { code: "USUARIO_EM_USO" });
    }
    if (nome && users.some((u) => u.id !== uid && String(u.lojaId ?? "") === String(lojaId ?? "") && String(u.name || "").trim().toLowerCase() === nome.toLowerCase())) {
      throw Object.assign(new Error("Já existe um usuário com este nome nesta loja."), { code: "NOME_EM_USO" });
    }

    let saved;
    if (usandoSupabaseAuth()) {
      const res = await gerenciarUsuarioAuth({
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
      saved = res?.usuario ? mapUsuarioDb(res.usuario) : { ...atual, name: nome, email: emailNovo, usuario: usuarioNovo || atual.usuario, role, cargoId, active: ativo, accessIds };
    } else {
      const senhaAdmin = await obterSenhaAdminAtual();
      const adminCreds = currentUser?.email ? { email: currentUser.email, password: senhaAdmin } : null;
      saved = await persistirUsuarioCampos(uid, {
        name: nome, email: emailNovo, emailAnterior: atual.email,
        password: senhaNova || undefined, role, cargoId, lojaId, active: ativo,
        accessIds, permissoesAcoes: atual.permissoesAcoes || {},
      }, adminCreds);
    }

    const savedSemSenha = { ...saved };
    delete savedSemSenha.password;
    setUsers((cur) => cur.map((u) => (u.id === uid || u.id === savedSemSenha.id) ? { ...u, ...savedSemSenha } : u));
    if (currentUser?.id === (savedSemSenha.id ?? uid)) {
      setCurrentUser((cu) => (cu ? { ...cu, ...savedSemSenha } : cu));
    }
    notify("success", "Usuário atualizado com sucesso.");
    return true;
  }
  async function removerUsuario(uid) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Usuário sem permissão administrativa.");
    const alvo = users.find((u) => u.id === uid);
    if (dbReady && usandoSupabaseAuth() && alvo?.email) {
      try {
        await gerenciarUsuarioAuth({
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
    if (dbReady) try { await excluirUsuario(uid); } catch (e) { notify("error", "Erro ao excluir: " + e.message); return; }
    setUsers((cur) => cur.filter((u) => u.id !== uid));
    notify("success", "Usuário excluído.");
  }
  async function addUser(dados = null) {
    if (!canAccess(currentUser, "admin")) { notify("error", "Usuário sem permissão administrativa."); return false; }
    const src = dados || {
      name: userForm.name, email: userForm.email, password: userForm.password,
      role: (cargos.find((c) => c.id === Number(userForm.cargoId))?.nome) || userForm.role || "Operador",
      cargoId: userForm.cargoId || null, lojaId: userForm.lojaId || lojaAtual, active: true,
    };
    const emailNorm = String(src.email || "").trim().toLowerCase();
    const usuarioNorm = String(src.usuario || "").trim();
    const nu = {
      name: String(src.name || "").trim(),
      email: emailNorm,
      usuario: usuarioNorm,
      password: src.password, // sem trim (§47)
      role: src.role || "Operador",
      cargoId: src.cargoId ?? null,
      active: src.active !== false,
      accessIds: acessosIniciaisDoPerfil(src.role || "Operador"),
      lojaId: src.lojaId || lojaAtual,
    };
    // Guardas de defesa (o modal já valida inline).
    if (isSuperAdmin && !nu.lojaId) throw Object.assign(new Error("Selecione a empresa do usuário."), { code: "INVALID_INPUT" });
    if (!nu.name || !nu.usuario) throw Object.assign(new Error("Informe nome e usuário."), { code: "INVALID_INPUT" });
    if (!nu.password || String(nu.password).length < SENHA_MIN_AUTH) throw Object.assign(new Error("Senha muito curta."), { code: "INVALID_INPUT" });
    if (!nu.cargoId) throw Object.assign(new Error("Selecione o cargo/perfil."), { code: "INVALID_INPUT" });
    if (emailNorm && users.some((u) => (u.email || "").toLowerCase() === emailNorm)) {
      throw Object.assign(new Error("Este e-mail já está vinculado a outro usuário."), { code: "DUPLICATE" });
    }
    if (users.some((u) => String(u.lojaId ?? "") === String(nu.lojaId ?? "") && String(u.usuario || "").toLowerCase() === usuarioNorm.toLowerCase())) {
      throw Object.assign(new Error("Este usuário já existe nesta empresa."), { code: "USUARIO_EM_USO" });
    }
    if (users.some((u) => String(u.lojaId ?? "") === String(nu.lojaId ?? "") && String(u.name || "").trim().toLowerCase() === nu.name.toLowerCase())) {
      throw Object.assign(new Error("Já existe um usuário com este nome nesta loja."), { code: "NOME_EM_USO" });
    }

    if (!dbReady) {
      const nuSemSenha = { ...nu };
      delete nuSemSenha.password;
      const saved = { ...nuSemSenha, id: Date.now() };
      setUsers((cur) => [saved, ...cur]);
      notify("success", "Usuário cadastrado (modo local).");
      return true;
    }

    let saved;
    if (usandoSupabaseAuth()) {
      // UMA operação server-side: Auth + tab_usuarios + senha_hash + validação
      // (a API faz rollback compensatório e lança se algo falhar).
      const res = await gerenciarUsuarioAuth({
        acao: "criar",
        email: nu.email, usuario: nu.usuario, senha: nu.password, nome: nu.name,
        lojaId: nu.lojaId, perfil: nu.role, cargoId: nu.cargoId,
        ativo: true, idsAcesso: nu.accessIds, persistirPerfil: true,
      });
      saved = res?.usuario
        ? mapUsuarioDb(res.usuario)
        : { id: res?.id ?? Date.now(), name: nu.name, email: nu.email, usuario: nu.usuario, role: nu.role, cargoId: nu.cargoId, active: true, accessIds: nu.accessIds, lojaId: nu.lojaId };
    } else {
      const senhaAdmin = await obterSenhaAdminAtual();
      const adminCreds = currentUser?.email ? { email: currentUser.email, password: senhaAdmin } : null;
      saved = await criarUsuarioNoBanco(nu, adminCreds);
    }

    const savedSemSenha = { ...saved };
    delete savedSemSenha.password;
    setUsers((cur) => [savedSemSenha, ...cur.filter((u) => u.id !== savedSemSenha.id && (u.email || "").toLowerCase() !== (savedSemSenha.email || "").toLowerCase())]);
    auditar("criar", "usuario", savedSemSenha.id, { nome: nu.name, usuario: nu.usuario, cargo: nu.role });
    notify("success", "Usuário cadastrado com sucesso.");
    return true;
  }
  async function toggleUserAccess(uid, aid) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Usuário sem permissão administrativa.");
    const user = users.find((u) => u.id === uid);
    if (!user) return notify("error", "Usuário não encontrado.");
    const ex = (user.accessIds || []).includes(aid);
    const accessIds = ex ? user.accessIds.filter((id) => id !== aid) : [...(user.accessIds || []), aid];
    const prev = user.accessIds || [];
    setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, accessIds } : u));
    if (!dbReady) return;
    try {
      const senhaAdmin = await obterSenhaAdminAtual();
      const adminCreds = currentUser?.email ? { email: currentUser.email, password: senhaAdmin } : null;
      const saved = await persistirUsuarioCampos(uid, {
        email: user.email,
        accessIds,
        lojaId: user.lojaId ?? lojaAtual,
      }, adminCreds);
      setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, ...saved } : u));
    } catch (e) {
      setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, accessIds: prev } : u));
      notify("error", "Erro ao salvar acessos no banco: " + (e.message || e));
    }
  }
  // Define o conjunto completo de acessos de uma vez (ações em massa: liberar/bloquear todas)
  async function definirAcessos(uid, accessIds) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Usuário sem permissão administrativa.");
    const user = users.find((u) => u.id === uid);
    if (!user) return notify("error", "Usuário não encontrado.");
    const prev = user.accessIds || [];
    const next = Array.isArray(accessIds) ? accessIds : [];
    setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, accessIds: next } : u));
    if (!dbReady) return;
    try {
      const senhaAdmin = await obterSenhaAdminAtual();
      const adminCreds = currentUser?.email ? { email: currentUser.email, password: senhaAdmin } : null;
      const saved = await persistirUsuarioCampos(uid, {
        email: user.email,
        accessIds: next,
        lojaId: user.lojaId ?? lojaAtual,
      }, adminCreds);
      setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, ...saved } : u));
      notify("success", "Acessos atualizados no banco.");
    } catch (e) {
      setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, accessIds: prev } : u));
      notify("error", "Erro ao salvar acessos no banco: " + (e.message || e));
    }
  }
  // Salva o mapa de ações por módulo do usuário (migration 032).
  async function definirAcoesUsuario(uid, permissoesAcoes) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Usuário sem permissão administrativa.");
    const user = users.find((u) => u.id === uid);
    if (!user) return notify("error", "Usuário não encontrado.");
    const prev = user.permissoesAcoes || {};
    const next = permissoesAcoes || {};
    setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, permissoesAcoes: next } : u));
    if (!dbReady) return;
    try {
      const senhaAdmin = await obterSenhaAdminAtual();
      const adminCreds = currentUser?.email ? { email: currentUser.email, password: senhaAdmin } : null;
      const saved = await persistirUsuarioCampos(uid, {
        email: user.email,
        permissoesAcoes: next,
        lojaId: user.lojaId ?? lojaAtual,
      }, adminCreds);
      setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, ...saved } : u));
    } catch (e) {
      setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, permissoesAcoes: prev } : u));
      notify("error", "Erro ao salvar permissões no banco: " + (e.message || e));
    }
  }

  async function toggleUserStatus(uid) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Usuário sem permissão administrativa.");
    const user = users.find((u) => u.id === uid);
    if (!user) return notify("error", "Usuário não encontrado.");
    const active = !user.active;
    setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, active } : u));
    if (!dbReady) return;
    try {
      const senhaAdmin = await obterSenhaAdminAtual();
      const adminCreds = currentUser?.email ? { email: currentUser.email, password: senhaAdmin } : null;
      const saved = await persistirUsuarioCampos(uid, {
        email: user.email,
        active,
        lojaId: user.lojaId ?? lojaAtual,
      }, adminCreds);
      setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, ...saved } : u));
      notify("success", active ? "Usuário ativado no banco." : "Usuário inativado no banco.");
    } catch (e) {
      setUsers((cur) => cur.map((u) => u.id === uid ? { ...u, active: user.active } : u));
      notify("error", "Erro ao atualizar status no banco: " + (e.message || e));
    }
  }
  return { editarUsuario, removerUsuario, addUser, toggleUserAccess, definirAcessos, definirAcoesUsuario, toggleUserStatus, obterSenhaAdminAtual };
}

// ── Harness ──────────────────────────────────────────────────────────────────
const clonar = (v) => (v === undefined ? "__undefined__" : JSON.parse(JSON.stringify(v)));

const USUARIOS = [
  { id: 1, name: "Ana", email: "ana@x.com", usuario: "ana", lojaId: 7, role: "Gerente", cargoId: 3, active: true, accessIds: ["admin", "tablet"], permissoesAcoes: { a: 1 } },
  { id: 2, name: "Bia Souza", email: "bia@x.com", usuario: "bia", lojaId: 7, role: "Caixa", cargoId: 4, active: true, accessIds: ["cashier"] },
  { id: 3, name: "Ana", email: "", usuario: "ana", lojaId: 8, role: "Gerente", cargoId: 3, active: true, accessIds: [] },
  { id: 4, name: "Caio", email: "caio@x.com", usuario: "caio", lojaId: null, role: "Operador", cargoId: null, active: false },
];
const CARGOS = [{ id: 3, nome: "Gerente" }, { id: 5, nome: "Cozinha" }];

const ADMINS = {
  comSenha: { id: 1, email: "ana@x.com", password: "segredo1", accessIds: ["admin"], active: true },
  semSenhaPede: { id: 1, email: "ana@x.com", accessIds: ["admin"], active: true },
  semSenhaCancela: { id: 2, email: "bia@x.com", accessIds: ["admin"], active: true },
  semEmail: { id: 9, accessIds: ["admin"], active: true },
  naoAdmin: { id: 2, email: "bia@x.com", password: "x", accessIds: ["cashier"], active: true },
  nulo: null,
};
const RESPOSTA_REAUTH = { comSenha: "-", semSenhaPede: "nova123", semSenhaCancela: "", semEmail: "-", naoAdmin: "-", nulo: "-" };

// Serviços de registro: cada chamada entra no log com os argumentos exatos.
function montar(cen) {
  const log = [];
  const reg = (nome, ...args) => log.push([nome, clonar(args)]);
  const lanca = (nome) => {
    if (cen.falha === "erro") throw new Error("boom " + nome);
    if (cen.falha === "texto") throw "texto " + nome;
    if (cen.falha === "nulo") throw null;
  };
  const usuarios = cen.users ?? USUARIOS;
  const ctx = {
    currentUser: ADMINS[cen.admin],
    canAccess: (u, id) => { reg("canAccess", u?.id ?? null, id); return Boolean(u && u.active && u.accessIds.includes(id)); },
    notify: (tipo, texto) => { reg("notify", tipo, texto); return `retorno-notify`; },
    auditar: (...a) => reg("auditar", ...a),
    dbReady: cen.dbReady,
    lojaAtual: cen.lojaAtual ?? 7,
    isSuperAdmin: !!cen.superAdmin,
    users: usuarios,
    cargos: CARGOS,
    userForm: cen.userForm ?? { name: "Novo", email: "N@x.com", password: "123456", role: "", cargoId: "5", lojaId: "" },
    setUsers: (f) => reg("setUsers", typeof f === "function" ? f(usuarios) : f),
    setCurrentUser: (f) => reg("setCurrentUser", typeof f === "function" ? f(ADMINS[cen.admin]) : f),
    setReautenticarAdmin: (v) => { reg("setReautenticarAdmin", Object.keys(v)); v.resolve(RESPOSTA_REAUTH[cen.admin]); },
    servicos: {
      usandoSupabaseAuth: () => { reg("usandoSupabaseAuth"); return cen.auth; },
      gerenciarUsuarioAuth: async (p) => {
        reg("gerenciarUsuarioAuth", p); lanca("gerenciar");
        return cen.semUsuario ? (cen.semUsuario === "id" ? { id: 55 } : undefined) : { usuario: { id: p.acao === "criar" ? 50 : 1, name: p.nome, email: p.email, password: "vazou", extra: true } };
      },
      mapUsuarioDb: (u) => { reg("mapUsuarioDb", u); return { ...u, mapeado: true }; },
      persistirUsuarioCampos: async (id, campos, creds) => { reg("persistirUsuarioCampos", id, campos, creds); lanca("persistir"); return { id, ...campos, salvoNoBanco: true, password: "zzz" }; },
      criarUsuarioNoBanco: async (nu, creds) => { reg("criarUsuarioNoBanco", nu, creds); lanca("criar"); return { ...nu, id: 77 }; },
      excluirUsuario: async (id) => { reg("excluirUsuario", id); lanca("excluir"); },
      acessosIniciaisDoPerfil: (role) => { reg("acessosIniciaisDoPerfil", role); return ["base_" + role]; },
      SENHA_MIN_AUTH: 6,
    },
  };
  return { ctx, log };
}

async function rodar(fabrica, cen, chamada) {
  const { ctx, log } = montar(cen);
  const acoes = fabrica(ctx);
  let retorno; let erro = null;
  try { retorno = await chamada(acoes); } catch (e) { erro = e === null ? "NULO" : (typeof e === "string" ? e : `${e.message}|${e.code ?? ""}`); }
  return { retorno: clonar(retorno), erro, log };
}

async function comparar(cen, chamada, rotulo) {
  const velho = await rodar(antigo, cen, chamada);
  const novo = await rodar(criarAcoesUsuarios, cen, chamada);
  expect(novo, `${rotulo} ${JSON.stringify(cen)}`).toEqual(velho);
  return velho;
}

function cenarios(extra = {}) {
  const lista = [];
  for (const admin of Object.keys(ADMINS)) {
    for (const dbReady of [true, false]) {
      for (const auth of [true, false]) {
        for (const falha of ["nenhuma", "erro", "texto", "nulo"]) {
          for (const semUsuario of [false, true, "id"]) lista.push({ admin, dbReady, auth, falha, semUsuario, ...extra });
        }
      }
    }
  }
  return lista;
}

beforeEach(() => { vi.spyOn(Date, "now").mockReturnValue(1700000000000); });
afterEach(() => { vi.restoreAllMocks(); });

describe("appUsuarios — equivalência com o App.jsx antigo", () => {
  it("editarUsuario", async () => {
    const DADOS = [
      {}, { password: "abc" }, { password: "abcdefgh" }, { password: " seis " }, { email: "BIA@x.com" }, { email: "novo@x.com" }, { usuario: "bia" }, { usuario: "Ana" },
      { name: "bia souza" }, { name: "ana" }, { name: "Novo Nome", usuario: "novo" }, { role: "Caixa", cargoId: "5" }, { cargoId: "" }, { cargoId: 3 }, { role: "Gerente" },
      { active: false }, { active: true, password: "123456" }, { cargoId: 4, role: "Caixa", email: "", usuario: "" },
    ];
    let n = 0;
    for (const uid of [1, 2, 4, 99]) {
      for (const dados of DADOS) {
        for (const cen of cenarios()) { await comparar(cen, (a) => a.editarUsuario(uid, dados), `editar ${uid} ${JSON.stringify(dados)}`); n++; }
      }
    }
    expect(n).toBeGreaterThan(5000);
  }, 120000);

  it("removerUsuario", async () => {
    for (const uid of [1, 2, 3, 4, 99]) for (const cen of cenarios()) await comparar(cen, (a) => a.removerUsuario(uid), `remover ${uid}`);
  });

  it("addUser", async () => {
    const OK = { name: " Dora ", email: " DORA@x.com ", usuario: " dora ", password: "abcdef", role: "Gerente", cargoId: 3, lojaId: 7 };
    const DADOS = [
      null, OK, { ...OK, name: "" }, { ...OK, usuario: "" }, { ...OK, password: "12345" }, { ...OK, password: "" }, { ...OK, password: undefined }, { ...OK, cargoId: null }, { ...OK, cargoId: undefined },
      { ...OK, email: "ANA@x.com" }, { ...OK, email: "" }, { ...OK, usuario: "BIA" }, { ...OK, name: "bia souza" }, { ...OK, lojaId: 8, usuario: "ana" }, { ...OK, lojaId: 8, name: "ana", usuario: "x" },
      { ...OK, lojaId: null }, { ...OK, lojaId: 0 }, { ...OK, role: undefined }, { ...OK, active: false }, { ...OK, password: "  seis  " }, { ...OK, usuario: undefined },
    ];
    const FORMS = [undefined, { name: "Form", email: "", password: "654321", role: "Caixa", cargoId: "", lojaId: "" }, { name: "Form", email: "F@x.com", password: "654321", role: "", cargoId: "3", lojaId: 8 }, { name: "ana", email: "", password: "654321", role: "", cargoId: "5", lojaId: 7 }];
    for (const dados of DADOS) {
      for (const userForm of FORMS) {
        for (const superAdmin of [true, false]) {
          for (const lojaAtual of [7, null]) {
            for (const cen of cenarios({ userForm, superAdmin, lojaAtual })) await comparar(cen, (a) => a.addUser(dados), `add ${JSON.stringify(dados)}`);
          }
        }
      }
    }
  }, 240000);

  it("toggles de acesso, acessos, ações e status", async () => {
    const IDS = [[], ["a"], ["admin", "x"], "nao-array", null, undefined];
    const AC = [{ x: ["ver"] }, null, undefined, {}];
    for (const uid of [1, 2, 3, 4, 99]) {
      for (const cen of cenarios()) {
        await comparar(cen, (a) => a.toggleUserAccess(uid, "admin"), "toggleAcesso");
        await comparar(cen, (a) => a.toggleUserAccess(uid, "novo"), "toggleAcesso");
        await comparar(cen, (a) => a.toggleUserStatus(uid), "status");
        for (const ids of IDS) await comparar(cen, (a) => a.definirAcessos(uid, ids), "definirAcessos");
        for (const ac of AC) await comparar(cen, (a) => a.definirAcoesUsuario(uid, ac), "definirAcoes");
      }
    }
  }, 240000);

  it("obterSenhaAdminAtual", async () => {
    for (const cen of cenarios()) await comparar(cen, (a) => a.obterSenhaAdminAtual(), "obterSenha");
  });

  it("a senha digitada nunca vai para a lista de usuários", async () => {
    const cen = { admin: "comSenha", dbReady: true, auth: true, falha: "nenhuma", semUsuario: false };
    const { log } = await rodar(criarAcoesUsuarios, cen, (a) => a.editarUsuario(1, { name: "Zed" }));
    const gravadas = log.filter(([n]) => n === "setUsers" || n === "setCurrentUser");
    expect(JSON.stringify(gravadas)).not.toContain("vazou");
  });
});

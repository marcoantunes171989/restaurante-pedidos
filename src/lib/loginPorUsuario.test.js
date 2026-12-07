// @vitest-environment jsdom
// Login por usuário (migration 298): regras do formulário, "lembrar",
// QR sem senha e o contrato da migration.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  validarUsuarioForm, sugerirUsuario, ehEmailInterno, emailVisivel, usuarioValido,
} from "./usuarioForm";
import { lerLoginLembrado, salvarLoginLembrado } from "./lembrarLogin";
import { gerarLoginQRTexto, lerLoginQRTexto } from "./loginQr";

const base = { nome: "Ana Souza", usuario: "ana", lojaId: 3, cargoId: 1, senha: "abc123", confirmarSenha: "abc123" };

describe("formulário de usuário — usuário obrigatório, e-mail opcional", () => {
  it("válido sem e-mail", () => {
    expect(validarUsuarioForm({ ...base, email: "" }, { modo: "novo" }).valido).toBe(true);
  });
  it("usuário vazio bloqueia", () => {
    expect(validarUsuarioForm({ ...base, usuario: " " }, { modo: "novo" }).erros.usuario).toBeTruthy();
  });
  it("usuário com espaço bloqueia", () => {
    expect(validarUsuarioForm({ ...base, usuario: "ana souza" }, { modo: "novo" }).erros.usuario).toBeTruthy();
  });
  it("e-mail preenchido precisa ser válido", () => {
    expect(validarUsuarioForm({ ...base, email: "ana@" }, { modo: "novo" }).erros.email).toBeTruthy();
  });
  it("aceita o usuário do administrador geral", () => {
    expect(usuarioValido("Administrador")).toBe(true);
  });
  it("sugere o primeiro nome sem acento", () => {
    expect(sugerirUsuario("João da Silva")).toBe("joao");
    expect(sugerirUsuario("")).toBe("");
  });
  it("e-mail interno nunca aparece", () => {
    expect(ehEmailInterno("u9.ana@login.pedidoprime.local")).toBe(true);
    expect(emailVisivel("u9.ana@login.pedidoprime.local")).toBe("");
    expect(emailVisivel("ana@empresa.com")).toBe("ana@empresa.com");
  });
});

describe("lembrar login neste dispositivo", () => {
  beforeEach(() => localStorage.clear());
  it("guarda usuário e senha", () => {
    salvarLoginLembrado("caixa", "123456");
    expect(lerLoginLembrado()).toEqual({ usuario: "caixa", password: "123456" });
  });
  it("registro antigo (e-mail) vira o usuário antes do @", () => {
    localStorage.setItem("pedido-prime:lembrar-login", JSON.stringify({ email: "Caixa.Ham@demo.com", password: "x1" }));
    expect(lerLoginLembrado()).toEqual({ usuario: "caixa.ham", password: "x1" });
  });
});

describe("QR de login — nunca leva a senha", () => {
  it("gera e lê só o usuário", () => {
    const texto = gerarLoginQRTexto({ usuario: "caixa", lojaId: 9, password: "segredo" });
    expect(texto.startsWith("PPLOGIN2:")).toBe(true);
    expect(atob(texto.slice(9))).not.toContain("segredo");
    expect(lerLoginQRTexto(texto)).toEqual({ usuario: "caixa", lojaId: 9 });
  });
  it("QR antigo (e-mail) vira o usuário e ignora a senha", () => {
    const antigo = "PPLOGIN1:" + btoa(JSON.stringify({ e: "garcom@demo.com", p: "abc" }));
    expect(lerLoginQRTexto(antigo)).toEqual({ usuario: "garcom", lojaId: null });
  });
  it("sem usuário não gera QR", () => {
    expect(gerarLoginQRTexto({ email: "x@y.com" })).toBe("");
  });
});

describe("migration 298 — contrato do login por usuário", () => {
  const sql = readFileSync(resolve(__dirname, "../../supabase/migrations/298_login_por_usuario.sql"), "utf8");
  const corpoLogin = sql.slice(sql.indexOf("create or replace function public.pub_login_usuario"), sql.indexOf("revoke all on function public.pub_login_usuario"));

  it("tem bloco de rollback e roda no HML e na PRODUÇÃO", () => {
    expect(sql).toMatch(/-- Rollback:\n-- drop function if exists public\.pub_login_usuario/);
    expect(sql).not.toMatch(/Escopo-release:\s*hml/i);
  });
  it("usuário único por empresa e admin vira Administrador", () => {
    expect(sql).toMatch(/create unique index if not exists ux_tab_usuarios_loja_usuario\s+on public\.tab_usuarios \(coalesce\(loja_id, 0\), lower\(usuario\)\)/);
    expect(sql).toMatch(/'admin@restaurante\.com' then 'Administrador'/);
  });
  it("só devolve o e-mail depois de conferir a senha (bcrypt)", () => {
    const iConfere = corpoLogin.indexOf("crypt(p_senha, v_row.senha_hash)");
    const iEmail = corpoLogin.indexOf("'email', lower(btrim(v_row.email))");
    expect(iConfere).toBeGreaterThan(0);
    expect(iEmail).toBeGreaterThan(iConfere);
    expect(corpoLogin.match(/'email'/g)).toHaveLength(1);
  });
  it("bloqueia após muitas tentativas e registra a tentativa errada", () => {
    expect(corpoLogin).toMatch(/v_erros >= 8/);
    expect(corpoLogin).toMatch(/TOO_MANY_ATTEMPTS/);
    expect(corpoLogin).toMatch(/insert into public\.tab_access_events/);
  });
  it("é security definer com pgcrypto no search_path e liberada para anon", () => {
    expect(corpoLogin).toMatch(/security definer\s+set search_path = public, extensions/);
    expect(sql).toMatch(/grant execute on function public\.pub_login_usuario\(bigint, text, text\) to anon, authenticated;/);
  });
  it("listas e sessão devolvem o usuário", () => {
    const resto = sql.replace(corpoLogin, "");
    expect(resto.match(/'usuario', (v_row|u)\.usuario/g)).toHaveLength(2);
  });
});

describe("migration 299 — senha conferida no Supabase Auth (fonte oficial)", () => {
  const sql = readFileSync(resolve(__dirname, "../../supabase/migrations/299_login_usuario_confere_no_auth.sql"), "utf8");
  it("confere em auth.users.encrypted_password e não na cópia senha_hash", () => {
    expect(sql).toMatch(/select a\.encrypted_password into v_hash\s+from auth\.users a/);
    expect(sql).toMatch(/v_hash <> crypt\(p_senha, v_hash\)/);
    const corpo = sql.slice(sql.indexOf("create or replace function public.pub_login_usuario"), sql.indexOf("revoke all on function"));
    expect(corpo).not.toMatch(/senha_hash/);
  });
  it("só devolve o e-mail depois de conferir e mantém bloqueio e liberação para anon", () => {
    expect(sql.indexOf("'email', lower(btrim(v_row.email))")).toBeGreaterThan(sql.indexOf("v_hash <> crypt(p_senha, v_hash)"));
    expect(sql).toMatch(/v_erros >= 8/);
    expect(sql).toMatch(/grant execute on function public\.pub_login_usuario\(bigint, text, text\) to anon, authenticated;/);
  });
  it("tem rollback terminado em ponto e vírgula", () => {
    expect(sql).toMatch(/-- Rollback:\n-- select 1;\n/);
  });
});

describe("tela de login — e-mail no campo Usuário", () => {
  it("tem aviso explicando que o acesso é pelo usuário", async () => {
    const { VALIDACAO } = await import("../login/content");
    expect(VALIDACAO.usuarioEhEmail).toMatch(/usuário, não pelo e-mail/);
    expect(VALIDACAO.usuarioEhEmail).toMatch(/Administrador/);
  });
});

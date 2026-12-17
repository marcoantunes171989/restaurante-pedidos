// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { montarContextoPlanoCozinha } from "./adminCozinhaNav";
import {
  CHAVE_LOJA_CONTEXTO,
  hidratarLojaContextoPersistido,
  LOJA_PRINCIPAL_SUPER_ADMIN_ID,
  lerLojaContextoPersistido,
  limparLojaContextoPersistido,
  persistirLojaContextoSePronto,
  podeMontarPainelCozinha,
  resolverLojaContextoPersistido,
  resolverLojaPrincipalSuperAdmin,
  salvarLojaContextoPersistido,
} from "./lojaContextoStorage";

// ── Personagens e empresas usadas nos cenários ──────────────────────────────
const USUARIOS = {
  superAdmin: { id: 1, superAdmin: true, active: true },
  superInativo: { id: 1, superAdmin: true, active: false },
  outroSuper: { id: 9, superAdmin: true, active: true },
  gestor: { id: 2, superAdmin: false, active: true, lojaId: 10 },
};
const { superAdmin, superInativo, outroSuper, gestor } = USUARIOS;

const BURGER = 4;
const SUSHI = 7;
const INATIVA = 8;
const INEXISTENTE = 99;
const lojas = [
  { id: BURGER, nome: "Burger Station", active: true },
  { id: SUSHI, nome: "Sushi House", active: true },
  { id: INATIVA, nome: "Loja Inativa", active: false },
];

// ── Atalhos de leitura/escrita direta no storage ────────────────────────────
const textoNoStorage = () => localStorage.getItem(CHAVE_LOJA_CONTEXTO);
const semChaveNoStorage = () => expect(textoNoStorage()).toBeNull();
const gravarTexto = (texto) => localStorage.setItem(CHAVE_LOJA_CONTEXTO, texto);
const esperarPersistido = (userId, lojaId) => expect(lerLojaContextoPersistido()).toEqual({ userId, lojaId });

afterEach(() => {
  try { localStorage.removeItem(CHAVE_LOJA_CONTEXTO); } catch { /* ignore */ }
});

describe("persistência da empresa em foco", () => {
  it("grava e lê somente userId + lojaId", () => {
    salvarLojaContextoPersistido(1, BURGER);
    esperarPersistido(1, BURGER);
    const bruto = JSON.parse(textoNoStorage());
    expect(Object.keys(bruto).sort()).toEqual(["lojaId", "userId"]);
    expect(JSON.stringify(bruto)).not.toMatch(/email|token|jwt|password|senha/i);
  });

  it.each([
    ["sem userId", null, BURGER],
    ["com a empresa limpa (visão geral)", 1, null],
  ])("salvar %s apaga a chave em vez de gravar", (_rotulo, userId, lojaId) => {
    salvarLojaContextoPersistido(1, BURGER);
    salvarLojaContextoPersistido(userId, lojaId);
    expect(lerLojaContextoPersistido()).toBeNull();
    semChaveNoStorage();
  });

  it("limpar apaga o storage", () => {
    salvarLojaContextoPersistido(1, BURGER);
    limparLojaContextoPersistido();
    expect(lerLojaContextoPersistido()).toBeNull();
  });

  it.each([
    ["JSON inválido", "{"],
    ["JSON sem userId", JSON.stringify({ lojaId: BURGER })],
  ])("%s: leitura devolve null e a entrada some do storage", (_rotulo, conteudo) => {
    gravarTexto(conteudo);
    expect(lerLojaContextoPersistido()).toBeNull();
    semChaveNoStorage();
  });
});

describe("resolverLojaContextoPersistido", () => {
  const persistido = { userId: 1, lojaId: BURGER };

  it.each([
    ["restaura para super admin ativo com loja autorizada", superAdmin, persistido, lojas, BURGER],
    ["userId diferente não restaura", outroSuper, persistido, lojas, null],
    ["userId ausente não restaura", superAdmin, { userId: null, lojaId: BURGER }, lojas, null],
    ["gestor não usa o storage (a loja vem do cadastro)", gestor, persistido, lojas, null],
    ["loja fora da lista atual é descartada", superAdmin, persistido, [{ id: SUSHI, active: true }], null],
    ["lista vazia não autoriza (espera as lojas atuais)", superAdmin, persistido, [], null],
    ["loja explicitamente inativa não restaura", superAdmin, { userId: 1, lojaId: INATIVA }, lojas, null],
    ["usuário inativo não restaura", superInativo, persistido, lojas, null],
  ])("%s", (_rotulo, usuario, salvo, listaDeLojas, esperado) => {
    expect(resolverLojaContextoPersistido(usuario, salvo, listaDeLojas)).toBe(esperado);
  });
});

describe("hidratarLojaContextoPersistido: caminho real do App", () => {
  it("mesmo userId + loja autorizada restaura Burger Station", () => {
    salvarLojaContextoPersistido(1, BURGER);
    expect(hidratarLojaContextoPersistido(superAdmin, lojas)).toBe(BURGER);
    esperarPersistido(1, BURGER);
  });

  it.each([
    ["userId diferente", outroSuper, 1, BURGER],
    ["loja fora da lista", superAdmin, 1, INEXISTENTE],
    ["loja inativa", superAdmin, 1, INATIVA],
    ["gestor comum (ignora o contexto de super admin)", gestor, 1, BURGER],
  ])("%s: não restaura e remove a chave", (_rotulo, usuario, idSalvoUsuario, idSalvoLoja) => {
    salvarLojaContextoPersistido(idSalvoUsuario, idSalvoLoja);
    expect(hidratarLojaContextoPersistido(usuario, lojas)).toBeNull();
    semChaveNoStorage();
  });

  it("troca de usuário não herda a seleção anterior", () => {
    salvarLojaContextoPersistido(1, BURGER);
    expect(hidratarLojaContextoPersistido(outroSuper, lojas)).toBeNull();
    salvarLojaContextoPersistido(9, SUSHI);
    expect(hidratarLojaContextoPersistido(outroSuper, lojas)).toBe(SUSHI);
    expect(hidratarLojaContextoPersistido(superAdmin, lojas)).toBeNull();
  });

  it("sem usuário autenticado não aplica lojaId e não apaga o storage", () => {
    salvarLojaContextoPersistido(1, BURGER);
    expect(hidratarLojaContextoPersistido(null, lojas)).toBeNull();
    esperarPersistido(1, BURGER);
  });
});

describe("empresa principal do super admin no login", () => {
  const comPrincipal = (lojaPrincipalId, usuario = superAdmin) =>
    hidratarLojaContextoPersistido(usuario, lojas, { lojaPrincipalId });

  it("a constante aponta para a Burger Station de PROD (loja 9)", () => {
    expect(LOJA_PRINCIPAL_SUPER_ADMIN_ID).toBe(9);
  });

  it("sem empresa escolhida, o login abre a empresa principal", () => {
    expect(comPrincipal(BURGER)).toBe(BURGER);
  });

  it("empresa escolhida depois do login (F5) tem prioridade sobre a principal", () => {
    salvarLojaContextoPersistido(1, SUSHI);
    expect(comPrincipal(BURGER)).toBe(SUSHI);
  });

  it("seleção salva inválida cai na empresa principal e some do storage", () => {
    salvarLojaContextoPersistido(1, INEXISTENTE);
    expect(comPrincipal(BURGER)).toBe(BURGER);
    semChaveNoStorage();
  });

  it.each([
    ["inexistente", INEXISTENTE],
    ["inativa", INATIVA],
  ])("principal %s não força nada (visão geral)", (_rotulo, lojaPrincipalId) => {
    expect(comPrincipal(lojaPrincipalId)).toBeNull();
  });

  it("gestor comum não recebe a empresa principal", () => {
    expect(comPrincipal(BURGER, gestor)).toBeNull();
  });

  it("super admin inativo não recebe a empresa principal", () => {
    expect(resolverLojaPrincipalSuperAdmin(superInativo, lojas, BURGER)).toBeNull();
  });
});

describe("persistirLojaContextoSePronto: evita corrida com a hidratação", () => {
  const persistir = (parcial) => persistirLojaContextoSePronto({ hydrated: true, user: superAdmin, lojaId: null, ...parcial });

  it("estado inicial null não apaga o storage antes da hidratação", () => {
    salvarLojaContextoPersistido(1, BURGER);
    expect(persistir({ hydrated: false })).toBe(false);
    esperarPersistido(1, BURGER);
  });

  it("seleção manual válida persiste depois da hidratação", () => {
    persistir({ lojaId: BURGER });
    esperarPersistido(1, BURGER);
    persistir({ lojaId: SUSHI });
    esperarPersistido(1, SUSHI);
  });

  it("não regrava se o valor hidratado não mudou", () => {
    salvarLojaContextoPersistido(1, BURGER);
    expect(persistir({ lojaId: BURGER })).toBe(false);
    esperarPersistido(1, BURGER);
  });

  it("Visão geral remove a chave depois da hidratação", () => {
    salvarLojaContextoPersistido(1, BURGER);
    expect(persistir({ lojaId: null })).toBe(true);
    semChaveNoStorage();
  });

  it("gestor não grava contexto de super admin", () => {
    persistir({ user: gestor, lojaId: BURGER });
    semChaveNoStorage();
  });

  it("logout remove a chave", () => {
    salvarLojaContextoPersistido(1, BURGER);
    limparLojaContextoPersistido();
    semChaveNoStorage();
  });
});

describe("podeMontarPainelCozinha", () => {
  const entrada = (parcial) => ({ permitido: true, superAdmin: true, hydrated: true, lojaId: BURGER, lojas, ...parcial });

  it.each([
    ["ainda não hidratado", { hydrated: false }],
    ["empresa inexistente", { lojaId: INEXISTENTE }],
    ["empresa inativa", { lojaId: INATIVA }],
  ])("super admin com contexto %s não monta o KitchenView", (_rotulo, parcial) => {
    expect(podeMontarPainelCozinha(entrada(parcial))).toBe(false);
  });

  it.each([
    ["hidratado com Burger Station", { lojaId: BURGER }],
    ["em Visão geral hidratada (sem nome de empresa)", { lojaId: null }],
  ])("super admin %s pode montar", (_rotulo, parcial) => {
    expect(podeMontarPainelCozinha(entrada(parcial))).toBe(true);
  });

  it("gestor autorizado não depende da hidratação de super admin", () => {
    expect(podeMontarPainelCozinha(entrada({ superAdmin: false, hydrated: false, lojaId: 10 }))).toBe(true);
  });
});

describe("deep-link /admin/cozinha recupera Burger Station", () => {
  it("hidratação validada alimenta o contexto de plano da Cozinha", () => {
    salvarLojaContextoPersistido(1, BURGER);
    const lojaId = hidratarLojaContextoPersistido(superAdmin, lojas);
    expect(lojaId).toBe(BURGER);
    expect(lojas.find((l) => l.id === lojaId).nome).toBe("Burger Station");
    const ctx = montarContextoPlanoCozinha(superAdmin, {
      lojaContexto: lojaId,
      assinaturas: [{ lojaId: BURGER, planoId: 2 }],
      planos: [{ id: 2, slug: "profissional" }],
      planoModulos: [{ planoId: 2, moduloSlug: "kitchen", podeAcessar: true }],
    });
    expect(ctx.assinatura.lojaId).toBe(BURGER);
    expect(ctx.isSuperAdmin).toBe(true);
  });
});

describe("storage indisponível", () => {
  it("não quebra leitura, gravação, hidratação nem persistência", () => {
    const proto = Storage.prototype;
    const originais = { getItem: proto.getItem, setItem: proto.setItem, removeItem: proto.removeItem };
    const estourar = () => { throw new Error("quota"); };
    Object.assign(proto, { getItem: estourar, setItem: estourar, removeItem: estourar });
    try {
      expect(lerLojaContextoPersistido()).toBeNull();
      expect(() => salvarLojaContextoPersistido(1, BURGER)).not.toThrow();
      expect(() => limparLojaContextoPersistido()).not.toThrow();
      expect(hidratarLojaContextoPersistido(superAdmin, lojas)).toBeNull();
      expect(() => persistirLojaContextoSePronto({ hydrated: true, user: superAdmin, lojaId: BURGER })).not.toThrow();
    } finally {
      Object.assign(proto, originais);
    }
  });
});

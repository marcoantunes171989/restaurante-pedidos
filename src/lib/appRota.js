// Decisão de rota do App (URL → tela interna), fora do componente gigante.
//
// O App não usa React Router: a tela atual é estado. Estas funções recebem
// tudo por `ctx` (setters, estado lido no render e funções de permissão que
// ainda moram no App.jsx), então não dependem do React e são testáveis.
//
// ctx = {
//   setActiveTab, setAdminSection, setOpmobileTab, setRelatorioSub,
//   setCozinhaBloqueadaPlano, setCozinhaSetorInicial,
//   lojaContexto, assinaturas, planos, planoModulos, liberacoes, opmobileTab,
//   canAccess(user, id), temAcessoOperacional(user), abaInicialDoUsuario(user),
//   ehDominioProducao(), secoesSuperAdmin: string[],
// }
import { ADMIN_COZINHA_NAV, montarContextoPlanoCozinha, resolverRotaAdminCozinha } from "./adminCozinhaNav";
import { classificarPathname, pathRotaSegura, rotaDoEstado } from "./historicoNavegacao";
import { ehIdRelatorioValido } from "./relatoriosNav";
import { podeAbrirTela } from "./telasExternasAdmin.js";

/** Aba de pouso do perfil — a mesma prioridade usada no login. */
export function rotaSeguraFallback(user, ctx) {
  return ctx.abaInicialDoUsuario(user);
}

/**
 * Leva à tela segura do perfil. Quando o pouso é o admin, zera a seção para
 * "dashboard" (não reaproveita uma seção antiga). Devolve o path da tela.
 */
export function irParaFallbackSeguroDoApp(user, ctx) {
  const alvo = rotaSeguraFallback(user, ctx);
  if (alvo === "admin") ctx.setAdminSection("dashboard");
  ctx.setActiveTab(alvo);
  return pathRotaSegura(alvo);
}

// Resultado padrão de rota negada: cai na tela segura do perfil.
function negada(user, ctx) {
  return { aceita: false, path: irParaFallbackSeguroDoApp(user, ctx) };
}

function rotaCozinhaAdmin(search, user, ctx) {
  const rota = resolverRotaAdminCozinha({
    user,
    search,
    planoCtx: montarContextoPlanoCozinha(user, {
      lojaContexto: ctx.lojaContexto,
      assinaturas: ctx.assinaturas,
      planos: ctx.planos,
      planoModulos: ctx.planoModulos,
      liberacoes: ctx.liberacoes,
    }),
    temAcessoAdmin: ctx.canAccess(user, "admin"),
  });
  if (rota.acao === "fallback") return negada(user, ctx);
  if (rota.acao === "admin_bloqueado" || rota.acao === "painel_bloqueado") {
    ctx.setCozinhaBloqueadaPlano(true);
    ctx.setActiveTab(rota.acao === "admin_bloqueado" ? "admin" : "kitchen");
    return { bloqueadaPlano: true, aceita: true, path: ADMIN_COZINHA_NAV.rota };
  }
  ctx.setCozinhaSetorInicial(rota.setor);
  ctx.setCozinhaBloqueadaPlano(false);
  ctx.setActiveTab("kitchen");
  return { aceita: true, path: rotaDoEstado("kitchen", "dashboard", rota.setor) };
}

function rotaAdmin(classe, user, ctx) {
  if (!ctx.canAccess(user, "admin")) return negada(user, ctx);
  const secao = classe.tipo === "admin_raiz" ? "dashboard" : classe.secao;
  // Seções só do superAdmin caem no dashboard; "Atualizar Produção" e iFood
  // também nunca abrem a partir do próprio domínio de produção.
  const soSuperAdmin = ctx.secoesSuperAdmin.includes(secao) && !user?.superAdmin;
  if (soSuperAdmin || ((secao === "atualizar-producao" || secao === "ifood") && ctx.ehDominioProducao())) {
    ctx.setAdminSection("dashboard");
    ctx.setActiveTab("admin");
    return { aceita: false, path: rotaDoEstado("admin", "dashboard") };
  }
  // /admin/relatorios (raiz) é sempre "geral"; subseção inválida também.
  // Nunca reaproveita relatorioSub residual de uma navegação anterior.
  let sub = null;
  if (secao === "relatorios") {
    sub = ehIdRelatorioValido(classe.sub) ? classe.sub : "geral";
    ctx.setRelatorioSub(sub);
  }
  ctx.setAdminSection(secao);
  ctx.setActiveTab("admin");
  return { aceita: true, path: rotaDoEstado("admin", secao, null, null, sub) };
}

function rotaOperacional(classe, user, ctx) {
  // /operacional não sequestra admin/cozinha/caixa: só perfil operacional pousa.
  if (!ctx.temAcessoOperacional(user)) return negada(user, ctx);
  const sub = classe.sub || "central";
  ctx.setOpmobileTab(sub);
  ctx.setActiveTab("opmobile");
  return { aceita: true, path: rotaDoEstado("opmobile", "dashboard", null, sub) };
}

const ABA_DO_SEGMENTO_APP = { painel: "panel", caixa: "cashier", operacao: "opmobile" };

function rotaApp(classe, user, ctx) {
  const alvo = ABA_DO_SEGMENTO_APP[classe.seg] || "tablet";
  // "tablet" é o dispositivo da mesa (cliente): quem tem acesso admin nunca
  // é levado a ele por deep-link/voltar — só pelo menu, manualmente.
  let liberado;
  if (alvo === "opmobile") liberado = ctx.temAcessoOperacional(user);
  else if (alvo === "tablet") liberado = ctx.canAccess(user, "tablet") && !ctx.canAccess(user, "admin");
  else liberado = podeAbrirTela(user, alvo);
  if (!liberado) return negada(user, ctx);
  ctx.setActiveTab(alvo);
  return { aceita: true, path: rotaDoEstado(alvo, "dashboard", null, ctx.opmobileTab) };
}

/**
 * Aplica a rota (pathname + search) ao estado do App.
 * Retorna { aceita, path, ... } — `path` é a URL efetiva; `manterTela` indica
 * /login ou rota desconhecida (nada muda).
 */
export function aplicarRotaDoApp(pathname, search, user, ctx) {
  const classe = classificarPathname(pathname);
  switch (classe.tipo) {
    case "admin_cozinha":
      return rotaCozinhaAdmin(search, user, ctx);
    case "admin":
    case "admin_raiz":
      return rotaAdmin(classe, user, ctx);
    case "operacional":
      return rotaOperacional(classe, user, ctx);
    case "app_raiz":
      // /app e /app/ não são tela: aplica a rota segura do perfil (replace).
      return { aceita: true, path: irParaFallbackSeguroDoApp(user, ctx) };
    case "app":
      return rotaApp(classe, user, ctx);
    default:
      return { aceita: false, path: null, manterTela: true };
  }
}

/**
 * Telas externas do painel administrativo (PDV, Painel, Tablet, Cozinha, app do
 * celular, cardápio externo). O ADMINISTRADOR (acesso "admin") e o super admin
 * abrem todas, mesmo sem o acesso específico marcado no cargo — para validar e
 * acompanhar a operação. Os demais usuários continuam só com o que o cargo libera.
 *
 * Só navegação na tela: as funções do banco seguem conferindo a permissão de
 * cada ação no servidor.
 */

/** Abas do app que o administrador pode abrir sem o acesso específico. */
export const TELAS_EXTERNAS_ADMIN = Object.freeze(["tablet", "kitchen", "panel", "cashier"]);

/** Usuário ativo com acesso "admin" ou super admin. */
export function ehAdministrador(user) {
  return Boolean(user && user.active && (user.superAdmin || (Array.isArray(user.accessIds) && user.accessIds.includes("admin"))));
}

/** O acesso do cargo, ou administrador abrindo uma tela externa. */
export function podeAbrirTela(user, tela) {
  if (!user || !user.active) return false;
  if (Array.isArray(user.accessIds) && user.accessIds.includes(tela)) return true;
  return TELAS_EXTERNAS_ADMIN.includes(tela) && ehAdministrador(user);
}

/**
 * Atalhos do grupo "Telas do sistema" no menu lateral do admin (só para
 * administrador). `aba` abre uma aba do app; `rota` navega na mesma janela;
 * `publico` abre o cardápio do cliente em outra aba.
 */
export const ATALHOS_TELAS_EXTERNAS = Object.freeze([
  Object.freeze({ id: "tela-pdv", label: "Venda PDV (caixa)", aba: "cashier" }),
  Object.freeze({ id: "tela-painel", label: "Painel de pedidos (TV)", aba: "panel" }),
  Object.freeze({ id: "tela-tablet", label: "Tablet da mesa", aba: "tablet" }),
  Object.freeze({ id: "tela-celular", label: "App do celular (entregador)", rota: "/operacional" }),
  Object.freeze({ id: "tela-cardapio", label: "Cardápio do cliente", publico: true }),
]);

export function ehAtalhoTelaExterna(id) {
  return ATALHOS_TELAS_EXTERNAS.some((a) => a.id === id);
}

export function atalhoTelaExterna(id) {
  return ATALHOS_TELAS_EXTERNAS.find((a) => a.id === id) || null;
}

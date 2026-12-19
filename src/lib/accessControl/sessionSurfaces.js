/** Superfícies autenticadas do Pedido Prime — taxonomia fechada PDB-I1B. */
export const SESSION_SURFACES = Object.freeze([
  "ADMIN",
  "PDV",
  "OPERACIONAL",
  "TABLET",
  "CARDAPIO_AUTH",
]);

const SURFACE_BY_TAB = Object.freeze(Object.fromEntries([
  ["admin", "ADMIN"],
  ["cashier", "PDV"],
  ["opmobile", "OPERACIONAL"],
  ["kitchen", "OPERACIONAL"],
  ["panel", "OPERACIONAL"],
  ["tablet", "TABLET"],
]));

/** Regras por caminho: vale a primeira que casar; nenhuma casando, é ADMIN. */
const REGRAS_CAMINHO = [
  [/^\/app\/caixa/, "PDV"],
  [/^(\/operacional|\/app\/painel|\/admin\/cozinha)/, "OPERACIONAL"],
  [/^\/app\/tablet/, "TABLET"],
  [/cardapio/i, "CARDAPIO_AUTH"],
];

export function surfaceFromAppTab(tab) {
  return SURFACE_BY_TAB[tab] || "ADMIN";
}

export function surfaceFromPathname(pathname = "") {
  const caminho = String(pathname || "");
  const regra = REGRAS_CAMINHO.find(([padrao]) => padrao.test(caminho));
  const [, superficie = "ADMIN"] = regra || [];
  return superficie;
}

export function isSessionSurface(value) {
  return SESSION_SURFACES.includes(value);
}

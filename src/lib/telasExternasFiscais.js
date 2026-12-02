// Fonte única das "telas externas" fiscais (abrem em nova aba, rotas /admin/...)
// e de quem pode abri-las. Usado tanto no PDV principal (CashierPdv.jsx, via
// pdvFuncoes.js) quanto na Operação Mobile (CentralDoCaixa.jsx) — mudar aqui
// muda nos dois lugares, sem duplicar a lista ou a regra.
export function ehAdministrador(user) {
  return !!user?.superAdmin || (user?.accessIds || []).includes("admin");
}

export const TELAS_EXTERNAS_FISCAIS = [
  { id: "notas-fiscais", label: "Notas emitidas", rota: "/admin/notas-fiscais" },
  { id: "cancelamento-nfce", label: "Cancelar NFC-e", rota: "/admin/cancelamento-nfce" },
  { id: "xmls-fiscais", label: "XMLs fiscais", rota: "/admin/xmls-fiscais" },
  { id: "cancelamento-nfe", label: "Cancelar NF-e", rota: "/admin/cancelamento-nfe" },
];

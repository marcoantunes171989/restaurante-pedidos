// Regras do "Modo de uso da empresa" (migration 026: interno | externo | ambos).
// São as únicas fontes da verdade para habilitar o QR por mesa (recurso local)
// ou o link/pedido externo; o cardápio público (CardapioPublico.jsx) usa as mesmas
// funções, e o backend repete a regra em public.pub_validar_pedido_mesa (migration 065).
const MODOS_COM_QR_DE_MESA = ["interno", "ambos"];
const MODOS_COM_PEDIDO_EXTERNO = ["externo", "ambos"];

export function qrMesaEnabled(modoUso) {
  return MODOS_COM_QR_DE_MESA.includes(modoUso);
}

export function externalOrderingEnabled(modoUso) {
  return MODOS_COM_PEDIDO_EXTERNO.includes(modoUso);
}

/**
 * Alertas da tela Entregadores (funções puras):
 *  • GPS parado: entregador com entrega na rua e sem ponto novo há `minutos`;
 *  • confirmada sem GPS: o código foi confirmado sem ponto de GPS por perto;
 *  • confirmada longe: o ponto da confirmação está longe do endereço (precisa das coordenadas do endereço).
 */
import { distanciaMetros, situacaoDistancia } from "./geo.js";

export const MINUTOS_GPS_PARADO = 3;

/** Entregadores na rua com o GPS parado (dados de app_entregas_mapa, migration 306). */
export function alertasGpsParado(entregadores = [], agora = Date.now(), minutos = MINUTOS_GPS_PARADO) {
  const limite = minutos * 60000;
  return (entregadores || []).flatMap((e) => {
    const faltam = (e.entregas || []).filter((en) => !en.entregueEm).length;
    if (!faltam) return [];
    const ultimo = e.posicao?.em ? new Date(e.posicao.em).getTime() : null;
    const desde = e.desde ? new Date(e.desde).getTime() : null;
    if (ultimo != null) {
      return agora - ultimo >= limite ? [{ tipo: "gps_parado", chave: `gps-${e.entregadorId}`, entregadorId: e.entregadorId, nome: e.nome, minutos: Math.floor((agora - ultimo) / 60000), faltam }] : [];
    }
    return desde != null && agora - desde >= limite
      ? [{ tipo: "gps_sem_sinal", chave: `gps-${e.entregadorId}`, entregadorId: e.entregadorId, nome: e.nome, minutos: Math.floor((agora - desde) / 60000), faltam }]
      : [];
  });
}

/** Pedidos confirmados com o código no dia de `agora` (mais recentes primeiro), até `limite`. */
export function confirmadasHoje(orders = [], agora = new Date(), limite = 20) {
  const ini = new Date(agora); ini.setHours(0, 0, 0, 0);
  return (orders || [])
    .filter((o) => o.entregueClienteEmISO && new Date(o.entregueClienteEmISO) >= ini && o.status !== "cancelled")
    .sort((a, b) => new Date(b.entregueClienteEmISO) - new Date(a.entregueClienteEmISO))
    .slice(0, limite);
}

/** Alerta de uma confirmação a partir do trajeto (migration 308) e, se houver, das coordenadas do endereço. */
export function alertaDaConfirmacao(pedido, trajeto, destino = null) {
  if (!trajeto?.ok || !trajeto.entregueEm) return null;
  const base = { chave: `conf-${pedido.id}`, pedidoId: pedido.id, numero: pedido.numero, cliente: pedido.customer, entregador: trajeto.entregadorNome || pedido.entregadorNome, em: trajeto.entregueEm };
  if (!trajeto.comprovante) return { ...base, tipo: "sem_gps" };
  if (!destino) return null;
  const distancia = distanciaMetros(trajeto.comprovante, destino);
  return situacaoDistancia(distancia) === "longe" ? { ...base, tipo: "longe", distancia } : null;
}

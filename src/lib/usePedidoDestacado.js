import { useEffect, useRef, useState } from "react";

const PARAMETRO_DESTAQUE = "destacar";
const DURACAO_DESTAQUE_MS = 4000;

const idNaUrl = () => new URLSearchParams(window.location.search).get(PARAMETRO_DESTAQUE);

// Destaque de um pedido/conta vindo de um link (?destacar=ID), como o clique numa
// notificação (migration 064 / NotificationBell). O id é lido na criação do estado
// (e não num efeito) para não disparar setState síncrono; o parâmetro sai da barra
// de endereço sem recarregar a página; a tela rola até o card e o destaque some
// sozinho depois de alguns segundos.
// Devolve `{ destacadoId, destacadoRef }`: o card cujo id for igual a `destacadoId`
// recebe `destacadoRef` como ref.
export function usePedidoDestacado() {
  const [destacadoId, setDestacadoId] = useState(idNaUrl);
  const destacadoRef = useRef(null);

  // Tira ?destacar= da barra de endereço, mantendo os demais parâmetros.
  useEffect(() => {
    if (!destacadoId) return;
    const parametros = new URLSearchParams(window.location.search);
    if (!parametros.has(PARAMETRO_DESTAQUE)) return;
    parametros.delete(PARAMETRO_DESTAQUE);
    const consulta = parametros.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${consulta ? `?${consulta}` : ""}`);
  }, [destacadoId]);

  // Rola até o card e apaga o destaque depois de um tempo.
  useEffect(() => {
    const cartaoDestacado = destacadoRef.current;
    if (!destacadoId || !cartaoDestacado) return undefined;
    cartaoDestacado.scrollIntoView({ behavior: "smooth", block: "center" });
    const temporizador = setTimeout(() => setDestacadoId(null), DURACAO_DESTAQUE_MS);
    return () => clearTimeout(temporizador);
  }, [destacadoId]);

  return { destacadoId, destacadoRef };
}

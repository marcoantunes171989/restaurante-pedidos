import { useEffect, useRef, useState } from "react";

const PARAMETRO_DESTAQUE = "destacar";
const DURACAO_DESTAQUE_MS = 4000;

/**
 * Destaque de um pedido/conta vindo de um link (?destacar=ID), como o clique
 * numa notificação (migration 064 / NotificationBell). O id é lido na criação
 * do estado (e não num efeito) para não disparar setState síncrono; o
 * parâmetro sai da barra de endereço sem recarregar a página; a tela rola até
 * o card e o destaque some sozinho depois de alguns segundos.
 * Devolve `{ destacadoId, destacadoRef }`: o card cujo id for igual a
 * `destacadoId` recebe `destacadoRef` como ref.
 */
export function usePedidoDestacado() {
  const [destacadoId, setDestacadoId] = useState(
    () => new URLSearchParams(window.location.search).get(PARAMETRO_DESTAQUE),
  );
  const destacadoRef = useRef(null);

  useEffect(() => {
    if (!destacadoId) return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has(PARAMETRO_DESTAQUE)) return;
    params.delete(PARAMETRO_DESTAQUE);
    const resto = params.toString();
    window.history.replaceState({}, "", window.location.pathname + (resto ? `?${resto}` : ""));
  }, [destacadoId]);

  useEffect(() => {
    if (!destacadoId || !destacadoRef.current) return;
    destacadoRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = setTimeout(() => setDestacadoId(null), DURACAO_DESTAQUE_MS);
    return () => clearTimeout(timer);
  }, [destacadoId]);

  return { destacadoId, destacadoRef };
}

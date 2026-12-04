// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { useChamadosMesaPdv } from "./useChamadosMesaPdv";

let container, root, ultimoValor;
function Harness({ supabase, lojaId, ativo }) {
  const valor = useChamadosMesaPdv({ supabase, lojaId, ativo });
  // Efeito, não render: evita "reassign de variável externa durante o render" (lint).
  useEffect(() => { ultimoValor = valor; }, [valor]);
  return null;
}
async function montar(props) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(createElement(Harness, props)); });
  await act(async () => {}); // flush a busca assíncrona dentro do efeito do hook
}
afterEach(() => { act(() => root?.unmount()); container?.remove(); container = root = ultimoValor = null; vi.useRealTimers(); });

function supabaseComLinhas(linhas) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            order: async () => ({ data: linhas, error: null }),
          }),
        }),
      }),
    }),
  };
}

describe("useChamadosMesaPdv", () => {
  it("sem supabase/lojaId, devolve lista vazia", async () => {
    await montar({ supabase: null, lojaId: null, ativo: true });
    expect(ultimoValor).toEqual([]);
  });

  it("busca e mapeia os chamados pendentes da loja", async () => {
    const supabase = supabaseComLinhas([
      { id: 1, mesa: "Mesa 07", comanda: "", tipo: "garcom", criado_em: "2026-12-03T10:00:00Z" },
      { id: 2, mesa: "Mesa 02", comanda: "", tipo: "ajuda", criado_em: "2026-12-03T10:05:00Z" },
    ]);
    await montar({ supabase, lojaId: 9, ativo: true });
    expect(ultimoValor).toEqual([
      { id: 1, mesa: "Mesa 07", comanda: "", tipo: "garcom", criadoEmISO: "2026-12-03T10:00:00Z" },
      { id: 2, mesa: "Mesa 02", comanda: "", tipo: "ajuda", criadoEmISO: "2026-12-03T10:05:00Z" },
    ]);
  });

  it("ativo=false não busca nada", async () => {
    const from = vi.fn();
    await montar({ supabase: { from }, lojaId: 9, ativo: false });
    expect(from).not.toHaveBeenCalled();
    expect(ultimoValor).toEqual([]);
  });

  it("erro na consulta não derruba o hook (mantém lista vazia)", async () => {
    const supabase = {
      from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ order: async () => { throw new Error("rede"); } }) }) }) }),
    };
    await montar({ supabase, lojaId: 9, ativo: true });
    expect(ultimoValor).toEqual([]);
  });

  it("quando o cliente oferece channel(), assina tab_chamados e desinscreve ao desmontar", async () => {
    const unsubscribe = vi.fn();
    const on = vi.fn().mockReturnThis();
    const subscribe = vi.fn().mockReturnValue({ unsubscribe });
    const channel = vi.fn().mockReturnValue({ on, subscribe });
    const removeChannel = vi.fn();
    const supabase = { ...supabaseComLinhas([]), channel, removeChannel };
    await montar({ supabase, lojaId: 9, ativo: true });
    expect(channel).toHaveBeenCalledTimes(1);
    expect(on).toHaveBeenCalledWith("postgres_changes", { event: "*", schema: "public", table: "tab_chamados" }, expect.any(Function));
    await act(async () => root.unmount());
    expect(removeChannel).toHaveBeenCalledTimes(1);
    root = null;
  });
});

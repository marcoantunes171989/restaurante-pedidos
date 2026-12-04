import { useEffect, useState } from "react";

const ATUALIZAR_MS = 15 * 1000;

function linhaParaChamado(r) {
  return { id: r.id, mesa: r.mesa ?? "", comanda: r.comanda ?? "", tipo: r.tipo ?? "garcom", criadoEmISO: r.criado_em ?? null };
}

/**
 * Chamados de mesa pendentes (tab_chamados, migration 044) desta loja — base do
 * estado "chamando garçom" na grade de mesas (seção 3.3 da V3). Usa o `supabase`
 * recebido como prop pelo PDV, nunca o singleton de src/lib/supabase.js: aquele é
 * outro cliente (o do app inteiro) e, chamado aqui, ignoraria o supabase simulado
 * que os testes do PDV passam — quebraria o isolamento dos testes sem avisar.
 *
 * Tempo real via `supabase.channel(...)` quando o cliente oferece (produção);
 * poll curto como rede de segurança e para clientes de teste sem realtime.
 */
export function useChamadosMesaPdv({ supabase, lojaId, ativo = true }) {
  const [chamados, setChamados] = useState([]);
  useEffect(() => {
    if (!ativo || !supabase || lojaId == null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- limpa o aviso quando a loja/conexão deixa de estar disponível (não tem outro gatilho pra isso)
      setChamados([]);
      return undefined;
    }
    let vivo = true;
    const ler = async () => {
      try {
        const { data, error } = await supabase
          .from("tab_chamados")
          .select("*")
          .eq("loja_id", lojaId)
          .eq("status", "pendente")
          .order("criado_em", { ascending: true });
        if (vivo && !error) setChamados((data || []).map(linhaParaChamado));
      } catch {
        // Rede instável: mantém o último estado conhecido em vez de apagar o aviso.
      }
    };
    ler();
    const timer = setInterval(ler, ATUALIZAR_MS);
    let desinscrever = () => {};
    try {
      if (typeof supabase.channel === "function") {
        const canal = supabase
          .channel(`pdv_chamados_${lojaId}_${Math.random().toString(36).slice(2)}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "tab_chamados" }, ler)
          .subscribe();
        desinscrever = () => supabase.removeChannel?.(canal);
      }
    } catch {
      // Sem realtime no cliente: o poll acima já garante a atualização.
    }
    return () => { vivo = false; clearInterval(timer); desinscrever(); };
  }, [supabase, lojaId, ativo]);
  return chamados;
}

import { useEffect, useMemo, useRef, useState } from "react";
import { anotarCustos, buscarCustosDasVendas } from "../lib/custoDaVenda";

const TENTATIVAS = 5;
const INTERVALO_MS = 60_000;
const ESPERA_DA_VENDA_MS = 10 * 60_000;

/**
 * Pedidos com o custo do dia da venda anotado nos itens. Relê quando o custo ou o nome de um produto muda. Venda nova não relê
 * na hora, porque a lista é grande e o custo dela é o do cadastro; só item com variação no nome ("Pizza (G)") espera a próxima
 * leitura, feita até 10 minutos depois da venda.
 */
export function useCustosDasVendas(supabase, pedidos, produtos, lojaId, ativo = true) {
  const [estado, setEstado] = useState({ lojaId: null, custos: [] });
  const cadastro = useMemo(() => (produtos || []).map((p) => `${p.id}:${p.name}:${Number(p.cost) || 0}`).sort().join("|"), [produtos]);

  const pagos = (pedidos || []).reduce((n, o) => n + (o.paymentStatus === "paid" ? 1 : 0), 0);
  const [versao, setVersao] = useState(0);
  const contagem = useRef(null); // vendas pagas na última leitura agendada
  const relogio = useRef(null);

  useEffect(() => {
    if (!ativo || pagos === contagem.current) return;
    const primeira = contagem.current === null;
    contagem.current = pagos;
    if (primeira || relogio.current) return; // uma espera por vez: a leitura pega todas as vendas até lá
    relogio.current = setTimeout(() => { relogio.current = null; setVersao((v) => v + 1); }, ESPERA_DA_VENDA_MS);
  }, [ativo, pagos]);
  useEffect(() => () => clearTimeout(relogio.current), []);

  useEffect(() => {
    if (!ativo) return undefined;
    let vivo = true;
    let espera = null;
    const ler = (tentativa) => buscarCustosDasVendas(supabase, lojaId)
      .then((custos) => { if (vivo && custos) setEstado({ lojaId, custos }); })
      .catch((erro) => { // até conseguir, vale o custo do cadastro, como antes
        if (vivo && tentativa < TENTATIVAS && !/forbidden/.test(erro?.message || "")) espera = setTimeout(() => ler(tentativa + 1), INTERVALO_MS);
      });
    ler(1);
    return () => { vivo = false; clearTimeout(espera); };
  }, [supabase, lojaId, cadastro, ativo, versao]);

  return useMemo(() => anotarCustos(pedidos, estado.lojaId === lojaId ? estado.custos : []), [pedidos, estado, lojaId]);
}

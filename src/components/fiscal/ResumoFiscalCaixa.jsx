// E8 parte 4: resumo das notas fiscais do caixa, no fechamento. Não impede fechar.
// `mostraValor`: o autorizado diz quanto foi vendido; no fechamento às cegas, só a quantidade.
import { useEffect, useState } from "react";
import { listarDocumentosFiscais } from "../../lib/fiscal/notasFiscais";
import { resumoFiscalDoCaixa } from "../../lib/fiscal/envioAutomatico";

const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function ResumoFiscalCaixa({ supabase, lojaId, desdeIso, mostraValor = false }) {
  const [estado, setEstado] = useState({ carregando: true });
  useEffect(() => {
    if (!supabase || lojaId == null) return undefined;
    let vivo = true;
    listarDocumentosFiscais(supabase, lojaId, { limite: 200 })
      .then((notas) => { if (vivo) setEstado({ carregando: false, resumo: resumoFiscalDoCaixa(notas, desdeIso), cheio: notas.length >= 200 }); })
      .catch((e) => { if (vivo) setEstado({ carregando: false, erro: e.message }); });
    return () => { vivo = false; };
  }, [supabase, lojaId, desdeIso]);

  if (estado.carregando) return <p className="text-xs text-[var(--pp-text-muted)]">Conferindo as notas fiscais do caixa…</p>;
  if (estado.erro) return <p className="text-xs text-[#B45309]">Notas fiscais: {estado.erro}</p>;
  const r = estado.resumo;
  if (!r.total) return <p className="text-xs text-[var(--pp-text-muted)]">Nenhuma nota fiscal emitida neste caixa.</p>;
  const alerta = r.pendentes > 0 || r.rejeitadas > 0;
  return (
    <div role="status" className={`rounded-xl border p-3 text-[13px] ${alerta ? "border-[#F5DFA3] bg-[#FFFBEB]" : "border-[#BFE3CB] bg-[#F2FBF5]"}`}>
      <p className="text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Notas fiscais deste caixa</p>
      <div className="mt-1 space-y-0.5 text-[var(--pp-text)]">
        <div className="flex justify-between"><span>Autorizadas</span><strong className="font-semibold text-[#012E46]">{r.autorizadas}{mostraValor && ` · ${brl(r.valorAutorizado)}`}</strong></div>
        {r.pendentes > 0 && <div className="flex justify-between text-[#B45309]"><span>Pendentes (contingência ou sem resposta)</span><strong>{r.pendentes}</strong></div>}
        {r.rejeitadas > 0 && <div className="flex justify-between text-[var(--pp-danger)]"><span>Rejeitadas</span><strong>{r.rejeitadas}</strong></div>}
        {r.canceladas > 0 && <div className="flex justify-between"><span>Canceladas</span><strong>{r.canceladas}</strong></div>}
      </div>
      {alerta && <p className="mt-1 text-xs text-[#B45309]">Veja em Fiscal › Notas Emitidas. Isso não impede fechar o caixa.</p>}
      {estado.cheio && <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Contadas as últimas 200 notas da loja.</p>}
    </div>
  );
}

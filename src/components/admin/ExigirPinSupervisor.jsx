import { useEffect, useState } from "react";
import { buscarConfigPinSupervisor, definirExigirPinSupervisor, mensagemPinSupervisor } from "../../lib/pinSupervisorParametro";

// Configurações › Financeiro: liga/desliga o PIN de supervisor (migration 357). Grava na hora.
export default function ExigirPinSupervisor({ supabase, lojaId }) {
  const [cfg, setCfg] = useState(null); // null = carregando/indisponível
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    let ativo = true;
    buscarConfigPinSupervisor(supabase, lojaId).then((c) => { if (ativo) setCfg(c); }).catch(() => {});
    return () => { ativo = false; };
  }, [supabase, lojaId]);

  if (!cfg) return null;

  async function alternar(e) {
    const novo = e.target.checked;
    setSalvando(true);
    setAviso(null);
    try {
      const exigir = await definirExigirPinSupervisor(supabase, lojaId, novo);
      setCfg((c) => ({ ...c, exigir }));
      setAviso({ tipo: "ok", texto: exigir ? "PIN de supervisor exigido nas ações sensíveis do caixa." : "PIN de supervisor dispensado." });
    } catch (err) {
      setAviso({ tipo: "erro", texto: mensagemPinSupervisor(err) });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5" data-testid="exigir-pin-supervisor">
      <h3 className="text-base font-semibold text-[var(--pp-text)]">PIN de supervisor</h3>
      <p className="mt-1 text-sm text-[var(--pp-text-body)]">
        Marcado, encerrar caixa, sangria, desconto ou acréscimo acima do limite, cancelamentos e estornos só seguem com o PIN de um supervisor.
        É preciso ter um supervisor com PIN cadastrado (Financeiro › Fiscal de Caixa). Desmarcado, essas ações seguem sem PIN.
      </p>
      <label className="mt-4 flex min-h-11 cursor-pointer items-center justify-between gap-2">
        <span className="text-sm font-semibold text-[var(--pp-text)]">Exigir PIN de supervisor</span>
        <input type="checkbox" checked={cfg.exigir} disabled={salvando} onChange={alternar} className="h-5 w-5 accent-[#012E46]" data-testid="param-exigir-pin" />
      </label>
      {!cfg.temSupervisor && !cfg.exigir && (
        <p className="mt-2 text-xs text-[var(--pp-text-muted)]">Nenhum supervisor com PIN cadastrado ainda: cadastre um para poder marcar.</p>
      )}
      {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`mt-3 rounded-xl border p-3 text-sm ${aviso.tipo === "erro" ? "border-[#C81E4A]/30 bg-[#C81E4A]/10 text-[#A0173B]" : "border-[#5E8C31]/30 bg-[#5E8C31]/10 text-[#3F6420]"}`}>{aviso.texto}</p>}
    </section>
  );
}

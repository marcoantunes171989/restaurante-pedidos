import { useEffect, useState } from "react";
import { buscarConfigPinSupervisor, definirExigirPinSupervisor, mensagemPinSupervisor } from "../../lib/pinSupervisorParametro";

// Parâmetros do caixa: "Utiliza PIN para cancelamento como obrigatório?" Sim/Não (migrations 357/358).
// Uma só regra da empresa, aplicada pelo servidor a todas as ações sensíveis do caixa. Grava na hora.
const OPCOES = [
  { valor: true, rotulo: "Sim", teste: "param-pin-sim" },
  { valor: false, rotulo: "Não", teste: "param-pin-nao" },
];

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

  async function escolher(novo) {
    if (salvando || novo === cfg.exigir) return;
    setSalvando(true);
    setAviso(null);
    try {
      const exigir = await definirExigirPinSupervisor(supabase, lojaId, novo);
      setCfg((c) => ({ ...c, exigir }));
      setAviso({ tipo: "ok", texto: exigir ? "PIN de supervisor obrigatório no cancelamento e nas demais ações sensíveis do caixa." : "PIN de supervisor dispensado: quem está logado responde pela ação." });
    } catch (err) {
      setAviso({ tipo: "erro", texto: mensagemPinSupervisor(err) });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5" data-testid="exigir-pin-supervisor">
      <h3 className="text-base font-semibold text-[var(--pp-text)]">Utiliza PIN para cancelamento como obrigatório?</h3>
      <p className="mt-1 text-sm text-[var(--pp-text-body)]">
        Vale para a empresa toda: cancelar conta, item, pagamento ou NFC-e, sangria, encerrar caixa e desconto ou acréscimo acima do limite.
        Com <strong>Sim</strong>, a liberação só segue com o PIN de um supervisor ou fiscal de caixa (Financeiro › Fiscal de Caixa).
        Com <strong>Não</strong>, essas ações seguem sem PIN e ficam registradas em nome de quem está logado.
      </p>
      <div role="radiogroup" aria-label="Utiliza PIN para cancelamento como obrigatório?" className="mt-4 flex gap-2">
        {OPCOES.map((o) => (
          <label key={o.rotulo} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border px-4 text-sm font-semibold ${cfg.exigir === o.valor ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)]"}`}>
            <input type="radio" name="exigir-pin-supervisor" checked={cfg.exigir === o.valor} disabled={salvando} onChange={() => escolher(o.valor)} className="sr-only" data-testid={o.teste} />
            {o.rotulo}
          </label>
        ))}
      </div>
      {!cfg.temSupervisor && (
        <p role="status" className={`mt-3 rounded-xl border p-3 text-sm ${cfg.exigir ? "border-[#C81E4A]/30 bg-[#C81E4A]/10 text-[#A0173B]" : "border-[var(--pp-border)] text-[var(--pp-text-muted)]"}`} data-testid="aviso-sem-supervisor">
          {cfg.exigir
            ? "Nenhum supervisor ou fiscal de caixa com PIN cadastrado: ninguém consegue liberar cancelamentos. Cadastre um em Financeiro › Fiscal de Caixa ou escolha Não."
            : "Nenhum supervisor ou fiscal de caixa com PIN cadastrado ainda: cadastre um para poder escolher Sim."}
        </p>
      )}
      {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`mt-3 rounded-xl border p-3 text-sm ${aviso.tipo === "erro" ? "border-[#C81E4A]/30 bg-[#C81E4A]/10 text-[#A0173B]" : "border-[#5E8C31]/30 bg-[#5E8C31]/10 text-[#3F6420]"}`}>{aviso.texto}</p>}
    </section>
  );
}

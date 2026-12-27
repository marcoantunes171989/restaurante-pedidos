import { useEffect, useState } from "react";
import { mensagemDaAuditoria, mesmaPessoa } from "../../lib/auditoriaRecebimentos.js";
import { LinhaConfig } from "./LayoutConfig";

// Parâmetros do caixa: quem recebeu pode validar o próprio recebimento? Sim/Não (migration 404). Nasce em Não. Grava na hora.
const OPCOES = [{ valor: true, rotulo: "Sim" }, { valor: false, rotulo: "Não" }];

export default function AuditoriaMesmaPessoa({ supabase, lojaId }) {
  const [cfg, setCfg] = useState(null); // null = carregando, sem acesso ou banco sem a 404
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    mesmaPessoa(supabase, lojaId).then((c) => { if (ativo) setCfg(c); }).catch(() => {});
    return () => { ativo = false; };
  }, [supabase, lojaId]);

  if (!cfg) return null;

  async function escolher(novo) {
    if (salvando || novo === cfg.permitir) return;
    setSalvando(true); setErro("");
    try { setCfg(await mesmaPessoa(supabase, lojaId, novo)); } catch (e) { setErro(mensagemDaAuditoria(e)); }
    setSalvando(false);
  }

  return (
    <LinhaConfig testid="auditoria-mesma-pessoa" titulo="A mesma pessoa pode receber e validar na auditoria?"
      descricao={<>Vale para a Auditoria de recebimentos. Com <strong>Não</strong>, quem recebeu ou conferiu a tesouraria não valida o próprio recebimento. Escolha <strong>Sim</strong> só se uma pessoa cuida de tudo na empresa.</>}>
      <div role="radiogroup" aria-label="A mesma pessoa pode receber e validar na auditoria?" className="flex gap-2">
        {OPCOES.map((o) => (
          <label key={o.rotulo} className={`flex min-h-11 flex-1 items-center justify-center rounded-xl border px-4 text-sm font-semibold ${cfg.gestao ? "cursor-pointer" : "opacity-60"} ${cfg.permitir === o.valor ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)]"}`}>
            <input type="radio" name="auditoria-mesma-pessoa" checked={cfg.permitir === o.valor} disabled={salvando || !cfg.gestao} onChange={() => escolher(o.valor)} className="sr-only" data-testid={`auditoria-mesma-${o.valor ? "sim" : "nao"}`} />
            {o.rotulo}
          </label>
        ))}
      </div>
      {!cfg.gestao && <p className="text-sm text-[var(--pp-text-muted)]">Só a gestão da empresa muda esta opção.</p>}
      {erro && <p role="alert" className="rounded-xl border border-[#C81E4A]/30 bg-[#C81E4A]/10 p-3 text-sm text-[#A0173B]">{erro}</p>}
    </LinhaConfig>
  );
}

import { useEffect, useState } from "react";
import { mensagemDaAuditoria, mesmaPessoa } from "../../lib/auditoriaRecebimentos.js";
import { EscolhaUnica } from "./CampoSimNao";
import { LinhaConfig } from "./LayoutConfig";

// Parâmetros do caixa: quem recebeu pode validar o próprio recebimento? Sim/Não (migration 404). Nasce em Não. Grava na hora.
const OPCOES = [{ valor: true, rotulo: "Sim", teste: "auditoria-mesma-sim" }, { valor: false, rotulo: "Não", teste: "auditoria-mesma-nao" }];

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
      descricao="Na Auditoria de recebimentos. Escolha Sim só se uma pessoa cuida de tudo na empresa."
      detalhe={<>Com <strong>Não</strong>, quem recebeu ou conferiu a tesouraria não valida o próprio recebimento.</>}>
      <EscolhaUnica rotulo="A mesma pessoa pode receber e validar na auditoria?" opcoes={OPCOES} valor={cfg.permitir} disabled={salvando || !cfg.gestao} onChange={escolher} />
      {!cfg.gestao && <p className="text-[13px] text-[var(--pp-text-muted)]">Só a gestão da empresa muda esta opção.</p>}
      {erro && <p role="alert" className="text-[13px] font-semibold text-[var(--pp-danger)]">{erro}</p>}
    </LinhaConfig>
  );
}

import { useEffect, useState } from "react";
import { buscarConfigPinSupervisor, definirExigirPinSupervisor, mensagemPinSupervisor } from "../../lib/pinSupervisorParametro";
import { EscolhaUnica } from "./CampoSimNao";
import { LinhaConfig } from "./LayoutConfig";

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
    <LinhaConfig testid="exigir-pin-supervisor" titulo="Utiliza PIN para cancelamento como obrigatório?"
      descricao="Pede o PIN de um supervisor ou fiscal de caixa nas ações sensíveis do caixa."
      detalhe={<>
        Vale para a empresa toda: cancelar conta, item, pagamento ou NFC-e, sangria ou suprimento no caixa, encerrar caixa e desconto ou acréscimo acima do limite.
        Com <strong>Não</strong>, essas ações seguem sem PIN e ficam registradas em nome de quem está logado. Os PINs ficam em Financeiro › Fiscal de Caixa.
      </>}>
      <EscolhaUnica rotulo="Utiliza PIN para cancelamento como obrigatório?" opcoes={OPCOES} valor={cfg.exigir} disabled={salvando} onChange={escolher} />
      {!cfg.temSupervisor && (
        <p role="status" className={`text-[13px] ${cfg.exigir ? "font-semibold text-[var(--pp-danger)]" : "text-[var(--pp-text-muted)]"}`} data-testid="aviso-sem-supervisor">
          {cfg.exigir
            ? "Nenhum supervisor ou fiscal de caixa com PIN cadastrado: ninguém consegue liberar cancelamentos. Cadastre um em Financeiro › Fiscal de Caixa ou escolha Não."
            : "Nenhum supervisor ou fiscal de caixa com PIN cadastrado ainda: cadastre um para poder escolher Sim."}
        </p>
      )}
      {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`text-[13px] font-semibold ${aviso.tipo === "erro" ? "text-[var(--pp-danger)]" : "text-[var(--pp-success)]"}`}>{aviso.texto}</p>}
    </LinhaConfig>
  );
}

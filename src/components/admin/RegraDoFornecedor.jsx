import { useEffect, useState } from "react";
import { buscarRegraDoFornecedor, definirRegraDoFornecedor } from "../../lib/fornecedoresApi.js";
import { motivoDaRecusa } from "../../lib/financeiro.js";
import { EscolhaUnica } from "./CampoSimNao";
import { GrupoConfig, LinhaConfig } from "./LayoutConfig";

// Parâmetros › Financeiro: fornecedor obrigatório na despesa, por empresa (migration 414). Nasce em Sim e grava na hora.
const TITULO = "Exigir fornecedor nas despesas?";
const OPCOES = [{ valor: true, rotulo: "Sim", teste: "regra-fornecedor-sim" }, { valor: false, rotulo: "Não", teste: "regra-fornecedor-nao" }];

export default function RegraDoFornecedor({ lojaId }) {
  const [exigir, setExigir] = useState(null); // null = carregando, sem acesso ou banco sem a 414
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    if (lojaId != null) buscarRegraDoFornecedor(lojaId).then((r) => { if (ativo) setExigir(r); }).catch(() => {});
    return () => { ativo = false; };
  }, [lojaId]);

  if (exigir === null) return null;

  async function escolher(novo) {
    if (salvando || novo === exigir) return;
    setSalvando(true); setErro("");
    try { setExigir(await definirRegraDoFornecedor(lojaId, novo)); } catch (e) { setErro(motivoDaRecusa(e, "Não foi possível mudar a regra. Tente de novo.")); }
    setSalvando(false);
  }

  return (
    <GrupoConfig titulo="Contas a pagar">
      <LinhaConfig testid="regra-fornecedor" titulo={TITULO} descricao="Mostra para quem foi cada pagamento. Vale para compra, salário, aluguel e imposto."
        detalhe={<>Com <strong>Sim</strong>, a despesa nova só é salva com fornecedor. A antiga pede o fornecedor quando for editada; dar baixa e cancelar seguem livres. Com <strong>Não</strong>, o campo fica opcional.</>}>
        <EscolhaUnica rotulo={TITULO} opcoes={OPCOES} valor={exigir} disabled={salvando} onChange={escolher} />
        {erro && <p role="alert" className="text-[13px] font-semibold text-[var(--pp-danger)]">{erro}</p>}
      </LinhaConfig>
    </GrupoConfig>
  );
}

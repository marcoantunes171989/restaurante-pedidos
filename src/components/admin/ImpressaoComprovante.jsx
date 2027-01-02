import { useEffect, useState } from "react";
import {
  MODO_DIRETA, MODO_PERGUNTAR, buscarModoComprovante, definirModoComprovante, mensagemModoComprovante,
} from "../../lib/comprovanteImpressaoParametro";
import { EscolhaUnica } from "./CampoSimNao";
import { LinhaConfig } from "./LayoutConfig";

// Parâmetros do caixa: "Impressão do comprovante de compra" (migration 362). Grava na hora.
const OPCOES = [
  { valor: MODO_PERGUNTAR, rotulo: "Perguntar", teste: "param-comprovante-perguntar" },
  { valor: MODO_DIRETA, rotulo: "Imprimir direto", teste: "param-comprovante-direta" },
];

export default function ImpressaoComprovante({ supabase, lojaId }) {
  const [modo, setModo] = useState(null); // null = carregando/indisponível
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    let ativo = true;
    buscarModoComprovante(supabase, lojaId).then((m) => { if (ativo) setModo(m); }).catch(() => {});
    return () => { ativo = false; };
  }, [supabase, lojaId]);

  if (!modo) return null;

  async function escolher(novo) {
    if (salvando || novo === modo) return;
    setSalvando(true);
    setAviso(null);
    try {
      const salvo = await definirModoComprovante(supabase, lojaId, novo);
      setModo(salvo);
      setAviso({ tipo: "ok", texto: salvo === MODO_DIRETA ? "O comprovante passa a ser impresso direto, sem perguntar." : "O PDV passa a perguntar se deseja imprimir o comprovante." });
    } catch (err) {
      setAviso({ tipo: "erro", texto: mensagemModoComprovante(err) });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <LinhaConfig testid="impressao-comprovante" titulo="Impressão do comprovante de compra"
      descricao="O que o PDV faz quando o pagamento é concluído, em todos os caixas da empresa."
      detalhe={<>Com <strong>Perguntar</strong>, o PDV mostra “Deseja imprimir o comprovante?” e, no Sim, abre a prévia. Com <strong>Imprimir direto</strong>, o comprovante sai sozinho.</>}>
      <EscolhaUnica rotulo="Impressão do comprovante de compra" opcoes={OPCOES} valor={modo} disabled={salvando} onChange={escolher} />
      {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`text-[13px] font-semibold ${aviso.tipo === "erro" ? "text-[var(--pp-danger)]" : "text-[var(--pp-success)]"}`}>{aviso.texto}</p>}
    </LinhaConfig>
  );
}

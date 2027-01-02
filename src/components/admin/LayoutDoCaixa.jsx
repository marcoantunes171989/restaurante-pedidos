import { useEffect, useState } from "react";
import {
  ATENDIMENTO_COMANDA, ATENDIMENTO_COMPLETO, ATENDIMENTO_MESA, buscarAtendimentoCaixa, definirAtendimentoCaixa, mensagemAtendimentoCaixa,
} from "../../lib/atendimentoCaixa";
import { EscolhaUnica } from "./CampoSimNao";
import { LinhaConfig } from "./LayoutConfig";

// Parâmetros do caixa: "Layout do caixa" (migration 417). Grava na hora.
const OPCOES = [
  { valor: ATENDIMENTO_COMPLETO, rotulo: "Completo", teste: "param-layout-completo" },
  { valor: ATENDIMENTO_MESA, rotulo: "Por mesa", teste: "param-layout-mesa" },
  { valor: ATENDIMENTO_COMANDA, rotulo: "Por comanda", teste: "param-layout-comanda" },
];

const AVISOS = {
  [ATENDIMENTO_COMPLETO]: "O caixa volta a mostrar mesas, comandas e balcão juntos.",
  [ATENDIMENTO_MESA]: "O caixa passa a abrir no mapa de mesas.",
  [ATENDIMENTO_COMANDA]: "O caixa passa a pedir a comanda antes dos produtos.",
};

export default function LayoutDoCaixa({ supabase, lojaId }) {
  const [modo, setModo] = useState(null); // null = carregando/indisponível
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    let ativo = true;
    buscarAtendimentoCaixa(supabase, lojaId).then((m) => { if (ativo) setModo(m); }).catch(() => {});
    return () => { ativo = false; };
  }, [supabase, lojaId]);

  if (!modo) return null;

  async function escolher(novo) {
    if (salvando || novo === modo) return;
    setSalvando(true);
    setAviso(null);
    try {
      const salvo = await definirAtendimentoCaixa(supabase, lojaId, novo);
      setModo(salvo);
      setAviso({ tipo: "ok", texto: AVISOS[salvo] });
    } catch (err) {
      setAviso({ tipo: "erro", texto: mensagemAtendimentoCaixa(err) });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <LinhaConfig testid="layout-do-caixa" titulo="Layout do caixa"
      descricao="Como o PDV inicia o atendimento, em todos os caixas da empresa."
      detalhe={<><strong>Completo</strong> mostra mesas, comandas e balcão juntos. <strong>Por mesa</strong> abre o mapa de mesas em tela cheia e depois os produtos. <strong>Por comanda</strong> exige a identificação da comanda antes dos produtos.</>}>
      <EscolhaUnica rotulo="Layout do caixa" opcoes={OPCOES} valor={modo} disabled={salvando} onChange={escolher} />
      {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`text-[13px] font-semibold ${aviso.tipo === "erro" ? "text-[var(--pp-danger)]" : "text-[var(--pp-success)]"}`}>{aviso.texto}</p>}
    </LinhaConfig>
  );
}

import { useEffect, useState } from "react";
import { buscarRegras, definirRegra, mensagemDaTesouraria } from "../../lib/tesouraria.js";
import { EscolhaUnica } from "./CampoSimNao";
import { LinhaConfig } from "./LayoutConfig";
import { LimiteDeQuebra } from "./QuebraDeCaixa.jsx";

// Parâmetros do caixa: regras da tesouraria por empresa (migration 401). Nascem em Não e gravam na hora.
const opcoes = (id) => [{ valor: true, rotulo: "Sim", teste: `regra-${id}-sim` }, { valor: false, rotulo: "Não", teste: `regra-${id}-nao` }];
const REGRAS = [
  {
    id: "corrigirForma", titulo: "Permitir corrigir a forma de pagamento?",
    descricao: "Para venda finalizada no PDV com a forma errada.",
    detalhe: <>Com <strong>Sim</strong>, a gestão corrige na Conferência da Tesouraria, com motivo, e a troca fica no histórico. Com <strong>Não</strong>, o caminho é estornar e lançar de novo.</>,
  },
  {
    id: "mostrarValores", titulo: "Permitir ver os valores do caixa antes da conferência?",
    descricao: "Define se o Histórico de Caixas mostra o esperado, o contado e a diferença.",
    detalhe: <>Com <strong>Não</strong>, o Histórico de Caixas esconde o esperado, o contado e a diferença até a tesouraria conferir. Com <strong>Sim</strong>, aparece um botão para mostrar, e cada uso fica na Auditoria.</>,
  },
];

export default function RegrasDaTesouraria({ supabase, lojaId }) {
  const [regras, setRegras] = useState(null); // null = carregando, sem acesso ou banco sem a 401
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);

  useEffect(() => {
    let ativo = true;
    buscarRegras(supabase, lojaId).then((r) => { if (ativo && r?.confere) setRegras(r); }).catch(() => {});
    return () => { ativo = false; };
  }, [supabase, lojaId]);

  if (!regras) return null;

  async function escolher(id, ligada) {
    if (salvando || ligada === regras[id]) return;
    setSalvando(true); setErro(null);
    try { setRegras(await definirRegra(supabase, lojaId, id, ligada)); } catch (e) { setErro({ id, texto: mensagemDaTesouraria(e) }); }
    setSalvando(false);
  }

  const linhas = REGRAS.map((r) => (
    <LinhaConfig key={r.id} testid={`regra-${r.id}`} titulo={r.titulo} descricao={r.descricao} detalhe={r.detalhe}>
      <EscolhaUnica rotulo={r.titulo} opcoes={opcoes(r.id)} valor={regras[r.id]} disabled={salvando} onChange={(ligada) => escolher(r.id, ligada)} />
      {erro?.id === r.id && <p role="alert" className="text-[13px] font-semibold text-[var(--pp-danger)]">{erro.texto}</p>}
    </LinhaConfig>
  ));
  return <>{linhas}<LimiteDeQuebra supabase={supabase} lojaId={lojaId} /></>;
}

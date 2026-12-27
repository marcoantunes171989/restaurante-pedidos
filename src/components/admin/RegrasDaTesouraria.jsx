import { useEffect, useState } from "react";
import { buscarRegras, definirRegra, mensagemDaTesouraria } from "../../lib/tesouraria.js";
import { LinhaConfig } from "./LayoutConfig";

// Parâmetros do caixa: regras da tesouraria por empresa (migration 401). Nascem em Não e gravam na hora.
const OPCOES = [{ valor: true, rotulo: "Sim" }, { valor: false, rotulo: "Não" }];
const REGRAS = [
  {
    id: "corrigirForma", titulo: "Permitir corrigir a forma de pagamento?",
    descricao: <>Venda finalizada no PDV com a forma errada. Com <strong>Sim</strong>, a gestão corrige na Conferência da Tesouraria, com motivo, e a troca fica no histórico. Com <strong>Não</strong>, o caminho é estornar e lançar de novo.</>,
  },
  {
    id: "mostrarValores", titulo: "Permitir ver os valores do caixa antes da conferência?",
    descricao: <>Com <strong>Não</strong>, o Histórico de Caixas esconde o esperado, o contado e a diferença até a tesouraria conferir. Com <strong>Sim</strong>, aparece um botão para mostrar, e cada uso fica na Auditoria.</>,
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

  return REGRAS.map((r) => (
    <LinhaConfig key={r.id} testid={`regra-${r.id}`} titulo={r.titulo} descricao={r.descricao}>
      <div role="radiogroup" aria-label={r.titulo} className="flex gap-2">
        {OPCOES.map((o) => (
          <label key={o.rotulo} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border px-4 text-sm font-semibold focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#012E46] ${regras[r.id] === o.valor ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)]"}`}>
            <input type="radio" name={`regra-${r.id}`} checked={regras[r.id] === o.valor} disabled={salvando} onChange={() => escolher(r.id, o.valor)} className="sr-only" data-testid={`regra-${r.id}-${o.valor ? "sim" : "nao"}`} />
            {o.rotulo}
          </label>
        ))}
      </div>
      {erro?.id === r.id && <p role="alert" className="rounded-xl border border-[#C81E4A]/30 bg-[#C81E4A]/10 p-3 text-sm text-[#A0173B]">{erro.texto}</p>}
    </LinhaConfig>
  ));
}

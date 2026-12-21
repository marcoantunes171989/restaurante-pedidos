import { useState } from "react";
import CampoSimNao from "./CampoSimNao";
import { descricaoDaPolitica, podeAplicarPolitica, politicaDefinida } from "../../lib/caixaControle.js";

// Parâmetro por loja: "O cliente controla o financeiro do caixa?" (migration 360).
//  Sim → abrir/fechar caixa com PDV + operador + senha (menus Cadastro de PDV e Cadastro de Operador).
//  Não → sem abrir/fechar caixa; exige ≥ 1 PDV ativo, usado como padrão na venda.
export default function ControleFinanceiroCaixa({ politica = null, pdvs = [], caixaAberto = null, lojaId = null, onSalvar, podeEditar = true, avisar = () => {} }) {
  const [salvando, setSalvando] = useState(false);
  const definida = politicaDefinida(politica);
  async function escolher(controla) {
    if (definida && politica.controla === controla) return;
    const r = podeAplicarPolitica(controla, { pdvs, caixaAberto, lojaId });
    if (!r.ok) return avisar(r.motivo);
    setSalvando(true);
    try { await onSalvar?.(controla); } finally { setSalvando(false); }
  }
  return (
    <section className="rounded-xl border border-[#E5E7EB] bg-white p-4" data-testid="controle-financeiro-caixa">
      <h3 className="text-sm font-semibold text-[#012E46]">Controle financeiro do caixa</h3>
      <CampoSimNao className="mt-3" testid="controle-financeiro" rotulo="O cliente controla o financeiro do caixa?"
        valor={definida ? politica.controla : null} disabled={!podeEditar || salvando} onChange={escolher}
        ajuda="Sim: abrir e fechar o caixa exige PDV, operador (código e nome) e senha. Não: não há abertura nem fechamento; a venda usa o PDV padrão." />
      {!definida && <p className="mt-2 text-[12px] font-semibold text-[#B45309]">Ainda não definido — escolha Sim ou Não para ativar a regra.</p>}
      <p className="mt-2 text-[12px] text-[#667085]" data-testid="controle-financeiro-descricao">{descricaoDaPolitica(politica)}</p>
    </section>
  );
}

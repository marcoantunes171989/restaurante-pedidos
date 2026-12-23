import { useState } from "react";
import CampoSimNao from "./CampoSimNao";
import { LinhaConfig } from "./LayoutConfig";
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
    <LinhaConfig testid="controle-financeiro-caixa" titulo="Controle financeiro do caixa"
      descricao="Define se a loja abre e fecha o caixa com operador e senha, ou só vende no PDV padrão.">
      <CampoSimNao testid="controle-financeiro" rotulo="O cliente controla o financeiro do caixa?"
        valor={definida ? politica.controla : null} disabled={!podeEditar || salvando} onChange={escolher} />
      {!definida && <p className="text-[12px] font-semibold text-[#B45309]">Ainda não definido — escolha Sim ou Não para ativar a regra.</p>}
      <p className="text-[12px] text-[var(--pp-text-muted)]" data-testid="controle-financeiro-descricao">{descricaoDaPolitica(politica)}</p>
    </LinhaConfig>
  );
}

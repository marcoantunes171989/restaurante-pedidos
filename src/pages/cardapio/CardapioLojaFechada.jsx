import { CxCabecalhoInterno } from "../../components/cardapio/CxBase.jsx";
import { CkIconCadeado } from "../../components/cardapio/CkIcons.jsx";
import { linhasDeHorario } from "../../lib/horariosLegiveis";
import "../../styles/cardapio-premium.css";

// ════════════════════════════════════════════════════════════
//  Aviso de loja fechada (cardápio externo "Premium"): mostra quando
//  abre, os horários de funcionamento e deixa ver o cardápio mesmo assim.
// ════════════════════════════════════════════════════════════
export default function CardapioLojaFechada({ loja, funcionamento, canal = "externo", proximaAbertura, onVoltar, onVerCardapio }) {
  const linhas = linhasDeHorario(funcionamento, canal);
  const abre = proximaAbertura ? `Abrimos ${proximaAbertura.emDias === 0 ? "hoje" : proximaAbertura.emDias === 1 ? "amanhã" : proximaAbertura.diaRotulo.toLowerCase()} às ${proximaAbertura.hora}. ` : "";
  return (
    <div data-theme="light" className="tema-claro-area w-full max-w-full overflow-x-clip" style={{ minHeight: "100dvh" }}>
      <div className="cx cx-tela">
        <CxCabecalhoInterno loja={loja.nome} titulo="Cardápio" onVoltar={onVoltar} />
        <div className="cx-corpo">
          <div className="cx-aviso cx-aviso--bloco" role="status">
            <CkIconCadeado width={22} height={22} style={{ flexShrink: 0 }} />
            <div><b>Fechado no momento</b>{abre}Você pode ver o cardápio, mas os pedidos ficam indisponíveis fora do horário.</div>
          </div>
          <div className="cx-card cx-horarios">
            <h2 className="cx-display cx-h2">Horário de funcionamento</h2>
            {linhas.map((l) => (
              <div key={l.rotulo} className={`cx-row ${l.fechado ? "cx-fechado" : ""}`}>
                <span>{l.rotulo}</span>{l.fechado ? <span>{l.texto}</span> : <b>{l.texto}</b>}
              </div>
            ))}
          </div>
          <button type="button" className="cx-sec" onClick={onVerCardapio}>Ver cardápio mesmo assim</button>
        </div>
      </div>
    </div>
  );
}

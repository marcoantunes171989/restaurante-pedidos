import { CkIconCheck } from "./CkIcons.jsx";

// Linha do tempo do pedido (visual "Premium", escopo .cx).
// Etapas: recebido → em preparação → pronto → entregue/retirado. Com mais de um
// setor (cozinha, bar…), a etapa de preparação mostra a situação de cada um.
// `horas` traz só os horários que o pedido realmente tem.
// Na entrega há uma etapa a mais, "Saiu para entrega": `emRota` diz que o pedido
// já saiu da loja e ainda não foi dado como entregue (ver pedidoEmRota).
export default function LinhaTempoOperacional({ status, setorStatus = {}, setoresPedido = [], modo = "mesa", horas = {}, emRota = false }) {
  if (status === "cancelled") return <p className="cx-lt-cancelado">Pedido cancelado.</p>;
  const ordem = ["received", "preparing", "ready", "delivered"];
  const idxStatus = Math.max(0, ordem.indexOf(status));
  // "idx" segue valendo para o preparo (0–3); "atualIdx" é a etapa mostrada como atual.
  const idx = idxStatus;
  const comRota = modo === "entrega";
  const atualIdx = !comRota ? idxStatus : emRota ? 3 : idxStatus < 3 ? idxStatus : 4;
  const setores = setoresPedido.length ? setoresPedido : ["Cozinha"];
  const situacao = (s) => (setorStatus?.[s] === "ready" || idx >= 2 ? "pronto" : status === "preparing" ? "em preparo" : "na fila");
  const passos = [
    { key: "recebido", label: "Pedido recebido", hora: horas.recebido,
      sub: status === "received" ? "Aguardando a cozinha iniciar o preparo." : "" },
    { key: "preparo", label: "Em preparação", hora: idx >= 1 ? horas.preparo : "",
      sub: status === "preparing" && setores.length === 1 ? "A cozinha está preparando." : "",
      setores: setores.length > 1 && idx <= 1 ? setores.map((s) => ({ nome: s, situacao: situacao(s) })) : null },
    { key: "pronto", label: modo === "retirada" ? "Pronto para retirada" : modo === "entrega" ? "Pronto para entrega" : "Pronto para servir", hora: idx >= 2 ? horas.pronto : "" },
    ...(comRota ? [{ key: "rota", label: "Saiu para entrega", hora: horas.rota, sub: emRota ? "Seu pedido está a caminho." : "" }] : []),
    { key: "entregue", label: modo === "retirada" ? "Retirado" : modo === "entrega" ? "Entregue" : "Entregue na mesa" },
  ];
  return (
    <ol className="cx-lt" aria-label="Linha do tempo do pedido">
      {passos.map((p, i) => {
        // A última etapa (entregue) já conta como feita quando é a atual.
        const feito = i < atualIdx || (i === atualIdx && i === passos.length - 1);
        const atual = i === atualIdx && !feito;
        return (
          <li key={p.key} className={feito ? "cx-feito" : atual ? "cx-atual" : ""} aria-current={atual ? "step" : undefined}>
            <div className="cx-lt-trilho">
              <span className="cx-lt-marca">{feito ? <CkIconCheck width={14} height={14} strokeWidth={3} /> : atual ? <span className="cx-lt-ponto" /> : null}</span>
              {i < passos.length - 1 && <span className="cx-lt-fio" aria-hidden="true" />}
            </div>
            <div className="cx-lt-txt">
              <div className="cx-row"><p className="cx-lt-nome">{p.label}</p>{p.hora && <span className="cx-lt-hora">{p.hora}</span>}</div>
              {p.sub && <p className="cx-lt-sub">{p.sub}</p>}
              {p.setores && p.setores.map((s) => <p key={s.nome} className="cx-lt-sub">{s.nome}: {s.situacao}</p>)}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

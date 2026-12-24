// Pedidos do iFood dentro das telas do dia a dia. Eles não entram nas contas do Caixa
// (evita cobrar duas vezes): aparecem neste bloco, com os valores do iFood.
import CartaoIfood from "./CartaoIfood.jsx";
import useIfoodPedidos from "./useIfoodPedidos.jsx";
import SeloIfood from "../orders/SeloIfood.jsx";
import { pedidosDoFluxo, SITUACAO_NO_FLUXO } from "../../lib/ifood";

export default function IfoodNoFluxo({ modo = "caixa", busca = "", oculto = false, className = "", ...contexto }) {
  const { dados, msg, avisoNota, modais, propsDoCartao } = useIfoodPedidos({ ...contexto, economico: true });
  const lista = pedidosDoFluxo(dados.pedidos, modo, busca);
  const visivel = !oculto && (lista.length > 0 || !!msg || !!avisoNota);
  return (
    <>
      {visivel && (
        <section aria-label="Pedidos do iFood" data-testid="ifood-fluxo" className={`space-y-2 ${className}`}>
          <h3 className="pp-titulo-item flex items-center gap-2 text-[12px] font-semibold text-[var(--pp-text)]">
            <SeloIfood /> {modo === "pedidos" ? "Aguardando aceite" : "Em andamento"} <span className="tabular-nums">{lista.length}</span>
          </h3>
          {msg && <p role="status" className="text-[12px] font-semibold text-[#8A5200]">{msg}</p>}
          {avisoNota}
          <div className="grid min-w-0 gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))]">
            {lista.map((p) => (
              <CartaoIfood key={p.id} {...propsDoCartao(p)} coluna={SITUACAO_NO_FLUXO[p.status]?.coluna || "finalizados"} situacao={SITUACAO_NO_FLUXO[p.status]?.rotulo} />
            ))}
          </div>
        </section>
      )}
      {modais}
    </>
  );
}

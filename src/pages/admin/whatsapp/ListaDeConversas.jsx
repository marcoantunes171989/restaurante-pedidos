import { FAIXAS, agrupar, apoioDaConversa, nomeDe, procurar, tempoDaConversa } from "./conversas.js";
import { plural } from "../../../components/painel/formatos.js";

const CLASSE = { passou: " wz-passou", espera: " wz-espera" };

/** A coluna de conversas: busca e três grupos, com quem espera há mais tempo primeiro. `faixa`: o número do topo que filtra a lista. */
export default function ListaDeConversas({ conversas, selId, abrir, busca, mudarBusca, faixa, emAndamento, meta, agora, eu }) {
  const lista = procurar(conversas, busca, emAndamento).filter((c) => FAIXAS[faixa](c, agora, emAndamento.get(c.id)));
  return (
    <section className="wz-quadro wz-conversas" aria-label="Conversas">
      <div className="wz-busca">
        <input type="search" className="wz-campo pp-controle-livre" aria-label="Buscar conversa" placeholder="Nome, telefone ou pedido" value={busca} onChange={(e) => mudarBusca(e.target.value)} />
      </div>
      <div className="wz-lista">
        {!lista.length && <p className="wz-vazio">{conversas.length ? "Nenhuma conversa aqui. Mude a busca ou toque em Todas." : "Quando um cliente chamar no WhatsApp da loja, a conversa aparece aqui."}</p>}
        {agrupar(lista, emAndamento, agora).map(([titulo, itens]) => (
          <section key={titulo} aria-label={titulo}>
            <p className="wz-grupo"><b>{titulo}</b><span className="dp-detalhe">{plural(itens.length, ["conversa", "conversas"])}</span></p>
            <ul>
              {itens.map((c) => {
                const tempo = tempoDaConversa(c, meta, agora);
                const apoio = apoioDaConversa(c, emAndamento.get(c.id), agora, eu);
                return (
                  <li key={c.id}>
                    <button type="button" className={`wz-item${c.nao_lidas > 0 ? " wz-nova" : ""}`} onClick={() => abrir(c)} aria-current={c.id === selId ? "true" : undefined}>
                      <span className="wz-nome"><span>{nomeDe(c)}</span><span className={`dp-detalhe${CLASSE[tempo.tom] || ""}`}>{tempo.texto}</span></span>
                      <span className="wz-previa">{c.ultima_direcao === "saida" ? "Loja: " : ""}{c.ultima_previa || "Mensagem sem texto"}{c.nao_lidas > 0 && <span className="sr-only">, não lida</span>}</span>
                      {apoio && <span className="dp-detalhe">{apoio}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}

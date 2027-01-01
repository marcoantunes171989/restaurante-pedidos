import { FILTROS, iniciais, nomeDe, procurar, quando, situacaoDaConversa } from "./conversas.js";

const CLASSE = { passou: " wz-passou", espera: " wz-espera" };

/** A coluna de conversas: busca, filtro e quem espera resposta. */
export default function ListaDeConversas({ conversas, selId, abrir, busca, mudarBusca, filtro, mudarFiltro, meta, agora, eu }) {
  const passa = FILTROS.find(([id]) => id === filtro)[2];
  const lista = procurar(conversas, busca).filter((c) => passa(c, agora, meta));
  const quantas = (f) => conversas.filter((c) => f(c, agora, meta)).length;
  return (
    <section className="wz-quadro wz-conversas" aria-label="Conversas">
      <div className="wz-busca">
        <input type="search" className="wz-campo pp-controle-livre" aria-label="Buscar conversa" placeholder="Nome ou telefone" value={busca} onChange={(e) => mudarBusca(e.target.value)} />
        <select className="wz-campo pp-controle-livre" aria-label="Filtrar conversas" value={filtro} onChange={(e) => mudarFiltro(e.target.value)}>
          {FILTROS.map(([id, nome, f]) => [id, nome, quantas(f)]).filter(([id, , n]) => id === "todas" || id === filtro || n > 0).map(([id, nome, n]) => <option key={id} value={id}>{id === "todas" ? nome : `${nome} (${n})`}</option>)}
        </select>
      </div>
      <ul className="wz-lista">
        {!lista.length && <li className="wz-vazio">{conversas.length ? "Nenhuma conversa aqui. Mude a busca ou o filtro." : "Quando um cliente chamar no WhatsApp da loja, a conversa aparece aqui."}</li>}
        {lista.map((c) => {
          const s = situacaoDaConversa(c, meta, agora, eu);
          return (
            <li key={c.id}>
              <button type="button" className={`wz-item${c.nao_lidas > 0 ? " wz-nova" : ""}`} onClick={() => abrir(c)} aria-current={c.id === selId ? "true" : undefined}>
                <span className="wz-foto" aria-hidden="true">{iniciais(c)}</span>
                <span className="wz-texto">
                  <span className="wz-nome"><span>{nomeDe(c)}</span><span className="dp-detalhe">{quando(c.ultima_msg_em, agora)}</span></span>
                  <span className="wz-previa">{c.ultima_direcao === "saida" ? "Loja: " : ""}{c.ultima_previa || "Sem mensagem"}</span>
                  <span className={`dp-detalhe${CLASSE[s.tom] || ""}`}>{s.texto}{c.nao_lidas > 0 && <span className="sr-only">, não lida</span>}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

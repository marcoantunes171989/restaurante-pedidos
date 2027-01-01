// Peças das telas de Operação: números que filtram, quadro com busca e exportação, linha com ações e detalhe ao lado.
import "./operacao.css";
import { useEffect, useId, useRef } from "react";
import { BotoesDeExportar } from "../resultados/Pesquisa.jsx";
import Pagina, { Botao } from "../whatsapp/Pagina.jsx";
import { exportarLista } from "./lista.js";

export { Botao };

/** A moldura de uma tela de Operação. `aberto`: no tablet em pé e no celular, só o detalhe aparece. */
export function Tela({ id, telas, irPara, className = "", ...props }) {
  return <Pagina {...props} tela={id} telas={telas} irPara={irPara} className={`op ${className}`.trim()} testid={`operacao-${id}`} />;
}

/** Os números do topo, que também filtram a lista: [{ id, nome, valor, nota }]. */
export function Faixas({ itens, valor, mudar, rotulo = "Mostrar" }) {
  return (
    <div className="op-faixas" role="group" aria-label={rotulo} style={{ "--op-quantas": itens.length }}>
      {itens.map((n) => (
        <button key={n.id} type="button" aria-pressed={valor === n.id} aria-label={`${n.nome}: ${n.valor}${n.nota ? `, ${n.nota}` : ""}`} onClick={() => mudar(n.id)}>
          <span>{n.nome}</span><b>{n.valor}</b>{n.nota && <span className="op-nota">{n.nota}</span>}
        </button>
      ))}
    </div>
  );
}

/** Um quadro com título, busca e, quando há o que levar, Excel e PDF. `exportacao`: { titulo, unidade, colunas, linhas, loja }. */
export function Quadro({ titulo, apoio, busca, buscar, dica, acoes, exportacao, children, className = "" }) {
  return (
    <section className={`dp-cartao op-quadro ${className}`.trim()} aria-label={titulo}>
      <div className="op-quadro-topo">
        <div><h2 className="pp-titulo-item">{titulo}</h2>{apoio && <p className="dp-detalhe">{apoio}</p>}</div>
        {buscar && <input type="search" className="rs-busca pp-controle-livre" aria-label={dica} placeholder={dica} value={busca} onChange={(e) => buscar(e.target.value)} />}
        {(acoes || exportacao) && <div className="rs-acoes">{acoes}{exportacao && <BotoesDeExportar desativado={!exportacao.linhas.length} exportar={(f) => exportarLista(f, { ...exportacao, busca })} />}</div>}
      </div>
      {children}
    </section>
  );
}

export const Vazio = ({ titulo, children }) => <p className="dp-vazio">{titulo && <b className="op-vazio">{titulo}</b>}{children}</p>;

/** Linha de uma lista com ações. `lado`: [número, unidade, ruim]. `foto`: o que vai antes do nome. `valor`: destaque antes das ações. `tom`: bom, atencao, ruim ou nada. */
export function Linha({ titulo, situacao, tom = "", texto, extra, lado, foto, valor, children, ...props }) {
  return (
    <li className="op-linha" {...props}>
      {foto}
      {lado && <span className={`op-lado${lado[2] ? " dp-ruim" : ""}`}><b>{lado[0]}</b><span className="dp-detalhe">{lado[1]}</span></span>}
      <div className="op-texto">
        <p className="op-titulo"><b>{titulo}</b>{situacao && <span className={`dp-detalhe op-${tom || "neutro"}`}>{situacao}</span>}</p>
        {texto && <p>{texto}</p>}
        {extra && <p className="dp-detalhe">{extra}</p>}
      </div>
      {valor && <b className="op-valor">{valor}</b>}
      {children && <div className="op-acoes">{children}</div>}
    </li>
  );
}

/** Aviso de uma linha com a ação que resolve. */
export function Alerta({ titulo, children, acao, ir, ocupado }) {
  return (
    <section className="dp-cartao op-alerta" aria-label="Aviso">
      <span className="dp-ponto" aria-hidden="true" />
      <p><b>{titulo}</b><span className="dp-detalhe">{children}</span></p>
      {acao && <Botao variante="ghost" disabled={ocupado} onClick={ir}>{acao}</Botao>}
    </section>
  );
}

/** O detalhe ao lado da lista. Em tela menor ocupa a página e recebe o foco. */
export function Detalhe({ titulo, sub, fechar, children }) {
  const quadro = useRef(null);
  useEffect(() => {
    const el = quadro.current;
    el?.focus({ preventScroll: true });
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView?.({ block: "start" });
  }, []);
  return (
    <aside ref={quadro} tabIndex={-1} className="dp-cartao rs-detalhe op-detalhe" aria-label={titulo} onKeyDown={(e) => { if (e.key === "Escape") fechar(); }}>
      <div className="wz-cliente-topo">
        <div><h2 className="pp-titulo-item">{titulo}</h2>{sub && <p className="dp-detalhe">{sub}</p>}</div>
        <Botao variante="ghost" onClick={fechar}>Fechar</Botao>
      </div>
      {children}
    </aside>
  );
}

/** Barra de quatro passos do pedido com o texto embaixo. */
export const Passos = ({ etapa, texto }) => (
  <div>
    {etapa > 0 && <div className="wz-etapas" aria-hidden="true">{[1, 2, 3, 4].map((n) => <span key={n} className={n <= etapa ? "wz-feita" : undefined} />)}</div>}
    <p className="op-andamento">{texto}</p>
  </div>
);

export const Pares = ({ itens }) => <dl className="op-pares">{itens.map(([nome, valor, forte]) => <div key={nome}><dt>{nome}</dt><dd className={forte ? "op-forte" : undefined}>{valor}</dd></div>)}</dl>;
export const Itens = ({ itens }) => (
  <div><h3>Itens</h3><ul className="op-itens">{itens.map(([nome, valor, obs], i) => <li key={i}><span>{nome}{obs && <span className="dp-detalhe">{obs}</span>}</span><span>{valor}</span></li>)}</ul></div>
);

/** Campo com rótulo em cima. `opcoes`: [[valor, nome]] vira lista. */
export function Campo({ id: idDado, rotulo, opcoes, linhas, ajuda, children, ...props }) {
  const gerado = useId();
  const id = idDado || gerado;
  const Peca = opcoes ? "select" : linhas ? "textarea" : "input";
  return (
    <div>
      <label htmlFor={id} className="wz-rotulo">{rotulo}</label>
      <Peca id={id} className="wz-campo pp-controle-livre" {...(linhas && { rows: linhas })} {...props}>{opcoes ? opcoes.map(([v, nome]) => <option key={v} value={v}>{nome}</option>) : undefined}</Peca>
      {ajuda && <p className="dp-detalhe">{ajuda}</p>}
      {children}
    </div>
  );
}

export const Chave = ({ rotulo, ligada, mudar, desativada }) => (
  <button type="button" role="switch" aria-checked={!!ligada} disabled={desativada} className="wz-chave" onClick={() => mudar(!ligada)}><span>{rotulo}</span><i aria-hidden="true" /></button>
);

/** Escolhas lado a lado. `valor` pode ser um valor ou uma lista (várias marcadas). `opcoes`: [[valor, nome]]. */
export function Escolhas({ rotulo, opcoes, valor, mudar, ocupado }) {
  const marcada = (v) => (Array.isArray(valor) ? valor.includes(v) : valor === v);
  return <div role="group" aria-label={rotulo} className="wz-opcoes op-escolhas">{opcoes.map(([v, nome]) => <button key={v} type="button" aria-pressed={marcada(v)} disabled={ocupado} onClick={() => mudar(v)}>{nome}</button>)}</div>;
}

/** Rodapé de uma lista mostrada aos poucos (`useAosPoucos`). */
export const VerMais = ({ vistas, total, mais }) => vistas < total && <div className="rs-mais"><span className="dp-detalhe">{vistas} de {total}</span><Botao variante="ghost" onClick={mais}>Ver mais</Botao></div>;

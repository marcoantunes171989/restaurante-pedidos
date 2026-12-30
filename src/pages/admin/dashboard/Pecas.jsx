// Peças usadas por todas as abas do Dashboard: cartão, tabela, variação e legenda.
import { useState } from "react";
import { variacao } from "./formatos.js";

const SEM_DADOS = "Sem dados no período.";

/** Cartão branco com título. `vazio` (texto ou true) mostra o aviso no lugar do conteúdo. */
export function Cartao({ titulo, apoio, largura, vazio, children }) {
  return (
    <section className={`dp-cartao dp-${largura}`}>
      <h2 className="pp-titulo-item">{titulo}</h2>
      {apoio && !vazio && <p className="dp-apoio">{apoio}</p>}
      {vazio ? <p className="dp-vazio">{vazio === true ? SEM_DADOS : vazio}</p> : children}
    </section>
  );
}

export function Variacao({ valor, unidade, menorMelhor }) {
  const v = variacao(valor, { unidade, menorMelhor });
  return <span className={`dp-variacao dp-${v.tom}`}>{v.texto}</span>;
}

/** Número em destaque. `antes`: o valor do período anterior; `apoio`: outra frase no lugar da comparação. */
export function Indicador({ rotulo, valor, variacao: diferenca, unidade, menorMelhor, antes, apoio }) {
  return (
    <div>
      <p className="dp-rotulo">{rotulo}</p>
      <p className="dp-numero">{valor}</p>
      {apoio ? <p className="dp-antes">{apoio}</p> : (
        <>
          <p><Variacao valor={diferenca} unidade={unidade} menorMelhor={menorMelhor} /></p>
          <p className="dp-antes">{antes == null ? "sem base para comparar" : `antes ${antes}`}</p>
        </>
      )}
    </div>
  );
}

/**
 * Tabela do Dashboard. `colunas`: [{ titulo, valor(linha), some }] — a primeira é o nome da linha; `some` esconde
 * a coluna no celular. `total`: os textos do rodapé, na ordem das colunas. `limite`: mostra as primeiras e um botão.
 */
export function Tabela({ colunas, linhas, total, limite = Infinity, larguraMinima }) {
  const [todas, setTodas] = useState(false);
  const visiveis = todas ? linhas : linhas.slice(0, limite);
  const classe = (c) => (c.some ? "dp-some" : undefined);
  return (
    <>
      <div className="dp-rolagem">
        <table className="dp-tabela" style={larguraMinima ? { minWidth: larguraMinima } : undefined}>
          <thead><tr>{colunas.map((c) => <th key={c.titulo} scope="col" className={classe(c)}>{c.titulo}</th>)}</tr></thead>
          <tbody>
            {visiveis.map((linha) => (
              <tr key={linha.rotulo} className={linha.destaque ? "dp-destaque" : undefined}>
                {colunas.map((c, i) => (i === 0
                  ? <th key={c.titulo} scope="row">{c.valor(linha)}</th>
                  : <td key={c.titulo} className={classe(c)}>{c.valor(linha)}</td>))}
              </tr>
            ))}
          </tbody>
          {total && (
            <tfoot><tr>{total.map((t, i) => (i === 0
              ? <th key={colunas[i].titulo} scope="row">{t}</th>
              : <td key={colunas[i].titulo} className={classe(colunas[i])}>{t}</td>))}</tr></tfoot>
          )}
        </table>
      </div>
      {linhas.length > limite && (
        <button type="button" className="dp-mais" onClick={() => setTodas((t) => !t)}>
          {todas ? "Mostrar menos" : `Mostrar os ${linhas.length} itens`}
        </button>
      )}
    </>
  );
}

export function Quadrado({ cor }) {
  return <svg width="10" height="10" aria-hidden="true"><rect width="10" height="10" rx="2" fill={cor} /></svg>;
}

/** Colunas empilhadas com total em cima. `serie`: [{ rotulo, dica, base, topo }] (base escura, topo laranja). */
export function Colunas({ serie, texto, altura, estreitas, nomes, descricao }) {
  const maior = Math.max(...serie.map((p) => p.base + p.topo), 1);
  const passo = estreitas ? Math.ceil(serie.length / 7) : 1;
  const mostra = (i) => (serie.length - 1 - i) % passo === 0;
  return (
    <div className={`dp-colunas${estreitas ? " dp-estreitas" : ""}`} style={{ minHeight: altura }} role="img" aria-label={descricao}>
      {serie.map((p, i) => (
        <div key={p.dica} title={`${p.dica}: ${texto(p.topo)} ${nomes[1]} · ${texto(p.base)} ${nomes[0]}`}>
          <span className="dp-topo">{mostra(i) && p.base + p.topo > 0 ? texto(p.base + p.topo) : ""}</span>
          <span className="dp-barra dp-laranja" style={{ height: `${(p.topo / maior) * 78}%` }} />
          <span className="dp-barra dp-escura" style={{ height: `${(p.base / maior) * 78}%` }} />
          <span className="dp-eixo">{mostra(i) ? p.rotulo : ""}</span>
        </div>
      ))}
    </div>
  );
}

/** Lista com barra proporcional ao maior valor: compara de relance sem precisar de tabela. */
export function ListaDeBarras({ itens }) {
  const maior = Math.max(...itens.map((i) => i.valor), 0);
  return (
    <ul className="dp-barras">
      {itens.map((i) => (
        <li key={i.rotulo}>
          <span className="dp-barras-nome">{i.rotulo}</span>
          <b>{i.texto}</b>
          <span className="dp-barras-trilho" aria-hidden="true"><span style={{ width: `${maior > 0 ? Math.max(0, (i.valor / maior) * 100) : 0}%` }} /></span>
          <small>{i.detalhe}</small>
        </li>
      ))}
    </ul>
  );
}
